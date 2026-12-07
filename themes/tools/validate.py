#!/usr/bin/env python3
"""Validate the theme tree and generate the preview gallery's catalog."""

import argparse
from datetime import date, timedelta
import json
import math
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

from looklib import ID, auto_matches, parse_date_expr

ROOT = Path(__file__).resolve().parent.parent
LAYER_CATEGORIES = set("classic faith holiday season space nature mood abstract".split())
PRESET_CATEGORIES = set("classic faith faith-holiday holiday season space mood".split())
SCHEDULED_CATEGORIES = {"faith-holiday", "holiday"}
BUILTINS = {"backgrounds": "starfield", "objects": "nebula-orb"}
COLOR = re.compile(r"#[a-fA-F0-9]{6}")
UNIFORMS = set(
    "uRes uCenter uScale uTime uBass uMid uHigh uEnergy uBeat uBeatStrength uSpectrum uNoise "
    "uPlaying uDim uArtColor uDate uSeason uPlate".split()
)


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def color(value):
    return isinstance(value, str) and COLOR.fullmatch(value)


def layer_errors(meta, kind, layer_id):
    if meta.get("kind") != kind:
        yield f"kind must be {kind!r}"
    if not isinstance(meta.get("category"), str) or meta["category"] not in LAYER_CATEGORIES:
        yield "invalid layer category"
    if not isinstance(meta.get("tags"), list) or not all(map(nonempty, meta["tags"])):
        yield "tags must be a list of nonempty strings"
    if not color(meta.get("accent")):
        yield "accent must be a #RRGGBB colour"
    if meta.get("cost") not in ("low", "medium", "high"):
        yield "cost must be low, medium or high"
    if "builtin" in meta and type(meta["builtin"]) is not bool:
        yield "builtin must be a Boolean"
    group = kind + "s"
    if (meta.get("builtin") is True) != (layer_id == BUILTINS[group]):
        yield f"builtin: true is required for {BUILTINS[group]} and reserved for it"
    if "ui" in meta:
        ui = meta["ui"]
        if kind != "background" or not isinstance(ui, dict):
            yield "ui must be an object on a background layer"
        else:
            if "text" in ui and not color(ui["text"]):
                yield "ui.text must be a #RRGGBB colour"
            if "scrim" in ui and (type(ui["scrim"]) not in (int, float) or not 0 <= ui["scrim"] <= 1):
                yield "ui.scrim must be between 0 and 1"


def preset_errors(meta):
    category = meta.get("category")
    if not isinstance(category, str) or category not in PRESET_CATEGORIES:
        yield "invalid preset category"
    if "priority" in meta and type(meta["priority"]) is not int:
        yield "priority must be an integer"
    if "when" not in meta:
        return
    if not isinstance(category, str) or category not in SCHEDULED_CATEGORIES:
        yield "when is only allowed in holiday and faith-holiday presets"
    ranges = meta["when"]
    if not isinstance(ranges, list):
        yield "when must be a list of ranges"
        return
    for i, bounds in enumerate(ranges, 1):
        if not isinstance(bounds, dict) or not all(
            isinstance(bounds.get(key), str) for key in ("from", "to")
        ):
            yield f"when[{i}] must contain from and to date expressions"
            continue
        for key in ("from", "to"):
            try:
                parse_date_expr(bounds[key])
            except ValueError as exc:
                yield f"when[{i}].{key}: {exc}"


NUMBER = r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)"
TOKEN = rf"(?:{NUMBER}|[A-Za-z_]\w*)"
INITIALIZER = re.compile(rf"(?:int|float)\s+(\w+)\s*=\s*({TOKEN})")
CONSTANT = re.compile(rf"\bconst\s+(?:int|float)\s+(\w+)\s*=\s*({NUMBER})\s*;")
MACRO = re.compile(rf"^\s*#\s*define\s+(\w+)\s+({NUMBER})[^\S\n]*$", re.M)


