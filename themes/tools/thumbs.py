#!/usr/bin/env python3
"""Bake missing or changed thumbnails into a staged theme installation."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys


def digest(*parts):
    result = hashlib.sha256()
    for part in parts:
        result.update(len(part).to_bytes(8, "big"))
        result.update(part)
    return result.digest()


def main(renderer, stage, installed):
    output = stage / "thumbs"
    old = installed / "thumbs"
    manifest = "manifest.json"
    try:
        cached = json.loads((old / manifest).read_text())
    except (OSError, ValueError):
        cached = {}
    engine = digest(renderer.read_bytes(), b"1000x600-v1")
    entries = {}
    layer_digests = {}
    for folder in ("backgrounds", "objects"):
        for meta in sorted((stage / folder).glob("*/layer.json")):
            shader = meta.with_name("layer.frag")
            fingerprint = digest(engine, meta.read_bytes(), shader.read_bytes() if shader.exists() else b"")
            layer_digests[folder, meta.parent.name] = fingerprint
            entries[f"{folder}/{meta.parent.name}.png"] = fingerprint.hex()
    entries["objects/none.png"] = digest(layer_digests["backgrounds", "starfield"], b"none").hex()
    for meta in sorted((stage / "presets").glob("*.json")):
        data = meta.read_bytes()
        preset = json.loads(data)
        background = layer_digests["backgrounds", preset.get("background") or "starfield"]
        obj = layer_digests.get(("objects", preset.get("object") or "nebula-orb"), b"none")
        entries[f"presets/{meta.stem}.png"] = digest(engine, data, background, obj).hex()
    for name, fingerprint in entries.items():
        dest = output / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(cached, dict) and cached.get(name) == fingerprint and (old / name).is_file():
            shutil.copyfile(old / name, dest)
    subprocess.run([renderer, "--themes-dir", stage, "--bake-thumbs", output],
                   check=True, env=dict(os.environ, LIBGL_ALWAYS_SOFTWARE="1"))
    missing = [name for name in entries if not (output / name).is_file()]
    if missing:
        raise RuntimeError(f"Missing baked thumbnails: {', '.join(missing)}")
    (output / manifest).write_text(json.dumps(entries, indent=2, sort_keys=True) + "\n")


if __name__ == "__main__":
    main(*(Path(arg).resolve() for arg in sys.argv[1:]))
