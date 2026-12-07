#ifndef PIPLAYER_GPU_BUDGET_H
#define PIPLAYER_GPU_BUDGET_H

/* Shared with tests/gpu-budget.py. Render areas are physical pixels. */
#define GPU_FRAME_LIMIT 420000000
#define GPU_BAKE_ALLOWANCE 94000000
#define GPU_BACKGROUND_BAKE_ALLOWANCE 136000000
#define GPU_UNKNOWN_INSTRUCTIONS 12000
#define GPU_LIVE_SCALE 0.50f
#define GPU_BACKGROUND_LOW_SCALE 0.42f
#define GPU_OBJECT_FRACTION 0.80f
#define GPU_OBJECT_PULSE 0.085f
#define GPU_PLATE_TIME 0.28
#define GPU_BACKGROUND_PHASE 0
#define GPU_OBJECT_PHASE 1
#define GPU_WEATHER_POINTS 420
#define GPU_WEATHER_MAX_DIAMETER 13
#define GPU_CARD_FALLBACK_W 72
#define GPU_CARD_FALLBACK_H 36

typedef struct {
    int kind;
    const char *id;
    int bake_instructions, live, motion, warp;
} gpu_layer_t;

/* Bake cost includes allowances for loops and spill/fill instructions.
 * Motion is a highlight multiplier in hundredths, warp in thousandths UV. */
