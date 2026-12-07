#!/usr/bin/env python3
"""Validate stock 60 Hz fragment costs from a V3D 7.1 shader-db capture."""
import argparse
import csv
import hashlib
import itertools
import json
import math
from pathlib import Path
import re

ORB = Path(__file__).resolve().parents[1]
THEMES = ORB.parent / "themes"
HEADER = ORB / "gpu-budget.h"
RESOLUTIONS = ((1680, 1050), (1920, 1080))
FIELDS = ("instructions", "threads", "loops", "uniforms", "temps", "spills", "fills", "sfu_stalls", "tmu")
SHADER = re.compile(
    r"^SHADER-DB-GLSL(\d+) - MESA_SHADER_FRAGMENT shader: "
    r"(\d+) inst, (\d+) threads, (\d+) loops, (\d+) uniforms, (\d+) max-temps, "
    r"(\d+):(\d+) spills:fills, (\d+) sfu-stalls, \d+ inst-and-stalls, \d+ nops, (\d+) tmu$",
    re.M,
)
BUILTINS = {"backgrounds/starfield", "objects/nebula-orb"}
FLOW_BACKGROUNDS = {"backgrounds/aurora-night", "backgrounds/fireplace-glow"}
PASSES = {"passes/" + name for name in
          ("upscale", "background-plate", "visualizer-plate", "star-streak", "ui-shape", "ui-texture", "scrim", "clock-hand", "weather-particles",
           "atmosphere-flow", "flow-composite")}


def sources_digest():
    digest = hashlib.sha256()
    paths = [ORB / "orb.c", HEADER, *THEMES.glob("*/**/layer.frag")]
    for path in sorted(paths):
        digest.update(path.relative_to(ORB.parent).as_posix().encode() + b"\0")
        digest.update(path.read_bytes() + b"\0")
    return digest.hexdigest()


def read_shader_db(path):
    log = path.read_text()
    labels = {int(program): name for program, name in re.findall(r"^GPU-PROGRAM (\d+) (\S+)$", log, re.M)}
    variants = {}
    for row in SHADER.findall(log):
        name = labels[int(row[0])]
        variant = dict(zip(FIELDS, map(int, row[1:]), strict=True))
        variants.setdefault(name, []).append(variant)
    # Conservative over render-target and blend-state variants.
    return {
        name: {key: (min if key == "threads" else max)(item[key] for item in items) for key in FIELDS}
        for name, items in sorted(variants.items())
    }


def load_rules():
    source = HEADER.read_text()
    constants = {
        name: float(value) if "." in value else int(value)
        for name, value in re.findall(r"^#define GPU_(\w+) (\d+(?:\.\d+)?)f?$", source, re.M)
    }
    layers = {
        f"{kind.lower()}s/{name}": {"bake": int(bake), "live": live == "1"}
        for kind, name, bake, live in re.findall(r'\{(BACKGROUND|OBJECT), "([^"]+)", (\d+), ([01]),', source)
    }
    return constants, layers


def area(width, height):
    return math.ceil(width) * math.ceil(height)


def bake_cost(stats):
    return stats["instructions"] * (2 if stats["loops"] else 1) + 4 * (stats["spills"] + stats["fills"])


def instruction_cost(stats):
    return stats["instructions"] + stats["sfu_stalls"]


def stock_layers():
    return [
        sorted(f"{kind}/{p.parent.name}" for p in THEMES.glob(f"{kind}/*/layer.json"))
        for kind in ("backgrounds", "objects")
    ]


