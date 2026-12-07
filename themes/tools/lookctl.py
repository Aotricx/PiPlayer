#!/usr/bin/env python3
"""Read and change the look as the Pi's player user."""

from datetime import date
import json
from pathlib import Path
import sys

from looklib import DEFAULT_LOOK, load_all, read_look, resolve_auto, write_look

THEMES = Path(__file__).resolve().parent.parent
LOOK = Path.home() / ".config/piplayer/look.json"


def main(command, args, themes=THEMES, path=LOOK):
    catalog = load_all(themes)
    if command == "looks":
        if args:
            raise ValueError("looks takes no arguments")
        for group in ("backgrounds", "objects", "presets"):
            ids = sorted(catalog[group])
            if group == "objects":
                ids.insert(0, "none")
            print(f"{group}: {', '.join(ids)}")
        return
    if command != "look":
        raise ValueError("expected look or looks")

    look = read_look(path)
    if args:
        changes = {}
        for arg in args:
            key, sep, value = arg.partition("=")
            if not sep or key not in ("bg", "obj", "auto", "preset") or key in changes:
                raise ValueError(f"invalid or repeated option {arg!r}")
            changes[key] = value

        if "preset" in changes:
            preset_id = changes["preset"]
            if preset_id not in catalog["presets"]:
                raise ValueError(f"unknown preset {preset_id!r}")
            preset = catalog["presets"][preset_id]
            look.update({key: preset[key] for key in ("background", "object") if key in preset})

        for option, key in (("bg", "background"), ("obj", "object")):
            if option not in changes:
                continue
            value = changes[option]
            if value not in catalog[key + "s"] and not (key == "object" and value == "none"):
                raise ValueError(f"unknown {key} {value!r}")
            look[key] = value
        if "auto" in changes:
            if changes["auto"] not in ("on", "off"):
                raise ValueError("auto must be on or off")
            look["auto"] = changes["auto"] == "on"
        write_look(path, look)
        look = read_look(path)

    today = resolve_auto(date.today(), catalog["presets"])
    effective = {}
    preset = catalog["presets"][today] if look["auto"] and today else {}
    for key in ("background", "object"):
        value = preset.get(key, look[key])
        if value not in catalog[key + "s"] and not (key == "object" and value == "none"):
            value = DEFAULT_LOOK[key]
        effective[key] = value
    print(json.dumps({**look, "today_auto_preset": today, "effective": effective}, indent=2))


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) > 1 else "", sys.argv[2:])
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
