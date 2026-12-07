#!/bin/bash
# Usage: check-all.sh [--builtins-only] [--jobs N] OUT_DIR [WxH]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
jobs="${PIPLAYER_SNAPSHOT_JOBS:-2}"
only_builtins=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --builtins-only) only_builtins=1; shift ;;
    --jobs) jobs="${2:-}"; shift 2 ;;
    *) break ;;
  esac
done
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ] || ! [[ "$jobs" =~ ^[1-9][0-9]*$ ]]; then
  echo 'Usage: check-all.sh [--builtins-only] [--jobs N] OUT_DIR [WxH]' >&2
  exit 2
fi
mkdir -p "$1"
out="$(cd "$1" && pwd)"
size="${2:-1680x1050}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Capture inventory first so a discovery error can't become an empty successful run.
python3 - "$HERE/.." "$only_builtins" >"$work/layers" <<'PY'
from pathlib import Path
import re
import sys

root = Path(sys.argv[1])
for kind, builtin in (("background", "starfield"), ("object", "nebula-orb")):
    paths = sorted((root / (kind + "s")).glob("*/layer.json"))
    ids = [path.parent.name for path in paths] if sys.argv[2] == "0" else [builtin]
    for layer_id in ids:
        if not re.fullmatch(r"[a-z0-9-]+", layer_id):
            sys.exit(f"Invalid {kind} id: {layer_id!r}")
        print(kind, layer_id)
PY

pids=()
names=()
failures=()
count=0

snapshot() {
  local query="$1" name="$2"
  for _ in 1 2 3; do
    if "$HERE/snap.sh" "$query" "$work/$name.png" "$size" >"$work/$name.log" 2>&1; then
      mv "$work/$name.png" "$out/$name.png"
      return
    fi
    # Under load, headless Chrome can exhaust its virtual-time budget before
    # the page's first frame. Compile and link errors should fail immediately.
    if ! grep -qx 'loading…' "$work/$name.log"; then
      return 1
    fi
  done
  return 1
}

finish_batch() {
  local index name
  for index in "${!pids[@]}"; do
    name="${names[$index]}"
    if wait "${pids[$index]}"; then
      printf 'OK %s\n' "$name"
    else
      failures+=("$name")
      printf 'FAIL %s\n' "$name" >&2
      cat "$work/$name.log" >&2
    fi
  done
  pids=()
  names=()
}

while read -r kind layer_id; do
  case "$kind" in
    background) query="bg=$layer_id&obj=none" ;;
    object) query="bg=none&obj=$layer_id&box=1" ;;
  esac
  for state in playing idle; do
    case "$state" in playing) level=0.9 ;; idle) level=0 ;; esac
    name="$kind-$layer_id-$state"
    snapshot "$query&level=$level&t=12&ui=0" "$name" &
    pids+=("$!")
    names+=("$name")
    count=$((count + 1))
    if [ "${#pids[@]}" -ge "$jobs" ]; then
      finish_batch
    fi
  done
done <"$work/layers"
finish_batch
if [ "${#failures[@]}" -gt 0 ]; then
  printf '%s\n' 'Shader or snapshot failures:' "${failures[@]}" >&2
  exit 1
fi
printf 'Wrote %d snapshots to %s\n' "$count" "$out"
