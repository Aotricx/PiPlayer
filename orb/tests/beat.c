/* Deterministic PCM regression through the same FFT and envelope as the orb. */
#define main orb_main
#include "../orb.c"
#undef main
#include <assert.h>

static void test_signal(int signal, float level, unsigned expected) {
    audio_t a = {.fd = -1, .pid = -1};
    O.fake_audio = 1;
    O.fake_signal = signal;
    O.fake_level = level;
    double last = 0, max_delay = 0;
    float peak = 0, min_kick = 1, max_bass = 0;
    for (unsigned frame = 1; frame < 480; frame++) {
        double time = frame / 60.0;
        unsigned before = a.onsets;
        analyze(&a, 1.f / 60.f, time, time);
        peak = fmaxf(peak, a.beat);
        max_bass = fmaxf(max_bass, a.env[0]);
        if (a.onsets != before) {
            assert(a.onsets == before + 1);
            assert(time - last >= 0.25);
            double interval = signal == SIGNAL_MIX ? 2.0 : 0.5;
            double expected_time = 0.5 + before * interval;
            assert(time >= expected_time && time <= expected_time + 0.075);
            max_delay = fmax(max_delay, time - expected_time);
            min_kick = fminf(min_kick, a.beat);
            last = time;
        }
    }
    printf("signal=%d level=%.2f onsets=%u peak=%.2f weakest kick=%.2f max bass=%.2f max delay=%.1f ms\n",
           signal, level, a.onsets, peak, expected ? min_kick : 0, max_bass, 1000 * max_delay);
    assert(a.onsets == expected);
    if (expected) assert(peak >= 0.75f && min_kick >= 0.60f);
    else assert(peak == 0.f && max_bass < 0.035f);
}

int main(void) {
    fft_init();
    test_signal(SIGNAL_PAD, 1.f, 0);
    test_signal(SIGNAL_KICK, 0.01f, 0);
    test_signal(SIGNAL_KICK, 1.f, 15);
    test_signal(SIGNAL_MIX, 1.f, 4);
}
