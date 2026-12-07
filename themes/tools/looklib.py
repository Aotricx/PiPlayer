"""Shared theme loading, Auto scheduling and look state for PiPlayer."""

import calendar
from datetime import date as Date
from functools import lru_cache
import json
import logging
import math
import os
from pathlib import Path
import re
import tempfile
import time

__all__ = ["load_all", "resolve_auto", "read_look", "write_look"]

LOG = logging.getLogger(__name__)
ID = re.compile(r"[a-z0-9-]+")
DEFAULT_LOOK = {"background": "starfield", "object": "nebula-orb", "auto": True}
WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
DATE_EXPR = re.compile(
    r"(easter|advent1|lunarny|[0-9]{2}-[0-9]{2}|nth:(?:[1-5]|-1):"
    r"(?:mon|tue|wed|thu|fri|sat|sun):[0-9]{2})([+-][0-9]+)?"
)
# First day of the first lunar month in the Hong Kong Observatory conversion tables.
# https://www.weather.gov.hk/en/gts/time/conversion.htm
LUNAR_NY = {
    2024: (2, 10), 2025: (1, 29), 2026: (2, 17), 2027: (2, 6),
    2028: (1, 26), 2029: (2, 13), 2030: (2, 3), 2031: (1, 23),
    2032: (2, 11), 2033: (1, 31), 2034: (2, 19), 2035: (2, 8),
    2036: (1, 28), 2037: (2, 15), 2038: (2, 4), 2039: (1, 24),
    2040: (2, 12), 2041: (2, 1), 2042: (1, 22), 2043: (2, 10),
    2044: (1, 30), 2045: (2, 17),
}


def _load_json(path, expected_type):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(value, expected_type):
            raise ValueError(f"expected {expected_type.__name__}")
        return value
    except (OSError, ValueError) as exc:
        LOG.warning("%s: %s", path, exc)
        return None


def load_all(themes_dir):
    """Load metadata by id and include shader source whenever available."""
    root = Path(themes_dir)
    result = {"backgrounds": {}, "objects": {}, "presets": {}, "sites": []}
    for group, kind in (("backgrounds", "background"), ("objects", "object")):
        for path in sorted((root / group).glob("*/layer.json")):
            layer_id = path.parent.name
            meta = _load_json(path, dict)
            if not meta or not ID.fullmatch(layer_id) or meta.get("id") != layer_id or meta.get("kind") != kind:
                LOG.warning("%s: expected kind %s and id %s", path, kind, layer_id)
                continue
            shader = (root / "tools" / "builtin" / f"{layer_id}.frag"
                      if meta.get("builtin") is True else path.with_name("layer.frag"))
            try:
                meta["frag"] = shader.read_text(encoding="utf-8")
            except (OSError, UnicodeError) as exc:
                LOG.warning("%s: %s", shader, exc)
            result[group][layer_id] = meta
    for path in sorted((root / "presets").glob("*.json")):
        meta = _load_json(path, dict)
        if not meta or not ID.fullmatch(path.stem) or meta.get("id") != path.stem:
            LOG.warning("%s: expected id %s", path, path.stem)
            continue
        result["presets"][path.stem] = meta
    result["sites"] = _load_json(root / "sites.json", list) or []
    return result


@lru_cache(maxsize=256)
def parse_date_expr(expr):
    """Validate a date expression and return its base and signed day offset."""
    match = DATE_EXPR.fullmatch(expr) if isinstance(expr, str) else None
    if match is None:
        raise ValueError(f"invalid date expression {expr!r}")
    base, offset = match.groups()
    if base[0].isdigit():
        Date.fromisoformat(f"2000-{base}")  # Permit Feb 29 in leap years.
    elif base.startswith("nth:") and not 1 <= int(base[-2:]) <= 12:
        raise ValueError(f"invalid month in {expr!r}")
    return base, int(offset or 0)