def loop_errors(src):
    constants = {key: float(value) for key, value in CONSTANT.findall(src) + MACRO.findall(src)}

    def number(value):
        return float(value) if re.fullmatch(NUMBER, value) else constants.get(value)

    if re.search(r"\b(?:while|do)\b", src):
        yield "use for loops with static bounds"
    for init, cond, step in re.findall(r"\bfor\s*\(([^;]*);([^;]*);([^)]*)\)", src):
        label = f"for ({init.strip()}; {cond.strip()}; {step.strip()})"
        match = INITIALIZER.fullmatch(init.strip())
        if not match:
            yield f"{label}: cannot verify a constant initializer"
            continue
        var, start = match.groups()
        cond_match = re.fullmatch(rf"{var}\s*(<=|>=|<|>|==|!=)\s*({TOKEN})", cond.strip())
        step = re.sub(r"\s+", "", step)
        step_match = re.fullmatch(rf"{var}([+-])=({TOKEN})", step)
        delta = 1 if step in (f"{var}++", f"++{var}") else -1 if step in (f"{var}--", f"--{var}") else None
        if step_match:
            magnitude = number(step_match[2])
            if magnitude is not None:
                delta = magnitude * (1 if step_match[1] == "+" else -1)
        if not cond_match or number(start) is None or delta is None or delta == 0:
            yield f"{label}: cannot verify constant bounds and step"
            continue
        op, stop = cond_match.groups()
        first, last = number(start), number(stop)
        if last is None or not all(map(math.isfinite, (first, last, delta))):
            yield f"{label}: cannot verify a constant bound"
            continue
        # Simulate at most 65 iterations. This covers inclusive and descending bounds.
        compare = {
            "<": lambda a, b: a < b, "<=": lambda a, b: a <= b,
            ">": lambda a, b: a > b, ">=": lambda a, b: a >= b,
            "==": lambda a, b: a == b, "!=": lambda a, b: a != b,
        }[op]
        if all(compare(first + i * delta, last) for i in range(65)):
            yield f"{label}: exceeds 64 iterations or does not terminate"


def shader_errors(source, kind):
    src = re.sub(r"/\*.*?\*/|//[^\n]*", " ", source, flags=re.S)
    for pattern, message in (
        (r"^\s*#\s*version\b|\bprecision\s+\w+\s+\w+\s*;", "the engine supplies #version and precision"),
        (r"^\s*#\s*extension\b", "#extension is forbidden"),
        (r"\b(?:dFdx|dFdy|fwidth|texture2D(?:Proj)?Lod\w*|textureCube\w*)\b",
         "derivatives, explicit LOD and cube textures are forbidden"),
    ):
        if re.search(pattern, src, re.M):
            yield message
    if kind == "object" and re.search(r"\buRes\b", src):
        yield "objects must use uCenter/uScale instead of uRes"
    for declaration in re.findall(r"\buniform\b([^;]*);", src):
        if UNIFORMS.intersection(re.findall(r"\w+", declaration)):
            yield "the engine supplies the theme uniforms"
        else:
            yield "custom uniforms are unsupported"
    if re.search(r"\btexture2D(?:Proj)?\s*\(\s*(?!uSpectrum\s*,)\S", src):
        yield "only uSpectrum may be sampled"
    structs = set(re.findall(r"\bstruct\s+(\w+)\s*\{", src))
    if (any(re.search(rf"\b{name}\s+[^;{{}}]*\[", src) for name in structs)
            or re.search(r"\bstruct\b[^{}]*\{[^}]*\}\s*\w+\s*\[", src)):
        yield "arrays of structs are forbidden"
    if not re.search(r"\bvoid\s+main\s*\(", src) or not re.search(r"\bgl_FragColor\b", src):
        yield "shader must define main and output gl_FragColor"
    yield from loop_errors(src)


