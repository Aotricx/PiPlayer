<div align="center">

<h1><img src="docs/media/banner.webp" width="100%" alt="PiPlayer — Music player and visualizer for Raspberry Pi 5. A spectrum ring pulses over a neon sunset."></h1>

**[Quick start](#quick-start) · [Preset gallery](docs/GALLERY.md) · [Controls and settings](docs/GUIDE.md) · [Architecture](ARCHITECTURE.md)**

</div>

**PiPlayer turns a Raspberry Pi 5, a screen and a speaker into a music player with live visuals.**
Cast from your phone or open a music site on the Pi. In the Classic preset, bass notes swell
the nebula and each kick sends a pulse through its core. The track title and album art fade in
when the song changes.

<p align="center">
  <a href="docs/GALLERY.md"><img src="docs/media/presets/black-hole.webp" width="32%" alt="Black Hole — a bright accretion disk in deep space"></a>
  <a href="docs/GALLERY.md"><img src="docs/media/presets/cozy-fire.webp" width="32%" alt="Cozy Fire — a record spinning above a fireplace"></a>
  <a href="docs/GALLERY.md"><img src="docs/media/presets/winter.webp" width="32%" alt="Winter — a prism over snowy pines"></a><br>
  <a href="docs/GALLERY.md"><img src="docs/media/presets/city-lights.webp" width="32%" alt="City Lights — an equalizer over the skyline"></a>
  <a href="docs/GALLERY.md"><img src="docs/media/presets/lagoon.webp" width="32%" alt="Lagoon — a lotus on turquoise water"></a>
  <a href="docs/GALLERY.md"><img src="docs/media/presets/calvary-fire.webp" width="32%" alt="Calvary Fire — a glowing cross at sunset"></a><br>
  <a href="docs/GALLERY.md"><b>Explore all 66 presets →</b></a>
</p>

Mix **45 visualizers** with **48 backgrounds**, or let the scenery fill the screen on its own.
PiPlayer boots straight into the visualizer. You can leave the keyboard unplugged and control
playback from your phone.

## Quick start

### 1. Gather the hardware

| Part | What to use |
| --- | --- |
| Raspberry Pi 5 | Any RAM size, a microSD card of at least 8 GB and a USB-C power supply. The official 27 W supply is recommended. |
| Display | Connect a TV or monitor to micro-HDMI port 0, next to USB-C power. The Pi uses the display's preferred resolution. |
| Sound | Plug in a USB speaker or DAC, or use HDMI audio. PiPlayer prefers USB when both are connected. |
| Build computer | macOS or Linux with Docker running, Git, Python 3, `curl` and `xz`. ARM64 builds natively. x86-64 uses QEMU. |

### 2. Configure the image

```sh
git clone https://github.com/Aotricx/Raspberry-Pi-Music-Visualizer.git piplayer
cd piplayer
cp config.example.env config.env
```

Edit `config.env` to set your Wi-Fi name, password, country and time zone. Leave `WIFI_SSID`
empty for Ethernet. The builder looks for `~/.ssh/id_ed25519.pub` or `~/.ssh/id_rsa.pub`.
If you don't have an SSH key, run `ssh-keygen -t ed25519`. For a different public key path,
set `SSH_PUBKEY`. See [all build options](docs/GUIDE.md#configuration).

### 3. Build, verify and flash

```sh
./piplayer build
./piplayer verify
```

The builder downloads Raspberry Pi OS Lite (64-bit Trixie) and creates `out/piplayer.img`
with your settings. Keep the image private if it includes your Wi-Fi password.

**Flashing erases the selected card.** Check the target, then run `./piplayer flash`.
You can also select **Use custom** in Raspberry Pi Imager, choose `out/piplayer.img`
and skip OS customization. Insert the card in the Pi and power it on. Allow about a minute
for the first boot while the filesystem expands.

## Play music

The idle screen shows the device name, network address and available receivers.
On the same network, start a song and choose **PiPlayer** (or your configured name).

| Source | How to connect |
| --- | --- |
| YouTube Music or YouTube | Tap **Cast**. If the Pi is missing, open **Settings → Link with TV code** in the mobile app and enter the code on the screen. |
| Spotify Premium | Open **Connect to a device**. The Pi remembers the first account that connects. |
| iPhone, iPad or Mac | Choose the Pi as your **AirPlay** speaker. |
| UPnP / DLNA | Select the Pi as an audio renderer in an app such as BubbleUPnP or VLC. |
| Bluetooth | Pair with the Pi in your device's Bluetooth settings. No PIN is required. |
| Browser on the Pi | Click or press a key, then choose a site under **Listen** to open Chromium. |

<p align="center">
  <img src="docs/media/idle.png" width="49%" alt="Idle screen with the device address, TV code and connection options">
  <img src="docs/media/orb.webp" width="49%" alt="The animated Classic nebula with album art, track title and artist"><br>
  <sub>Idle and playing in Classic · <a href="docs/media/orb.mp4">Full-resolution recording (MP4)</a></sub>
</p>

YouTube casting and Spotify Connect stream directly on the Pi, so you can lock your phone.
Starting a new YouTube cast, Spotify or UPnP session pauses the others. AirPlay, Bluetooth
and browser audio can overlap, so pause them before switching. Guest Wi-Fi may block discovery.

## Make it yours

<img src="docs/media/menu.webp" width="100%" alt="PiPlayer menu with Listen shortcuts, the Auto holidays switch and preset previews">

- **Preview a look.** Open the menu with a click or keypress. Pick a preset, visualizer or
  background, then use the arrow keys or scroll wheel to browse. Choose **Apply** to save
  or **Back** to cancel. Set the visualizer to **None** for scenery alone.
- **Follow the calendar.** Auto holidays is on by default. On a scheduled date it temporarily
  replaces your look. Switch it off to keep your selection year-round.
- **Keep a website playing.** In Chromium, press **F9** or click **Menu**, then choose
  **Show orb**. Press **Esc** to return to the site. **Exit browser** closes Chromium.
- **Skip tracks.** Move the mouse to reveal the arrows on supported sources.
  The left arrow restarts the current track after two seconds of playback.

You can also change the display over SSH from the checkout on your computer.

```sh
./piplayer look preset=synthwave auto=off
./piplayer look bg=northern-forest obj=vinyl-record
./piplayer look auto=on
```

[Browse presets and IDs](docs/GALLERY.md) · [Manage your Pi](docs/GUIDE.md#managing-it) · [Browser controls](docs/GUIDE.md#browser-mode)

## Under the hood

PipeWire sends the same audio to the speakers and the [native renderer](orb/).
An FFT separates bass, mids and highs, and a kick detector drives short pulses.
The C renderer draws with OpenGL ES directly on the display or as a Wayland overlay
above Chromium. The [architecture diagram](ARCHITECTURE.md) traces the audio, metadata
and controls across services.

| For contributors | Where to start |
| --- | --- |
| Add a look | [Shader and preset format](themes/THEMES.md) · [Theme tools](themes/tools/) |
| Test a change | [CI workflow](.github/workflows/ci.yml) · [![CI on main](https://github.com/Aotricx/Raspberry-Pi-Music-Visualizer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Aotricx/Raspberry-Pi-Music-Visualizer/actions/workflows/ci.yml) |
| Refresh the gallery | Run [`docs/media/render.sh gallery`](docs/media/render.sh) with Docker. It builds the renderer and regenerates the banner, menu and preset previews. |

<details>
<summary>Local test commands</summary>

```sh
bash build/tests/test_host.sh
for dir in audio/tests connect/tests control/tests themes/tools; do
  python3 -B -m unittest discover -s "$dir" -p 'test_*.py'
done
python3 -B themes/tools/validate.py --no-index
(cd browser/tests && dbus-run-session -- python3 -B -m unittest test_input test_mode test_mpris test_orb_host)
node --test cast/test/control.mjs
make -C orb test
```

The [CI setup](.github/scripts/prep-container.sh) and component installers prepare a Debian
Trixie ARM64 environment for the native tests. The [browser end-to-end tests](browser/tests/e2e/ci.sh)
run headless. They cannot verify physical display handover, GPU acceleration or real input devices.

</details>

## Compatibility and license

PiPlayer targets the Raspberry Pi 5. Other models are untested. YouTube casting uses
unofficial protocols and yt-dlp, which updates daily. Run `./piplayer update` to try an
update immediately. Spotify Connect uses [go-librespot](https://github.com/devgianlu/go-librespot).
Changes to either service can interrupt playback.

[MIT license](LICENSE) · [Third-party licenses](THIRD_PARTY.md). PiPlayer is independent of
Google, YouTube, Spotify, Apple and Raspberry Pi Ltd. Follow the terms of the services you use.