@lru_cache(maxsize=2048)
def _base_ordinal(year, base):
    """Resolve the base date. A fifth weekday or leap day may be absent."""
    if not 1 <= year <= Date.max.year:
        return None
    if base == "easter":
        # Gregorian computus (Meeus/Jones/Butcher).
        a, (b, c) = year % 19, divmod(year, 100)
        d, e = divmod(b, 4)
        f = (b + 8) // 25
        g = (b - f + 1) // 3
        h = (19 * a + b - d - g + 15) % 30
        i, k = divmod(c, 4)
        l = (32 + 2 * e + 2 * i - h - k) % 7
        m = (a + 11 * h + 22 * l) // 451
        month, day = divmod(h + l - 7 * m + 114, 31)
        return Date(year, month, day + 1).toordinal()
    if base == "advent1":
        christmas = Date(year, 12, 25)
        return christmas.toordinal() - (christmas.isoweekday() % 7 or 7) - 21
    if base == "lunarny":
        return Date(year, *LUNAR_NY[year]).toordinal() if year in LUNAR_NY else None
    if base.startswith("nth:"):
        _, count, weekday, month = base.split(":")
        count, month = int(count), int(month)
        weekday = WEEKDAYS.index(weekday)
        first, days = calendar.monthrange(year, month)
        if count == -1:
            day = days - (first + days - 1 - weekday) % 7
        else:
            day = 1 + (weekday - first) % 7 + (count - 1) * 7
        return Date(year, month, day).toordinal() if day <= days else None
    try:
        return Date.fromisoformat(f"{year:04}-{base}").toordinal()
    except ValueError:
        return None


def _matching_lengths(today, start, end):
    start_base, start_offset = parse_date_expr(start)
    end_base, end_offset = parse_date_expr(end)
    max_day = Date.max.toordinal()

    # A qualifying start has its base on/before today minus its offset. A
    # qualifying end has its base on/after today minus its offset, in the
    # same or following anchor year. This also handles offsets across years.
    latest_start = min(max_day, today - start_offset)
    earliest_end = max(1, today - end_offset)
    if latest_start < 1 or earliest_end > max_day:
        return
    first_year = max(1, Date.fromordinal(earliest_end).year - 1)
    last_year = Date.fromordinal(latest_start).year
    for year in range(first_year, last_year + 1):
        first = _base_ordinal(year, start_base)
        last = _base_ordinal(year, end_base)
        if first is None or last is None:
            continue
        first += start_offset
        last += end_offset
        if last < first:
            last = _base_ordinal(year + 1, end_base)
            if last is None:
                continue
            last += end_offset
        if first <= today <= last:
            yield last - first + 1


def auto_matches(date, presets):
    """Return (inclusive length, negative priority, id) in winner order."""
    today = date.toordinal()
    matches = []
    for preset_id, preset in presets.items():
        ranges = preset.get("when", [])
        priority = preset.get("priority", 0)
        if not isinstance(ranges, list) or type(priority) is not int:
            continue
        lengths = []
        for dates in ranges:
            if not isinstance(dates, dict) or not all(
                isinstance(dates.get(key), str) for key in ("from", "to")
            ):
                continue
            try:
                lengths.extend(_matching_lengths(today, dates["from"], dates["to"]))
            except ValueError:
                continue
        if lengths:
            matches.append((min(lengths), -priority, preset_id))
    return sorted(matches)


def resolve_auto(date, presets):
    """Return the id of today's highest-ranked holiday preset, if any."""
    matches = auto_matches(date, presets)
    return matches[0][2] if matches else None


def read_look(path):
    """Read the user's base look. An invalid file falls back to Classic Auto."""
    try:
        look = json.loads(Path(path).read_text(encoding="utf-8"))
        if not isinstance(look, dict):
            return DEFAULT_LOOK.copy()
        look = {**DEFAULT_LOOK, **look}
        for key in ("background", "object"):
            value = look[key]
            if not isinstance(value, str) or not ID.fullmatch(value):
                return DEFAULT_LOOK.copy()
        if look["background"] == "none" or type(look["auto"]) is not bool:
            return DEFAULT_LOOK.copy()
        if "updated" in look:
            updated = look["updated"]
            if type(updated) not in (int, float) or (isinstance(updated, float) and not math.isfinite(updated)):
                return DEFAULT_LOOK.copy()
        return look
    except (OSError, ValueError):
        return DEFAULT_LOOK.copy()


def write_look(path, look):
    """Publish a complete JSON document with a same-directory atomic replace."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=path.parent, prefix=f".{path.name}.", delete=False
        ) as stream:
            tmp = Path(stream.name)
            json.dump({**look, "updated": time.time()}, stream, allow_nan=False)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp, path)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