def calculate(width, height, bg, obj, constants, rules, stats):
    def cost(name):
        return instruction_cost(stats[name])

    def live(name):
        return name in BUILTINS or rules[name]["live"]

    pixels = width * height
    side = math.ceil(constants["OBJECT_FRACTION"] * min(width, height))
    scale = constants["LIVE_SCALE"]
    # 32% scrim and 18% for the combined track row, transport and idle
    # panel glyph/label boxes. These quantize upward by physical scanline.
    ui = area(width, height * .32) * cost("passes/scrim")
    ui += area(width, height * .18) * cost("passes/ui-texture")
    background_update = object_update = 0
    if bg == "backgrounds/starfield":
        s = min(width, height)
        star_px = math.ceil(22 * max(.6, s / 1050)) + 1
        trail_len = .22 * min(width, 1.6 * s)
        trail_w = 2.5 * (s / 1050) + .5
        bg_composite = 1500 * star_px**2 * cost(bg)
        bg_composite += 3 * area(trail_len + trail_w * 4 + 2, trail_w * 8 + 2) * cost("passes/star-streak")
    elif live(bg):
        background_update = math.floor(width * scale) * math.floor(height * scale) * cost(bg)
        bg_composite = pixels * cost("passes/upscale")
    elif bg in FLOW_BACKGROUNDS:
        background_update = math.floor(width * scale) * math.floor(height * scale) * cost("passes/atmosphere-flow")
        bg_composite = pixels * cost("passes/flow-composite")
    else:
        bg_composite = pixels * cost("passes/background-plate")

    if bg in {"backgrounds/winter-snow", "backgrounds/christmas-snow-night", "backgrounds/fireworks-night"}:
        bg_composite += constants["WEATHER_POINTS"] * (constants["WEATHER_MAX_DIAMETER"] + 1)**2 * cost("passes/weather-particles")

    obj_composite = 0
    if obj is not None:
        # Cover raster alignment and the maximum audio kick expansion.
        plate_side = math.ceil(side * (1 + constants["OBJECT_PULSE"])) + 1
        obj_composite = plate_side**2 * cost("passes/visualizer-plate")
        if obj == "objects/clock-countdown":
            obj_composite += sum(area(plate_side * pair + 2, plate_side * pair + 2)
                                 for pair in (.231, .311, .365)) * cost("passes/clock-hand")
        if live(obj):
            object_update = math.floor(side * scale)**2 * cost(obj)
    recurring = bg_composite + obj_composite + ui
    background_frame = recurring + background_update
    object_frame = recurring + object_update
    bake = constants["BAKE_ALLOWANCE"]
    bg_bake = constants["BACKGROUND_BAKE_ALLOWANCE"] if not background_update else 0
    return {
        "background_update": background_update,
        "object_update": object_update,
        "composites": bg_composite + obj_composite,
        "ui_reserve": ui,
        "average": recurring + (background_update + object_update) / 2,
        "steady_peak": max(background_frame, object_frame),
        "change_peak": max(background_frame + bg_bake, object_frame + bake),
    }