def sites_errors(sites):
    if not isinstance(sites, list) or not sites:
        yield "expected a nonempty list of sites"
        return
    seen = set()
    for i, site in enumerate(sites, 1):
        if not isinstance(site, dict):
            yield f"site {i}: expected an object"
            continue
        site_id = site.get("id")
        if not isinstance(site_id, str) or not ID.fullmatch(site_id) or site_id in seen:
            yield f"site {i}: invalid or duplicate id {site_id!r}"
        else:
            seen.add(site_id)
        if i == 1 and site_id != "ytmusic":
            yield "YouTube Music must be the first site"
        if not nonempty(site.get("label")) or not color(site.get("color")):
            yield f"site {i}: a label and #RRGGBB colour are required"
        try:
            url = urlsplit(site["url"])
            if url.scheme != "https" or not url.hostname or url.username is not None:
                raise ValueError
        except (AttributeError, KeyError, TypeError, ValueError):
            yield f"site {i}: an HTTPS URL is required"


def check_tree(root, allow_pending=False, registry=None):
    errors = []
    pending = []
    unavailable = {"backgrounds": set(), "objects": set()}
    catalog = {"backgrounds": {}, "objects": {}, "presets": {}}
    registry = registry or {}

    def add(path, messages):
        errors.extend(f"{path.relative_to(root)}: {message}" for message in messages)

    def read(path):
        try:
            return path.read_text(encoding="utf-8")
        except (OSError, ValueError) as exc:
            add(path, [str(exc)])
            return None

    def read_json(path):
        source = read(path)
        if source is not None:
            try:
                return json.loads(source)
            except ValueError as exc:
                add(path, [str(exc)])
        return None

    def metadata(path, item_id):
        data = read_json(path)
        if not isinstance(data, dict):
            add(path, ["expected a JSON object"])
            return None
        if not ID.fullmatch(item_id) or data.get("id") != item_id:
            add(path, [f"id must be a lowercase a-z0-9- id matching {item_id!r}"])
        for key in ("name", "description"):
            if not nonempty(data.get(key)):
                add(path, [f"{key} must be a nonempty string"])
        return data

    for group in ("backgrounds", "objects"):
        kind = group[:-1]
        directory = root / group
        if not directory.is_dir():
            add(directory, ["required directory missing"])
            continue
        for path in sorted(directory.glob("*/layer.json")):
            layer = path.parent
            data = metadata(path, layer.name)
            if data is None:
                continue
            add(path, layer_errors(data, kind, layer.name))
            shader = layer / "layer.frag"
            if data.get("builtin") is True:
                if shader.exists():
                    add(shader, ["built-ins must put the WebGL shader in tools/builtin"])
                shader = root / "tools" / "builtin" / f"{layer.name}.frag"
            if allow_pending and not shader.is_file() and layer.name in registry.get(group, ()):
                pending.append(f"{shader.relative_to(root)}: shader pending")
                unavailable[group].add(layer.name)
                continue
            source = read(shader)
            if source is not None:
                add(shader, shader_errors(source, kind))
            catalog[group][layer.name] = data
        if BUILTINS[group] not in catalog[group]:
            add(directory, [f"required builtin {BUILTINS[group]} missing"])

    for path in sorted((root / "presets").glob("*.json")):
        data = metadata(path, path.stem)
        if data is not None:
            add(path, preset_errors(data))
            has_pending_reference = False
            for kind in ("background", "object"):
                if kind not in data:
                    continue
                value = data[kind]
                group = kind + "s"
                if isinstance(value, str) and (value in catalog[group] or (kind == "object" and value == "none")):
                    continue
                message = f"{kind} references missing layer {value!r}"
                if allow_pending and isinstance(value, str) and ID.fullmatch(value) and (
                    value in registry.get(group, ()) or value in unavailable[group]
                    or (root / group / value).is_dir()
                ):
                    pending.append(f"{path.relative_to(root)}: {message}")
                    has_pending_reference = True
                else:
                    add(path, [message])
            if not has_pending_reference:
                catalog["presets"][path.stem] = data
    if "classic" not in catalog["presets"]:
        add(root / "presets", ["required classic preset missing"])
    else:
        for group, layer_id in BUILTINS.items():
            if catalog["presets"]["classic"].get(group[:-1]) != layer_id:
                add(root / "presets" / "classic.json", [f"{group[:-1]} must be {layer_id}"])
    sites_path = root / "sites.json"
    add(sites_path, sites_errors(read_json(sites_path)))
    return catalog, errors, pending


