# PiPlayer looks, menu and transport — contract (shared by every agent)

The orb screen becomes **customisable in two independent layers**:
- a **visualizer object** in the centre (the classic nebula orb, a wooden cross with electric red
  flame, a stained-glass rose window, a spectrum ring, … or *none*), and
- a **background** behind it (the classic starfield, deep-space nebula, cathedral light rays,
  falling snow, fireworks, …).

The user picks each separately. A **preset** is just a named pairing (background + object) — every
holiday gets presets, and **Auto** switches to the holiday preset on its dates.
Any key press / click on the Pi opens a **menu** (Listen: music sites, YouTube Music first;
Look: presets, visualizer, background). Moving the mouse over the visualizer shows **‹ › arrows**.

Layers are plain GLSL ES 1.00 fragment shaders, so the same file renders natively on the Pi
(GLES 2, `orb`) and in a browser (WebGL 1: the developer gallery and `tools/preview.html`).

## 1. Files
```
themes/backgrounds/<id>/layer.json + layer.frag
themes/objects/<id>/layer.json + layer.frag
themes/presets/<id>.json
themes/sites.json
themes/tools/preview.html, snap.sh       (WebGL preview + headless-Chrome snapshot)
```
`<id>`: lowercase `a-z0-9-`, unique within its kind, equals the dir/file name and the json `id`.
Procedural only: no textures, fonts or images. Installed to `/opt/piplayer/themes/...` (same tree).

### layer.json (backgrounds and objects)
```json
{
  "id": "holy-fire-cross",
  "kind": "object",
  "name": "Holy Fire Cross",
  "category": "faith",
  "tags": ["christian", "cross", "fire"],
  "description": "A wooden cross framed by electric red flame that leaps with the music.",
  "accent": "#ff3b2f",
  "ui": { "text": "#ffffff", "scrim": 0.45 },
  "cost": "medium"
}
```
- `kind`: `background` | `object`.
- `category` ∈ `classic`, `faith`, `holiday`, `season`, `space`, `nature`, `mood`, `abstract`.
- `accent`: colour for menu highlights while this layer is active (objects win over backgrounds).
- `ui` (backgrounds only, optional): now-playing text colour and how dark the engine's gradient
  behind the bottom text row is (0..1, default 0.45).
- `cost`: `low` / `medium` / `high` — honest perf hint.
- `builtin: true` (only `starfield` and `nebula-orb`): implemented in `orb.c`, no `layer.frag`.

### presets/<id>.json
```json
{
  "id": "good-friday",
  "name": "Good Friday",
  "category": "faith-holiday",
  "description": "A darkened sky, the cross and the crown of thorns.",
  "background": "darkened-sky",
  "object": "crown-of-thorns",
  "when": [ { "from": "easter-2", "to": "easter-2" } ],
  "priority": 0
}
```
- `category` ∈ `classic`, `faith`, `faith-holiday`, `holiday`, `season`, `space`, `mood`.
- `background` / `object`: layer ids (`"object": "none"` = background only). Either may be omitted:
  Auto then keeps the user's own choice for that layer.
- `when` (holiday presets only): date ranges (inclusive) where Auto applies it.
- `priority`: tie-break when several presets match a day (after "shortest range wins").

### Date expressions (`when[].from` / `when[].to`)
`expr := base [ ("+"|"-") days ]`
| base | meaning |
|---|---|
| `MM-DD` | fixed date, e.g. `12-25` |
| `easter` | Western (Gregorian) Easter Sunday |
| `advent1` | First Sunday of Advent (4th Sunday before Dec 25) |
| `lunarny` | Lunar New Year (table 2024–2045 in the resolvers) |
| `nth:N:wday:MM` | N-th weekday of month; N = 1..5 or -1 = last; wday ∈ sun mon tue wed thu fri sat. e.g. `nth:4:thu:11` = Thanksgiving |

