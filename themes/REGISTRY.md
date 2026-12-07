# Layer + preset ID registry (who makes what)

Each art team creates exactly the ids listed under it (more are welcome if you check the directory
does not exist yet — create dirs with `mkdir` (no -p) so a collision fails loudly). Presets may
reference any id in this file, even one another team is still making.

## Built-in (orb engine team) — `"builtin": true`
- background `starfield` — classic twinkling starfield + shooting stars
- object `nebula-orb` — classic audio-reactive nebula orb
- preset `classic` = starfield + nebula-orb (default)

## Team FAITH-OBJECTS — objects, category `faith`
holy-fire-cross ★ (wooden cross framed by an electric red flame border that leaps with the music —
the user's signature request, "instead of the orb"), cosmic-cross ★ (space Christianity: a cross
formed of starlight / galaxy matter with orbiting light), rose-window, holy-spirit-dove, chi-rho,
ichthys, crown-of-thorns, votive-candles, celtic-cross, open-bible

## Team FAITH-BACKGROUNDS — backgrounds (`faith` / `space`) + faith & space presets
deep-space ★ (nebula clouds + stars, the space-Christianity backdrop), heavens-declare (Psalm 19:
Milky Way arc over quiet hills), cathedral-light, stained-glass-wall, golden-glory, creation,
galaxy-spiral, aurora-night, calvary-dusk (three crosses on a hill at dusk), cosmic-dawn
Presets (category `faith`/`space`, no `when`): space-christianity (deep-space + cosmic-cross),
holy-fire (holy-fire-cross over a fitting backdrop), cathedral, glory, psalm-19, celtic, galaxy, etc.

## Team ADVENT-CHRISTMAS — Christian holidays, Advent → Epiphany + fixed feasts (`faith-holiday`)
Presets + `when`: advent (advent1 → 12-23), st-nicholas (12-06), christmas-eve (12-24),
christmas (12-25 → 12-26), christmastide (12-27 → 01-05), epiphany (01-06), christ-the-king
(advent1-7), all-saints (11-01), reformation-day (10-31, priority -1 so Halloween wins by default),
annunciation (03-25), transfiguration (08-06)
Layers: objects advent-wreath (lit candles = Advent week, from uSeason.x/7), star-of-bethlehem,
nativity, royal-crown, luther-rose, annunciation-lily; backgrounds bethlehem-night,
candlelit-church, magi-desert, mountain-light, christmas-snow-night

## Team LENT-EASTER — Christian holidays, Ash Wednesday → Trinity Sunday (`faith-holiday`)
Presets + `when`: ash-wednesday (easter-46), lent (easter-45 → easter-8), palm-sunday (easter-7),
holy-thursday (easter-3), good-friday (easter-2), holy-saturday (easter-1), easter (easter →
easter+6), eastertide (easter+7 → easter+38), ascension (easter+39), pentecost (easter+49 →
easter+50), trinity-sunday (easter+56)
Layers: objects ash-cross, palm-fronds, chalice, easter-lilies, pentecost-flames, trinity-knot,
rugged-cross; backgrounds desert-wilderness, jerusalem-gate, upper-room, darkened-sky,
sealed-tomb, easter-sunrise, rushing-wind, ascension-clouds

## Team CIVIC-HOLIDAYS — US + cultural holidays (`holiday`)
Presets + `when`: new-years-eve (12-31), new-years-day (01-01), mlk-day (nth:3:mon:01),
lunar-new-year (lunarny → lunarny+2), valentines (02-14), presidents-day (nth:3:mon:02),
st-patricks (03-17), earth-day (04-22), mothers-day (nth:2:sun:05), memorial-day (nth:-1:mon:05),
fathers-day (nth:3:sun:06), juneteenth (06-19), independence-day (07-03 → 07-04), labor-day
(nth:1:mon:09), halloween (10-24 → 10-31, priority 1), veterans-day (11-11), thanksgiving
(nth:4:thu:11 → nth:4:thu:11+1)
Layers: objects firework-burst, beating-heart, shamrock, earth-globe, jack-o-lantern,
paper-lantern, liberty-torch, flower-bouquet, harvest-wreath, freedom-star, clock-countdown;
backgrounds fireworks-night, stars-and-stripes, red-lanterns, emerald-hills, earth-orbit,
flower-meadow, harvest-field, haunted-moon, rose-petals, golden-confetti, memorial-dusk

## Team SEASONS-MOOD — seasons, nature, space, mood + general visualizers
Objects (`abstract`/`space`): spectrum-ring, vinyl-record, crystal-prism, plasma-sphere,
sun-corona, black-hole, equalizer-tower, lotus-bloom, liquid-metal, particle-galaxy
Backgrounds (`season`/`nature`/`mood`/`space`): winter-snow, spring-blossoms, summer-sunset,
autumn-leaves, ocean-depths, rain-window, synthwave-grid, fireplace-glow, city-night, lava-lamp,
underwater-caustics, northern-forest
Presets (no `when`): winter, spring, summer, autumn, synthwave, ocean, cozy-fire, rainy-day,
black-hole, etc.
