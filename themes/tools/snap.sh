#!/bin/bash
# Render a theme to PNG with headless Chrome (WebGL1/SwiftShader) and report compile errors.
#   tools/snap.sh "<query>" out.png [WxH, default 1680x1050]
#   query: bg=<id>&obj=<id>  or  preset=<id>, plus t=12 (freeze time), level=0.9 (0 = idle), box=1 (show object square), ui=0
#   e.g. tools/snap.sh "bg=deep-space&obj=holy-fire-cross&t=12" /tmp/a.png
# Prints "OK ..." or the shader compile error (line numbers are in your layer.frag). Exit 1 on error.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
q="$1"; out="$2"; size="${3:-1680x1050}"
case "$q" in *t=*) ;; *) q="$q&t=12" ;; esac
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
url="file://$HERE/preview.html?$q"
prof="$(mktemp -d)"; trap 'rm -rf "$prof"' EXIT
flags=(--headless=new --user-data-dir="$prof" --allow-file-access-from-files --use-angle=swiftshader
       --enable-unsafe-swiftshader --hide-scrollbars --force-device-scale-factor=1 --window-size="${size/x/,}"
       --virtual-time-budget=30000 --no-first-run --disable-extensions)
dom="$("$CHROME" "${flags[@]}" --dump-dom "$url" 2>/dev/null)"
status="$(printf '%s' "$dom" | python3 -c 'import sys,re,html; m=re.search(r"<div id=\"status\"[^>]*>(.*?)</div>",sys.stdin.read(),re.S); print(html.unescape(m.group(1)) if m else "no status")')"
echo "$status"
case "$status" in OK*) ;; *) exit 1 ;; esac
"$CHROME" "${flags[@]}" --screenshot="$out" "$url" >/dev/null 2>&1
echo "wrote $out"