A range may wrap the year end (`"from":"12-26","to":"01-05"`). **Auto rule:** if today is inside a
preset's range, the matching preset with the shortest range wins (ties: higher `priority`, then id).

## 2. Shader interface (both kinds)
Do **not** write `#version`, `precision` or these uniforms in your file. The engine (and
`tools/preview.html`) prepends this header:
```glsl
#version 100
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2  uRes;        // render-target size in px (varies by render path and display)
uniform vec2  uCenter;     // objects: centre of the object area in px (gl_FragCoord space, origin bottom-left)
uniform float uScale;      // objects: side of the object's square area in px
uniform float uTime;       // seconds since the layer started; wraps at 3600
uniform float uBass;       // smoothed and gated low band (47–211 Hz), for subtle motion
uniform float uMid;        // 0..1 mid band (235 Hz-2 kHz)
uniform float uHigh;       // 0..1 high band (2-10 kHz)
uniform float uEnergy;     // 0..1 overall loudness (slower)
uniform float uBeat;       // strength-weighted kick impulse, with a 190 ms exponential time constant
uniform float uBeatStrength; // peak at the current onset, held through its tail
uniform sampler2D uNoise;  // use ppNoise(vec2) for repeating, bilinear value noise
uniform sampler2D uSpectrum; // 64x1 RGBA8: .r = log-spaced band level 0..1 (x=0 lows .. x=1 highs), .g = peak-hold
uniform float uPlaying;    // 0..1 eased: 1 while something plays, 0 idle
uniform float uDim;        // 1.0 normally, ~0.55 while paused: multiply your final colour by it
uniform vec3  uArtColor;   // dominant colour of the current album art (eased), or the accent when none
uniform vec4  uDate;       // (year, month 1-12, day 1-31, weekday 0=Sun..6=Sat), local time
uniform vec2  uSeason;     // (days since start of the active holiday preset's range, range length) or (-1, 0)
uniform float uPlate;      // 1 when caching a static plate, else 0 for ordinary and WebGL previews
```
Write `void main()` setting `gl_FragColor`.

**Backgrounds** fill the whole screen, opaque (`alpha = 1`). Use `gl_FragCoord.xy / uRes` and
scale features by `min(uRes.x, uRes.y)`; any aspect (16:10 primary, also 16:9 and 4:3).
Keep the centre calm-ish (an object sits there) and **the bottom 15% darker / low-detail**
(now-playing text, album art and the idle connect panel live there over a gradient).
A background can be shown with no object, so it must still be beautiful alone.

**Objects** draw only the centrepiece on a transparent canvas. Coordinates:
`vec2 p = (gl_FragCoord.xy - uCenter) / uScale;` → the object area is `p ∈ [-0.5, 0.5]²`.
The engine only rasterises that square (pixels outside are never drawn), so **all glow must fade
to 0 before the square's edge**. Output **premultiplied** colour: `gl_FragColor = vec4(rgb, a)`,
composited as `dst = rgb + dst*(1-a)` — so `a = 1` covers, and `rgb > 0` with small `a` adds glow
(fire, light). Engine layout: `uScale = 0.80*min(W,H)`, `uCenter = (W/2, 0.575*H)` (above the text
row). Menu thumbnails render the same shader with other uCenter/uScale — never use uRes in objects.

Rules for both:
- Must look good **idle** (`uPlaying=0`, audio 0: calm, alive, slow motion) and **playing** (clear,
  tasteful reaction to bass/beat/spectrum). Nothing strobes faster than ~4 Hz; no full-screen flashes.
- Stock layers default to a native-resolution plate with ongoing glow, beat response and optional
  texture motion. Clock hands, snow, fireworks and the aurora and fireplace flow have separate
  lightweight animation. Set `uPlate` to guard artwork that a separate pass animates.
