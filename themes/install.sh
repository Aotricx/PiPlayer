#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null || ! command -v rsync >/dev/null; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3 rsync
fi
destination=/opt/piplayer/themes
config=/home/player/.config/piplayer

# Validate a complete copy before changing the installed library. Strip local
# tooling artifacts and publish changed files only after their transfer ends.
stage="$(mktemp -d)"
renderer_stage=
trap 'rm -rf "$stage" ${renderer_stage:+"$renderer_stage"}' EXIT
install -d "$stage/tools"
cp -R backgrounds objects presets "$stage/"
install -m 0644 REGISTRY.md sites.json "$stage/"
install -m 0644 tools/looklib.py tools/lookctl.py tools/validate.py "$stage/tools/"
cp -R tools/builtin "$stage/tools/"
python3 -B "$stage/tools/validate.py" --no-index

# Images and orb deployments have the current renderer installed first.
# A themes-only upgrade can also build the baker from the accompanying source.
renderer=/opt/piplayer/orb/piplayer-orb
if [[ ! -x "$renderer" ]] || ! { "$renderer" --help 2>&1 || true; } | grep -q -- --bake-thumbs; then
  renderer_stage="$(mktemp -d)"
  cp ../orb/{Makefile,orb.c,themes.c,themes.h,holidays.c,gpu-budget.h} "$renderer_stage/"
  make -C "$renderer_stage"
  renderer="$renderer_stage/piplayer-orb"
fi
python3 -B tools/thumbs.py "$renderer" "$stage" "$destination"
install -d -m 0755 "$destination"
rsync -rlptc --chmod=D755,F644 --delay-updates --delete-delay "$stage/" "$destination/"

# Seed as player so the default matches every other look writer's permissions.
runuser -u player -- mkdir -p /home/player/.config
install -d -o player -g player -m 0755 "$config"
runuser -u player -- python3 -B - "$destination/tools" "$config/look.json" <<'PY'
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
sys.path.insert(0, sys.argv[1])
from looklib import DEFAULT_LOOK, write_look

path = Path(sys.argv[2])
if not path.exists():
    with TemporaryDirectory(dir=path.parent) as staging:
        seed = Path(staging) / path.name
        write_look(seed, DEFAULT_LOOK)
        try:
            os.link(seed, path)
        except FileExistsError:
            pass
PY