def menu_budget(width, height, constants, rules, stats, pairs):
    screen = width * height
    shape = instruction_cost(stats["passes/ui-shape"])
    texture = instruction_cost(stats["passes/ui-texture"])
    blit = instruction_cost(stats["passes/upscale"])
    # Grid cards cannot overlap. Include the two card fills and one picture
    # throughout the viewport, with a separate reserve for text, badges,
    # the Listen accent and pointer.
    grid_cards = area(width * .858 + 1, height * (1 - .135 - .08) + 2)
    grid = screen * blit + grid_cards * (2 * shape + texture)
    grid += area(width, height * .15) * max(shape, texture)
    fallback = constants["CARD_FALLBACK_W"] * constants["CARD_FALLBACK_H"] * sum(
        max(rule["bake"] for name, rule in rules.items() if name.startswith(kind))
        for kind in ("backgrounds/", "objects/")
    )
    view_width, view_height = int(width * .68), int(height * .68)
    panel = area(view_width + 2 * math.floor(height * .018), view_height + height * (.095 + .15))
    view = area(view_width, view_height)
    # Labels, arrows, buttons and pointer collectively occupy at most
    # these equivalents including their extra fills.
    controls = area(width, height * .12) * max(shape, texture)
    preview_peak = max(calculate(view_width * 2 // 3, view_height * 2 // 3, bg, obj, constants, rules, stats)
                       ["change_peak"] for bg, obj in pairs)
    return {
        "grid": grid + fallback,
        "modal capture": grid + screen * blit,
        "modal backing": (screen + 2 * panel + view) * shape + screen * blit + controls,
        "live preview": screen * blit + view * texture + controls + preview_peak,
    }


def write_csv(path, rows):
    if not path:
        return
    with path.open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", type=Path, help="refresh measured stats from a labelled V3D shader-db log")
    parser.add_argument("--stats", type=Path, default=ORB / "tests/gpu-shader-db.json")
    parser.add_argument("--presets", type=Path, help="write per-preset frame budgets")
    parser.add_argument("--pairs", type=Path, help="write the whole menu cross-product")
    args = parser.parse_args()

    constants, rules = load_rules()
    backgrounds, objects = stock_layers()
    stock = set(backgrounds + objects)
    expected = stock | PASSES
    if set(rules) != stock - BUILTINS:
        raise SystemExit("The runtime budget header must list each stock non-builtin layer exactly once.")
    if constants["BACKGROUND_PHASE"] == constants["OBJECT_PHASE"]:
        raise SystemExit("Live background and object work must occupy different frame phases.")
    if not 0 < constants["BACKGROUND_LOW_SCALE"] <= constants["LIVE_SCALE"] <= 1:
        raise SystemExit("Adaptive rendering may only reduce the budgeted background dimensions.")
    fingerprint = sources_digest()
    if args.capture:
        stats = read_shader_db(args.capture)
    else:
        capture = json.loads(args.stats.read_text())
        if capture["source_sha256"] != fingerprint:
            raise SystemExit("Renderer sources changed. Refresh the V3D shader-db capture.")
        stats = capture["shaders"]
    if set(stats) != expected:
        raise SystemExit(f"Shader-db coverage mismatch. Missing {sorted(expected - set(stats))}, "
                         f"unexpected {sorted(set(stats) - expected)}.")
    for name, rule in rules.items():
        if bake_cost(stats[name]) > rule["bake"]:
            raise SystemExit(f"{name} underestimated its plate bake cost")
    for name in sorted(PASSES | BUILTINS | {name for name, rule in rules.items() if rule["live"]}):
        shader = stats[name]
        if shader["threads"] != 4 or shader["spills"] or shader["fills"] or shader["temps"] > 39 or shader["loops"]:
            raise SystemExit(f"Recurring shader {name} violates the four-thread, zero-spill gate: {shader}")
    for name in ("passes/visualizer-plate", "passes/background-plate"):
        if stats[name]["instructions"] > 150:
            raise SystemExit(f"{name} exceeds the 150-instruction composite limit")

    pairs = []
    presets = []
    docs = [json.loads(p.read_text()) for p in sorted(THEMES.glob("presets/*.json"))]
    for width, height in RESOLUTIONS:
        plan = {
            (bg, obj): calculate(width, height, bg, obj, constants, rules, stats)
            for bg, obj in itertools.product(backgrounds, [None, *objects])
        }
        for (bg, obj), budget in plan.items():
            pairs.append({"width": width, "height": height, "background": bg.split("/")[1],
                          "object": obj.split("/")[1] if obj else "none", **budget})
        for preset in docs:
            bg, obj = preset.get("background"), preset.get("object")
            matches = [(pair, budget) for pair, budget in plan.items()
                       if (not bg or pair[0] == "backgrounds/" + bg)
                       and (not obj or (pair[1] is None if obj == "none" else pair[1] == "objects/" + obj))]
            worst = max(matches, key=lambda result: result[1]["change_peak"])
            presets.append({"width": width, "height": height, "preset": preset["id"], "pair_count": len(matches),
                            "worst_background": worst[0][0].split("/")[1],
                            "worst_object": worst[0][1].split("/")[1] if worst[0][1] else "none",
                            "worst_average": max(item[1]["average"] for item in matches), **worst[1]})
        average = max(plan.values(), key=lambda row: row["average"])["average"]
        worst_pair, peak = max(plan.items(), key=lambda row: row[1]["change_peak"])
        print(f"{width}x{height}: {len(plan)} pairs, {len(docs)} presets, "
              f"average ≤ {average / 1e6:.1f}M, steady peak ≤ {max(b['steady_peak'] for b in plan.values()) / 1e6:.1f}M, "
              f"change peak ≤ {peak['change_peak'] / 1e6:.1f}M ({', '.join(item or 'none' for item in worst_pair)})")
        menu = menu_budget(width, height, constants, rules, stats, plan)
        print("  Menu: " + ", ".join(f"{part} ≤ {work / 1e6:.1f}M" for part, work in menu.items()))
        if max(menu.values()) > constants["FRAME_LIMIT"]:
            raise SystemExit(f"{width}x{height} menu exceeds the frame budget")


    write_csv(args.pairs, pairs)
    write_csv(args.presets, presets)
    bad = [row for row in pairs if row["change_peak"] > constants["FRAME_LIMIT"]]
    if bad:
        worst = max(bad, key=lambda row: row["change_peak"])
        raise SystemExit(f"{len(bad)} pairs exceed {constants['FRAME_LIMIT'] / 1e6:g}M. Worst: {worst}")
    if args.capture:
        args.stats.write_text(json.dumps({"source_sha256": fingerprint, "shaders": stats}, indent=2) + "\n")


if __name__ == "__main__":
    main()