- For genuinely live shaders, use at most three texture-backed fBm octaves, no dynamic loops, and
  `mediump` color math where tested. Keep position, time, hash inputs and analytic edges high
  precision. Live background and object passes use alternate refreshes at 0.50 linear scale.
  Live backgrounds are bilinearly upscaled with an ordered dither. Sustained missed refreshes
  can lower the animated background to 0.42 until frame pacing recovers. Object pulse, native
  plates and UI keep their normal resolution and cadence.
- Use `uBeat` for the main pulse and bands for subtle motion. The 2048-sample FFT uses a fixed
  512-sample hop. The detector gates spectral flux at 47–141 Hz with support at 164–305 Hz,
  uses a rolling 1.28 s threshold and enforces a 250 ms minimum between onsets. The loudness
  reference can attenuate loud signals while a fixed denominator keeps soft audio quiet.
  Use `piplayer-orb --fake-audio pad|kick|mix` to audition deterministic PCM through the same FFT.
  `make -C orb test-beat` checks kick timing, rejects quiet transients and checks that a pad and
  a sustained bassline do not introduce extra pulses.
- Use `uSpectrum` and the shared `ppNoise(vec2)` helper for texture reads. Avoid
  `dFdx`/`dFdy`/`fwidth`, `texture2DLod`, `#extension` and arrays of structs.
  Guard `pow(neg)`, divide-by-zero, `atan(0,0)` and `sqrt(neg)`.
- Tone-map (e.g. `1.0 - exp(-c)`) rather than clip. Multiply colour (and alpha for objects) by `uDim`
  only for colour; alpha stays.
- Keep small randomness helpers local and use the shared noise texture for interpolated value noise.

### V3D shader budget

`make -C orb test` checks the V3D 7.1 shader-db capture against the current renderer and stock
shaders. The gate charges fragment instructions and reported SFU stalls for the shaded rectangles,
render scale, update cadence and composite passes. It checks average, individual phases, look
preparation and the menu path against 420 million modeled pixel-instructions per frame at both
1680×1050 and 1920×1080. Recurring fragment shaders must compile with four threads, zero spills
and zero dynamic loops. Static source shaders are charged to look preparation.

To refresh results, build Mesa with the V3D driver and DRM shim for arm64, set `V3D_GPU_ID=71`
and `V3D_DEBUG=shaderdb`, preload the V3D shim and run `piplayer-orb --check-layers`. This tool
accepts the Mesa 25.2.8 shader-db summary with `, %d tmu` appended to
`v3d_shaderdb_dump()` using `c->tmu.total_count`. The orb emits a `GPU-PROGRAM` label for each GL
program. Import the
combined stdout and stderr log with
`orb/tests/gpu-budget.sh --capture shader-db.log --presets presets.csv --pairs pairs.csv`.
GPU frequency, stalls beyond shader-db's SFU accounting, memory traffic and real frame pacing
still need timing on a Pi 5. The checked capture covers the stock library and scheduled render
paths.

## 3. Built-ins
`backgrounds/starfield` (the classic twinkling stars + shooting stars) and `objects/nebula-orb` (the
classic audio-reactive nebula orb) stay in `orb.c` (`"builtin": true`, no `.frag`). Preset
`classic` = starfield + nebula-orb, the default. In browsers, built-ins have a WebGL port in
`tools/builtin/` so previews work everywhere.

## 4. Selection state
`/home/player/.config/piplayer/look.json` (owned by `player`, written atomically tmp+rename):
```json
{"background": "starfield", "object": "nebula-orb", "auto": true, "updated": 1764850000.0}
```
- `auto`: when true and today matches a holiday preset, that preset's layers replace the user's
  (only the layers the preset names). Otherwise the user's own `background` / `object` show.
- Missing/invalid file = classic + auto on. Unknown/broken layer id or a shader that fails to compile
  on the device = fall back to the built-in for that layer (log it, never crash, never black screen).
- The orb checks the selection about once a second. Applying a look from the grid saves it immediately.
- Writers are the native orb menu and `./piplayer look …`.