def registry_ids(source):
    """Read this registry's built-in list and teams' comma-separated entries."""
    ids = {"backgrounds": set(), "objects": set(), "presets": set()}
    for section in re.split(r"^## ", source, flags=re.M)[1:]:
        heading, _, body = section.partition("\n")
        if heading.startswith("Built-in"):
            for kind, name in re.findall(r"^- (background|object|preset) `([a-z0-9-]+)`", body, re.M):
                ids[kind + "s"].add(name)
            continue

        # Strip parenthetical descriptions and dates, including multiline notes.
        body = re.sub(r"\([^()]*\)", "", body)
        body = re.sub(r";\s*backgrounds\s+", "\nBackgrounds: ", body.replace("★", ""))
        body = re.sub(r"^Layers:\s+objects\s+", "Objects: ", body, flags=re.M)
        lines = re.split(r"^(Presets|Objects|Backgrounds)[^\n:]*:\s*", body, flags=re.M)
        groups = {"FAITH-OBJECTS": "objects", "FAITH-BACKGROUNDS": "backgrounds"}
        match = re.match(r"Team ([A-Z-]+)", heading)
        team = match[1] if match else ""
        for group, entries in zip([groups.get(team)] + [name.lower() for name in lines[1::2]], lines[::2]):
            if group:
                ids[group].update(re.findall(r"(?:(?<=,)|^)\s*([a-z0-9-]+)(?=\s*(?:,|$))",
                                             entries.strip().removesuffix(", etc.")))
    return ids


def print_calendar(year, presets):
    for month in range(1, 13):
        first = date(year, month, 1)
        days = (date(year, month + 1, 1) - first).days if month < 12 else 31
        for day in range(days):
            today = first + timedelta(days=day)
            matches = auto_matches(today, presets)
            if not matches:
                print(f"{today}  —")
                continue
            tied = {}
            for length, priority, ident in matches:
                tied.setdefault((length, priority), []).append(ident)
            conflicts = [", ".join(ids) for ids in tied.values() if len(ids) > 1]
            note = f"  TIE (id order): {' / '.join(conflicts)}" if conflicts else ""
            print(f"{today}  {matches[0][2]}{note}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--themes-dir", type=Path, default=ROOT)
    parser.add_argument("--calendar", type=int, metavar="YEAR")
    parser.add_argument("--allow-pending", action="store_true", help="omit unshipped registry layers and dependent presets from the gallery")
    parser.add_argument("--no-index", action="store_true", help="validate without updating tools/index.json")
    args = parser.parse_args()
    if args.calendar is not None and not 1 <= args.calendar <= 9999:
        parser.error("--calendar must be between 1 and 9999")

    root = args.themes_dir.resolve()
    registry_path = root / "REGISTRY.md"
    registry = registry_ids(registry_path.read_text(encoding="utf-8")) if registry_path.is_file() else {}
    catalog, errors, pending = check_tree(root, args.allow_pending, registry)
    for group, ids in registry.items():
        missing = sorted(ids - catalog[group].keys())
        if missing:
            print(f"Registry pending {group} ({len(missing)}): {', '.join(missing)}")
    for entry in pending:
        print(f"PENDING {entry}")
    if args.calendar is not None:
        print_calendar(args.calendar, catalog["presets"])
    for error in errors:
        print(f"ERROR {error}", file=sys.stderr)
    if errors:
        return 1
    if not args.no_index:
        index = root / "tools" / "index.json"
        content = json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"
        if not index.exists() or index.read_text(encoding="utf-8") != content:
            staging = index.with_suffix(f".json.{os.getpid()}.tmp")
            try:
                staging.write_text(content, encoding="utf-8")
                staging.replace(index)
            finally:
                staging.unlink(missing_ok=True)
    print("Validated " + ", ".join(f"{len(entries)} {group}" for group, entries in catalog.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
