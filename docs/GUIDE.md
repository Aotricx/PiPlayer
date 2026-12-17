# PiPlayer guide

[← Overview and setup](../README.md) · [Gallery](GALLERY.md) · [Looks](#looks-menu-and-controls) · [Browser](#browser-mode) · [Sources](#spotify-upnp-and-one-source-at-a-time) · [Configuration](#configuration) · [Commands](#managing-it)

Run the `./piplayer` commands from the repository on your Mac or Linux computer.
They use the SSH key and hostname from `config.env` to reach `player@piplayer.local` by default.
If your network doesn't resolve `.local` names, use the address on the idle screen,
for example `PIPLAYER_HOST=192.168.1.42 ./piplayer status`.

## Looks, menu and controls

Choose the **Visualizer** and **Background** independently. Pick **None** to show just the
background, or choose a **Preset** to apply a pairing. **Auto holidays** starts enabled and applies
the day's holiday preset when one is scheduled. Your own choices return outside those dates.

On the main orb screen, press any key or click to open the menu. **YouTube Music** is first and
already selected in **Listen**. Choose a site to open it in Chromium, or use the **Presets**,
**Visualizer** and **Background** rows to change the look. The same menu opens over Chromium with
**F9**, the keyboard **Menu** key, or the floating **Menu** button.

The orb's look cards show still images. Select a card to open its live preview. Use **← / →** or
the scroll wheel to browse the section, then choose **Apply** to save the look or **Back** to keep
your current look.

Quiet music keeps the orb mostly calm. The orb listens for kick onsets and gives strong beats a
short pulse, while the continuous audio bands drive gentler movement. Text, cards and detailed look
artwork render at the display's native resolution. Fully live effects use a bilinearly upscaled
half-resolution target. The V3D shader budget is checked for every stock pairing at 1680×1050 and
1920×1080 (`make -C orb test`).

While playing or paused, move the mouse to show **‹** and **›** for supported sources. **›** skips
to the next track. **‹** restarts the track when it is more than two seconds in and goes to the
previous track within the first two seconds. The arrows fade after three seconds without movement.

| Command | What it does |
|---|---|
| `./piplayer look` | Show the saved look, active layers and today's Auto preset. |
| `./piplayer looks` | List installed background, visualizer and preset IDs. |
| `./piplayer look bg=starfield obj=none auto=off` | Change any of the named settings. Use `auto=on` to re-enable holiday switching. |
| `./piplayer look preset=classic` | Save the preset's layers. Add `auto=off` to keep them through holidays. |
| `./piplayer prev` / `./piplayer next` | Control the active source with the same behavior as the arrows. |
| `./piplayer deploy-themes` / `./piplayer deploy-control` / `./piplayer deploy-orb` | Update the theme library, the controls or the orb on a running Pi without reflashing. |

The shader, theme metadata and selection state are specified in [`themes/THEMES.md`](../themes/THEMES.md).
`python3 themes/tools/validate.py` checks the theme tree and regenerates the catalog for
`themes/tools/gallery.html`.

## Browser mode

Choose a **Listen** shortcut to open Chromium on the Pi. The default site for
`./piplayer browser` is **music.youtube.com**. The browser keeps sign-ins on the Pi across reboots.
See [browser controls and tab routing](../browser/README.md) for details.

| Do this | What happens |
|---|---|
| Choose a site from **Listen** in the orb menu | Opens the site in Chromium. If Chromium is already open, PiPlayer reuses a tab. |
| Click the **Menu** pill or pinned toolbar icon, or press **F9** or the keyboard **Menu** key | Opens the native menu over the website while music keeps playing. |
| Press **Esc**, click **Back to website**, or click outside the menu | Closes the menu and returns to the website. |
| Leave the Pi alone for 5 minutes in the browser | The orb appears as a screensaver. Ordinary input returns to the website. F9 or the Menu key opens the menu. |
| Choose **Show orb** in the menu | Shows the orb full screen over the website. The music keeps playing. Moving the mouse leaves it open. Click for the menu or press Esc to return to the website. |
| Choose **Exit browser**, press **Ctrl+F9** or **Ctrl+Alt+Backspace**, or close Chromium | Close Chromium (the music stops) and go back to the plain orb. |

Browser mode is a second display session. The Pi still boots into the plain orb, and if the browser
crashes or hangs it falls back to the orb by itself. Casting, AirPlay and Bluetooth keep working in
browser mode, and the orb overlay shows what is playing. The browser tab is yours to control, so it
isn't covered by [one source at a time](#spotify-upnp-and-one-source-at-a-time). Pause a cast before
playing something in the browser. `./piplayer browser` and `./piplayer orb` switch modes over SSH,
and `./piplayer browser-diag` captures Chromium GPU status and Pi resource use.

You can set these options in `/etc/piplayer/piplayer.env` on the Pi.

| Key | Default | Meaning |
|---|---|---|
| `PIPLAYER_BROWSER_URL` | `https://music.youtube.com` | Start page |
| `PIPLAYER_BROWSER_IDLE_MIN` | `5` | Minutes of no input before the orb screensaver. `0` disables it |
| `PIPLAYER_BROWSER_MODE` | `window` | `window`, `fullscreen`, or `kiosk` (no address bar) |
| `PIPLAYER_BROWSER_FLAGS` | — | Extra Chromium flags, e.g. `--disable-gpu` |

No ad blocker is installed, so the free YouTube Music tier plays ads as it does anywhere.

## Spotify, UPnP and one source at a time

Spotify Connect ([go-librespot](https://github.com/devgianlu/go-librespot)) and the UPnP/DLNA
renderer ([gmrender-resurrect](https://github.com/hzeller/gmrender-resurrect)) are both found by
multicast (mDNS and SSDP). Each is listed on the idle screen only while it is actually running.

PipeWire would happily mix every source, so when one starts, PiPlayer pauses a playing Spotify,
UPnP or YouTube cast session (tap Play on the phone to resume a paused cast). AirPlay, Bluetooth
and the browser can't be paused this way and mix with whatever else is playing. You can adjust playback in
`/etc/piplayer/piplayer.env`.

| Key | Default | Meaning |
|---|---|---|
| `PIPLAYER_EXCLUSIVE` | `1` | `0` lets sources mix |
| `PIPLAYER_SPOTIFY_BITRATE` | `320` | `96`, `160` or `320` kbps |
| `PIPLAYER_SPOTIFY_INITIAL_VOLUME` | `70` | `0`–`100` |
| `PIPLAYER_UPNP_IFACE` | *(automatic)* | Pin the UPnP renderer to one network interface |

## Configuration

Copy [`config.example.env`](../config.example.env) to `config.env` before building. Keep it private.

| Key | Default | Meaning |
|---|---|---|
| `WIFI_SSID` / `WIFI_PSK` | — | Wi-Fi network. Leave empty for Ethernet only. |
| `WIFI_COUNTRY` | `US` | Two-letter regulatory domain |
| `TIMEZONE` | `Etc/UTC` | e.g. `Europe/Berlin` |
| `HOSTNAME` | `piplayer` | Reachable as `<hostname>.local` |
| `DEVICE_NAME` | `PiPlayer` | Name shown in Cast, Spotify, AirPlay, UPnP and Bluetooth menus |
| `SSH_PUBKEY` | `~/.ssh/id_ed25519.pub`, then `~/.ssh/id_rsa.pub` | Key-only SSH login for user `player` |
| `PLAYER_PASSWORD` | *(empty = locked)* | Optional local password |
| `EXTRA_CA_FILE` | — | Extra CA bundle trusted **only during the build**, for networks that inspect HTTPS |
| `COMPONENTS` | *(everything)* | `audio cast orb themes control browser connect`. `audio` and `orb` are required. Leave out `cast` (YouTube), `themes` (looks), `control` (skip arrows), `browser` (browser mode) or `connect` (Spotify + UPnP) for a smaller image. |

To rename the device after flashing, edit `/etc/piplayer/piplayer.env` on the Pi and reboot.

## Managing it

```sh
./piplayer status    # services + what's playing
./piplayer logs      # live logs
./piplayer restart   # restart the orb and the receivers (leaves a browser session alone)
./piplayer update    # update yt-dlp now (if YouTube playback suddenly breaks)
./piplayer code      # show the TV codes
./piplayer look      # show the saved look (looks lists ids, look bg=... obj=... preset=... changes it)
./piplayer prev      # previous track on the active source (next skips forward)
./piplayer browser   # switch the screen to browser mode
./piplayer browser-diag     # capture Chromium GPU status and Pi resource use
./piplayer orb       # switch back to the plain orb
./piplayer deploy-browser   # install/update browser mode + the orb on a running Pi, no reflash
./piplayer deploy-orb       # same for the orb and the themes (deploy-themes, deploy-control)
./piplayer ssh       # shell on the Pi
```