## 5. Native menu
**Any key press or mouse click** (not mere mouse movement, see §8) opens the menu:
1. **Listen** (top row, focused on open): big tiles from `sites.json`, **YouTube Music first and
   pre-selected**. Enter/click opens browser mode on that URL. Hint line: "Or cast from your phone:
   YouTube Music ▸ Cast ▸ PiPlayer".
2. **Presets**: "Auto holidays: On/Off" toggle card first (shows today's holiday preset if any), then
   presets grouped (Classic, Faith, Christian holidays, Holidays, Seasons, Space, Mood).
3. **Visualizer**: "None" and every object.
4. **Background**: every background.

Look cards use still PNGs under `thumbs/{presets,objects,backgrounds}/<id>.png`, generated by
the themes installer during deploy and image build. The orb loads them before opening the menu.
If a still is missing, the orb renders and caches it once when the card is visible.

Arrows and Tab move between cards. Enter, Space or a click on a look opens a live preview with the
current pairing. Left and right arrows and the wheel browse within the same section. Apply saves
the choice and returns to the grid. Back, Esc, right-click or a click outside the preview returns
to the same card. In the grid, Esc or 60 seconds without input closes the menu.

Launching a site: the orb runs `/opt/piplayer/browser/bin/piplayer-mode browser <url>`, which writes
the URL to `/run/user/1000/piplayer/browser-url` then starts browser mode; the session opens that URL
(deleting the file), else `PIPLAYER_BROWSER_URL` / `https://music.youtube.com`. Already in browser
mode → focuses an existing site tab or navigates the current tab. `piplayer-input` no longer starts browser mode on key press in orb mode
(the orb owns input there via SDL); it still writes `input.json` and keeps Ctrl+Alt+Backspace as the
emergency exit in browser mode. Idle hint becomes "Menu: press any key".

## 6. sites.json
`[{"id":"ytmusic","label":"YouTube Music","url":"https://music.youtube.com","color":"#ff0033"}, …]`
Order: YouTube Music, Spotify, Apple Music, Amazon Music, SoundCloud, Pandora, Tidal, Deezer,
YouTube, Bandcamp, Radio Garden.

## 7. Browser-mode menu

F9, the keyboard Menu key or the extension's Menu button opens the same native menu over
Chromium, with **Back to website** and **Exit browser**. Esc or clicking outside the panel dismisses
the menu. The idle screensaver returns to the browser on ordinary input and offers the same
keyboard menu shortcuts.

## 8. Transport arrows (prev / next)
While the orb shows (KMS mode, menu closed) and something is playing or paused: **moving the mouse
shows two arrows** — ‹ left of the object, › right of it (large, translucent, theme accent on hover,
fade in 150 ms, fade out after 3 s without movement; the pointer is shown while they are). Clicking
an arrow runs the command; clicking elsewhere / any key opens the menu.
- **›** → `piplayer-control next`
- **‹** → `piplayer-control prev`, which behaves like YouTube: if the current song's position is
  **more than 2 s** in, restart it (seek to 0); if it is within the **first 2 s**, go to the previous
  song. So a first click restarts and a quick second click goes back.
`/opt/piplayer/control/bin/piplayer-control prev|next|toggle|status` (component `control`) acts on
the source the orb is showing (most recent `playing` now-playing file, else most recent `paused`),
asks that source for its live position, and exits 0/1 quickly (< 1 s). Exit code 3 = this source
can't be controlled. Per source: cast (the YouTube cast receiver's queue + mpv), spotify
(go-librespot local API), browser (MPRIS on the browser session bus), bluetooth (BlueZ
`org.bluez.MediaPlayer1`), airplay (shairport-sync remote control; position from metadata if
available, else sends previous), upnp (not controllable: the orb hides the arrows). The orb reads
`/opt/piplayer/control/capabilities.json` (`{"cast":{"prev":true,"next":true},…}`) to decide
whether to show each arrow. 
