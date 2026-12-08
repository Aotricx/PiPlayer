# Browser mode

Open a **Listen** shortcut from the native orb menu to start Chromium on the Pi. Press **F9** or
the keyboard **Menu** key, click the floating **Menu** pill on a website, or click the pinned toolbar
icon to open the native menu over the website. The browser keeps playing audio underneath.

- **Esc**, **Back to website**, or a click outside the menu returns to the browser. In a live preview,
  the preview's **Back** button and Esc return to the grid.
- **Listen** focuses a matching tab or navigates the active tab. Root shortcuts keep a playing
  subpage on the same origin. Presets, Visualizer and Background use the same native preview and
  **Apply** flow as the direct orb.
- **Show orb** shows the orb over the site while it keeps playing. Pointer movement and ordinary keys
  leave it up; a click opens the menu, and right-click, the mouse Back button or Esc returns to the
  site. Everything in browser mode works with a mouse alone (the Menu pill opens the menu).
- **Exit browser** closes Chromium and returns to the full-screen orb. Ctrl+F9, Ctrl+Alt+Backspace or closing the Chromium
  window also leaves browser mode.
- After five idle minutes, PiPlayer shows the screensaver. Any ordinary key, click, scroll or real
  pointer movement returns to the site. F9 or the keyboard Menu key opens the menu from there.
- The pill appears in the top document of HTTP and HTTPS sites and hides during page fullscreen.
  The compositor hotkeys also work when the pill is unavailable.

## Session and URL routing

`piplayer-mode browser [url]` accepts HTTPS URLs up to 2048 bytes. A cold start consumes the URL
from `/run/user/1000/piplayer/browser-url`, then uses `PIPLAYER_BROWSER_URL` or YouTube Music on
subsequent starts. In a running session, the service worker receives queued URLs through a private
native messaging pipe and handles them with Chromium's tab API. The orb hides after Chromium
accepts the navigation. Changing looks writes the same `look.json` in both display modes.

The fixed-ID MV3 extension only provides the Menu button and native messaging. The host exposes
`show` and `open`, verifies the extension's origin, and exchanges bounded JSON frames. The worker
uses the extension's tab access only for Listen routing. The top-frame button injects once per
document, with one click handler and one fullscreen-change handler.

The KMSDRM orb and browser units conflict. labwc owns DRM while Chromium is running and launches
a fullscreen Wayland orb process only for the menu or screensaver. Closing either overlay ends its
rendering. Chromium exit, repeated crashes or an unresponsive compositor return to the direct orb.
The stop helper closes Chromium before systemd tears down the session so the profile can flush.

## Graphics and performance

- Chromium uses native Wayland. The Raspberry Pi OS Trixie package tested locally
  (`1:156.0.8078.129-1~deb13u1+rpt1`) enables GPU rasterization in
  `/etc/chromium.d/default-flags` and adds `--use-angle=gles` in `/usr/bin/chromium`.
  PiPlayer leaves GPU blocklisting, backend selection and accelerated video decode to the package
  and driver. The Pi's actual compositor and Chromium GL renderer need runtime verification.
- The default is a maximized window with Chromium's tab strip and toolbar. labwc does not add a
  titlebar. The default output scale and mode come from the compositor and display. `fullscreen`
  and `kiosk` are opt-in. There are no PiPlayer effects, extra desktops, renderer overrides or
  forced display timings. wlroots manages frame synchronization and damage.
- The browser media bridge reacts to MPRIS D-Bus changes. swayidle listens for Wayland idle events.
  The supervised compositor probe runs every ten seconds. The browser cache is capped at 100 MiB
  in the user's runtime tmpfs. Chromium's wrapper can put its separate shared-memory backing in
  `TMPDIR` or `/tmp` when `/dev/shm` is small. Its effect on the Pi is unmeasured.
- PiPlayer uses Chromium's default memory heuristics. The orb boot unit changes a `powersave`
  CPU governor to `schedutil`, `ondemand` or `performance`, in that order when available.

Set `PIPLAYER_BROWSER_URL`, `PIPLAYER_BROWSER_IDLE_MIN` (default 5, 0 disables), and
`PIPLAYER_BROWSER_MODE` (`window`, `fullscreen` or `kiosk`) in `/etc/piplayer/piplayer.env`.
`PIPLAYER_BROWSER_FLAGS` appends Chromium flags and `PIPLAYER_BROWSER_ENV` passes space-separated
environment assignments to the session. For an A/B test, the Chromium flags can set
`--use-gl=angle --use-angle=gles` or `--disable-gpu`.

## Diagnostic

While browser mode is active, run `./piplayer browser-diag` from the Mac, or run
`/opt/piplayer/browser/bin/piplayer-browser-diag` as `player` on the Pi. It reports services,
CPU, memory, governor and frequencies, thermals and throttle flags, Wayland output geometry and
available DRM engine counters. It uses a temporary Chromium profile and private DevTools pipe for
GPU feature status, the GL renderer and errors. For the exact live Chromium session, compare
`chrome://gpu` and `chrome://version` in the maximized window while reproducing the lag.

## Tests

- Unit tests run with `python3 -m unittest discover -s browser/tests`. The MPRIS integration
  uses `dbus-run-session` and Debian's `python3-dbus` and `python3-gi`. Uinput tests are opt-in
  with `PIPLAYER_TEST_UINPUT=1` on a suitable Linux host.
- `browser/tests/e2e/ci.sh` runs the real systemd units in an isolated arm64 Trixie container.
  It covers display handover, both Menu buttons, hotkeys, the idle screensaver, crash recovery,
  audio, cookies, and Listen tab reuse. `ONLY="D E"` selects scenarios. `RIG_ONLY=1` preserves the
  test container. The container uses software rendering and virtual input. Physical input,
  V3D rendering and Pi display timing must be checked on hardware.