static const gpu_layer_t gpu_layers[] = {
    {BACKGROUND, "ascension-clouds", 608, 0, 32, 12},
    {BACKGROUND, "aurora-night", 1482, 0, 32, 12},
    {BACKGROUND, "autumn-leaves", 1702, 0, 14, 0},
    {BACKGROUND, "bethlehem-night", 3818, 0, 14, 0},
    {BACKGROUND, "calvary-dusk", 822, 0, 14, 0},
    {BACKGROUND, "candlelit-church", 3294, 0, 30, 0},
    {BACKGROUND, "cathedral-light", 2168, 0, 14, 0},
    {BACKGROUND, "christmas-snow-night", 3360, 0, 14, 0},
    {BACKGROUND, "city-night", 839, 0, 14, 0},
    {BACKGROUND, "cosmic-dawn", 1134, 0, 32, 12},
    {BACKGROUND, "creation", 803, 0, 32, 12},
    {BACKGROUND, "darkened-sky", 802, 0, 32, 12},
    {BACKGROUND, "deep-space", 2804, 0, 32, 12},
    {BACKGROUND, "desert-wilderness", 1870, 0, 14, 0},
    {BACKGROUND, "earth-orbit", 2242, 0, 14, 0},
    {BACKGROUND, "easter-sunrise", 1800, 0, 14, 0},
    {BACKGROUND, "emerald-hills", 1824, 0, 14, 0},
    {BACKGROUND, "fireplace-glow", 671, 0, 30, 0},
    {BACKGROUND, "fireworks-night", 3390, 0, 30, 0},
    {BACKGROUND, "flower-meadow", 2523, 0, 14, 0},
    {BACKGROUND, "galaxy-spiral", 1028, 0, 32, 12},
    {BACKGROUND, "golden-confetti", 1408, 0, 14, 0},
    {BACKGROUND, "golden-glory", 674, 0, 32, 12},
    {BACKGROUND, "harvest-field", 2256, 0, 14, 0},
    {BACKGROUND, "haunted-moon", 5222, 0, 14, 0},
    {BACKGROUND, "heavens-declare", 1396, 0, 32, 12},
    {BACKGROUND, "jerusalem-gate", 3386, 0, 14, 0},
    {BACKGROUND, "lava-lamp", 1132, 0, 32, 12},
    {BACKGROUND, "magi-desert", 2578, 0, 14, 0},
    {BACKGROUND, "memorial-dusk", 1870, 0, 14, 0},
    {BACKGROUND, "mountain-light", 747, 0, 32, 12},
    {BACKGROUND, "new-dawn", 1246, 0, 32, 12},
    {BACKGROUND, "northern-forest", 2213, 0, 14, 0},
    {BACKGROUND, "ocean-depths", 663, 0, 32, 12},
    {BACKGROUND, "rain-window", 1512, 0, 14, 0},
    {BACKGROUND, "red-lanterns", 4056, 0, 14, 0},
    {BACKGROUND, "rose-petals", 1750, 0, 14, 0},
    {BACKGROUND, "rushing-wind", 637, 0, 32, 12},
    {BACKGROUND, "sealed-tomb", 1583, 0, 14, 0},
    {BACKGROUND, "spring-blossoms", 2612, 0, 14, 0},
    {BACKGROUND, "stained-glass-wall", 1481, 0, 14, 0},
    {BACKGROUND, "stars-and-stripes", 722, 0, 14, 13},
    {BACKGROUND, "summer-sunset", 2256, 0, 14, 0},
    {BACKGROUND, "synthwave-grid", 535, 1, 14, 0},
    {BACKGROUND, "underwater-caustics", 948, 0, 32, 12},
    {BACKGROUND, "upper-room", 961, 0, 14, 0},
    {BACKGROUND, "winter-snow", 2062, 0, 14, 0},
    {OBJECT, "advent-wreath", 9158, 0, 30, 8},
    {OBJECT, "annunciation-lily", 2711, 0, 13, 0},
    {OBJECT, "ash-cross", 1787, 0, 13, 0},
    {OBJECT, "beating-heart", 625, 1, 13, 0},
    {OBJECT, "black-hole", 596, 1, 13, 0},
    {OBJECT, "celtic-cross", 2031, 0, 13, 0},
    {OBJECT, "chalice", 1359, 0, 13, 0},
    {OBJECT, "chi-rho", 6252, 0, 13, 0},
    {OBJECT, "clock-countdown", 1757, 0, 13, 0},
    {OBJECT, "cosmic-cross", 2348, 0, 13, 0},
    {OBJECT, "crown-of-thorns", 8220, 0, 13, 0},
    {OBJECT, "crystal-prism", 728, 1, 13, 0},
    {OBJECT, "earth-globe", 2360, 0, 13, 0},
    {OBJECT, "easter-lilies", 4324, 0, 13, 0},
    {OBJECT, "equalizer-tower", 407, 1, 13, 0},
    {OBJECT, "firework-burst", 1722, 0, 30, 8},
    {OBJECT, "flower-bouquet", 11894, 0, 13, 0},
    {OBJECT, "freedom-star", 628, 0, 13, 0},
    {OBJECT, "harvest-wreath", 5512, 0, 13, 0},
    {OBJECT, "holy-fire-cross", 3227, 0, 30, 8},
    {OBJECT, "holy-spirit-dove", 1586, 0, 13, 0},
    {OBJECT, "ichthys", 1487, 0, 13, 0},
    {OBJECT, "jack-o-lantern", 1163, 0, 30, 8},
    {OBJECT, "liberty-torch", 2166, 0, 30, 8},
    {OBJECT, "liquid-metal", 1726, 0, 30, 8},
    {OBJECT, "lotus-bloom", 1592, 0, 13, 0},
    {OBJECT, "luther-rose", 2702, 0, 13, 0},
    {OBJECT, "nativity", 1520, 0, 13, 0},
    {OBJECT, "open-bible", 1150, 0, 13, 0},
    {OBJECT, "palm-fronds", 2777, 0, 13, 0},
    {OBJECT, "paper-lantern", 990, 0, 30, 8},
    {OBJECT, "particle-galaxy", 1294, 1, 13, 0},
    {OBJECT, "pentecost-flames", 3904, 0, 30, 8},
    {OBJECT, "plasma-sphere", 1160, 0, 30, 8},
    {OBJECT, "rose-window", 1181, 0, 13, 0},
    {OBJECT, "royal-crown", 2079, 0, 13, 0},
    {OBJECT, "rugged-cross", 1704, 0, 13, 0},
    {OBJECT, "shamrock", 1819, 0, 13, 0},
    {OBJECT, "spectrum-ring", 521, 1, 13, 0},
    {OBJECT, "star-of-bethlehem", 530, 0, 13, 0},
    {OBJECT, "sun-corona", 1094, 1, 13, 0},
    {OBJECT, "trinity-knot", 716, 0, 13, 0},
    {OBJECT, "vinyl-record", 843, 0, 13, 0},
    {OBJECT, "votive-candles", 3740, 0, 30, 8},
};

#endif
