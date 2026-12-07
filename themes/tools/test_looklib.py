from datetime import date
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from looklib import load_all, read_look, resolve_auto, write_look


def preset(first, last=None, priority=0):
    return {"when": [{"from": first, "to": last or first}], "priority": priority}


class HolidayTests(unittest.TestCase):
    def test_date_vectors(self):
        vectors = {
            "easter": ["2026-04-05", "2027-03-28", "2028-04-16"],
            "advent1": ["2026-11-29", "2027-11-28", "2028-12-03"],
            "nth:4:thu:11": ["2026-11-26"],
            "nth:-1:mon:05": ["2026-05-25"],
            "lunarny": ["2026-02-17", "2027-02-06"],
            "easter-46": ["2026-02-18"],
            "easter+49": ["2026-05-24"],
        }
        for expression, dates in vectors.items():
            for expected in dates:
                with self.subTest(expression=expression, expected=expected):
                    self.assertEqual(resolve_auto(date.fromisoformat(expected),
                                                  {"holiday": preset(expression)}), "holiday")

    def test_wrap_and_inclusive_boundaries(self):
        presets = {"holiday": preset("12-27", "01-05")}
        for day in ("2026-12-27", "2027-01-01", "2027-01-05"):
            self.assertEqual(resolve_auto(date.fromisoformat(day), presets), "holiday")
        self.assertIsNone(resolve_auto(date(2027, 1, 6), presets))

    def test_precedence(self):
        presets = {
            "long": preset("12-27", "01-05", 20),
            "low": preset("01-05", priority=-1),
            "zebra": preset("01-05", priority=2),
            "apple": preset("01-05", priority=2),
        }
        self.assertEqual(resolve_auto(date(2027, 1, 5), presets), "apple")
        self.assertEqual(resolve_auto(date(2027, 1, 4), presets), "long")

    def test_absent_dates_and_offsets(self):
        self.assertIsNone(resolve_auto(date(2026, 2, 28), {"x": preset("02-29")}))
        self.assertIsNone(resolve_auto(date(2026, 2, 28), {"x": preset("nth:5:sat:02")}))
        self.assertIsNone(resolve_auto(date(2046, 2, 17), {"x": preset("lunarny")}))
        self.assertEqual(resolve_auto(date(2028, 2, 29), {"x": preset("02-29")}), "x")
        self.assertEqual(resolve_auto(date(2027, 1, 2), {"x": preset("12-31+2")}), "x")
        self.assertEqual(resolve_auto(date(2026, 4, 5), {"x": preset("not-a-date"),
                                                         "y": preset("easter")}), "y")


class StorageTests(unittest.TestCase):
    def test_default_and_atomic_round_trip(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "config" / "look.json"
            default = {"background": "starfield", "object": "nebula-orb", "auto": True}
            self.assertEqual(read_look(path), default)
            write_look(path, {**default, "object": "none", "auto": False})
            self.assertEqual(read_look(path)["object"], "none")
            self.assertFalse(read_look(path)["auto"])
            self.assertIsInstance(read_look(path)["updated"], float)
            self.assertEqual(list(path.parent.iterdir()), [path])
            original = path.read_bytes()
            with self.assertRaises(ValueError):
                write_look(path, {"unexpected": float("nan")})
            self.assertEqual(path.read_bytes(), original)
            self.assertEqual(list(path.parent.iterdir()), [path])
            path.write_text('{"auto":"on"}')
            self.assertEqual(read_look(path), default)

    def test_load_all(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            layer = root / "objects" / "fixture"
            layer.mkdir(parents=True)
            (layer / "layer.json").write_text(json.dumps({"id": "fixture", "kind": "object"}))
            (layer / "layer.frag").write_text("void main() {}")
            (root / "sites.json").write_text('[{"id":"test"}]')
            catalog = load_all(root)
            self.assertEqual(catalog["objects"]["fixture"]["frag"], "void main() {}")
            self.assertEqual(catalog["sites"], [{"id": "test"}])
            self.assertEqual(catalog["backgrounds"], {})
            self.assertEqual(catalog["presets"], {})


if __name__ == "__main__":
    unittest.main()
