import http.server
import json
import os
from pathlib import Path
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import unittest

CLI = Path(__file__).resolve().parents[1] / "bin/piplayer-control"


class UnixServer(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True


class CastHandler(socketserver.StreamRequestHandler):
    def handle(self):
        request = json.loads(self.rfile.readline())
        self.server.requests.append(request)
        reply = {"ok": True}
        if request["command"] == "status":
            time.sleep(self.server.delay)
            reply.update(position=self.server.position, duration=123, track=4,
                         can_prev=True, can_next=False)
        try:
            self.wfile.write(json.dumps(reply).encode() + b"\n")
        except BrokenPipeError:
            pass


class SpotifyHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.server.requests.append(self.path)
        body = json.dumps({"track": {"position": self.server.position, "duration": 123000}}).encode()
        self.send_response(200)
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.requests.append((self.path, body))
        self.send_response(self.server.reply)
        self.end_headers()


def variant(value, kind="s"):
    return {"type": kind, "data": value}


class TransportTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(self.enterContext(tempfile.TemporaryDirectory(dir="/tmp")))
        self.runtime = self.directory / "runtime"
        self.runtime.mkdir()
        self.env = {**os.environ, "PIPLAYER_NP_DIR": str(self.directory),
                    "XDG_RUNTIME_DIR": str(self.runtime), "DBUS_SESSION_BUS_ADDRESS": ""}

    def nowplaying(self, source, state="playing", updated=1, **metadata):
        path = self.directory / f"nowplaying-{source}.json"
        path.write_text(json.dumps(dict(source=source, state=state, updated=updated, **metadata)))
        return path

    def run_cli(self, action, expected=0):
        result = subprocess.run([sys.executable, str(CLI), action], env=self.env,
                                capture_output=True, text=True, timeout=2)
        self.assertEqual(result.returncode, expected, result.stderr)
        if action == "status":
            return json.loads(result.stdout)

    def start_server(self, server):
        server.requests = []
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server

    def fake_bus(self, replies):
        cmd = self.directory / "busctl"
        cmd.write_text(
            f"#!{sys.executable}\n"
            "import json, os, sys, time\n"
            "args = sys.argv[1:]\n"
            "with open(os.environ['BUS_LOG'], 'a') as log:\n"
            "    print(json.dumps([args, os.environ.get('DBUS_SESSION_BUS_ADDRESS')]), file=log)\n"
            "replies = json.loads(os.environ['BUS_REPLIES'])\n"
            "response = replies.get(' '.join(args[5:]), replies.get(args[8] if len(args) > 8 else ''))\n"
            "if response == 'timeout':\n"
            "    time.sleep(5)\n"
            "elif response == 'failure':\n"
            "    sys.exit(1)\n"
            "print(json.dumps({'data': response}))\n"
        )
        cmd.chmod(0o755)
        self.bus_log = self.directory / "bus.log"
        self.env.update(PATH=f"{self.directory}:{self.env['PATH']}", BUS_LOG=str(self.bus_log),
                        BUS_REPLIES=json.dumps(replies))

    def bus_calls(self):
        return [json.loads(line)[0] for line in self.bus_log.read_text().splitlines()]

    def test_selects_playing_before_paused_then_newest(self):
        self.nowplaying("upnp", updated=30)
        self.nowplaying("cast", updated=50, state="paused")
        self.nowplaying("browser", updated=10)
        self.nowplaying("spotify", updated=90, state="stopped")
        self.run_cli("next", expected=3)
        self.assertEqual(self.run_cli("status", expected=3)["source"], "upnp")

    def test_falls_back_to_paused_and_mtime(self):
        path = self.nowplaying("upnp", state="paused", updated=None)
        os.utime(path, (42, 42))
        self.nowplaying("spotify", state="paused", updated=41)
        (self.directory / "nowplaying-browser.json").write_text("{")
        os.mkfifo(self.directory / "nowplaying-cast.json")
        self.assertEqual(self.run_cli("status", expected=3)["source"], "upnp")

    def test_upnp_and_idle_status(self):
        self.assertEqual(self.run_cli("status", expected=3), {
            "source": None, "position": None, "duration": None, "can_prev": False, "can_next": False,
        })
        self.nowplaying("upnp")
        self.assertEqual(self.run_cli("status", expected=3)["source"], "upnp")
        self.run_cli("toggle", expected=3)

    def test_cast_previous_threshold_and_live_second_click(self):
        self.nowplaying("cast", position=999)
        server = self.start_server(UnixServer(str(self.directory / "cast-control.sock"), CastHandler))
        server.delay = 0
        for position, cmd in [(2.1, "seek"), (0.1, "prev"), (1.9, "prev"), (2, "prev"), (None, "prev")]:
            with self.subTest(position=position):
                server.requests.clear()
                server.position = position
                self.run_cli("prev")
                expected = {"command": cmd, "track": 4}
                if cmd == "seek":
                    expected["position"] = 0
                self.assertEqual(server.requests, [{"command": "status"}, expected])
        self.run_cli("next")
        self.run_cli("toggle")
        self.assertEqual(server.requests[-2:], [{"command": "next"}, {"command": "toggle"}])
        self.assertEqual(self.run_cli("status"), {
            "source": "cast", "position": None, "duration": 123, "can_prev": True, "can_next": False,
        })

    def test_cast_timeout_falls_back_to_previous(self):
        self.nowplaying("cast")
        server = self.start_server(UnixServer(str(self.directory / "cast-control.sock"), CastHandler))
        server.delay = 1.2
        server.position = 50
        start = time.monotonic()
        self.run_cli("prev")
        self.assertLess(time.monotonic() - start, 1)
        self.assertEqual(server.requests, [{"command": "status"}, {"command": "prev"}])

    def test_spotify_endpoints_and_units(self):
        self.nowplaying("spotify")
        server = self.start_server(http.server.ThreadingHTTPServer(("127.0.0.1", 0), SpotifyHandler))
        self.env["PIPLAYER_SPOTIFY_API_PORT"] = str(server.server_port)
        server.reply = 200
        for position, expected in [(1900, ("/player/prev", {"allow_seeking": False})),
                                   (2100, ("/player/seek", {"position": 0})),
                                   (None, ("/player/prev", {"allow_seeking": False}))]:
            with self.subTest(position=position):
                server.position = position
                self.run_cli("prev")
                self.assertEqual(server.requests[-2:], ["/status", expected])
        self.run_cli("next")
        self.run_cli("toggle")
        self.assertEqual(server.requests[-2:], [("/player/next", {}), ("/player/playpause", {})])
        server.position = 2150
        self.assertEqual(self.run_cli("status"), {
            "source": "spotify", "position": 2.15, "duration": 123, "can_prev": True, "can_next": True,
        })
        server.reply = 500
        self.run_cli("next", expected=1)

    def chromium_replies(self, position):
        name = "org.mpris.MediaPlayer2.chromium.instance42"
        path = "/org/mpris/MediaPlayer2"
        props = "org.freedesktop.DBus.Properties"
        iface = "org.mpris.MediaPlayer2.Player"
        metadata = {"mpris:trackid": variant("/track/1", "o"), "mpris:length": variant(123000000, "x"),
                    "xesam:title": variant("Example")}
        data = {"Metadata": variant(metadata, "a{sv}"), "PlaybackStatus": variant("Playing"),
                "CanSeek": variant(True, "b"), "CanGoPrevious": variant(True, "b"),
                "CanGoNext": variant(True, "b"), "CanPause": variant(True, "b")}
        return {f"{name} {path} {props} GetAll s {iface}": [data],
                "ListNames": [["org.mpris.MediaPlayer2.spotify", name]],
                f"{name} {path} {iface} Position": position}

    def test_browser_transport_and_session_bus(self):
        self.nowplaying("browser", title="Example")
        for position, method in [(2100000, "SetPosition"), (1900000, "Previous"), (None, "Previous")]:
            with self.subTest(position=position):
                self.fake_bus(self.chromium_replies(position))
                self.run_cli("prev")
                args = self.bus_calls()[-1]
                self.assertEqual(args[0], "--user")
                self.assertEqual(args[8], method)
                if method == "SetPosition":
                    self.assertEqual(args[9:], ["ox", "/track/1", "0"])
        self.run_cli("next")
        self.assertEqual(self.bus_calls()[-1][8], "Next")
        self.run_cli("toggle")
        self.assertEqual(self.bus_calls()[-1][8], "PlayPause")
        self.assertEqual(json.loads(self.bus_log.read_text().splitlines()[0])[1],
                         f"unix:path={self.runtime / 'bus'}")

    def test_dbus_timeout(self):
        self.nowplaying("browser", title="Example")
        self.fake_bus({"ListNames": "timeout"})
        start = time.monotonic()
        self.run_cli("prev", expected=1)
        self.assertLess(time.monotonic() - start, 1)

    def test_bluetooth_position_and_sender_previous(self):
        self.nowplaying("bluetooth", title="Example")
        device = "/org/bluez/hci0/dev_AA"
        iface = "org.bluez.MediaPlayer1"
        def player(title, pos, state):
            return {iface: {"Status": variant(state), "Position": variant(pos, "u"),
                            "Track": variant({"Duration": variant(123000, "u"),
                                              "Title": variant(title)}, "a{sv}")}}

        objects = {device + "/player0": player("Other", 5000, "playing"),
                   device + "/player1": player("Example", 2100, "playing"),
                   "/org/bluez/hci0/dev_BB/player0": player("Example", 1900, "paused"),
                   device: {"org.bluez.Device1": {"Connected": variant(True, "b")}}}
        self.fake_bus({"GetManagedObjects": [objects]})
        self.assertEqual(self.run_cli("status")["position"], 2.1)
        for cmd, method in [("prev", "Previous"), ("next", "Next"), ("toggle", "Pause")]:
            self.run_cli(cmd)
            call = self.bus_calls()[-1]
            self.assertEqual((call[0], call[6], call[8]), ("--system", device + "/player1", method))
        self.fake_bus({"GetManagedObjects": [{}]})
        self.run_cli("prev", expected=3)

    def test_bluetooth_active_stream_with_no_player_status_yet(self):
        self.nowplaying("bluetooth", title="Bluetooth audio")
        device = "/org/bluez/hci0/dev_AA"
        objects = {device + "/player0": {"org.bluez.MediaPlayer1": {}},
                   device + "/sep1/fd0": {"org.bluez.MediaTransport1": {
                       "State": variant("active"), "Device": variant(device, "o")}}}
        self.fake_bus({"GetManagedObjects": [objects]})
        self.run_cli("prev")
        self.assertEqual(self.bus_calls()[-1][8], "Previous")

    def test_airplay_remote_availability_and_fallback(self):
        self.nowplaying("airplay")
        prop = "org.gnome.ShairportSync /org/gnome/ShairportSync org.gnome.ShairportSync.RemoteControl Available"
        self.fake_bus({prop: True})
        self.assertIsNone(self.run_cli("status")["position"])
        for cmd, method in [("prev", "Previous"), ("next", "Next"), ("toggle", "PlayPause")]:
            self.run_cli(cmd)
            self.assertEqual(self.bus_calls()[-1][8], method)
        self.fake_bus({prop: False})
        self.run_cli("next", expected=3)


if __name__ == "__main__":
    unittest.main()
