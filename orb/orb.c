/*
 * piplayer-orb: fullscreen audio-reactive nebula orb for Raspberry Pi 5.
 * SDL2 (KMSDRM) + OpenGL ES 2.
 *
 * Design rules: never block the render loop, never trust input files,
 * keep every buffer bounded, exit non-zero only when no display exists.
 */
#define _GNU_SOURCE
#include <SDL.h>
#include <SDL_image.h>
#include <SDL_ttf.h>
#include <SDL_opengles2.h>
#include <EGL/egl.h>
#include "themes.h"
#include "gpu-budget.h"

#include <arpa/inet.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <math.h>
#include <limits.h>
#include <spawn.h>
#include <net/if.h>
#include <netinet/in.h>
#include <signal.h>
#include <stdint.h>
#include <stdatomic.h>
#include <sys/resource.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#ifndef PI_F
#define PI_F 3.14159265f
#endif

/* ------------------------------------------------------------------ */
/* options / globals                                                  */
/* ------------------------------------------------------------------ */
typedef struct {
    int windowed, ww, wh;
    const char *snapshot;
    int frames;
    int fake_audio;
    float fake_level;
    int fake_signal;       /* deterministic PCM through the same FFT as the monitor */
    const char *record;    /* directory for deterministic numbered PNG frames */
    int fps;               /* record frame rate */
    float seconds;         /* record length (after warm-up) */
    int no_audio;
    int overlay;           /* Wayland overlay: --menu distinguishes it from the screensaver */
    const char *np_dir;
    const char *themes_dir, *background, *object, *resolve_date, *bake_thumbs, *menu_preview;
    int menu, arrows, check_layers;
    int stay;          /* overlay without --menu: only Esc / Back dismisses it (Show orb), not any input */
    float fixed_scale; /* >0 disables adaptation */
} opts_t;

static opts_t O;
static themes_t themes;
static volatile sig_atomic_t g_quit = 0;
static void on_signal(int s) { (void)s; g_quit = 1; }

static double now_sec(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec + ts.tv_nsec * 1e-9;
}
static float clampf(float x, float a, float b) { return x < a ? a : (x > b ? b : x); }
static float lerpf(float a, float b, float t) { return a + (b - a) * t; }

/* tiny xorshift RNG (deterministic in snapshot mode) */
static uint32_t rng_state = 0x2545F491u;
static uint32_t rnd32(void) {
    uint32_t x = rng_state;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return rng_state = x;
}
static float rndf(void) { return (rnd32() >> 8) * (1.0f / 16777216.0f); }

/* ------------------------------------------------------------------ */
/* FFT + audio analysis                                               */
/* ------------------------------------------------------------------ */
#define FFT_N 2048
#define AUDIO_RATE 48000
#define FFT_HOP 512
#define FLUX_HISTORY 120  /* 1.28 seconds at the analysis hop */
enum { SIGNAL_KICK, SIGNAL_SONG, SIGNAL_PAD, SIGNAL_MIX };
static float fft_cos[FFT_N / 2], fft_sin[FFT_N / 2], fft_win[FFT_N];
static uint16_t fft_rev[FFT_N];
static float spectrum_bins[65];

static void fft_init(void) {
    for (int i = 0; i <= 64; i++)
        spectrum_bins[i] = 40.f * powf(12000.f / 40.f, i / 64.f) * FFT_N / 48000.f;
    for (int i = 0; i < FFT_N / 2; i++) {
        fft_cos[i] = cosf(2 * PI_F * i / FFT_N);
        fft_sin[i] = -sinf(2 * PI_F * i / FFT_N);
    }
    for (int i = 0; i < FFT_N; i++) {
        fft_win[i] = 0.5f - 0.5f * cosf(2 * PI_F * i / (FFT_N - 1));
        int r = 0, x = i;
        for (int b = 0; b < 11; b++) { r = (r << 1) | (x & 1); x >>= 1; }
        fft_rev[i] = (uint16_t)r;
    }
}

static void fft(float *re, float *im) {
    for (int i = 0; i < FFT_N; i++) {
        int j = fft_rev[i];
        if (j > i) {
            float t = re[i]; re[i] = re[j]; re[j] = t;
            t = im[i]; im[i] = im[j]; im[j] = t;
        }
    }
    for (int len = 2; len <= FFT_N; len <<= 1) {
        int half = len >> 1, step = FFT_N / len;
        for (int i = 0; i < FFT_N; i += len) {
            for (int k = 0; k < half; k++) {
                float wr = fft_cos[k * step], wi = fft_sin[k * step];
                int a = i + k, b = a + half;
                float tr = re[b] * wr - im[b] * wi;
                float ti = re[b] * wi + im[b] * wr;
                re[b] = re[a] - tr; im[b] = im[a] - ti;
                re[a] += tr; im[a] += ti;
            }
        }
    }
}

typedef struct {
    pid_t pid;
    int fd;
    double next_try;
    unsigned char carry[4];
    int ncarry;
    float ring[FFT_N * 2];
    unsigned widx;  /* free-running sample counter (wraps harmlessly) */
    double last_data;
    int have_audio; /* data received recently */
    float env[4], levels[4], reference;
    float spectrum_in[64], spec_level[64], spec_peak[64], spec_hold[64];
    uint8_t spectrum[64 * 4];
    float low_bins[14], flux_history[FLUX_HISTORY], flux_sum, flux_sq_sum;
    unsigned flux_pos, flux_count;
    unsigned fake_samples, cooldown, onsets;
    float beat, beat_strength, pending_beat;
} audio_t;

extern char **environ;

static audio_t A = { .pid = -1, .fd = -1 };

static void audio_sample(audio_t *a, float sample);

static void audio_stop(audio_t *a) {
    if (a->fd >= 0) { close(a->fd); a->fd = -1; }
    if (a->pid > 0) {
        kill(a->pid, SIGTERM);
        int st;
        for (int i = 0; i < 20; i++) {
            if (waitpid(a->pid, &st, WNOHANG) != 0) { a->pid = -1; break; }
            usleep(10000);
        }
        if (a->pid > 0) { kill(a->pid, SIGKILL); waitpid(a->pid, &st, 0); a->pid = -1; }
    }
}

static void audio_start(audio_t *a, double now) {
    a->next_try = now + 3.0;
    int p[2];
    if (pipe2(p, O_CLOEXEC) < 0) return;
    posix_spawn_file_actions_t actions;
    if (posix_spawn_file_actions_init(&actions)) { close(p[0]); close(p[1]); return; }
    int err = posix_spawn_file_actions_adddup2(&actions, p[1], STDOUT_FILENO) ||
              posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0) ||
              posix_spawn_file_actions_addopen(&actions, STDERR_FILENO, "/dev/null", O_WRONLY, 0);
    char *const args[] = {"parec", "--device=@DEFAULT_MONITOR@", "--format=float32le",
                          "--rate=48000", "--channels=1", "--raw", "--latency-msec=20", NULL};
    pid_t pid;
    if (!err) err = posix_spawnp(&pid, "parec", &actions, NULL, args, environ);
    posix_spawn_file_actions_destroy(&actions);
    close(p[1]);
    if (err) { close(p[0]); return; }
    fcntl(p[0], F_SETFL, fcntl(p[0], F_GETFL) | O_NONBLOCK);
    a->fd = p[0]; a->pid = pid; a->ncarry = 0; a->last_data = now - 0.25;
    memset(a->ring, 0, sizeof a->ring);
    memset(a->levels, 0, sizeof a->levels);
    memset(a->spectrum_in, 0, sizeof a->spectrum_in);
    memset(a->low_bins, 0, sizeof a->low_bins);
    a->widx = 0;
}

/* pull all pending bytes, never blocks */
static int audio_pump(audio_t *a, double now) {
    if (a->fd < 0) {
        if (now >= a->next_try) audio_start(a, now);
        return 0;
    }
    unsigned char buf[8192];
    int got = 0;
    for (int iter = 0; iter < 16; iter++) {
        ssize_t n = read(a->fd, buf, sizeof buf);
        if (n > 0) {
            got = 1;
            size_t off = 0;
            /* handle a carried partial float */
            while (a->ncarry && a->ncarry < 4 && off < (size_t)n) a->carry[a->ncarry++] = buf[off++];
            if (a->ncarry == 4) {
                float f; memcpy(&f, a->carry, 4); a->ncarry = 0;
                audio_sample(a, f);
            }
            size_t whole = (n - off) / 4;
            for (size_t i = 0; i < whole; i++) {
                float f; memcpy(&f, buf + off + i * 4, 4);
                audio_sample(a, f);
            }
            off += whole * 4;
            while (off < (size_t)n) a->carry[a->ncarry++] = buf[off++];
            if (n < (ssize_t)sizeof buf) break;
        } else if (n == 0) { /* EOF: parec died */
            audio_stop(a); a->next_try = now + 3.0; return got;
        } else {
            if (errno == EAGAIN || errno == EWOULDBLOCK) break;
            if (errno == EINTR) continue;
            audio_stop(a); a->next_try = now + 3.0; return got;
        }
    }
    if (got) a->last_data = now;
    /* reap if it exited without EOF yet */
    if (a->pid > 0) {
        int st;
        if (waitpid(a->pid, &st, WNOHANG) > 0) { a->pid = -1; close(a->fd); a->fd = -1; a->next_try = now + 3.0; }
    }
    /* stalled (should not happen on a monitor source): restart */
    if (a->fd >= 0 && now - a->last_data > 6.0) { audio_stop(a); a->next_try = now + 1.0; }
    return got;
}

/* Continuous notes and a swept, damped kick. The first kick is at 0.5 s so
 * startup never relies on a discontinuity in the synthetic signal. */
static float fake_pcm(int signal, unsigned sample) {
    const float tau = 2.f * PI_F;
    float t = sample / (float)AUDIO_RATE;
    float pad = (0.55f + 0.45f * sinf(0.8f * t)) *
        (0.008f * sinf(tau * 83.f * t) + 0.015f * sinf(tau * 222.f * t) +
         0.011f * sinf(tau * 332.f * t));
    if (signal == SIGNAL_PAD) return pad;
    int index = (int)(t * 2.f);
    float age = t - index * 0.5f;
    int kick = index > 0 && (signal != SIGNAL_MIX || index % 4 == 1);
    float out = pad;
    if (signal == SIGNAL_MIX || signal == SIGNAL_SONG) {
        /* Continuous bass with a smooth envelope and phase so notes alone
         * do not manufacture a sharp transient. */
        out += (0.05f + 0.025f * sinf(tau * t)) * sinf(tau * 92.f * t + 2.f * sinf(t * 2.2f));
        out += 0.04f * sinf(tau * 412.f * t) * (0.5f + 0.5f * sinf(tau * t * 2.f));
    }
    if (kick && age < 0.22f) {
        float phase = 53.f * age + 2.6f * (1.f - expf(-age * 27.f));
        out += 0.62f * fminf(age / 0.003f, 1.f) * expf(-age * 22.f) * sinf(tau * phase);
    }
    return out;
}

static float audio_level(float amplitude, float floor, float reference) {
    return clampf((amplitude - floor) / reference, 0.f, 1.f);
}

static void audio_fft(audio_t *a) {
    float re[FFT_N], im[FFT_N], power[FFT_N / 2];
    unsigned start = a->widx - FFT_N;
    for (int i = 0; i < FFT_N; i++) {
        re[i] = a->ring[(start + i) & (FFT_N * 2 - 1)] * fft_win[i];
        im[i] = 0.f;
    }
    fft(re, im);
    const float unit = 4.f / FFT_N;
    for (int k = 1; k <= 513; k++) power[k] = (re[k] * re[k] + im[k] * im[k]) * unit * unit;

    /* 23.44 Hz/bin: positive flux in 47–141 Hz plus 164–305 Hz. */
    float flux = 0.f, kick_flux = 0.f, kick_power = 0.f;
    for (int k = 2; k <= 13; k++) {
        float amp = sqrtf(power[k]);
        float rise = fmaxf(0.f, amp - a->low_bins[k]);
        if (k <= 6) {
            kick_flux += rise;
            kick_power += power[k];
        } else flux += rise * 0.32f;
        a->low_bins[k] = amp;
    }
    flux += kick_flux;
    float mean = a->flux_count ? a->flux_sum / a->flux_count : 0.f;
    float variance = a->flux_count ? a->flux_sq_sum / a->flux_count - mean * mean : 0.f;
    float threshold = fmaxf(0.042f, mean + 2.5f * sqrtf(fmaxf(0.f, variance)));
    if (a->cooldown) a->cooldown--;
    if (!a->cooldown && a->flux_count > 3 && kick_power > 0.0036f && kick_flux > 0.035f && flux > threshold) {
        a->pending_beat = clampf(0.4f + (flux - threshold) / (0.10f + threshold), 0.f, 1.f);
        a->cooldown = (AUDIO_RATE / 4 + FFT_HOP - 1) / FFT_HOP;
        a->onsets++;
    }
    float expired = a->flux_history[a->flux_pos];
    a->flux_sum += flux - expired;
    a->flux_sq_sum += flux * flux - expired * expired;
    a->flux_history[a->flux_pos] = flux;
    a->flux_pos = (a->flux_pos + 1) % FLUX_HISTORY;
    if (a->flux_count < FLUX_HISTORY) a->flux_count++;

    static const int edges[] = {2, 10, 86, 428};
    float amps[3];
    for (int b = 0; b < 3; b++) {
        float total = 0.f;
        for (int k = edges[b]; k < edges[b + 1]; k++) total += power[k];
        amps[b] = sqrtf(total);
    }
    float loud = 0.5f * amps[0] + 0.35f * amps[1] + 0.15f * amps[2];
    /* Slow reference only attenuates loud material. The fixed floor and
     * denominator prevent quiet sustained music from becoming full scale. */
    a->reference = lerpf(a->reference, loud, loud > a->reference ? 0.004f : 0.001f);
    float ref = fmaxf(a->reference * 2.f, 0.23f);
    a->levels[0] = 0.38f * audio_level(amps[0], 0.012f, ref);
    a->levels[1] = 0.55f * audio_level(amps[1], 0.010f, ref);
    a->levels[2] = 0.65f * audio_level(amps[2], 0.008f, ref * 0.60f);
    a->levels[3] = 0.55f * audio_level(loud, 0.012f, ref);
    for (int i = 0; i < 64; i++) {
        float left = fmaxf(1.f, spectrum_bins[i]), right = spectrum_bins[i + 1];
        float value = 0.f;
        int first = (int)ceilf(left), last = (int)floorf(right);
        if (right - left < 1.f) {
            float center = (left + right) * 0.5f;
            int k = (int)center;
            value = lerpf(power[k], power[k + 1], center - k);
        } else {
            for (int k = first; k <= last; k++) value += power[k];
            value /= last - first + 1;
        }
        a->spectrum_in[i] = audio_level(sqrtf(value), 0.003f, ref * 0.55f);
    }
}

static void audio_sample(audio_t *a, float sample) {
    a->ring[a->widx++ & (FFT_N * 2 - 1)] = isfinite(sample) ? clampf(sample, -1.f, 1.f) : 0.f;
    if (!(a->widx & (FFT_HOP - 1))) audio_fft(a);
}

static void analyze(audio_t *a, float dt, double now, double t_sim) {
    a->have_audio = O.fake_audio || ((now - a->last_data) < 0.25 && a->fd >= 0);
    if (O.fake_audio) {
        unsigned until = (unsigned)(t_sim * AUDIO_RATE);
        while (a->fake_samples < until) {
            audio_sample(a, O.fake_level * fake_pcm(O.fake_signal, a->fake_samples));
            a->fake_samples++;
        }
    }
    a->beat *= expf(-dt / 0.19f);
    if (a->pending_beat > 0.f) {
        a->beat_strength = a->beat = a->pending_beat;
        a->pending_beat = 0.f;
    }
    if (a->beat < 0.005f) a->beat_strength = 0.f;
    float spec_attack = 1.f - expf(-dt / 0.035f), spec_release = 1.f - expf(-dt / 0.19f);
    for (int i = 0; i < 64; i++) {
        float *level = &a->spec_level[i], *peak = &a->spec_peak[i];
        float next = a->have_audio ? a->spectrum_in[i] : 0.f;
        *level = lerpf(*level, next, next > *level ? spec_attack : spec_release);
        if (*level >= *peak) {
            *peak = *level;
            a->spec_hold[i] = 0.25f;
        } else if ((a->spec_hold[i] -= dt) < 0.f) {
            *peak = fmaxf(*level, *peak - dt * 0.8f);
        }
        a->spectrum[4*i] = (uint8_t)lroundf(255.f * *level);
        a->spectrum[4*i + 1] = (uint8_t)lroundf(255.f * *peak);
        a->spectrum[4*i + 3] = 255;
    }
    for (int i = 0; i < 4; i++) {
        float next = a->have_audio ? a->levels[i] : 0.f;
        float tc = next > a->env[i] ? 0.12f : 0.32f;
        a->env[i] = lerpf(a->env[i], next, 1.f - expf(-dt / tc));
    }
}

static SDL_mutex *audio_mutex;
static SDL_Thread *audio_thread;
static atomic_int audio_exit;
static audio_t published_audio;

static void copy_audio(audio_t *to, const audio_t *from) {
    memcpy(to->env, from->env, sizeof to->env);
    memcpy(to->spectrum, from->spectrum, sizeof to->spectrum);
    to->beat = from->beat;
    to->beat_strength = from->beat_strength;
    to->have_audio = from->have_audio;
}

static int monitor_audio(void *unused) {
    (void)unused;
    audio_t audio = {.pid = -1, .fd = -1};
    double previous = now_sec();
    while (!atomic_load(&audio_exit)) {
        double now = now_sec();
        audio_pump(&audio, now);
        analyze(&audio, (float)(now - previous), now, 0);
        previous = now;
        SDL_LockMutex(audio_mutex);
        copy_audio(&published_audio, &audio);
        SDL_UnlockMutex(audio_mutex);
        SDL_Delay(5);
    }
    audio_stop(&audio);
    return 0;
}

static void audio_render(float dt, double now, double sim) {
    if (audio_thread) {
        if (!SDL_TryLockMutex(audio_mutex)) {
            copy_audio(&A, &published_audio);
            SDL_UnlockMutex(audio_mutex);
        }
    } else {
        if (!O.fake_audio && !O.no_audio) audio_pump(&A, now);
        analyze(&A, dt, now, sim);
    }
}

/* ------------------------------------------------------------------ */
/* JSON (tiny, bounded, tolerant)                                     */
/* ------------------------------------------------------------------ */
#define NP_MAX_FILE 65536
typedef struct {
    char source[32], state[16], title[512], artist[512], album[512], art[1024];
    double updated;
    int has_updated;
} np_t;

typedef struct { const char *s; size_t n, i; } jr_t;

static void j_ws(jr_t *j) {
    while (j->i < j->n && (j->s[j->i] == ' ' || j->s[j->i] == '\t' || j->s[j->i] == '\n' || j->s[j->i] == '\r')) j->i++;
}

static int hexv(int c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static size_t put_utf8(char *o, uint32_t cp) {
    if (cp < 0x80) { o[0] = (char)cp; return 1; }
    if (cp < 0x800) { o[0] = 0xC0 | (cp >> 6); o[1] = 0x80 | (cp & 63); return 2; }
    if (cp < 0x10000) { o[0] = 0xE0 | (cp >> 12); o[1] = 0x80 | ((cp >> 6) & 63); o[2] = 0x80 | (cp & 63); return 3; }
    o[0] = 0xF0 | (cp >> 18); o[1] = 0x80 | ((cp >> 12) & 63); o[2] = 0x80 | ((cp >> 6) & 63); o[3] = 0x80 | (cp & 63);
    return 4;
}

static int read_hex4(jr_t *j, uint32_t *out) {
    if (j->i + 4 > j->n) return 0;
    uint32_t v = 0;
    for (int k = 0; k < 4; k++) {
        int h = hexv(j->s[j->i + k]);
        if (h < 0) return 0;
        v = v * 16 + h;
    }
    j->i += 4; *out = v; return 1;
}

/* parse string at j->i (positioned on the opening quote). out may be NULL (skip). */
static int j_string(jr_t *j, char *out, size_t cap) {
    if (j->i >= j->n || j->s[j->i] != '"') return 0;
    j->i++;
    size_t o = 0;
    if (out && cap) out[0] = 0;
    while (j->i < j->n) {
        unsigned char c = (unsigned char)j->s[j->i++];
        if (c == '"') { if (out) out[o] = 0; return 1; }
        char tmp[4]; size_t tl = 0;
        if (c == '\\') {
            if (j->i >= j->n) return 0;
            char e = j->s[j->i++];
            switch (e) {
            case 'n': case 't': case 'r': case 'b': case 'f': tmp[0] = ' '; tl = 1; break;
            case '"': case '\\': case '/': tmp[0] = e; tl = 1; break;
            case 'u': {
                uint32_t cp;
                if (!read_hex4(j, &cp)) return 0;
                if (cp >= 0xD800 && cp < 0xDC00) {
                    uint32_t lo;
                    if (j->i + 1 < j->n && j->s[j->i] == '\\' && j->s[j->i + 1] == 'u') {
                        size_t save = j->i; j->i += 2;
                        if (read_hex4(j, &lo) && lo >= 0xDC00 && lo < 0xE000)
                            cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                        else { j->i = save; cp = 0xFFFD; }
                    } else cp = 0xFFFD;
                } else if (cp >= 0xDC00 && cp < 0xE000) cp = 0xFFFD;
                if (cp < 0x20) cp = ' ';
                tl = put_utf8(tmp, cp);
                break;
            }
            default: return 0;
            }
        } else if (c < 0x20) { tmp[0] = ' '; tl = 1; }
        else { tmp[0] = (char)c; tl = 1; }
        if (out && o + tl < cap) { memcpy(out + o, tmp, tl); o += tl; }
    }
    return 0; /* unterminated */
}

static int j_skip(jr_t *j, int depth);

static int j_skip(jr_t *j, int depth) {
    if (depth > 16) return 0;
    j_ws(j);
    if (j->i >= j->n) return 0;
    char c = j->s[j->i];
    if (c == '"') return j_string(j, NULL, 0);
    if (c == '{' || c == '[') {
        char close = c == '{' ? '}' : ']';
        j->i++; j_ws(j);
        if (j->i < j->n && j->s[j->i] == close) { j->i++; return 1; }
        for (;;) {
            j_ws(j);
            if (c == '{') {
                if (!j_string(j, NULL, 0)) return 0;
                j_ws(j);
                if (j->i >= j->n || j->s[j->i++] != ':') return 0;
            }
            if (!j_skip(j, depth + 1)) return 0;
            j_ws(j);
            if (j->i >= j->n) return 0;
            char d = j->s[j->i++];
            if (d == ',') continue;
            return d == close;
        }
    }
    /* number / literal */
    size_t st = j->i;
    while (j->i < j->n && strchr("+-.0123456789eEtruefalsn", j->s[j->i]) && j->s[j->i]) j->i++;
    return j->i > st;
}

static int j_number(jr_t *j, double *out) {
    char b[64]; size_t k = 0;
    j_ws(j);
    while (j->i < j->n && k < 63 && strchr("+-.0123456789eE", j->s[j->i]) && j->s[j->i]) b[k++] = j->s[j->i++];
    b[k] = 0;
    if (!k) return 0;
    char *end; double v = strtod(b, &end);
    if (end == b || !isfinite(v)) return 0;
    *out = v; return 1;
}

/* sanitize to valid UTF-8 in-place (invalid bytes -> '?') */
static void utf8_clean(char *s) {
    unsigned char *p = (unsigned char *)s, *o = p;
    while (*p) {
        int n = 0; uint32_t cp = 0;
        if (*p < 0x80) { n = 1; cp = *p; }
        else if ((*p & 0xE0) == 0xC0) { n = 2; cp = *p & 0x1F; }
        else if ((*p & 0xF0) == 0xE0) { n = 3; cp = *p & 0x0F; }
        else if ((*p & 0xF8) == 0xF0) { n = 4; cp = *p & 0x07; }
        int ok = n > 0;
        for (int k = 1; ok && k < n; k++) {
            if ((p[k] & 0xC0) != 0x80) ok = 0; else cp = (cp << 6) | (p[k] & 0x3F);
        }
        if (ok && ((n == 2 && cp < 0x80) || (n == 3 && cp < 0x800) || (n == 4 && (cp < 0x10000 || cp > 0x10FFFF)) ||
                   (cp >= 0xD800 && cp < 0xE000))) ok = 0;
        if (ok) { for (int k = 0; k < n; k++) *o++ = p[k]; p += n; }
        else { *o++ = '?'; p++; while ((*p & 0xC0) == 0x80) p++; }
    }
    *o = 0;
}

/* returns 1 on success (object parsed, has a state) */
static int np_parse(const char *s, size_t n, np_t *r) {
    memset(r, 0, sizeof *r);
    jr_t j = { s, n, 0 };
    j_ws(&j);
    if (j.i >= n || s[j.i] != '{') return 0;
    j.i++; j_ws(&j);
    if (j.i < n && s[j.i] == '}') return 0;
    for (;;) {
        char key[64] = "";
        j_ws(&j);
        if (!j_string(&j, key, sizeof key)) return 0;
        j_ws(&j);
        if (j.i >= n || s[j.i++] != ':') return 0;
        j_ws(&j);
        char *dst = NULL; size_t cap = 0;
        if (!strcmp(key, "source")) { dst = r->source; cap = sizeof r->source; }
        else if (!strcmp(key, "state")) { dst = r->state; cap = sizeof r->state; }
        else if (!strcmp(key, "title")) { dst = r->title; cap = sizeof r->title; }
        else if (!strcmp(key, "artist")) { dst = r->artist; cap = sizeof r->artist; }
        else if (!strcmp(key, "album")) { dst = r->album; cap = sizeof r->album; }
        else if (!strcmp(key, "art")) { dst = r->art; cap = sizeof r->art; }
        if (dst && j.i < n && s[j.i] == '"') {
            if (!j_string(&j, dst, cap)) return 0;
        } else if (!strcmp(key, "updated") && j.i < n && s[j.i] != '"' && s[j.i] != '{' && s[j.i] != '[') {
            double v;
            if (j_number(&j, &v)) { r->updated = v; r->has_updated = 1; }
            else return 0;
        } else if (!j_skip(&j, 1)) return 0;
        j_ws(&j);
        if (j.i >= n) return 0;
        char d = s[j.i++];
        if (d == ',') continue;
        if (d == '}') break;
        return 0;
    }
    utf8_clean(r->source); utf8_clean(r->state); utf8_clean(r->title);
    utf8_clean(r->artist); utf8_clean(r->album);
    return r->state[0] != 0;
}

/* ------------------------------------------------------------------ */
/* now-playing directory poll                                         */
/* ------------------------------------------------------------------ */
typedef struct {
    int valid;       /* 1 playing, 2 paused */
    np_t np;
    time_t art_mtime;
    char key[2200];
} sel_t;

static const char *np_dir_resolve(void) {
    static char d[512];
    if (O.np_dir) return O.np_dir;
    const char *x = getenv("XDG_RUNTIME_DIR");
    if (x && *x && strlen(x) < 400) { snprintf(d, sizeof d, "%s/piplayer", x); return d; }
    return "/run/user/1000/piplayer";
}

static int read_small_file(const char *path, char *buf, size_t cap, size_t *len, double *mtime) {
    int fd = open(path, O_RDONLY | O_CLOEXEC | O_NONBLOCK);
    if (fd < 0) return 0;
    struct stat st;
    if (fstat(fd, &st) < 0 || !S_ISREG(st.st_mode) || st.st_size > (off_t)NP_MAX_FILE) { close(fd); return 0; }
    size_t tot = 0;
    for (;;) {
        ssize_t r = read(fd, buf + tot, cap - tot);
        if (r < 0) { if (errno == EINTR) continue; break; }
        if (r == 0) break;
        tot += r;
        if (tot >= cap) { close(fd); return 0; } /* too big */
    }
    close(fd);
    *len = tot; *mtime = (double)st.st_mtime;
    return 1;
}

static void np_poll(sel_t *out) {
    memset(out, 0, sizeof *out);
    const char *dir = np_dir_resolve();
    DIR *d = opendir(dir);
    if (!d) return;
    static char buf[NP_MAX_FILE + 1];
    double best_t[3] = {-1, -1, -1};
    np_t best[3];
    struct dirent *e;
    int seen = 0;
    while ((e = readdir(d)) && seen < 32) {
        const char *nm = e->d_name;
        size_t l = strlen(nm);
        if (strncmp(nm, "nowplaying-", 11) || l < 17 || strcmp(nm + l - 5, ".json")) continue;
        seen++;
        char path[1024];
        if (snprintf(path, sizeof path, "%s/%s", dir, nm) >= (int)sizeof path) continue;
        size_t len; double mt;
        if (!read_small_file(path, buf, NP_MAX_FILE, &len, &mt)) continue;
        np_t r;
        if (!np_parse(buf, len, &r)) continue;
        int cls = !strcmp(r.state, "playing") ? 1 : !strcmp(r.state, "paused") ? 2 : 0;
        if (!cls) continue;
        double t = r.has_updated && r.updated > 0 ? r.updated : mt;
        if (t > best_t[cls]) { best_t[cls] = t; best[cls] = r; }
    }
    closedir(d);
    int pick = best_t[1] >= 0 ? 1 : (best_t[2] >= 0 ? 2 : 0);
    if (!pick) return;
    out->valid = pick; out->np = best[pick];
    struct stat st;
    if (out->np.art[0] && stat(out->np.art, &st) == 0 && S_ISREG(st.st_mode)) out->art_mtime = st.st_mtime;
    else { out->np.art[0] = 0; }
    snprintf(out->key, sizeof out->key, "%s|%s|%s|%s|%ld", out->np.source, out->np.title, out->np.artist,
             out->np.art, (long)out->art_mtime);
}


/* ------------------------------------------------------------------ */
/* idle hint: device name + YouTube "link with TV code"               */
/* ------------------------------------------------------------------ */
/* Cast receiver writes one "<label>: <digits>" line per service (YouTube, then YouTube Music).
 * Returns 1 and fills out ("123 456 789 012") from the LAST line holding 8..16 digits. */
static int code_parse(const char *s, size_t n, char *out, size_t cap) {
    out[0] = 0;
    size_t i = 0;
    int found = 0;
    char best[40] = "";
    while (i < n) {
        size_t e = i;
        while (e < n && s[e] != '\n') e++;
        const char *line = s + i, *end = s + e;
        const char *colon = NULL;
        for (const char *p = line; p < end; p++) if (*p == ':') colon = p;
        const char *p = colon ? colon + 1 : line;
        char dg[24]; int nd = 0, bad = 0;
        for (; p < end; p++) {
            if (*p >= '0' && *p <= '9') { if (nd < 20) dg[nd++] = *p; else bad = 1; }
            else if (*p == ' ' || *p == '-' || *p == '\t' || *p == '\r') continue;
            else { bad = 1; break; }
        }
        if (!bad && nd >= 8 && nd <= 16) {
            size_t o = 0;
            for (int k = 0; k < nd && o + 2 < sizeof best; k++) {
                if (k && k % 3 == 0) best[o++] = ' ';
                best[o++] = dg[k];
            }
            best[o] = 0; found = 1;
        }
        i = e + 1;
    }
    if (found) snprintf(out, cap, "%s", best);
    return found;
}

static void code_poll(char *out, size_t cap) {
    out[0] = 0;
    const char *x = getenv("XDG_RUNTIME_DIR");
    char path[600];
    if (O.np_dir) snprintf(path, sizeof path, "%s/cast-pairing-code.txt", O.np_dir);
    else if (x && *x && strlen(x) < 400) snprintf(path, sizeof path, "%s/piplayer/cast-pairing-code.txt", x);
    else snprintf(path, sizeof path, "/run/user/1000/piplayer/cast-pairing-code.txt");
    static char b[2049];
    size_t len; double mt;
    if (!read_small_file(path, b, 2048, &len, &mt)) return;
    code_parse(b, len, out, cap);
}

static void device_name(char *out, size_t cap) {
    const char *e = getenv("PIPLAYER_NAME");
    char t[128] = "";
    if (e) snprintf(t, sizeof t, "%.100s", e);
    for (char *p = t; *p; p++) if ((unsigned char)*p < 0x20) *p = ' ';
    utf8_clean(t);
    char *a = t; while (*a == ' ') a++;
    size_t l = strlen(a); while (l && a[l - 1] == ' ') a[--l] = 0;
    snprintf(out, cap, "%s", *a ? a : "PiPlayer");
}

/* ------------------------------------------------------------------ */
/* GL helpers                                                         */
/* ------------------------------------------------------------------ */
static GLuint compile(GLenum type, const char *src, char *log, size_t cap) {
    GLuint s = glCreateShader(type);
    if (!s) { snprintf(log, cap, "could not create shader"); return 0; }
    glShaderSource(s, 1, &src, NULL);
    glCompileShader(s);
    GLint ok = 0; glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        glGetShaderInfoLog(s, (GLsizei)cap, NULL, log);
        glDeleteShader(s);
        return 0;
    }
    return s;
}

static GLuint link_program(const char *vs, const char *fs, const char *const *attribs, int na,
                           char *log, size_t cap, const char *label) {
    GLuint v = compile(GL_VERTEX_SHADER, vs, log, cap);
    if (!v) return 0;
    GLuint f = compile(GL_FRAGMENT_SHADER, fs, log, cap);
    if (!f) { glDeleteShader(v); return 0; }
    GLuint p = glCreateProgram();
    GLint ok = 0;
    if (p) {
        glAttachShader(p, v); glAttachShader(p, f);
        for (int i = 0; i < na; i++) glBindAttribLocation(p, i, attribs[i]);
        glLinkProgram(p);
        glGetProgramiv(p, GL_LINK_STATUS, &ok);
        if (!ok) { glGetProgramInfoLog(p, (GLsizei)cap, NULL, log); glDeleteProgram(p); }
    } else snprintf(log, cap, "could not create program");
    glDeleteShader(v); glDeleteShader(f);
    if (ok && O.check_layers) printf("GPU-PROGRAM %u %s\n", p, label);
    return ok ? p : 0;
}

static GLuint program(const char *vs, const char *fs, const char *const *attribs, int na, const char *label) {
    char log[2048] = "missing GLSL log";
    GLuint p = link_program(vs, fs, attribs, na, log, sizeof log, label);
    if (!p) fprintf(stderr, "orb: built-in GLSL: %s\n", log);
    return p;
}

#define PREC "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n"

/* unit quad -> pixel rect */
static const char *VS_QUAD =
    "#version 100\n"
    "attribute vec2 aPos;\n"
    "uniform vec4 uRect; uniform vec2 uRes; uniform float uFlip;\n"
    "varying vec2 vUV;\n"
    "void main(){\n"
    "  vec2 px = uRect.xy + aPos*uRect.zw;\n"
    "  gl_Position = vec4(px.x/uRes.x*2.0-1.0, 1.0-px.y/uRes.y*2.0, 0.0, 1.0);\n"
    "  vUV = vec2(aPos.x, mix(aPos.y, 1.0-aPos.y, uFlip));\n"
    "}\n";

/* The nebula. Coordinates: orb radius == 1.0, box half-size 1.5. */
static const char *FS_NEBULA =
    "#version 100\n" PREC
    "uniform vec2 uCenter; uniform float uScale;\n"
    "uniform sampler2D uNoise;\n"
    "uniform float uTime, uBass, uMid, uHigh, uEnergy, uDim, uTwist, uBreath, uBeat;\n"
    "float vnoise(vec2 p){\n"
    "  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);\n"
    "  return texture2D(uNoise,(i+f+vec2(256.5))/512.0).r;\n"
    "}\n"
    "const mat2 M = mat2(0.80,0.60,-0.60,0.80);\n"
    "float fbm2(vec2 p){ return (2.0*vnoise(p)+vnoise(M*p*2.03+7.1))/3.0; }\n"
    "float fbm3(vec2 p){ return (6.0*fbm2(p)+vnoise(M*(M*p*2.03+7.1)*2.03+7.1))/7.0; }\n"
    "void main(){\n"
    "  vec2 p = (gl_FragCoord.xy-uCenter)*3.0/uScale;\n"
    "  float r0 = length(p);\n"
    "  float swell = 1.0 + 0.19*uBeat + 0.035*uBass + 0.025*uBreath;\n"
    "  p /= swell;\n"
    "  float r = r0 / swell;\n"
    "  float t = uTime;\n"
    /* swirl: differential rotation + a smoothly varying twist near the core */
    "  float ang = t*0.10 + uTwist*exp(-r*r*4.5) + 1.1*(1.0-smoothstep(0.0,1.3,r));\n"
    "  float cs=cos(ang), sn=sin(ang);\n"
    "  vec2 q = vec2(p.x*cs-p.y*sn, p.x*sn+p.y*cs);\n"
    "  float turb = 0.9 + 0.55*uMid + 0.25*uHigh;\n"
    "  vec2 w1 = vec2(fbm2(q*1.6 + vec2(0.0, t*0.05)), fbm2(q*1.6 + vec2(5.2, 1.3 - t*0.04)));\n"
    "  vec2 w2 = vec2(fbm2(q*1.9 + 2.8*w1*turb + vec2(1.7, 9.2) + t*0.03), fbm2(q*1.9 + 2.8*w1*turb + vec2(8.3, 2.8) - t*0.03));\n"
    "  float f = fbm3(q*2.2 + 2.4*w2*turb + t*0.02);\n"
    /* ragged cloud boundary */
    "  float edge = r + (f-0.5)*0.62 + (w1.x-0.5)*0.25;\n"
    "  float body = 1.0 - smoothstep(0.30, 1.02, edge);\n"
    "  float dens = body*(0.30 + 1.15*f);\n"
    "  float ridge = 1.0 - abs(2.0*w2.y - 1.0); ridge = ridge*ridge*ridge;\n"
    "  vec3 deep = vec3(0.020,0.045,0.26);\n"
    "  vec3 viol = vec3(0.40,0.16,0.88);\n"
    "  vec3 cyan = vec3(0.25,0.62,1.00);\n"
    "  vec3 col = mix(deep, viol, smoothstep(0.25,0.85,w1.x));\n"
    "  col = mix(col, cyan, smoothstep(0.45,0.95,f)*0.75);\n"
    "  col *= dens*1.55;\n"
    "  col += vec3(0.55,0.62,1.0)*ridge*body*(0.22+0.20*uMid+0.18*uHigh);\n"
    "  col += vec3(0.7,0.8,1.0)*pow(f,5.0)*body*(0.35+0.5*uHigh);\n"
    /* luminous core + halo */
    "  float core = exp(-r*r*(15.0 - 4.0*uBeat)) * (0.80 + 1.10*uBeat + 0.10*uBreath);\n"
    "  float halo = exp(-r*r*2.4)*(0.17 + 0.12*uEnergy);\n"
    "  col += vec3(0.62,0.78,1.0)*core + vec3(0.30,0.28,0.95)*halo;\n"
    "  col += vec3(1.0,0.97,1.0)*exp(-r*r*70.0)*(0.55+0.5*uBeat);\n"
    "  col *= (0.82 + 0.38*uEnergy) * uDim;\n"
    "  col = 1.0 - exp(-col*1.25);\n"
    "  col *= 1.0 - smoothstep(1.15, 1.48, r0);\n"
    "  gl_FragColor = vec4(col, 0.0);\n"
    "}\n";

/* Ordered dither is fixed in output pixels. The amplitude is below one
 * 8-bit step and masked away on black, so a starfield stays black. */
static const char *FS_BLIT =
    "#version 100\nprecision mediump float;\n"
    "uniform sampler2D uTex; uniform float uSeed; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  vec3 c=texture2D(uTex,vUV).rgb;\n"
    "  highp vec2 parity=fract(floor(gl_FragCoord.xy)*0.5);\n"
    "  float d=(parity.x + 2.0*parity.y - 0.75)*(1.0/512.0);\n"
    "  gl_FragColor=vec4(max(c+vec3(d*uSeed)*clamp(c*32.0,0.0,1.0),0.0),1.0);\n"
    "}\n";

/* overlay: text / art, premultiplied by shader, normal alpha blending */
static const char *FS_TEX =
    "#version 100\n" PREC
    "uniform sampler2D uTex; uniform float uAlpha; uniform float uRadius; uniform vec2 uPx; uniform vec3 uTint;\n"
    "varying vec2 vUV;\n"
    "void main(){\n"
    "  vec4 c = texture2D(uTex, vUV);\n"
    "  float a = c.a;\n"
    "  if (uRadius > 0.0) {\n"
    "    vec2 q = abs(vUV-0.5)*uPx - (0.5*uPx - vec2(uRadius));\n"
    "    float d = length(max(q,0.0)) + min(max(q.x,q.y),0.0) - uRadius;\n"
    "    a *= clamp(0.5-d, 0.0, 1.0);\n"
    "  }\n"
    "  gl_FragColor = vec4(c.rgb*uTint, a*uAlpha);\n"
    "}\n";

/* stars as points: most are fine dots, a handful are bright with a soft halo and a colour tint */
static const char *VS_STAR =
    "#version 100\n"
    "attribute vec4 aStar; attribute float aSize;\n"
    "uniform float uTime, uHigh, uDim, uPx;\n"
    "varying vec3 vC; varying float vHalo;\n"
    "void main(){\n"
    "  float tw = 0.70 + 0.30*sin(uTime*(0.6+aSize*0.18) + aStar.z*6.2831);\n"
    "  float b = aStar.w*tw*(1.0+0.35*uHigh)*uDim;\n"
    "  float k = fract(aStar.z*37.17);\n"            /* tint: blue-white .. warm-white */
    "  vC = mix(vec3(0.62,0.78,1.0), vec3(1.0,0.90,0.72), smoothstep(0.55,0.95,k))*b;\n"
    "  vHalo = smoothstep(4.0, 9.0, aSize);\n"
    "  gl_Position = vec4(aStar.xy, 0.0, 1.0);\n"
    "  gl_PointSize = aSize*uPx;\n"
    "}\n";
static const char *FS_STAR =
    "#version 100\n" PREC
    "varying vec3 vC; varying float vHalo;\n"
    "void main(){\n"
    "  float d = length(gl_PointCoord-0.5)*2.0;\n"
    "  float fall = clamp(1.0-d, 0.0, 1.0);\n"
    "  float core = exp(-d*d*mix(9.0, 90.0, vHalo));\n"
    "  float halo = fall*fall*0.42*vHalo;\n"
    "  float a = core + halo;\n"
    "  gl_FragColor = vec4(mix(vC, vec3(1.0)*dot(vC, vec3(0.33)), 0.5*core*vHalo)*a*1.6, 1.0);\n"
    "}\n";

/* shooting star: glowing head, tapered fading tail. Varying vP = (px behind head, across -1..1) */
static const char *VS_STREAK =
    "#version 100\n"
    "attribute vec2 aPos;\n"
    "uniform vec2 uHead, uDir, uRes; uniform float uLen, uWidth;\n"
    "varying vec2 vP;\n"
    "void main(){\n"
    "  vec2 perp = vec2(-uDir.y, uDir.x);\n"
    "  float across = aPos.y*2.0-1.0;\n"
    "  float fw = uWidth*4.0;\n"                       /* room for the head glow ahead of the head */
    "  float back = aPos.x*(uLen+fw) - fw;\n"
    "  vec2 px = uHead - uDir*back + perp*across*uWidth*4.0;\n"
    "  gl_Position = vec4(px.x/uRes.x*2.0-1.0, 1.0-px.y/uRes.y*2.0, 0.0, 1.0);\n"
    "  vP = vec2(back, across);\n"
    "}\n";
static const char *FS_STREAK =
    "#version 100\n" PREC
    "uniform float uAlpha, uLen, uWidth; varying vec2 vP;\n"
    "void main(){\n"
    "  float t = clamp(vP.x/uLen, 0.0, 1.0);\n"
    "  float ac = abs(vP.y)*4.0;\n"                    /* in units of uWidth */
    "  float taper = mix(1.0, 0.25, t);\n"
    "  float line = exp(-ac*ac/(taper*taper*1.2));\n"
    "  float glow = exp(-ac*ac/(taper*taper*7.0))*0.35;\n"
    "  float along = pow(1.0-t, 1.7)*smoothstep(-uWidth, uWidth*1.5, vP.x);\n"
    "  vec2 hv = vec2(vP.x, vP.y*uWidth*4.0)/uWidth;\n"
    "  float head = exp(-dot(hv,hv)/5.0);\n"
    "  vec3 tail = mix(vec3(0.50,0.68,1.0), vec3(0.95,0.97,1.0), pow(1.0-t, 3.0));\n"
    "  vec3 c = tail*(line*1.15+glow)*along + vec3(1.0,0.97,0.92)*head*1.4;\n"
    "  gl_FragColor = vec4(c*uAlpha, 1.0);\n"
    "}\n";

/* ------------------------------------------------------------------ */
/* program state                                                      */
/* ------------------------------------------------------------------ */
typedef struct { GLuint prog; GLint u[16]; } prog_t;

static prog_t P_neb, P_blit, P_tex, P_star, P_streak, P_shape, P_plate, P_atmosphere, P_scrim, P_hand, P_weather, P_flow, P_flow_composite;
static GLuint vbo_quad, vbo_star, vbo_weather;
typedef struct { GLuint fbo, tex; int w, h; } target_t;
static GLuint spectrum_tex, nebula_noise;
#define NSTARS 1500

#define UL(pr, name) glGetUniformLocation((pr).prog, name)

static void target_free(target_t *target) {
    glDeleteFramebuffers(1, &target->fbo);
    glDeleteTextures(1, &target->tex);
    *target = (target_t){0};
}

static void texture_parameters(void) {
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
}

/* Bake the original value-noise lattice once. Bilinear filtering supplies
 * its four-way interpolation after the shader smooths the fractional part. */
static void nebula_noise_init(void) {
    static uint8_t pixels[512 * 512];
    for (int y = 0; y < 512; y++) {
        float b = (y - 256) * 0.1031f;
        b -= floorf(b);
        for (int x = 0; x < 512; x++) {
            float a = (x - 256) * 0.1031f;
            a -= floorf(a);
            float d = a * (b + 33.33f) + b * (a + 33.33f) + a * (a + 33.33f);
            float value = (a + b + 2.f * d) * (a + d);
            pixels[y * 512 + x] = (uint8_t)lroundf((value - floorf(value)) * 255.f);
        }
    }
    glGenTextures(1, &nebula_noise);
    glBindTexture(GL_TEXTURE_2D, nebula_noise);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_LUMINANCE, 512, 512, 0, GL_LUMINANCE, GL_UNSIGNED_BYTE, pixels);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
}

static int target_resize(target_t *target, int w, int h) {
    if (w == target->w && h == target->h && target->fbo) return 1;
    target_t next = {.w = w, .h = h};
    glActiveTexture(GL_TEXTURE0);
    glGenTextures(1, &next.tex);
    glBindTexture(GL_TEXTURE_2D, next.tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
    texture_parameters();
    glGenFramebuffers(1, &next.fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, next.fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, next.tex, 0);
    GLenum status = glCheckFramebufferStatus(GL_FRAMEBUFFER);
    GLenum err = glGetError();
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    if (!next.fbo || status != GL_FRAMEBUFFER_COMPLETE || err != GL_NO_ERROR) {
        fprintf(stderr, "orb: render target %dx%d failed (FBO 0x%x, GL 0x%x)\n", w, h, status, err);
        target_free(&next);
        return 0;
    }
    target_free(target);
    *target = next;
    return 1;
}

/* Premultiplied plate with one moving noise sample. uMotion is zero for
 * live layers, whose own shader has already animated the emission. */
static const char *FS_PLATE =
    "#version 100\nprecision mediump float;\n"
    "uniform sampler2D uImage,uNoise; uniform vec2 uDrift;\n"
    "uniform float uDim,uMotion,uPulse,uWarp; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  vec4 c=texture2D(uImage,vUV);\n"
    "  float heat=texture2D(uNoise,vUV*0.14+uDrift).r - 0.5;\n"
    "  float flame=clamp((c.r-c.b)*2.0,0.0,1.0)*clamp(c.r*2.0-0.65,0.0,1.0);\n"
    "  highp vec2 d=vec2(heat,heat*0.3)*(flame*uWarp);\n"
    "  c=texture2D(uImage,vUV+d);\n"
    "  float emit=clamp(max(max(c.r,c.g),c.b)*1.55,0.0,1.0);\n"
    "  gl_FragColor=vec4(c.rgb*uDim*(1.0+emit*(uPulse+heat*uMotion)),c.a);\n"
    "}\n";

static const char *FS_ATMOSPHERE =
    "#version 100\nprecision mediump float;\n"
    "uniform sampler2D uImage,uNoise; uniform vec2 uDrift;\n"
    "uniform float uDim,uMotion,uWarp,uPulse; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  vec2 plume=texture2D(uNoise,vUV*0.014+uDrift).rg;\n"
    "  float n=plume.r-0.5;\n"
    "  float top=vUV.y*vUV.y;\n"
    "  highp vec2 q=vUV+vec2(n,n*0.35)*uWarp*top;\n"
    "  vec3 c=texture2D(uImage,q).rgb;\n"
    "  float glow=clamp(max(max(c.r,c.g),c.b),0.0,1.0);\n"
    "  c*=uDim*(1.0+glow*(n*uMotion+uPulse));\n"
    "  gl_FragColor=vec4(c,1.0);\n"
    "}\n";

/* A reduced-resolution flow map drives the aurora and flames. The RGB
 * backdrop below it keeps the shoreline, stars and brickwork native. */
static const char *FS_FLOW =
    "#version 100\nprecision mediump float;\n"
    "uniform sampler2D uNoise; uniform highp vec2 uAnimation; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  highp float t=uAnimation.x, fire=uAnimation.y;\n"
    "  highp vec2 p=vUV*mix(vec2(0.054,0.010),vec2(0.052,0.045),fire);\n"
    "  p+=vec2(t*(0.002+0.003*fire),-t*(0.001+0.031*fire));\n"
    "  vec2 n=texture2D(uNoise,p).rg;\n"
    "  n=mix(n,texture2D(uNoise,p*2.03+vec2(0.31,0.13)).gr,0.27);\n"
    "  float mask=mix(smoothstep(0.31,0.53,vUV.y),\n"
    "                 smoothstep(0.54,0.35,vUV.y)*smoothstep(0.07,0.17,vUV.y),fire);\n"
    "  gl_FragColor=vec4(n,mask,1.0);\n"
    "}\n";

static const char *FS_FLOW_COMPOSITE =
    "#version 100\nprecision mediump float;\n"
    "uniform sampler2D uImage,uFlow; uniform vec4 uLight; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  vec3 c=texture2D(uImage,vUV).rgb;\n"
    "  vec3 f=texture2D(uFlow,vUV).rgb;\n"
    "  float chroma=mix(max(c.g,c.b)-c.r,c.r-c.b,uLight.w);\n"
    "  float m=f.b*smoothstep(0.035,0.24,chroma);\n"
    "  m*=mix(1.0,smoothstep(0.26,0.65,c.r),uLight.w);\n"
    "  vec2 n=f.rg-0.5;\n"
    "  highp vec2 p=vUV+vec2(n.x,n.y*1.65)*m*uLight.z;\n"
    "  c=texture2D(uImage,p).rgb;\n"
    "  gl_FragColor=vec4(c*uLight.x*(1.0+m*(n.x*0.6+uLight.y)),1.0);\n"
    "}\n";

/* A few hundred small quads replace full-screen procedural particle
 * loops. Seeds are static, positions and brightness are vertex work. */
static const char *VS_WEATHER =
    "#version 100\nattribute vec4 aPos; uniform vec4 uWeather; uniform float uScale;\n"
    "varying mediump vec4 vLight;\n"
    "void main(){\n"
    "  float t=uWeather.x, depth=aPos.z;\n"
    "  vec2 p; float size;\n"
    "  if (uWeather.w < 1.5) {\n"
    "    p.y=fract(aPos.y-t*(0.045+0.055*depth));\n"
    "    p.x=fract(aPos.x+t*0.012+sin(p.y*6.0+t*0.7+aPos.w*6.28)*(0.009+0.02*uWeather.y));\n"
    "    size=1.5+9.9*depth*depth;\n"
    "    vLight=vec4(0.82,0.89,1.0,(0.37+0.35*depth)*uWeather.z);\n"
    "  } else {\n"
    "    float slot=floor(aPos.w*3.0);\n"
    "    float stamp=(t+slot*2.2+1.85)/(4.9+0.36*slot);\n"
    "    float age=fract(stamp)*(4.9+0.36*slot)-0.85;\n"
    "    float seed=floor(stamp)+slot*3.7;\n"
    "    float x=0.15+slot*0.35+0.07*sin(seed*2.2);\n"
    "    float y=0.58+0.16*sin(seed*3.5);\n"
    "    float angle=aPos.x*6.2831853;\n"
    "    vec2 d=vec2(cos(angle)*0.63,sin(angle));\n"
    "    float r=(0.060+0.18*aPos.y)*(1.0-exp(-max(age,0.0)*1.35));\n"
    "    p=vec2(x,y)+d*r-vec2(0.0,0.02*age*age);\n"
    "    vec3 amber=vec3(1.0,0.68,0.33), rose=vec3(1.0,0.33,0.58), blue=vec3(0.46,0.76,1.0);\n"
    "    vec3 hue=mix(mix(amber,rose,aPos.y),blue,step(0.65,depth)*0.7);\n"
    "    size=1.3+4.5*depth;\n"
    "    float fire=smoothstep(0.0,0.14,age)*(1.0-smoothstep(1.0,2.8,age));\n"
    "    vLight=vec4(hue,fire*(0.43+0.42*depth)*(1.0+0.5*uWeather.y)*uWeather.z);\n"
    "    if (age < 0.0) {\n"
    "      p=vec2(x, mix(0.16,y,1.0-age*age/0.7225)-aPos.y*0.045);\n"
    "      vLight=vec4(amber,step(depth,0.045)*uWeather.z*(1.0-aPos.y)*0.55);\n"
    "    }\n"
    "  }\n"
    "  if (vLight.a < 0.01) p=vec2(-1.0);\n"
    "  gl_Position=vec4(p*2.0-1.0,0.0,1.0); gl_PointSize=clamp(size*uScale,1.0,13.0);\n"
    "}\n";
static const char *FS_WEATHER =
    "#version 100\nprecision mediump float; varying mediump vec4 vLight;\n"
    "void main(){ vec2 p=gl_PointCoord*2.0-1.0;\n"
    "  float a=max(0.0,1.0-dot(p,p)); gl_FragColor=vec4(vLight.rgb*(a*a*vLight.a),0.0); }\n";

static const char *FS_SCRIM =
    "#version 100\nprecision mediump float;\n"
    "uniform vec4 uColor; varying highp vec2 vUV;\n"
    "void main(){ gl_FragColor=vec4(uColor.rgb,uColor.a*smoothstep(0.0,1.0,vUV.y)); }\n";

static const char *FS_HAND =
    "#version 100\nprecision mediump float;\n"
    "uniform vec2 uBounds,uDir; uniform vec4 uHand; uniform float uMiddle; uniform vec3 uMetal; varying highp vec2 vUV;\n"
    "void main(){\n"
    "  vec2 p=(vUV-0.5)*uBounds;\n"
    "  float x=dot(p,vec2(-uDir.y,uDir.x)), y=dot(p,uDir)+uMiddle;\n"
    "  float tip=clamp(y/uHand.x,0.0,1.0);\n"
    "  float edge=max(max(-uHand.y-y,y-uHand.x),abs(x)-uHand.z*(1.0-0.86*tip));\n"
    "  float a=clamp(0.5-edge,0.0,1.0);\n"
    "  gl_FragColor=vec4(uMetal*mix(0.61,1.0,step(0.0,x))*uHand.w*a,a);\n"
    "}\n";

static const char *FS_SHAPE =
    "#version 100\n" PREC
    "uniform vec4 uColor; uniform vec2 uPx; uniform float uRadius, uShape; varying vec2 vUV;\n"
    "void main(){\n"
    "  float a = 1.0;\n"
    "  if (uShape > 0.5) a = smoothstep(0.0,1.0,vUV.y);\n"
    "  else if (uRadius > 0.0) {\n"
    "    vec2 q = abs(vUV-0.5)*uPx - (0.5*uPx-vec2(uRadius));\n"
    "    a = clamp(0.5-(length(max(q,0.0))+min(max(q.x,q.y),0.0)-uRadius),0.0,1.0);\n"
    "  }\n"
    "  gl_FragColor = vec4(uColor.rgb, uColor.a*a);\n"
    "}\n";

static int gl_init(void) {
    static const char *qa[] = {"aPos"};
    static const char *sa[] = {"aStar", "aSize"};
    P_neb.prog = program(VS_QUAD, FS_NEBULA, qa, 1, "objects/nebula-orb");
    P_blit.prog = program(VS_QUAD, FS_BLIT, qa, 1, "passes/upscale");
    P_tex.prog = program(VS_QUAD, FS_TEX, qa, 1, "passes/ui-texture");
    P_star.prog = program(VS_STAR, FS_STAR, sa, 2, "backgrounds/starfield");
    P_streak.prog = program(VS_STREAK, FS_STREAK, qa, 1, "passes/star-streak");
    P_plate.prog = program(VS_QUAD, FS_PLATE, qa, 1, "passes/visualizer-plate");
    P_atmosphere.prog = program(VS_QUAD, FS_ATMOSPHERE, qa, 1, "passes/background-plate");
    P_flow.prog = program(VS_QUAD, FS_FLOW, qa, 1, "passes/atmosphere-flow");
    P_flow_composite.prog = program(VS_QUAD, FS_FLOW_COMPOSITE, qa, 1, "passes/flow-composite");
    P_weather.prog = program(VS_WEATHER, FS_WEATHER, qa, 1, "passes/weather-particles");
    P_scrim.prog = program(VS_QUAD, FS_SCRIM, qa, 1, "passes/scrim");
    P_hand.prog = program(VS_QUAD, FS_HAND, qa, 1, "passes/clock-hand");
    P_shape.prog = program(VS_QUAD, FS_SHAPE, qa, 1, "passes/ui-shape");
    if (!P_neb.prog || !P_blit.prog || !P_tex.prog || !P_star.prog ||
        !P_streak.prog || !P_shape.prog || !P_plate.prog || !P_atmosphere.prog || !P_scrim.prog || !P_hand.prog || !P_weather.prog || !P_flow.prog || !P_flow_composite.prog) return 0;
    prog_t *plates[] = {&P_plate, &P_atmosphere};
    for (size_t i = 0; i < sizeof plates / sizeof plates[0]; i++) {
        prog_t *p = plates[i];
        p->u[0] = UL(*p, "uRect"); p->u[1] = UL(*p, "uRes"); p->u[2] = UL(*p, "uFlip");
        p->u[3] = UL(*p, "uImage"); p->u[4] = UL(*p, "uNoise");
        p->u[5] = UL(*p, "uDrift"); p->u[6] = UL(*p, "uDim");
        p->u[7] = UL(*p, "uMotion"); p->u[8] = UL(*p, "uPulse"); p->u[9] = UL(*p, "uWarp");
    }
    P_flow.u[0] = UL(P_flow, "uRect"); P_flow.u[1] = UL(P_flow, "uRes");
    P_flow.u[2] = UL(P_flow, "uFlip"); P_flow.u[3] = UL(P_flow, "uNoise");
    P_flow.u[4] = UL(P_flow, "uAnimation");
    P_flow_composite.u[0] = UL(P_flow_composite, "uRect");
    P_flow_composite.u[1] = UL(P_flow_composite, "uRes");
    P_flow_composite.u[2] = UL(P_flow_composite, "uFlip");
    P_flow_composite.u[3] = UL(P_flow_composite, "uImage");
    P_flow_composite.u[4] = UL(P_flow_composite, "uFlow");
    P_flow_composite.u[5] = UL(P_flow_composite, "uLight");
    P_weather.u[0] = UL(P_weather, "uWeather"); P_weather.u[1] = UL(P_weather, "uScale");
    P_scrim.u[0] = UL(P_scrim, "uRect"); P_scrim.u[1] = UL(P_scrim, "uRes");
    P_scrim.u[2] = UL(P_scrim, "uFlip"); P_scrim.u[3] = UL(P_scrim, "uColor");
    P_hand.u[0] = UL(P_hand, "uRect"); P_hand.u[1] = UL(P_hand, "uRes");
    P_hand.u[2] = UL(P_hand, "uFlip"); P_hand.u[3] = UL(P_hand, "uBounds");
    P_hand.u[4] = UL(P_hand, "uDir"); P_hand.u[5] = UL(P_hand, "uHand");
    P_hand.u[6] = UL(P_hand, "uMetal"); P_hand.u[7] = UL(P_hand, "uMiddle");
    P_shape.u[0] = UL(P_shape, "uRect"); P_shape.u[1] = UL(P_shape, "uRes");
    P_shape.u[2] = UL(P_shape, "uFlip");
    P_shape.u[3] = UL(P_shape, "uColor"); P_shape.u[4] = UL(P_shape, "uPx");
    P_shape.u[5] = UL(P_shape, "uRadius"); P_shape.u[6] = UL(P_shape, "uShape");
    glGenTextures(1, &spectrum_tex);
    glBindTexture(GL_TEXTURE_2D, spectrum_tex);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 64, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, A.spectrum);
    texture_parameters();

    P_neb.u[0] = UL(P_neb, "uRect"); P_neb.u[1] = UL(P_neb, "uRes"); P_neb.u[2] = UL(P_neb, "uFlip");
    P_neb.u[3] = UL(P_neb, "uCenter"); P_neb.u[12] = UL(P_neb, "uScale"); P_neb.u[4] = UL(P_neb, "uTime"); P_neb.u[5] = UL(P_neb, "uBass");
    P_neb.u[6] = UL(P_neb, "uMid"); P_neb.u[7] = UL(P_neb, "uHigh"); P_neb.u[8] = UL(P_neb, "uEnergy");
    P_neb.u[9] = UL(P_neb, "uDim"); P_neb.u[10] = UL(P_neb, "uTwist"); P_neb.u[11] = UL(P_neb, "uBreath");
    P_neb.u[13] = UL(P_neb, "uNoise"); P_neb.u[14] = UL(P_neb, "uBeat");
    nebula_noise_init();
    P_blit.u[0] = UL(P_blit, "uRect"); P_blit.u[1] = UL(P_blit, "uRes"); P_blit.u[2] = UL(P_blit, "uFlip");
    P_blit.u[3] = UL(P_blit, "uTex"); P_blit.u[4] = UL(P_blit, "uSeed");
    P_tex.u[0] = UL(P_tex, "uRect"); P_tex.u[1] = UL(P_tex, "uRes"); P_tex.u[2] = UL(P_tex, "uFlip");
    P_tex.u[3] = UL(P_tex, "uTex"); P_tex.u[4] = UL(P_tex, "uAlpha"); P_tex.u[5] = UL(P_tex, "uRadius");
    P_tex.u[6] = UL(P_tex, "uPx"); P_tex.u[7] = UL(P_tex, "uTint");
    P_star.u[0] = UL(P_star, "uTime"); P_star.u[1] = UL(P_star, "uHigh"); P_star.u[2] = UL(P_star, "uDim");
    P_star.u[3] = UL(P_star, "uPx");
    P_streak.u[0] = UL(P_streak, "uHead"); P_streak.u[1] = UL(P_streak, "uDir"); P_streak.u[2] = UL(P_streak, "uRes");
    P_streak.u[3] = UL(P_streak, "uLen"); P_streak.u[4] = UL(P_streak, "uWidth"); P_streak.u[5] = UL(P_streak, "uAlpha");

    static const float quad[8] = {0, 0, 1, 0, 0, 1, 1, 1};
    glGenBuffers(1, &vbo_quad);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_quad);
    glBufferData(GL_ARRAY_BUFFER, sizeof quad, quad, GL_STATIC_DRAW);

    /* stars: x,y,phase,brightness, size */
    static float st[NSTARS * 5];
    uint32_t save = rng_state; rng_state = 0xC0FFEE11u;
    for (int i = 0; i < NSTARS; i++) {
        float b = rndf();
        float x = rndf() * 2 - 1, y = rndf() * 2 - 1;
        /* keep the big haloed stars off the orb so it stays the focal point */
        while (b > 0.93f && hypotf(x * 1.6f, y) < 0.62f) { x = rndf() * 2 - 1; y = rndf() * 2 - 1; }
        st[i * 5 + 0] = x;
        st[i * 5 + 1] = y;
        st[i * 5 + 2] = rndf();
        st[i * 5 + 3] = 0.32f + 0.68f * b * b + 0.1f * rndf();
        st[i * 5 + 4] = b > 0.975f ? 22.f : (b > 0.93f ? 13.f : (b > 0.7f ? 3.2f : 2.2f));
    }
    float particles[GPU_WEATHER_POINTS * 4];
    rng_state = 0xAB89117u;
    for (size_t i = 0; i < sizeof particles / sizeof *particles; i++) particles[i] = rndf();
    glGenBuffers(1, &vbo_weather);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_weather);
    glBufferData(GL_ARRAY_BUFFER, sizeof particles, particles, GL_STATIC_DRAW);
    rng_state = save;
    glGenBuffers(1, &vbo_star);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_star);
    glBufferData(GL_ARRAY_BUFFER, sizeof st, st, GL_STATIC_DRAW);
    glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE); glDisable(GL_DITHER);
    return 1;
}

static void bind_quad(void) {
    glBindBuffer(GL_ARRAY_BUFFER, vbo_quad);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, 0);
    glDisableVertexAttribArray(1);
}
static void draw_quad(void) { glDrawArrays(GL_TRIANGLE_STRIP, 0, 4); }

/* ------------------------------------------------------------------ */
/* text / overlay                                                     */
/* ------------------------------------------------------------------ */
typedef struct { GLuint tex; int w, h; } tex_t;

static tex_t tex_from_surface(SDL_Surface *s) {
    tex_t t = {0, 0, 0};
    if (!s) return t;
    SDL_Surface *c = s->format->format == SDL_PIXELFORMAT_RGBA32 ? s : SDL_ConvertSurfaceFormat(s, SDL_PIXELFORMAT_RGBA32, 0);
    if (!c) return t;
    glGenTextures(1, &t.tex);
    glBindTexture(GL_TEXTURE_2D, t.tex);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    if (SDL_MUSTLOCK(c)) SDL_LockSurface(c);
    /* repack if pitch != w*4 */
    if (c->pitch == c->w * 4) {
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, c->w, c->h, 0, GL_RGBA, GL_UNSIGNED_BYTE, c->pixels);
    } else {
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, c->w, c->h, 0, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
        for (int y = 0; y < c->h; y++)
            glTexSubImage2D(GL_TEXTURE_2D, 0, 0, y, c->w, 1, GL_RGBA, GL_UNSIGNED_BYTE, (uint8_t *)c->pixels + (size_t)y * c->pitch);
    }
    if (SDL_MUSTLOCK(c)) SDL_UnlockSurface(c);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    t.w = c->w; t.h = c->h;
    if (c != s) SDL_FreeSurface(c);
    return t;
}
static void tex_free(tex_t *t) { if (t->tex) glDeleteTextures(1, &t->tex); t->tex = 0; t->w = t->h = 0; }

static TTF_Font *f_title, *f_artist, *f_title_cjk, *f_artist_cjk, *f_small, *f_name, *f_label;
static int have_fonts = 0;

static void fonts_close(void) {
    TTF_Font **fonts[] = {&f_title, &f_artist, &f_title_cjk, &f_artist_cjk, &f_small, &f_name, &f_label};
    for (size_t i = 0; i < sizeof fonts / sizeof *fonts; i++) {
        if (*fonts[i]) TTF_CloseFont(*fonts[i]);
        *fonts[i] = NULL;
    }
    have_fonts = 0;
}

static TTF_Font *open_first(const char *const *paths, int px) {
    for (; *paths; paths++) {
        if (access(*paths, R_OK) == 0) {
            TTF_Font *f = TTF_OpenFont(*paths, px);
            if (f) return f;
        }
    }
    return NULL;
}

static const char *title_p[] = {"/usr/share/fonts/opentype/inter/Inter-Medium.otf",
    "/usr/share/fonts/truetype/inter/InterVariable.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", NULL};
static const char *art_p[] = {"/usr/share/fonts/opentype/inter/Inter-Regular.otf",
    "/usr/share/fonts/truetype/inter/InterVariable.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", NULL};
static const char *cjk_p[] = {"/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf",
    "/usr/share/fonts-droid-fallback/truetype/DroidSansFallback.ttf", NULL};

static void fonts_open(int H) {
    int tp = (int)(H * 0.031f), ap = (int)(H * 0.021f);
    if (tp < 12) tp = 12;
    if (ap < 10) ap = 10;
    f_title = open_first(title_p, tp);
    f_artist = open_first(art_p, ap);
    { int sp = (int)(H * 0.0175f); f_small = open_first(art_p, sp < 9 ? 9 : sp); }
    { int np_ = (int)(H * 0.046f); f_name = open_first(title_p, np_ < 14 ? 14 : np_); }
    { int lp = (int)(H * 0.0215f); f_label = open_first(title_p, lp < 10 ? 10 : lp); }
    f_title_cjk = open_first(cjk_p, tp);
    f_artist_cjk = open_first(cjk_p, ap);
    have_fonts = f_title && f_artist && f_small && f_name && f_label;
    if (!have_fonts) fprintf(stderr, "orb: no usable font found; overlay text disabled\n");
}

static int cp_is_wide(const unsigned char *p) { return *p >= 0xE3; } /* U+3000+ and astral: use CJK font */

/* split into runs of the same font class; returns number of runs (max 64). */
typedef struct { const char *s; int len; int wide; } run_t;
static int split_runs(const char *t, run_t *r, int max) {
    int n = 0;
    const unsigned char *p = (const unsigned char *)t;
    while (*p && n < max) {
        const unsigned char *st = p;
        int wd = cp_is_wide(p);
        do { p++; while ((*p & 0xC0) == 0x80) p++; } while (*p && cp_is_wide(p) == wd);
        r[n].s = (const char *)st; r[n].len = (int)(p - st); r[n].wide = wd; n++;
    }
    return n;
}

static int measure(const char *t, TTF_Font *f, TTF_Font *cjk, int *hout) {
    run_t r[64]; int n = split_runs(t, r, 64), tot = 0, hh = 0;
    for (int i = 0; i < n; i++) {
        char b[1130]; int l = r[i].len < 1129 ? r[i].len : 1129;
        memcpy(b, r[i].s, l); b[l] = 0;
        TTF_Font *ff = r[i].wide && cjk ? cjk : f;
        int w, h;
        if (TTF_SizeUTF8(ff, b, &w, &h) != 0) return -1;
        tot += w; if (h > hh) hh = h;
    }
    *hout = hh;
    return tot;
}

/* render a single-line string (mixed fonts), truncated with an ellipsis to max_w pixels */
static tex_t render_line(const char *text, TTF_Font *f, TTF_Font *cjk, int max_w, SDL_Color col) {
    tex_t none = {0, 0, 0};
    if (!text[0] || !f) return none;
    char buf[1140], tmp[1130];
    snprintf(buf, sizeof buf, "%s", text);
    int h = 0, w = measure(buf, f, cjk, &h);
    if (w < 0) return none;
    int len = (int)strlen(buf), guard = 0;
    while (w > max_w && len > 1 && guard++ < 1100) {
        len--;
        while (len > 0 && ((unsigned char)buf[len] & 0xC0) == 0x80) len--;
        buf[len] = 0;
        snprintf(tmp, sizeof tmp, "%s\xE2\x80\xA6", buf);
        w = measure(tmp, f, cjk, &h);
        if (w < 0) return none;
        if (w <= max_w) { snprintf(buf, sizeof buf, "%s", tmp); break; }
    }
    if (w <= 0 || h <= 0 || w > 8192) return none;
    SDL_Surface *dst = SDL_CreateRGBSurfaceWithFormat(0, w, h, 32, SDL_PIXELFORMAT_RGBA32);
    if (!dst) return none;
    SDL_FillRect(dst, NULL, 0);
    run_t r[64]; int n = split_runs(buf, r, 64), x = 0;
    for (int i = 0; i < n; i++) {
        char b[1130]; int l = r[i].len < 1129 ? r[i].len : 1129;
        memcpy(b, r[i].s, l); b[l] = 0;
        TTF_Font *ff = r[i].wide && cjk ? cjk : f;
        SDL_Surface *s = TTF_RenderUTF8_Blended(ff, b, col);
        if (!s) continue;
        SDL_SetSurfaceBlendMode(s, SDL_BLENDMODE_NONE);
        SDL_Rect d = {x, (h - s->h) / 2, 0, 0};
        SDL_BlitSurface(s, NULL, dst, &d);
        x += s->w;
        SDL_FreeSurface(s);
    }
    tex_t t = tex_from_surface(dst);
    SDL_FreeSurface(dst);
    return t;
}

/* Quantize into RGB buckets, then average the winning cluster rather
 * than making a flat average of unrelated cover colors. */
static void art_color(SDL_Surface *s, float rgb[3]) {
    struct { float weight, rgb[3]; } bins[512] = {0};
    int best = 0;
    if (SDL_MUSTLOCK(s) && SDL_LockSurface(s)) return;
    for (int y = 0; y < s->h; y += 3) {
        const uint8_t *row = (const uint8_t *)s->pixels + y * s->pitch;
        for (int x = 0; x < s->w; x += 3) {
            const uint8_t *px = row + x * 4;
            int k = ((px[0] >> 5) << 6) | ((px[1] >> 5) << 3) | (px[2] >> 5);
            float high = fmaxf(px[0], fmaxf(px[1], px[2])) / 255.f;
            float low = fminf(px[0], fminf(px[1], px[2])) / 255.f;
            float weight = (px[3] / 255.f) * (0.3f + high - low) * (0.25f + high);
            bins[k].weight += weight;
            for (int i = 0; i < 3; i++) bins[k].rgb[i] += weight * px[i] / 255.f;
            if (bins[k].weight > bins[best].weight) best = k;
        }
    }
    if (SDL_MUSTLOCK(s)) SDL_UnlockSurface(s);
    if (bins[best].weight > 0.f)
        for (int i = 0; i < 3; i++) rgb[i] = bins[best].rgb[i] / bins[best].weight;
}

static SDL_Surface *decode_art(const char *path, int target, float rgb[3]) {
    struct stat st;
    if (stat(path, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size > 8 * 1024 * 1024 || st.st_size < 16) return NULL;
    SDL_RWops *rw = SDL_RWFromFile(path, "rb");
    if (!rw) return NULL;
    if (!IMG_isJPG(rw) && !IMG_isPNG(rw)) { SDL_RWclose(rw); return NULL; }
    SDL_Surface *img = IMG_Load_RW(rw, 1);
    if (!img) return NULL;
    int side = img->w < img->h ? img->w : img->h;
    if (side < 1 || img->w > 16384 || img->h > 16384) { SDL_FreeSurface(img); return NULL; }
    SDL_Rect src = {(img->w - side) / 2, (img->h - side) / 2, side, side};
    SDL_Surface *dst = SDL_CreateRGBSurfaceWithFormat(0, target, target, 32, SDL_PIXELFORMAT_RGBA32);
    if (dst) {
        SDL_SetSurfaceBlendMode(img, SDL_BLENDMODE_NONE);
        SDL_Rect dr = {0, 0, target, target};
        if (SDL_BlitScaled(img, &src, dst, &dr) == 0) art_color(dst, rgb);
        else {
            SDL_FreeSurface(dst);
            dst = NULL;
        }
    }
    SDL_FreeSurface(img);
    return dst;
}

/* ------------------------------------------------------------------ */
/* idle "how to connect" panel                                        */
/* ------------------------------------------------------------------ */
/* Shown after a few idle seconds: the device name on top, one small column per way to
 * connect along the bottom. A column only exists when that service is installed, so a
 * stripped-down image just shows fewer columns (or only the name). */
enum { SRC_YOUTUBE, SRC_SPOTIFY, SRC_AIRPLAY, SRC_BLUETOOTH, SRC_UPNP, SRC_BROWSER, SRC_COUNT, ICON_LEFT, ICON_RIGHT, ICON_POINTER, ICON_PLAY, ICON_CHECK };
static const char *const SRC_KEY[SRC_COUNT] = {"youtube", "spotify", "airplay", "bluetooth", "upnp", "browser"};

static int unit_installed(const char *name) {
    static const char *const dirs[] = {"/etc/systemd/user", "/etc/systemd/system",
                                       "/usr/lib/systemd/user", "/usr/lib/systemd/system", NULL};
    char p[300];
    for (int i = 0; dirs[i]; i++) {
        snprintf(p, sizeof p, "%s/%s.service", dirs[i], name);
        if (access(p, F_OK) == 0) return 1;
    }
    return 0;
}

/* Tiny bounded lookup of `"key": true|false` in a small JSON-ish buffer (NUL-terminated).
 * Returns 1/0, or -1 when the key is absent or not a boolean. */
static int json_flag(const char *buf, const char *key) {
    char pat[40];
    snprintf(pat, sizeof pat, "\"%.30s\"", key);
    const char *p = strstr(buf, pat);
    if (!p) return -1;
    p += strlen(pat);
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    if (*p != ':') return -1;
    p++;
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    if (!strncmp(p, "true", 4)) return 1;
    if (!strncmp(p, "false", 5)) return 0;
    return -1;
}

static int np_file_exists(const char *name) {
    char path[640];
    snprintf(path, sizeof path, "%s/%s", np_dir_resolve(), name);
    return access(path, F_OK) == 0;
}

static int read_np_file(const char *name, char *buf, size_t cap) {
    char path[640];
    snprintf(path, sizeof path, "%s/%s", np_dir_resolve(), name);
    size_t len = 0; double mt;
    buf[0] = 0;
    if (!read_small_file(path, buf, cap - 1, &len, &mt)) return 0;
    buf[len] = 0;
    return 1;
}

/* Which sources to list. $XDG_RUNTIME_DIR/piplayer/sources.json (`{"spotify":true,...}`)
 * wins when it names a source; otherwise the installed units decide (Spotify and UPnP: their live
 * up-<source>.json marker, written only while the receiver is actually up). The browser entry also
 * needs a keyboard (input.json written by piplayer-input). Returns a bitmask. */
static unsigned sources_detect(void) {
    static char sj[1025], ij[1025];
    int have_s = read_np_file("sources.json", sj, sizeof sj);
    int have_i = read_np_file("input.json", ij, sizeof ij);
    unsigned m = 0;
    for (int k = 0; k < SRC_COUNT; k++) {
        int v = have_s ? json_flag(sj, SRC_KEY[k]) : -1;
        if (v < 0) {
            switch (k) {
            case SRC_YOUTUBE:   v = access("/opt/piplayer/cast", F_OK) == 0; break;
            /* receivers that publish up-<source>.json only while they are really up: no file, no entry */
            case SRC_SPOTIFY:   v = np_file_exists("up-spotify.json"); break;
            case SRC_AIRPLAY:   v = unit_installed("piplayer-shairport"); break;
            case SRC_BLUETOOTH: v = unit_installed("piplayer-bt-agent"); break;
            case SRC_UPNP:      v = np_file_exists("up-upnp.json"); break;
            case SRC_BROWSER:   v = unit_installed("piplayer-browser"); break;
            default: v = 0;
            }
        }
        if (k == SRC_BROWSER) {
            v = have_i && (!have_s || json_flag(sj, "browser") != 0);
            if (v && json_flag(ij, "keyboard") != 1) {
                v = 0;
                if (json_flag(ij, "pointer") == 1) m |= 1u << SRC_COUNT;
            }
        }
        if (v) m |= 1u << k;
    }
    return m;
}

/* "piplayer.local  ·  192.168.1.23" for the SSH-minded; empty when nothing is known. */
static void net_line(char *out, size_t cap) {
    char host[80] = "", ip[48] = "";
    if (gethostname(host, sizeof host - 1) != 0) host[0] = 0;
    host[sizeof host - 1] = 0;
    for (char *p = host; *p; p++) if ((unsigned char)*p < 0x21 || (unsigned char)*p > 0x7e) { *p = 0; break; }
    if (host[0] && !strchr(host, '.') && strlen(host) < 60) strcat(host, ".local");
    struct ifaddrs *ifa = NULL;
    if (getifaddrs(&ifa) == 0) {
        for (struct ifaddrs *i = ifa; i; i = i->ifa_next) {
            if (!i->ifa_addr || i->ifa_addr->sa_family != AF_INET || !(i->ifa_flags & IFF_UP) || (i->ifa_flags & IFF_LOOPBACK)) continue;
            if (!strncmp(i->ifa_name, "docker", 6) || !strncmp(i->ifa_name, "veth", 4) || !strncmp(i->ifa_name, "br-", 3)) continue;
            struct in_addr a = ((struct sockaddr_in *)i->ifa_addr)->sin_addr;
            if (!inet_ntop(AF_INET, &a, ip, sizeof ip)) ip[0] = 0;
            if (ip[0]) break;
        }
        freeifaddrs(ifa);
    }
    if (host[0] && ip[0]) snprintf(out, cap, "%s  \xC2\xB7  %s", host, ip);
    else snprintf(out, cap, "%s", host[0] ? host : ip);
}

/* ---- tiny vector glyph rasteriser: monochrome icons, analytic anti-aliasing ---- */
#define GLY_MAX 128
static float gly[GLY_MAX * GLY_MAX];
static int gly_n;

static float sd_seg(float px, float py, float x0, float y0, float x1, float y1) {
    float dx = x1 - x0, dy = y1 - y0;
    float t = ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy + 1e-9f);
    t = clampf(t, 0.f, 1.f);
    return hypotf(px - (x0 + t * dx), py - (y0 + t * dy));
}
/* every primitive passes a signed-ish distance field `d` (<0 inside) through here */
static void gly_put(int x, int y, float d) {
    float c = clampf(0.5f - d * gly_n, 0.f, 1.f);
    float *v = &gly[y * gly_n + x];
    if (c > *v) *v = c;
}
#define GLY_LOOP for (int y = 0; y < gly_n; y++) for (int x = 0; x < gly_n; x++) { \
    float px = (x + 0.5f) / gly_n, py = (y + 0.5f) / gly_n;
#define GLY_END }
static void g_seg(float x0, float y0, float x1, float y1, float w) {
    GLY_LOOP gly_put(x, y, sd_seg(px, py, x0, y0, x1, y1) - w * 0.5f); GLY_END
}
static void g_path(const float *pt, int n, float w) { for (int i = 0; i + 1 < n; i++) g_seg(pt[2*i], pt[2*i+1], pt[2*i+2], pt[2*i+3], w); }
static void g_disc(float cx, float cy, float r) {
    GLY_LOOP gly_put(x, y, hypotf(px - cx, py - cy) - r); GLY_END
}
static void g_ring(float cx, float cy, float r, float w) {
    GLY_LOOP gly_put(x, y, fabsf(hypotf(px - cx, py - cy) - r) - w * 0.5f); GLY_END
}
/* arc from angle a0 to a1 (radians, y down, a1 > a0) */
static void g_arc(float cx, float cy, float r, float a0, float a1, float w) {
    GLY_LOOP
        float ang = atan2f(py - cy, px - cx);
        while (ang < a0) ang += 2 * PI_F;
        float d;
        if (ang <= a1) d = fabsf(hypotf(px - cx, py - cy) - r);
        else {
            float d0 = hypotf(px - (cx + r * cosf(a0)), py - (cy + r * sinf(a0)));
            float d1 = hypotf(px - (cx + r * cosf(a1)), py - (cy + r * sinf(a1)));
            d = d0 < d1 ? d0 : d1;
        }
        gly_put(x, y, d - w * 0.5f);
    GLY_END
}
static void g_ellipse(float cx, float cy, float a, float b, float w) {
    float m = a < b ? a : b;
    GLY_LOOP
        float q = hypotf((px - cx) / a, (py - cy) / b);
        gly_put(x, y, fabsf(q - 1.f) * m - w * 0.5f);
    GLY_END
}
static void g_rrect(float x0, float y0, float x1, float y1, float r, float w) {
    float hx = (x1 - x0) * 0.5f, hy = (y1 - y0) * 0.5f, cx = x0 + hx, cy = y0 + hy;
    GLY_LOOP
        float qx = fabsf(px - cx) - (hx - r), qy = fabsf(py - cy) - (hy - r);
        float d = hypotf(fmaxf(qx, 0.f), fmaxf(qy, 0.f)) + fminf(fmaxf(qx, qy), 0.f) - r;
        gly_put(x, y, fabsf(d) - w * 0.5f);
    GLY_END
}
static void g_tri(float x0, float y0, float x1, float y1, float x2, float y2) {
    float vx[3] = {x0, x1, x2}, vy[3] = {y0, y1, y2};
    float gx = (x0 + x1 + x2) / 3, gy = (y0 + y1 + y2) / 3;
    GLY_LOOP
        float sd = -1e9f;
        for (int i = 0; i < 3; i++) {
            int j = (i + 1) % 3;
            float ex = vx[j] - vx[i], ey = vy[j] - vy[i], l = hypotf(ex, ey) + 1e-9f;
            float nx = ey / l, ny = -ex / l;
            if ((gx - vx[i]) * nx + (gy - vy[i]) * ny > 0) { nx = -nx; ny = -ny; }
            float d = (px - vx[i]) * nx + (py - vy[i]) * ny;
            if (d > sd) sd = d;
        }
        gly_put(x, y, sd);
    GLY_END
}

/* One icon per source, drawn on a unit square. Generic shapes only (no brand marks). */
static tex_t glyph_make(int kind, int px, SDL_Color col) {
    tex_t none = {0, 0, 0};
    if (px < 8) px = 8;
    if (px > GLY_MAX) px = GLY_MAX;
    gly_n = px;
    memset(gly, 0, sizeof(float) * px * px);
    const float w = 0.085f;
    switch (kind) {
    case SRC_YOUTUBE: {                       /* cast: screen + radiating arcs */
        float p[] = {0.08f, 0.40f, 0.08f, 0.22f, 0.92f, 0.22f, 0.92f, 0.78f, 0.44f, 0.78f};
        g_path(p, 5, w);
        g_arc(0.08f, 0.78f, 0.20f, -PI_F * 0.5f, 0.f, w);
        g_arc(0.08f, 0.78f, 0.38f, -PI_F * 0.5f, 0.f, w);
        g_disc(0.10f, 0.76f, 0.05f);
        break; }
    case SRC_SPOTIFY:                         /* a speaker */
        g_rrect(0.26f, 0.08f, 0.74f, 0.92f, 0.09f, w);
        g_ring(0.5f, 0.62f, 0.17f, w);
        g_disc(0.5f, 0.27f, 0.055f);
        break;
    case SRC_AIRPLAY: {                       /* screen with a pointer below */
        float p[] = {0.30f, 0.72f, 0.12f, 0.72f, 0.12f, 0.16f, 0.88f, 0.16f, 0.88f, 0.72f, 0.70f, 0.72f};
        g_path(p, 6, w);
        g_tri(0.5f, 0.54f, 0.24f, 0.90f, 0.76f, 0.90f);
        break; }
    case SRC_BLUETOOTH: {                     /* the classic angular rune */
        float p[] = {0.27f, 0.30f, 0.72f, 0.69f, 0.50f, 0.90f, 0.50f, 0.10f, 0.72f, 0.31f, 0.27f, 0.70f};
        g_path(p, 6, w * 1.05f);
        break; }
    case SRC_UPNP:                            /* three linked nodes */
        g_seg(0.22f, 0.5f, 0.78f, 0.22f, w * 0.8f);
        g_seg(0.22f, 0.5f, 0.78f, 0.78f, w * 0.8f);
        g_disc(0.22f, 0.5f, 0.12f); g_disc(0.78f, 0.22f, 0.12f); g_disc(0.78f, 0.78f, 0.12f);
        break;
    case SRC_BROWSER:                         /* globe */
        g_ring(0.5f, 0.5f, 0.40f, w * 0.9f);
        g_ellipse(0.5f, 0.5f, 0.17f, 0.40f, w * 0.8f);
        g_seg(0.10f, 0.5f, 0.90f, 0.5f, w * 0.8f);
        g_seg(0.17f, 0.30f, 0.83f, 0.30f, w * 0.7f);
        g_seg(0.17f, 0.70f, 0.83f, 0.70f, w * 0.7f);
        break;
    case ICON_LEFT:
    case ICON_RIGHT: {
        float outer = kind == ICON_LEFT ? 0.68f : 0.32f;
        float p[] = {outer, 0.16f, 1.f - outer, 0.5f, outer, 0.84f};
        g_path(p, 3, 0.085f);
        break; }
    case ICON_POINTER:
        g_tri(0.10f, 0.06f, 0.10f, 0.84f, 0.70f, 0.57f);
        g_seg(0.30f, 0.50f, 0.54f, 0.89f, 0.17f);
        break;
    case ICON_PLAY:
        g_tri(0.36f, 0.22f, 0.36f, 0.78f, 0.79f, 0.50f);
        break;
    case ICON_CHECK: {
        const float p[] = {0.19f, 0.52f, 0.41f, 0.73f, 0.82f, 0.27f};
        g_path(p, 3, 0.12f);
        break; }
    default: return none;
    }
    SDL_Surface *s = SDL_CreateRGBSurfaceWithFormat(0, px, px, 32, SDL_PIXELFORMAT_RGBA32);
    if (!s) return none;
    uint8_t *d = s->pixels;
    for (int y = 0; y < px; y++)
        for (int x = 0; x < px; x++) {
            uint8_t *q = d + (size_t)y * s->pitch + x * 4;
            q[0] = col.r; q[1] = col.g; q[2] = col.b; q[3] = (uint8_t)(gly[y * px + x] * 255.f + 0.5f);
        }
    tex_t t = tex_from_surface(s);
    SDL_FreeSurface(s);
    return t;
}

typedef struct { int kind; tex_t glyph, title, d1, d2; } pentry_t;
typedef struct {
    pentry_t e[SRC_COUNT];
    int n;
    tex_t name, host;
    char sig[1200];
} panel_t;

/* Portrait UI uses the available width as its reference for type and spacing. */
static int ui_height(int W, int H) { return W < H ? W : H; }

static int panel_cols(int W, int H, int count) {
    int capacity = (int)clampf(W * 0.94f / fmaxf(118.f, ui_height(W, H) * 0.158f), 1, SRC_COUNT);
    int rows = (count + capacity - 1) / capacity;
    return rows ? (count + rows - 1) / rows : 1;
}

static void panel_free(panel_t *p) {
    for (int i = 0; i < SRC_COUNT; i++) { tex_free(&p->e[i].glyph); tex_free(&p->e[i].title); tex_free(&p->e[i].d1); tex_free(&p->e[i].d2); }
    tex_free(&p->name); tex_free(&p->host);
    p->n = 0; p->sig[0] = 0;
}

/* (Re)build the panel's textures when anything it shows has changed. */
static void panel_build(panel_t *p, unsigned mask, const char *name, const char *code, const char *net, int W, int H) {
    char sig[1200];
    snprintf(sig, sizeof sig, "%u|%d|%d|%s|%s|%s", mask, W, H, name, code, net);
    if (p->sig[0] && !strcmp(sig, p->sig)) return;
    panel_free(p);
    snprintf(p->sig, sizeof p->sig, "%s", sig);
    SDL_Color c_name = {226, 233, 252, 255}, c_host = {128, 142, 182, 255};
    SDL_Color c_gly = {160, 175, 214, 255}, c_t = {206, 215, 241, 255}, c_d = {158, 172, 211, 255}, c_x = {124, 137, 177, 255};
    int s = ui_height(W, H);
    unsigned visible = mask;
    if (mask & (1u << SRC_COUNT)) visible |= 1u << SRC_BROWSER;
    int count = 0;
    for (int k = 0; k < SRC_COUNT; k++) count += (visible >> k) & 1u;
    int maxw = (int)(fminf(W * 0.94f / panel_cols(W, H, count), s * 0.27f) - s * 0.012f);
    p->name = render_line(name, f_name, f_artist_cjk, (int)(W * 0.7f), c_name);
    p->host = render_line(net, f_small, NULL, (int)(W * 0.7f), c_host);
    int gpx = (int)(s * 0.040f + 0.5f);
    for (int k = 0; k < SRC_COUNT; k++) {
        if (!(visible & (1u << k))) continue;
        char t[64], d1[300], d2[100] = "";
        switch (k) {
        case SRC_YOUTUBE:
            snprintf(t, sizeof t, "YouTube Music");
            snprintf(d1, sizeof d1, "Cast \xE2\x86\x92 %s", name);
            if (code[0]) snprintf(d2, sizeof d2, "TV code  %s", code);
            break;
        case SRC_SPOTIFY:
            snprintf(t, sizeof t, "Spotify");
            snprintf(d1, sizeof d1, "Devices \xE2\x86\x92 %s", name);
            snprintf(d2, sizeof d2, "Premium");
            break;
        case SRC_AIRPLAY:
            snprintf(t, sizeof t, "AirPlay");
            snprintf(d1, sizeof d1, "Choose %s", name);
            break;
        case SRC_BLUETOOTH:
            snprintf(t, sizeof t, "Bluetooth");
            snprintf(d1, sizeof d1, "Pair with %s", name);
            break;
        case SRC_UPNP:
            snprintf(t, sizeof t, "UPnP / DLNA");
            snprintf(d1, sizeof d1, "Select %s", name);
            snprintf(d2, sizeof d2, "BubbleUPnP, Plex\xE2\x80\xA6");
            break;
        default:
            snprintf(t, sizeof t, "Menu: %s", (mask & (1u << SRC_BROWSER)) ? "press any key" : "click");
            d1[0] = 0;
            break;
        }
        pentry_t *e = &p->e[p->n++];
        e->kind = k;
        e->glyph = glyph_make(k, gpx, c_gly);
        e->title = render_line(t, f_label, NULL, maxw, c_t);
        e->d1 = render_line(d1, f_small, f_artist_cjk, maxw, c_d);
        e->d2 = render_line(d2, f_small, NULL, maxw, c_x);
    }
}

static void panel_quad(const tex_t *t, float x, float y, float a) {
    if (!t->tex) return;
    glBindTexture(GL_TEXTURE_2D, t->tex);
    glUniform4f(P_tex.u[0], floorf(x), floorf(y), (float)t->w, (float)t->h);
    glUniform1f(P_tex.u[4], a);
    draw_quad();
}

static void panel_draw(const panel_t *p, int W, int H, float a, const float text[3]) {
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(P_tex.prog);
    bind_quad();
    glActiveTexture(GL_TEXTURE0);
    glUniform1i(P_tex.u[3], 0);
    glUniform2f(P_tex.u[1], (float)W, (float)H);
    glUniform1f(P_tex.u[2], 0.f); glUniform1f(P_tex.u[5], 0.f);
    glUniform3fv(P_tex.u[7], 1, text);
    /* device name on top, host/IP just under it */
    float y = H * 0.060f;
    if (p->name.tex) { panel_quad(&p->name, (W - p->name.w) * 0.5f, y, a * 0.92f); y += p->name.h + 0.004f * H; }
    if (p->host.tex) panel_quad(&p->host, (W - p->host.w) * 0.5f, y, a * 0.80f);
    if (p->n < 1) return;
    /* Centre each row and wrap when the sources would be too narrow. */
    int s = ui_height(W, H), cols = panel_cols(W, H, p->n);
    int rows = (p->n + cols - 1) / cols;
    float cw = fminf(W * 0.94f / cols, s * 0.27f);
    float gap1 = 0.013f * s, gap2 = 0.0035f * s, maxh = 0;
    for (int i = 0; i < p->n; i++) {
        const pentry_t *e = &p->e[i];
        float h = (e->glyph.h) + gap1 + e->title.h + gap2 + e->d1.h + (e->d2.tex ? gap2 + e->d2.h : 0);
        if (h > maxh) maxh = h;
    }
    float top = H * 0.962f - rows * maxh - (rows - 1) * gap1;
    for (int i = 0; i < p->n; i++) {
        const pentry_t *e = &p->e[i];
        int row = i / cols, n = p->n - row * cols;
        if (n > cols) n = cols;
        float cx = W * 0.5f + cw * (i % cols + 0.5f - n * 0.5f);
        float yy = top + row * (maxh + gap1);
        panel_quad(&e->glyph, cx - e->glyph.w * 0.5f, yy, a * 0.85f); yy += e->glyph.h + gap1;
        panel_quad(&e->title, cx - e->title.w * 0.5f, yy, a * 0.95f); yy += e->title.h + gap2;
        panel_quad(&e->d1, cx - e->d1.w * 0.5f, yy, a * 0.85f); yy += e->d1.h + gap2;
        panel_quad(&e->d2, cx - e->d2.w * 0.5f, yy, a * 0.75f);
    }
}

/* ------------------------------------------------------------------ */
/* shooting stars                                                     */
/* ------------------------------------------------------------------ */
typedef struct { int active; float x, y, dx, dy, speed, len, life, age, width; } streak_t;
#define MAXSTREAK 3
static streak_t streaks[MAXSTREAK];

static void streak_spawn(float W, float H, float high) {
    float sref = fminf(W, H);
    for (int i = 0; i < MAXSTREAK; i++) {
        if (streaks[i].active) continue;
        streak_t *s = &streaks[i];
        float ang = (0.12f + 0.55f * rndf()) * PI_F * 0.5f + (rndf() < 0.5f ? 0 : PI_F * 0.5f - 0.0f);
        /* travel mostly downward, left or right */
        float sgn = rndf() < 0.5f ? 1.f : -1.f;
        float a = (0.18f + 0.42f * rndf());       /* 10-34 degrees from horizontal-ish */
        s->dx = sgn * cosf(a); s->dy = sinf(a);
        (void)ang;
        s->x = (sgn > 0 ? 0.05f + 0.55f * rndf() : 0.4f + 0.55f * rndf()) * W;
        s->y = (0.04f + 0.5f * rndf()) * H;
        s->speed = (0.55f + 0.35f * rndf() + 0.2f * high) * fminf(W, 1.6f * sref);
        s->len = (0.12f + 0.10f * rndf()) * fminf(W, 1.6f * sref);
        s->life = 0.9f + 0.6f * rndf(); s->age = 0;
        s->width = (1.4f + 0.6f * rndf()) * (sref / 1050.f) + 0.5f;
        s->active = 1;
        return;
    }
}

/* Layer programs use framebuffer-local pixel coordinates, including in card previews. */
enum {
    U_RES, U_CENTER, U_SCALE, U_TIME, U_BASS, U_MID, U_HIGH, U_ENERGY, U_BEAT, U_BEAT_STRENGTH, U_NOISE,
    U_SPECTRUM, U_PLAYING, U_DIM, U_ART, U_DATE, U_SEASON, U_PLATE, U_COUNT
};

static const char LAYER_HEADER[] =
    "#version 100\n" PREC
    "uniform vec2 uRes, uCenter;\n"
    "uniform float uScale, uTime, uBass, uMid, uHigh, uEnergy, uBeat, uBeatStrength;\n"
    "uniform sampler2D uSpectrum, uNoise;\n"
    "uniform float uPlaying, uDim;\n"
    "uniform vec3 uArtColor;\n"
    "uniform vec4 uDate;\n"
    "uniform vec2 uSeason; uniform float uPlate;\n"
    "float ppNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return texture2D(uNoise,(i+f+256.5)/512.0).r; }\n"
    "#line 1\n";

static const char LAYER_VERTEX[] =
    "#version 100\n"
    "attribute vec2 aPos;\n"
    "void main(){ gl_Position=vec4(aPos*2.0-1.0,0.0,1.0); }\n";

typedef struct {
    double time, phase;
    float twist, breath, dim, playing, art[3], bands[4], beat, beat_strength;
    date_t date;
    int weekday, plate;
    holiday_t holiday;
} frame_t;

typedef struct { int current, previous; double started, previous_start, changed; } transition_t;
static transition_t transitions[LAYER_KINDS];

static void layer_failure(int kind, layer_t *l, const char *reason, int checking) {
    fprintf(checking ? stdout : stderr, "%s%s/%s: %s%s\n", checking ? "FAIL " : "orb: ",
            layer_dirs[kind], l->id, reason, checking ? "" : "; using built-in");
    l->failed = 1;
    if (l->program) { glDeleteProgram(l->program); l->program = 0; }
}

static int layer_compile(int kind, layer_t *l, int checking) {
    if (l->builtin) {
        if (l->failed) {
            layer_failure(kind, l, "invalid layer.json", checking);
            l->failed = 0; /* renderer still has the built-in */
            return 0;
        }
        return 1;
    }
    if (l->failed) return 0;
    if (l->program) return 1;
    if (!l->valid) { layer_failure(kind, l, "invalid or missing layer.json", checking); return 0; }

    char path[PATH_MAX], *body = NULL;
    if (snprintf(path, sizeof path, "%s/%s/%s/layer.frag", themes.root, layer_dirs[kind], l->id) < (int)sizeof path)
        body = theme_read(path, 256 * 1024);
    if (!body) { layer_failure(kind, l, "unreadable layer.frag", checking); return 0; }
    char *shader = malloc(sizeof LAYER_HEADER + strlen(body));
    if (!shader) { free(body); layer_failure(kind, l, "could not allocate shader source", checking); return 0; }
    strcpy(shader, LAYER_HEADER);
    strcat(shader, body);
    free(body);
    static const char *const attribs[] = {"aPos"};
    char log[8192] = "missing GLSL log";
    char label[ID_SIZE + 24];
    snprintf(label, sizeof label, "%s/%s", layer_dirs[kind], l->id);
    l->program = link_program(LAYER_VERTEX, shader, attribs, 1, log, sizeof log, label);
    free(shader);
    if (!l->program) { layer_failure(kind, l, log, checking); return 0; }
    static const char *const names[U_COUNT] = {
        "uRes", "uCenter", "uScale", "uTime", "uBass", "uMid", "uHigh", "uEnergy",
        "uBeat", "uBeatStrength", "uNoise", "uSpectrum", "uPlaying", "uDim", "uArtColor", "uDate", "uSeason", "uPlate"
    };
    for (int i = 0; i < U_COUNT; i++) l->uniforms[i] = glGetUniformLocation(l->program, names[i]);
    return 1;
}

/* File loading, linking and first-draw specialization run in an FBO on
 * an EGL context sharing programs with the SDL renderer. Publication is
 * release/acquire so the render thread never waits on a compiler mutex. */
static SDL_Thread *shader_thread;
static EGLDisplay shader_display;
static EGLContext shader_context;
static atomic_int shader_stop, shader_priority;
static atomic_int shader_ready[LAYER_KINDS][MAX_LAYERS];

static int warm_shaders(void *unused) {
    (void)unused;
    setpriority(PRIO_PROCESS, 0, 5);
    if (!eglMakeCurrent(shader_display, EGL_NO_SURFACE, EGL_NO_SURFACE, shader_context)) {
        fprintf(stderr, "orb: shared shader context could not be bound (EGL 0x%x)\n", eglGetError());
        atomic_store(&shader_stop, 1);
        return 1;
    }
    target_t warm = {0};
    GLuint warm_spectrum = 0;
    const uint8_t silent[4] = {0, 0, 0, 0};
    target_resize(&warm, 32, 32);
    glGenTextures(1, &warm_spectrum);
    glBindTexture(GL_TEXTURE_2D, warm_spectrum);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, silent);
    texture_parameters();
    glBindFramebuffer(GL_FRAMEBUFFER, warm.fbo);
    glViewport(0, 0, warm.w, warm.h);
    bind_quad();
    while (!atomic_load(&shader_stop)) {
        int order = atomic_exchange(&shader_priority, 0);
        if (!order) {
            SDL_Delay(8);
            continue;
        }
        int kind = order / MAX_LAYERS, index = order % MAX_LAYERS;
        if (atomic_load(&shader_ready[kind][index])) continue;
        layer_t *layer = &themes.layers[kind][index];
        layer_t compiled = *layer;
        int ok = layer_compile(kind, &compiled, 0);
        if (ok && warm.fbo && !atomic_load(&shader_stop)) {
            glUseProgram(compiled.program);
            glUniform2f(compiled.uniforms[U_RES], 32, 32);
            glUniform2f(compiled.uniforms[U_CENTER], 16, 16);
            glUniform1f(compiled.uniforms[U_SCALE], 24);
            glUniform1f(compiled.uniforms[U_DIM], 1);
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D, warm_spectrum);
            glUniform1i(compiled.uniforms[U_SPECTRUM], 0);
            glActiveTexture(GL_TEXTURE1);
            glBindTexture(GL_TEXTURE_2D, nebula_noise);
            glUniform1i(compiled.uniforms[U_NOISE], 1);
            if (kind == OBJECT) glEnable(GL_BLEND);
            else glDisable(GL_BLEND);
            glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
            draw_quad();
            glFinish();
        }
        layer->program = compiled.program;
        memcpy(layer->uniforms, compiled.uniforms, sizeof layer->uniforms);
        atomic_store(&shader_ready[kind][index], ok ? 1 : -1);
    }
    target_free(&warm);
    glDeleteTextures(1, &warm_spectrum);
    eglMakeCurrent(shader_display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    return 0;
}

static EGLContext create_shared_context(EGLDisplay *display) {
    *display = eglGetCurrentDisplay();
    EGLContext current = eglGetCurrentContext();
    if (current == EGL_NO_CONTEXT || *display == EGL_NO_DISPLAY) return EGL_NO_CONTEXT;
    EGLint id, found;
    EGLConfig config;
    if (!eglQueryContext(*display, current, EGL_CONFIG_ID, &id)) return EGL_NO_CONTEXT;
    const EGLint config_attrs[] = {EGL_CONFIG_ID, id, EGL_NONE};
    const EGLint ctx_attrs[] = {EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE};
    if (!eglChooseConfig(*display, config_attrs, &config, 1, &found) || !found) return EGL_NO_CONTEXT;
    return eglCreateContext(*display, config, current, ctx_attrs);
}

static void shader_worker_start(void) {
    shader_context = create_shared_context(&shader_display);
    if (shader_context == EGL_NO_CONTEXT) return;
    for (int k = 0; k < LAYER_KINDS; k++)
        for (int i = 1; i < themes.layer_count[k]; i++)
            if (themes.layers[k][i].program || themes.layers[k][i].failed)
                atomic_store(&shader_ready[k][i], themes.layers[k][i].program ? 1 : -1);
    glFinish();  /* shared geometry and noise textures are defined before the worker reads them */
    shader_thread = SDL_CreateThread(warm_shaders, "orb-shaders", NULL);
    if (!shader_thread) {
        eglDestroyContext(shader_display, shader_context);
        shader_context = EGL_NO_CONTEXT;
    }
}

static void shader_worker_stop(void) {
    if (!shader_thread) return;
    atomic_store(&shader_stop, 1);
    SDL_WaitThread(shader_thread, NULL);
    eglDestroyContext(shader_display, shader_context);
}

static int layer_status(int kind, int index) {
    if (index <= 0) return 1;
    if (!shader_thread || atomic_load(&shader_stop))
        return layer_compile(kind, &themes.layers[kind][index], 0) ? 1 : -1;
    int status = atomic_load(&shader_ready[kind][index]);
    if (!status) atomic_store(&shader_priority, kind * MAX_LAYERS + index);
    return status;
}

static int effective_layer(int kind, int index) {
    if (index < 0) return index;
    if (!index && !themes.layers[kind][0].failed) return 0;
    return layer_status(kind, index) > 0 ? index : 0;
}

static void report_missing(int kind, const char *id) {
    static char seen[LAYER_KINDS][MAX_LAYERS][ID_SIZE];
    static int count[LAYER_KINDS];
    for (int i = 0; i < count[kind]; i++) if (!strcmp(seen[kind][i], id)) return;
    if (count[kind] == MAX_LAYERS) return;
    snprintf(seen[kind][count[kind]++], ID_SIZE, "%s", id);
    fprintf(stderr, "orb: %s/%s missing; using built-in\n", layer_dirs[kind], id);
}

static void apply_look(const frame_t *frame, int first) {
    const preset_t *holiday = themes.look.automatic ? frame->holiday.preset : NULL;
    const char *override[] = {O.background, O.object};
    for (int k = 0; k < LAYER_KINDS; k++) {
        const char *id = themes.look.layer[k];
        if (holiday && holiday->layer[k][0]) id = holiday->layer[k];
        if (override[k]) id = override[k];
        int index = layer_index(&themes, k, id);
        if (index == -2) { report_missing(k, id); index = 0; }
        if (layer_status(k, index) < 0) index = 0;
        transition_t *t = &transitions[k];
        if (first) {
            *t = (transition_t){index, index, frame->time, frame->time, frame->time - 1.0};
        } else if (index != t->current) {
            double elapsed = frame->time - t->changed;
            if (index == t->previous && elapsed < 1.0) {
                int previous = t->previous;
                double start = t->previous_start;
                t->previous = t->current;
                t->previous_start = t->started;
                t->current = previous;
                t->started = start;
                t->changed = frame->time - (1.0 - elapsed);
            } else {
                if (elapsed >= 0.5) {
                    t->previous = t->current;
                    t->previous_start = t->started;
                }
                t->current = index;
                t->started = t->changed = frame->time;
            }
        }
    }
}

static layer_t *active_background(void) {
    int i = transitions[BACKGROUND].current;
    return &themes.layers[BACKGROUND][effective_layer(BACKGROUND, i)];
}

static const float *active_accent(void) {
    int i = effective_layer(OBJECT, transitions[OBJECT].current);
    return i >= 0 ? themes.layers[OBJECT][i].accent : active_background()->accent;
}

static void update_streaks(float dt, float W, float H, int snap) {
    static float timer = -1.f;
    if (timer < 0.f) timer = snap ? 0.4f : 1.5f;
    if ((timer -= dt) <= 0.f) {
        streak_spawn(W, H, A.env[2]);
        timer = rndf() < 0.15f ? 0.4f : 3.f + 3.f * rndf() - A.env[2];
    }
    for (int i = 0; i < MAXSTREAK; i++) {
        streak_t *s = &streaks[i];
        if (s->active && (s->age += dt) >= s->life) s->active = 0;
    }
}

static void builtin_stars(const frame_t *f, int w, int h, int screen_w, int screen_h, float time) {
    glEnable(GL_BLEND);
    glBlendFuncSeparate(GL_ONE, GL_ONE, GL_ZERO, GL_ONE);
    glUseProgram(P_star.prog);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_star);
    glEnableVertexAttribArray(0); glEnableVertexAttribArray(1);
    glVertexAttribPointer(0, 4, GL_FLOAT, GL_FALSE, 20, (void *)0);
    glVertexAttribPointer(1, 1, GL_FLOAT, GL_FALSE, 20, (void *)16);
    glUniform1f(P_star.u[0], time);
    glUniform1f(P_star.u[1], A.env[2]);
    glUniform1f(P_star.u[2], f->dim);
    glUniform1f(P_star.u[3], fmaxf(0.6f, ui_height(screen_w, screen_h) / 1050.f) * h / screen_h);
    glDrawArrays(GL_POINTS, 0, NSTARS);
    glDisableVertexAttribArray(1);

    glUseProgram(P_streak.prog);
    bind_quad();
    glUniform2f(P_streak.u[2], w, h);
    float sx = (float)w / screen_w, sy = (float)h / screen_h;
    for (int i = 0; i < MAXSTREAK; i++) {
        const streak_t *s = &streaks[i];
        if (!s->active) continue;
        float hx = s->x + s->dx * s->speed * s->age, hy = s->y + s->dy * s->speed * s->age;
        float a = sinf(PI_F * clampf(s->age / s->life * 1.15f, 0.f, 1.f));
        glUniform2f(P_streak.u[0], hx * sx, hy * sy);
        glUniform2f(P_streak.u[1], s->dx, s->dy);
        glUniform1f(P_streak.u[3], sx * s->len * (0.4f + 0.6f * a));
        glUniform1f(P_streak.u[4], sy * s->width);
        glUniform1f(P_streak.u[5], a * f->dim);
        draw_quad();
    }
    glDisable(GL_BLEND);
}

static void builtin_nebula(const frame_t *f, int w, int h, float cx, float cy, float scale) {
    glUseProgram(P_neb.prog);
    bind_quad();
    glUniform4f(P_neb.u[0], 0, 0, w, h);
    glUniform2f(P_neb.u[1], w, h);
    glUniform1f(P_neb.u[2], 0);
    glUniform2f(P_neb.u[3], cx, cy);
    glUniform1f(P_neb.u[12], scale);
    glUniform1f(P_neb.u[4], (float)fmod(f->phase, 3600.0));
    glUniform1f(P_neb.u[5], A.env[0]); glUniform1f(P_neb.u[6], A.env[1]);
    glUniform1f(P_neb.u[7], A.env[2]); glUniform1f(P_neb.u[8], A.env[3]);
    glUniform1f(P_neb.u[9], f->dim); glUniform1f(P_neb.u[10], f->twist);
    glUniform1f(P_neb.u[11], f->breath);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, nebula_noise);
    glUniform1i(P_neb.u[13], 0);
    glUniform1f(P_neb.u[14], A.beat);
    draw_quad();
}

static void custom_layer(const frame_t *f, const layer_t *l, int w, int h,
                           float cx, float cy, float scale, float time) {
    const int *u = l->uniforms;
    glUseProgram(l->program);
    bind_quad();
    if (u[U_SPECTRUM] >= 0) {
        static uint8_t uploaded[sizeof A.spectrum];
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_2D, spectrum_tex);
        if (memcmp(uploaded, A.spectrum, sizeof uploaded)) {
            glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 64, 1, GL_RGBA, GL_UNSIGNED_BYTE, A.spectrum);
            memcpy(uploaded, A.spectrum, sizeof uploaded);
        }
        glUniform1i(u[U_SPECTRUM], 0);
    }
    if (u[U_NOISE] >= 0) {
        glActiveTexture(GL_TEXTURE1);
        glBindTexture(GL_TEXTURE_2D, nebula_noise);
        glUniform1i(u[U_NOISE], 1);
        glActiveTexture(GL_TEXTURE0);
    }
    glUniform2f(u[U_RES], w, h);
    glUniform2f(u[U_CENTER], cx, cy);
    glUniform1f(u[U_SCALE], scale);
    glUniform1f(u[U_TIME], time);
    glUniform1f(u[U_BASS], f->bands[0]); glUniform1f(u[U_MID], f->bands[1]);
    glUniform1f(u[U_HIGH], f->bands[2]); glUniform1f(u[U_ENERGY], f->bands[3]);
    glUniform1f(u[U_BEAT], f->beat);
    glUniform1f(u[U_BEAT_STRENGTH], f->beat_strength);
    glUniform1f(u[U_PLAYING], f->playing);
    glUniform1f(u[U_DIM], f->dim);
    glUniform1f(u[U_PLATE], f->plate != 0);
    glUniform3fv(u[U_ART], 1, f->art);
    glUniform4f(u[U_DATE], f->date.year, f->date.month, f->date.day, f->weekday);
    int active = themes.look.automatic && f->holiday.preset;
    glUniform2f(u[U_SEASON], active ? f->holiday.elapsed : -1, active ? f->holiday.length : 0);
    draw_quad();
}

static int draw_layer_at(int kind, int index, const frame_t *f, double start,
                         int w, int h, int screen_w, int screen_h, int checking,
                         float cx, float cy, float scale, const SDL_Rect *clip) {
    if (index < 0) return 1;
    layer_t *l = &themes.layers[kind][index];
    float time = (float)fmod(fmax(0., f->time - start), 3600.);
    if (kind == OBJECT) {
        glEnable(GL_SCISSOR_TEST);
        if (clip) glScissor(clip->x, clip->y, clip->w, clip->h);
        else glScissor((int)floorf(cx - scale * 0.5f), (int)floorf(cy - scale * 0.5f),
                       (int)ceilf(scale), (int)ceilf(scale));
        glEnable(GL_BLEND);
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
    } else {
        cx = cy = scale = 0.f;
        glDisable(GL_BLEND);
        if (clip) {
            glEnable(GL_SCISSOR_TEST);
            glScissor(clip->x, clip->y, clip->w, clip->h);
        }
    }
    int status = index > 0 ? layer_status(kind, index) : -1;
    int ok = index == 0 || status > 0;
    if (status > 0) {
        if (checking) for (int i = 0; i < 8 && glGetError() != GL_NO_ERROR; i++) {}
        custom_layer(f, l, w, h, cx, cy, scale, time);
        if (checking && glGetError() != GL_NO_ERROR) {
            layer_failure(kind, l, "GL error while drawing", checking);
            ok = 0;
        }
    }
    if (index == 0 || !ok) {
        if (kind == BACKGROUND) builtin_stars(f, w, h, screen_w, screen_h, time);
        else builtin_nebula(f, w, h, cx, cy, scale);
    }
    glDisable(GL_SCISSOR_TEST);
    glDisable(GL_BLEND);
    return ok;
}

static int draw_layer(int kind, int index, const frame_t *f, double start,
                      int w, int h, int screen_w, int screen_h, int checking) {
    return draw_layer_at(kind, index, f, start, w, h, screen_w, screen_h, checking,
                         0.5f * w, 0.575f * h, 0.80f * fminf(w, h), NULL);
}

static void quad_rect(prog_t *p, int w, int h, float x, float y, float rw, float rh, int flip) {
    glUseProgram(p->prog);
    bind_quad();
    glUniform4f(p->u[0], x, y, rw, rh);
    glUniform2f(p->u[1], w, h);
    glUniform1f(p->u[2], flip);
}

static void clear_target(GLuint target, int w, int h, float alpha) {
    glBindFramebuffer(GL_FRAMEBUFFER, target);
    glViewport(0, 0, w, h);
    glDisable(GL_SCISSOR_TEST);
    glClearColor(0, 0, 0, alpha);
    glClear(GL_COLOR_BUFFER_BIT);
}

static void target_present(const target_t *target, int W, int H, float seed) {
    if (!target->fbo) return;
    glDisable(GL_BLEND);
    quad_rect(&P_blit, W, H, 0, 0, W, H, 1);
    glActiveTexture(GL_TEXTURE0); glBindTexture(GL_TEXTURE_2D, target->tex);
    glUniform1i(P_blit.u[3], 0); glUniform1f(P_blit.u[4], seed < 0.f ? 0.f : 1.f);
    draw_quad();
}

typedef struct {
    target_t native[2], live;
    int front, active, pending, row, ready, staged, live_ready, hold_plate;
    double started;
} scene_layer_t;

typedef struct {
    scene_layer_t layers[LAYER_KINDS];
    frame_t bake_frame;
    int bake_auto;
    target_t background_low;
    float late_frames;
    double quality_since;
    int prefer_low, using_low;
    unsigned tick;
    int w, h, side, viable;
} scene_t;

static scene_t main_scene;

static float live_scale(void) {
    return O.fixed_scale > 0 ? fminf(O.fixed_scale, GPU_LIVE_SCALE) : GPU_LIVE_SCALE;
}

static int live_size(int size, float scale) {
    return (int)fmaxf(1, floorf(size * scale));
}

static const gpu_layer_t *gpu_layer(int kind, int index) {
    if (index <= 0) return NULL;
    const char *id = themes.layers[kind][index].id;
    for (size_t i = 0; i < sizeof gpu_layers / sizeof *gpu_layers; i++)
        if (gpu_layers[i].kind == kind && !strcmp(gpu_layers[i].id, id)) return &gpu_layers[i];
    return NULL;
}

static int scene_is_live(int kind, int index) {
    const gpu_layer_t *data = gpu_layer(kind, index);
    return index == 0 || (data && data->live);
}

/* Modes mirror FLOW_BACKGROUNDS in the fragment budget. */
static int background_flow(int index) {
    if (index <= 0) return 0;
    const char *id = themes.layers[BACKGROUND][index].id;
    if (!strcmp(id, "aurora-night")) return 1;
    if (!strcmp(id, "fireplace-glow")) return 2;
    return 0;
}

static void scene_free(scene_t *scene) {
    for (int k = 0; k < LAYER_KINDS; k++) {
        scene_layer_t *layer = &scene->layers[k];
        for (int i = 0; i < 2; i++) target_free(&layer->native[i]);
        target_free(&layer->live);
    }
    target_free(&scene->background_low);
    *scene = (scene_t){0};
}

static int scene_resize(scene_t *scene, int W, int H) {
    scene_free(scene);
    scene->w = W;
    scene->h = H;
    scene->side = (int)ceilf(GPU_OBJECT_FRACTION * fminf(W, H));
    for (int k = 0; k < LAYER_KINDS; k++) {
        scene_layer_t *layer = &scene->layers[k];
        int w = k == OBJECT ? scene->side : W, h = k == OBJECT ? scene->side : H;
        for (int i = 0; i < 2; i++)
            if (!target_resize(&layer->native[i], w, h)) return 0;
        float scale = k == OBJECT ? GPU_LIVE_SCALE : live_scale();
        if (!target_resize(&layer->live, live_size(w, scale), live_size(h, scale))) return 0;
        layer->active = layer->pending = 0;
        layer->ready = 1;
    }
    if (scene == &main_scene && O.fixed_scale <= 0)
        target_resize(&scene->background_low, live_size(W, GPU_BACKGROUND_LOW_SCALE),
                      live_size(H, GPU_BACKGROUND_LOW_SCALE));
    scene->viable = 1;
    return 1;
}

/* Only optional background animation gives up pixels. Use a filtered
 * miss rate and a longer recovery window so borderline frames are stable. */
static void scene_background_quality(scene_t *scene, float dt, float refresh, double now) {
    if (!scene->background_low.fbo) return;
    scene->late_frames = lerpf(scene->late_frames, (float)(dt * refresh > 1.25f),
                               1.f - expf(-dt * 2.0f));
    if (!scene->prefer_low && scene->late_frames > .24f && now - scene->quality_since > 1.5) {
        scene->prefer_low = 1;
        scene->quality_since = now;
    } else if (scene->prefer_low && scene->late_frames < .02f && now - scene->quality_since > 14.0) {
        scene->prefer_low = 0;
        scene->quality_since = now;
    }
}

static int scene_matches(const scene_t *scene, const int pick[LAYER_KINDS]) {
    return scene->layers[BACKGROUND].active == pick[BACKGROUND] &&
           scene->layers[OBJECT].active == pick[OBJECT];
}

static void plate_draw(prog_t *p, const target_t *layer, int W, int H, float x, float y,
                       float w, float h, const frame_t *f, float motion, float warp, int live) {
    quad_rect(p, W, H, x, y, w, h, 1);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, layer->tex);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, nebula_noise);
    glUniform1i(p->u[3], 0);
    glUniform1i(p->u[4], 1);
    float dx = (float)fmod(f->time * 0.00588, 1.0);
    float dy = (float)fmod(f->time * 0.014, 1.0);
    glUniform2f(p->u[5], 0.12f + dx, dy);
    glUniform1f(p->u[6], live ? 1.f : f->dim);
    glUniform1f(p->u[7], motion);
    glUniform1f(p->u[8], live ? 0.f : f->beat * (p == &P_plate ? 0.20f : 0.065f));
    glUniform1f(p->u[9], warp);
    draw_quad();
    glActiveTexture(GL_TEXTURE0);
}

static void flow_update(const target_t *target, float time, int mode) {
    glBindFramebuffer(GL_FRAMEBUFFER, target->fbo);
    glViewport(0, 0, target->w, target->h);
    glDisable(GL_BLEND);
    quad_rect(&P_flow, target->w, target->h, 0, 0, target->w, target->h, 1);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, nebula_noise);
    glUniform1i(P_flow.u[3], 0);
    glUniform2f(P_flow.u[4], time, mode == 2);
    draw_quad();
}

static void flow_present(const target_t *plate, const target_t *flow, int W, int H,
                         const frame_t *f, int mode) {
    quad_rect(&P_flow_composite, W, H, 0, 0, W, H, 1);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, plate->tex);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, flow->tex);
    glUniform1i(P_flow_composite.u[3], 0);
    glUniform1i(P_flow_composite.u[4], 1);
    glUniform4f(P_flow_composite.u[5], f->dim, f->beat * 0.22f,
                mode == 2 ? .045f : .030f, mode == 2);
    draw_quad();
    glActiveTexture(GL_TEXTURE0);
}

static int scene_bake_slice(scene_t *scene, int allowance) {
    for (int k = 0; k < LAYER_KINDS; k++) {
        scene_layer_t *layer = &scene->layers[k];
        if (layer->ready) continue;
        int ready = layer_status(k, layer->pending);
        if (!ready) continue;
        if (ready < 0) {
            layer->pending = 0;
            layer->ready = 1;
            continue;
        }
        if (scene_is_live(k, layer->pending)) {
            layer->ready = 1;
            continue;
        }
        target_t *target = &layer->native[1 - layer->front];
        const gpu_layer_t *data = gpu_layer(k, layer->pending);
        int instructions = data ? data->bake_instructions : GPU_UNKNOWN_INSTRUCTIONS;
        int rows = allowance / (target->w * instructions);
        if (rows < 1) rows = 1;
        if (rows > target->h - layer->row) rows = target->h - layer->row;
        SDL_Rect clip = {0, layer->row, target->w, rows};
        glBindFramebuffer(GL_FRAMEBUFFER, target->fbo);
        glViewport(0, 0, target->w, target->h);
        // Clear only a new object strip. Full-screen background plates are opaque.
        if (k == OBJECT) {
            glEnable(GL_SCISSOR_TEST);
            glScissor(0, clip.y, clip.w, clip.h);
            glClearColor(0, 0, 0, 0);
            glClear(GL_COLOR_BUFFER_BIT);
        }
        float object_scale = GPU_OBJECT_FRACTION * fminf(scene->w, scene->h);
        float cx = 0.5f * scene->w, cy = 0.575f * scene->h;
        draw_layer_at(k, layer->pending, &scene->bake_frame, 0, target->w, target->h,
                      scene->w, scene->h, 0, cx - floorf(cx - object_scale * .5f),
                      cy - floorf(cy - object_scale * .5f), object_scale, &clip);
        layer->row += rows;
        layer->ready = layer->row == target->h;
        layer->staged = layer->ready;
        return 1;
    }
    return 0;
}

static void clock_hands(int W, int H, float cx, float cy, float size, float t, float dim) {
    const float tau = 2.f * PI_F;
    t = fmodf(t, 64.f);
    float unwind = clampf((t - 62.f) * .5f, 0.f, 1.f);
    float remaining = t < 60.f ? 300.f * (1.f - t / 60.f) : 300.f * unwind * unwind * (3.f - 2.f * unwind);
    float minutes = 1.f - remaining / 3600.f;
    float angle[] = {tau * (11.f + minutes) / 12.f, tau * minutes, -tau * remaining / 60.f};
    const float length[] = {.165f, .250f, .285f}, tail[] = {.032f, .036f, .075f}, width[] = {.017f, .0125f, .0024f};
    const float gold[] = {1.f, .79f, .44f}, red[] = {.91f, .45f, .26f};
    for (int i = 0; i < 3; i++) {
        float dx = sinf(angle[i]), dy = -cosf(angle[i]);
        float L = size * length[i], T = size * tail[i], B = size * width[i];
        float mid = (L - T) * .5f;
        float w = fabsf(dx) * (L + T) + 2.f * B + 2.f, h = fabsf(dy) * (L + T) + 2.f * B + 2.f;
        quad_rect(&P_hand, W, H, cx + dx * mid - w * .5f, cy + dy * mid - h * .5f, w, h, 0);
        glUniform2f(P_hand.u[3], w, h);
        glUniform2f(P_hand.u[4], dx, dy);
        /* Fragment coordinates are local to the centre of this tight rectangle. */
        glUniform4f(P_hand.u[5], L, T, B, dim);
        glUniform3fv(P_hand.u[6], 1, i == 2 ? red : gold);
        glUniform1f(P_hand.u[7], mid);
        draw_quad();
    }
}

static void weather_draw(const frame_t *f, int W, int H, int kind, double started) {
    glEnable(GL_BLEND);
    glBlendFuncSeparate(GL_ONE, GL_ONE, GL_ZERO, GL_ONE);
    glUseProgram(P_weather.prog);
    glBindBuffer(GL_ARRAY_BUFFER, vbo_weather);
    glEnableVertexAttribArray(0);
    glDisableVertexAttribArray(1);
    glVertexAttribPointer(0, 4, GL_FLOAT, GL_FALSE, 0, (void *)0);
    glUniform4f(P_weather.u[0], (float)fmod(f->time - started + GPU_PLATE_TIME, 3600.0), f->beat, f->dim, kind);
    glUniform1f(P_weather.u[1], (float)fminf(W, H) / 1050.f);
    glDrawArrays(GL_POINTS, 0, GPU_WEATHER_POINTS);
    glDisable(GL_BLEND);
}

static void scene_draw(scene_t *scene, const frame_t *f, const int pick[LAYER_KINDS],
                       GLuint output, int still) {
    int W = scene->w, H = scene->h;
    if (!scene->viable) {
        clear_target(output, W, H, 1.f);
        return;
    }

    int requested[LAYER_KINDS], status[LAYER_KINDS], refresh[LAYER_KINDS] = {0};
    int date_changed = f->date.year != scene->bake_frame.date.year ||
        f->date.month != scene->bake_frame.date.month || f->date.day != scene->bake_frame.date.day ||
        scene->bake_auto != themes.look.automatic || scene->bake_frame.holiday.preset != f->holiday.preset;
    int changed = 0;
    for (int k = 0; k < LAYER_KINDS; k++) {
        scene_layer_t *layer = &scene->layers[k];
        status[k] = layer_status(k, pick[k]);
        requested[k] = status[k] < 0 ? 0 : pick[k];
        if (date_changed && status[k] > 0 && requested[k] > 0 && !scene_is_live(k, requested[k])) {
            layer_t *source = &themes.layers[k][requested[k]];
            refresh[k] = source->uniforms[U_DATE] >= 0 || source->uniforms[U_SEASON] >= 0;
        }
        changed |= requested[k] != layer->pending || refresh[k];
    }
    if (changed) {
        scene->bake_frame = *f;
        scene->bake_frame.time = GPU_PLATE_TIME;
        scene->bake_frame.plate = 1;
        scene->bake_auto = themes.look.automatic;
        scene->bake_frame.dim = 1.f;
        scene->bake_frame.playing = scene->bake_frame.beat = scene->bake_frame.beat_strength = 0;
        memset(scene->bake_frame.bands, 0, sizeof scene->bake_frame.bands);
        for (int k = 0; k < LAYER_KINDS; k++) {
            scene_layer_t *layer = &scene->layers[k];
            if (layer->pending == requested[k] && !refresh[k]) continue;
            layer->pending = requested[k];
            layer->row = layer->staged = 0;
            layer->ready = (!refresh[k] && layer->active == requested[k]) ||
                           requested[k] < 0 || (status[k] > 0 && scene_is_live(k, requested[k]));
        }
    }

    int phase = scene->tick++ & 1, baked = 0;
    if (still) {
        while ((!scene->layers[BACKGROUND].ready || !scene->layers[OBJECT].ready) && !g_quit)
            scene_bake_slice(scene, INT_MAX);
    } else if (phase == GPU_OBJECT_PHASE) {
        scene_bake_slice(scene, GPU_BAKE_ALLOWANCE);
    } else if (scene->layers[BACKGROUND].active == 0 ||
               (!scene_is_live(BACKGROUND, scene->layers[BACKGROUND].active) &&
                !background_flow(scene->layers[BACKGROUND].active))) {
        baked = scene_bake_slice(scene, GPU_BACKGROUND_BAKE_ALLOWANCE);
    }

    // Publish a complete pair at the start of its normal update phase.
    if (!baked && (phase == GPU_BACKGROUND_PHASE || still) &&
        scene->layers[BACKGROUND].ready && scene->layers[OBJECT].ready) {
        for (int k = 0; k < LAYER_KINDS; k++) {
            scene_layer_t *layer = &scene->layers[k];
            if (layer->active != layer->pending) {
                int next_live = layer->pending >= 0 && scene_is_live(k, layer->pending);
                layer->hold_plate = k == OBJECT && next_live && layer->active > 0 &&
                                    !scene_is_live(k, layer->active);
                layer->active = layer->pending;
                if (k == BACKGROUND || !next_live) layer->live_ready = 0;
                layer->started = f->time;
            }
            if (layer->staged) {
                layer->front = 1 - layer->front;
                layer->staged = 0;
            }
        }
    }

    scene_layer_t *bg = &scene->layers[BACKGROUND], *obj = &scene->layers[OBJECT];
    int background_live = bg->active > 0 && scene_is_live(BACKGROUND, bg->active);
    int object_live = obj->active >= 0 && scene_is_live(OBJECT, obj->active);
    int flow = background_flow(bg->active);
    if (phase == GPU_BACKGROUND_PHASE || still)
        scene->using_low = !still && scene->prefer_low;
    target_t *bg_live = scene->using_low ? &scene->background_low : &bg->live;
    if (flow && (phase == GPU_BACKGROUND_PHASE || still))
        flow_update(bg_live, (float)fmod(f->time - bg->started, 3600.0), flow);
    if (background_live && (phase == GPU_BACKGROUND_PHASE || still)) {
        clear_target(bg_live->fbo, bg_live->w, bg_live->h, 1.f);
        draw_layer(BACKGROUND, bg->active, f, bg->started, bg_live->w, bg_live->h, W, H, 0);
        bg->live_ready = 1;
    }
    if (object_live && (phase == GPU_OBJECT_PHASE || still)) {
        target_t *target = &obj->live;
        clear_target(target->fbo, target->w, target->h, 0.f);
        draw_layer_at(OBJECT, obj->active, f, obj->started, target->w, target->h, W, H, 0,
                      target->w * 0.5f, target->h * 0.5f, target->w, NULL);
        obj->live_ready = 1;
        obj->hold_plate = 0;
    }

    clear_target(output, W, H, 1.f);
    if (bg->active == 0) {
        builtin_stars(f, W, H, W, H, (float)f->time);
    } else if (background_live && bg->live_ready) {
        target_present(bg_live, W, H, 0);
    } else if (flow) {
        flow_present(&bg->native[bg->front], bg_live, W, H, f, flow);
    } else if (!background_live) {
        const gpu_layer_t *data = gpu_layer(BACKGROUND, bg->active);
        float motion = data ? data->motion * 0.01f : 0.10f;
        float warp = data ? data->warp * 0.001f : 0.f;
        plate_draw(&P_atmosphere, &bg->native[bg->front], W, H, 0, 0, W, H, f, motion, warp, 0);
        if (data) {
            if (!strcmp(data->id, "winter-snow") || !strcmp(data->id, "christmas-snow-night"))
                weather_draw(f, W, H, 1, bg->started);
            else if (!strcmp(data->id, "fireworks-night"))
                weather_draw(f, W, H, 2, bg->started);
        }
    }
    if (obj->active >= 0 && (!object_live || obj->live_ready || obj->hold_plate)) {
        const gpu_layer_t *data = gpu_layer(OBJECT, obj->active);
        float size = scene->side * (1.f + GPU_OBJECT_PULSE * f->beat);
        float cx = floorf(0.5f * W - scene->side * .5f) + scene->side * .5f;
        float cy = H - floorf(0.575f * H - scene->side * .5f) - scene->side * .5f;
        glEnable(GL_BLEND);
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
        const target_t *surface = object_live && !obj->hold_plate ? &obj->live : &obj->native[obj->front];
        float motion = !object_live && data ? data->motion * 0.01f : 0.f;
        float warp = !object_live && data ? data->warp * .001f : 0.f;
        plate_draw(&P_plate, surface, W, H, cx - size * .5f, cy - size * .5f,
                   size, size, f, motion, warp, object_live);
        if (data && !strcmp(data->id, "clock-countdown"))
            clock_hands(W, H, cx, cy, size, (float)(f->time - obj->started), f->dim);
        glDisable(GL_BLEND);
    }
}

static int check_layers(void) {
    int failures = 0;
    frame_t f = {.date = {2026, 6, 1}, .dim = 1.f, .holiday = {.elapsed = -1}};
    target_t rgba = {0};
    if (!target_resize(&rgba, 160, 120)) return 1;
    for (int k = 0; k < LAYER_KINDS; k++) {
        for (int i = 0; i < themes.layer_count[k]; i++) {
            layer_t *l = &themes.layers[k][i];
            int ok = layer_compile(k, l, 1);
            for (int target = 0; ok && target < 2; target++) {
                f.plate = target;
                clear_target(target ? rgba.fbo : 0, 160, 120, k != OBJECT);
                ok = draw_layer(k, i, &f, 0., 160, 120, 160, 120, 1);
                glFinish();
            }
            if (ok) printf("OK %s/%s%s\n", layer_dirs[k], l->id, l->builtin ? " (built-in)" : "");
            else failures++;
        }
    }
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    target_free(&rgba);
    return failures ? 1 : 0;
}

static void shape(int W, int H, float x, float y, float w, float h, float radius,
                  const float rgb[3], float alpha, int gradient) {
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    if (gradient) {
        quad_rect(&P_scrim, W, H, x, y, w, h, 0);
        glUniform4f(P_scrim.u[3], rgb[0], rgb[1], rgb[2], alpha);
        draw_quad();
        return;
    }
    quad_rect(&P_shape, W, H, x, y, w, h, 0);
    glUniform4f(P_shape.u[3], rgb[0], rgb[1], rgb[2], alpha);
    glUniform2f(P_shape.u[4], w, h);
    glUniform1f(P_shape.u[5], radius);
    glUniform1f(P_shape.u[6], gradient);
    draw_quad();
}

enum { CARD_SITE, CARD_BACK, CARD_ORB, CARD_EXIT, CARD_AUTO, CARD_PRESET, CARD_OBJECT, CARD_BACKGROUND };
enum { MAX_CARDS = MAX_SITES + MAX_PRESETS + LAYER_KINDS * MAX_LAYERS + 4 };

typedef struct {
    SDL_Rect rect;
    int kind, index, preview_ready, snapshot_tried;
    const char *label;
    tex_t title;
    target_t preview;
    int preview_flip;
} card_t;

typedef struct { int y; tex_t text; } heading_t;

static struct {
    int open, focus, hover, count, heading_count, cols, scroll, bottom, height;
    int W, H, x, top, width, gap, card_w, cursor_x, cursor_y, pointer;
    double interacted, moved, pulse[2], error_until, preview_after;
    float arrow_alpha;
    unsigned caps;
    card_t cards[MAX_CARDS];
    heading_t headings[16];
    tex_t title, auto_sub, error, play, mouse, chevron[2], check, grid_hint;
    target_t backdrop, modal_backdrop;
    int modal_backdrop_phase;
    char auto_key[220];
    int modal, action, arrow_hover;
    double live_after, live_start;
    int live_valid;
    SDL_Rect view, arrows[2], actions[2], dialog;
    tex_t modal_name, modal_kind, modal_position, modal_hint, loading, action_labels[2];
    target_t live;
    scene_t preview_scene;
} menu;

static const SDL_Color UI_WHITE = {244, 246, 255, 255}, UI_MUTED = {174, 183, 207, 255};
static const float WHITE[3] = {1.f, 1.f, 1.f}, BLACK[3] = {0.f, 0.f, 0.f};
static const float MENU_FILL[3] = {0.031f, 0.039f, 0.071f};
static const float CARD_FILL[3] = {0.09f, 0.105f, 0.16f};
static const float CARD_EDGE[3] = {0.18f, 0.20f, 0.28f};

static void ui_tex(const tex_t *t, int W, int H, float x, float y, float w, float h,
                   float radius, float alpha, const float rgb[3], int flip) {
    if (!t->tex) return;
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    quad_rect(&P_tex, W, H, x, y, w, h, flip);
    glActiveTexture(GL_TEXTURE0); glBindTexture(GL_TEXTURE_2D, t->tex);
    glUniform1i(P_tex.u[3], 0);
    glUniform1f(P_tex.u[4], alpha); glUniform1f(P_tex.u[5], radius);
    glUniform2f(P_tex.u[6], w, h); glUniform3fv(P_tex.u[7], 1, rgb);
    draw_quad();
}

static void ui_label(const tex_t *t, int W, int H, float x, float y) {
    ui_tex(t, W, H, x, y, t->w, t->h, 0.f, 1.f, WHITE, 0);
}

static int warm_gpu_passes(int W, int H, GLuint output) {
    frame_t frame = {.dim = 1.f};
    target_t sample = {0}, flow = {0};
    if (!target_resize(&sample, 32, 32) || !target_resize(&flow, 32, 32)) {
        target_free(&sample);
        return 0;
    }
    clear_target(sample.fbo, sample.w, sample.h, 1.f);
    flow_update(&flow, 1.f, 1);
    clear_target(output, W, H, 1.f);
    target_present(&sample, W, H, 0);
    flow_present(&sample, &flow, W, H, &frame, 1);
    plate_draw(&P_atmosphere, &sample, W, H, 0, 0, W, H, &frame, .15f, .001f, 0);
    glEnable(GL_BLEND);
    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
    plate_draw(&P_plate, &sample, W, H, 0, 0, 100, 100, &frame, .2f, 0, 0);
    glDisable(GL_BLEND);
    tex_t texture = {sample.tex, 32, 32};
    const float white[3] = {1, 1, 1};
    ui_tex(&texture, W, H, 0, 0, 32, 32, 5, 1, white, 0);
    shape(W, H, 20, 2, 40, 30, 5, white, 1, 0);
    shape(W, H, 20, 2, 40, 30, 0, white, 1, 1);
    glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
    clock_hands(W, H, 80, 60, 80, 3, 1);
    uint32_t seed = rng_state;
    streak_spawn(W, H, .5f);
    builtin_stars(&frame, W, H, W, H, 1.f);
    memset(streaks, 0, sizeof streaks);
    rng_state = seed;
    weather_draw(&frame, W, H, 1, 0.);
    weather_draw(&frame, W, H, 2, 0.);
    glFinish();
    target_free(&sample);
    target_free(&flow);
    return glGetError() == GL_NO_ERROR;
}

static int check_gpu_passes(void) {
    target_t scratch = {0};
    if (!target_resize(&scratch, 160, 120)) return 0;
    int ok = warm_gpu_passes(160, 120, 0) && warm_gpu_passes(160, 120, scratch.fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    target_free(&scratch);
    return ok;
}

static pid_t commands[16], overlay_command;

static pid_t command_start(const char *path, const char *action, const char *arg) {
    for (size_t i = 0; i < sizeof commands / sizeof *commands; i++) {
        if (commands[i]) continue;
        char *const argv[] = {(char *)path, (char *)action, (char *)arg, NULL};
        int err = posix_spawn(&commands[i], path, NULL, NULL, argv, environ);
        if (!err) return commands[i];
        fprintf(stderr, "orb: %s %s: %s\n", path, action, strerror(err));
        commands[i] = 0;
        return 0;
    }
    return 0;
}

static void commands_reap(double now) {
    for (size_t i = 0; i < sizeof commands / sizeof *commands; i++) {
        if (commands[i] <= 0) continue;
        int status;
        pid_t pid = waitpid(commands[i], &status, WNOHANG);
        if (pid > 0 && pid == overlay_command) {
            overlay_command = 0;
            if (WIFEXITED(status) && WEXITSTATUS(status) == 0) g_quit = 1;
            else menu.error_until = now + 4.;
        }
        if (pid > 0 || (pid < 0 && errno == ECHILD)) commands[i] = 0;
    }
}

/* Keep labels readable even when an installed theme names a glyph the
 * appliance fonts cannot draw. Metadata has already been validated as UTF-8. */
static tex_t menu_text(const char *text, TTF_Font *font, TTF_Font *cjk, int width, SDL_Color color) {
    if (!font) return (tex_t){0};
    char supported[256];
    size_t len = 0;
    const unsigned char *p = (const unsigned char *)text;
    while (*p && len + 4 < sizeof supported) {
        const unsigned char *start = p;
        uint32_t cp = *p++;
        if (cp >= 0x80) {
            cp &= cp < 0xE0 ? 0x1F : cp < 0xF0 ? 0x0F : 0x07;
            while ((*p & 0xC0) == 0x80) cp = (cp << 6) | (*p++ & 0x3F);
        }
        TTF_Font *selected = cp_is_wide(start) && cjk ? cjk : font;
        if (cp < 0x20 || !TTF_GlyphIsProvided32(selected, cp)) supported[len++] = cp < 0x20 ? ' ' : '?';
        else {
            memcpy(supported + len, start, p - start);
            len += p - start;
        }
    }
    supported[len] = 0;
    return render_line(supported, font, cjk, width, color);
}

static void menu_heading(const char *label, int y, int major) {
    heading_t *h = &menu.headings[menu.heading_count++];
    h->y = y;
    h->text = menu_text(label, major ? f_artist : f_small, NULL, menu.width, major ? UI_WHITE : UI_MUTED);
}

static void add_card(int kind, int index, const char *label, SDL_Rect rect) {
    menu.cards[menu.count++] = (card_t){.kind = kind, .index = index, .label = label, .rect = rect};
}

static void menu_card(int kind, int index, const char *label, int col, int y, int height, int span) {
    add_card(kind, index, label, (SDL_Rect){
        menu.x + col * (menu.card_w + menu.gap), y,
        span * menu.card_w + (span - 1) * menu.gap, height
    });
}

static int listen_cards(int y, int tile) {
    int cols = menu.cols + (menu.cols >= 6);
    int gap = menu.gap;
    int width = (menu.width - (cols - 1) * gap) / cols;
    int hero_height = 2 * tile + gap;
    int rows = 2, col = 2, row = 0;
    if (cols == 2) {
        hero_height = tile + tile / 2;
        rows = 0;
        col = 0;
    }
    add_card(CARD_SITE, 0, themes.sites[0].label,
             (SDL_Rect){menu.x, y, 2 * width + gap, hero_height});
    if (cols == 2) y += hero_height + gap;
    for (int i = 1; i < themes.site_count; i++) {
        if (col >= cols) { row++; col = row < 2 && cols > 2 ? 2 : 0; }
        add_card(CARD_SITE, i, themes.sites[i].label,
                 (SDL_Rect){menu.x + col * (width + gap), y + row * (tile + gap), width, tile});
        col++;
        if (row >= rows) rows = row + 1;
    }
    return y + rows * (tile + gap);
}

static int menu_rows_end(int y, int n, int height) {
    return y + ((n + menu.cols - 1) / menu.cols) * (height + menu.gap);
}

static int menu_width(int W, int H) {
    return (int)fminf(W * 0.858f, ui_height(W, H) * 2.1f);
}

static int menu_columns(int W, int H) {
    return (int)clampf(menu_width(W, H) / fmaxf(142.f, ui_height(W, H) * 0.213f), 2, 8);
}

static void menu_build(int W, int H) {
    if (menu.count) return;
    int s = ui_height(W, H);
    menu.W = W; menu.H = H;
    menu.width = menu_width(W, H);
    menu.x = (W - menu.width) / 2;
    menu.gap = (int)fmaxf(5, s * 0.013f);
    menu.cols = menu_columns(W, H);
    menu.card_w = (menu.width - (menu.cols - 1) * menu.gap) / menu.cols;

    menu.title = menu_text("Menu", f_name, NULL, menu.width, UI_WHITE);
    menu.grid_hint = menu_text(O.overlay ? "Enter select  ·  Esc / Back return to website" : "Enter preview  ·  Esc close",
                               f_small, NULL, menu.width, UI_MUTED);
    menu.top = (int)fmaxf(s * 0.135f, s * 0.057f + menu.title.h + 2 * menu.gap);
    menu.bottom = H - (int)fmaxf(menu.grid_hint.h + 2 * menu.gap, s * 0.08f);
    int tile = (int)fmaxf(28.f, s * 0.062f);
    int card = (int)fmaxf(46.f, fmaxf(s * 0.127f, menu.card_w * 0.54f));
    int section = (int)fmaxf(18.f, s * 0.046f), subheading = (int)fmaxf(13.f, s * 0.032f);
    int y = 0;
    if (O.overlay) {
        int w = (int)fminf((menu.width - 2 * menu.gap) / 3.f, s * 0.185f);
        int h = (int)fmaxf(menu.grid_hint.h + 12, s * 0.043f);
        add_card(CARD_BACK, 0, "Back to website", (SDL_Rect){menu.x, y, w, h});
        /* The orb over the browser: the site keeps playing underneath. */
        add_card(CARD_ORB, 0, "Show orb", (SDL_Rect){menu.x + (menu.width - w) / 2, y, w, h});
        add_card(CARD_EXIT, 0, "Exit browser", (SDL_Rect){menu.x + menu.width - w, y, w, h});
        y += h + menu.gap;
    }
    menu_heading("Listen", y, 1);
    y += section;
    /* Keep the casting hint with Listen when scrolling. */
    menu_heading("Or cast from your phone: YouTube Music > Cast > PiPlayer", y, 0);
    y += menu.headings[menu.heading_count - 1].text.h + menu.gap;
    y = listen_cards(y, tile) + menu.gap;
    menu_heading("Presets", y, 1);
    y += section;
    int auto_h = (int)fmaxf(tile, s * 0.074f);
    menu_card(CARD_AUTO, 0, NULL, 0, y, auto_h, menu.cols);
    y += auto_h + menu.gap;

    static const char *const categories[] = {"classic", "faith", "faith-holiday", "holiday", "season", "space", "mood", ""};
    static const char *const labels[] = {"Classic", "Faith", "Christian holidays", "Holidays", "Seasons", "Space", "Mood", "Other presets"};
    for (size_t k = 0; k < sizeof categories / sizeof *categories; k++) {
        int n = 0;
        for (int i = 0; i < themes.preset_count; i++) {
            const preset_t *p = &themes.presets[i];
            size_t cat = 0;
            while (categories[cat][0] && strcmp(p->category, categories[cat])) cat++;
            if (cat != k) continue;
            if (!n) { menu_heading(labels[k], y, 0); y += subheading; }
            menu_card(CARD_PRESET, i, p->name, n % menu.cols,
                      y + (n / menu.cols) * (card + menu.gap), card, 1);
            n++;
        }
        if (n) y = menu_rows_end(y, n, card) + menu.gap;
    }
    for (int kind = OBJECT; kind >= BACKGROUND; kind--) {
        menu_heading(kind == OBJECT ? "Visualizer" : "Background", y, 1);
        y += section;
        int n = 0;
        if (kind == OBJECT) menu_card(CARD_OBJECT, -1, "None", n++, y, card, 1);
        for (int i = 0; i < themes.layer_count[kind]; i++) {
            const layer_t *l = &themes.layers[kind][i];
            if (!l->valid) continue;
            menu_card(kind == OBJECT ? CARD_OBJECT : CARD_BACKGROUND, i, l->name,
                      n % menu.cols, y + (n / menu.cols) * (card + menu.gap), card, 1);
            n++;
        }
        y = menu_rows_end(y, n, card) + menu.gap;
    }
    menu.height = y;
}

static int scroll_limit(void) { return (int)fmaxf(0, menu.height - (menu.bottom - menu.top)); }

static void menu_open(int W, int H, double now, int mouse) {
    menu_build(W, H);
    menu.open = 1;
    menu.interacted = now;
    menu.preview_after = now + 0.08;
    menu.modal = 0;
    menu.scroll = 0;
    menu.focus = O.overlay ? 3 : 0;   /* the first Listen site, after Back / Show orb / Exit */
    menu.hover = -1;
    menu.pointer = mouse;
}

static int menu_hit(int x, int y) {
    if (y < menu.top || y >= menu.bottom) return -1;
    SDL_Point p = {x, y - menu.top + menu.scroll};
    for (int i = 0; i < menu.count; i++)
        if (SDL_PointInRect(&p, &menu.cards[i].rect)) return i;
    return -1;
}

static void menu_reveal_focus(void) {
    SDL_Rect selected = menu.cards[menu.focus].rect;
    if (selected.y < menu.scroll) menu.scroll = selected.y;
    if (selected.y + selected.h > menu.scroll + menu.bottom - menu.top)
        menu.scroll = selected.y + selected.h - (menu.bottom - menu.top);
    menu.scroll = (int)clampf(menu.scroll, 0, scroll_limit());
}

static void menu_focus_key(SDL_Keycode key, int reverse) {
    int i = menu.focus, next = i;
    SDL_Rect r = menu.cards[i].rect;
    if (key == SDLK_TAB) next = (i + (reverse ? menu.count - 1 : 1)) % menu.count;
    else if (key == SDLK_LEFT || key == SDLK_RIGHT || key == SDLK_UP || key == SDLK_DOWN) {
        int horizontal = key == SDLK_LEFT || key == SDLK_RIGHT;
        int forward = key == SDLK_RIGHT || key == SDLK_DOWN;
        int best_gap = INT_MAX, best_alignment = INT_MAX;
        for (int j = 0; j < menu.count; j++) {
            SDL_Rect c = menu.cards[j].rect;
            int gap, alignment;
            if (horizontal) {
                gap = forward ? c.x - (r.x + r.w) : r.x - (c.x + c.w);
                if (c.y >= r.y + r.h || r.y >= c.y + c.h) continue;
                alignment = abs((2 * c.y + c.h) - (2 * r.y + r.h));
            } else {
                gap = forward ? c.y - (r.y + r.h) : r.y - (c.y + c.h);
                alignment = r.w > menu.card_w * 2 ? c.x : abs((2 * c.x + c.w) - (2 * r.x + r.w));
            }
            if (gap < 0) continue;
            if (gap < best_gap || (gap == best_gap && alignment < best_alignment)) {
                best_gap = gap;
                best_alignment = alignment;
                next = j;
            }
        }
    }
    menu.focus = next;
    menu_reveal_focus();
}

static int menu_select(int index, frame_t *f, double now) {
    if (index < 0) return 0;
    const card_t *c = &menu.cards[index];
    look_t look = themes.look;
    if (c->kind == CARD_BACK) { g_quit = 1; return 1; }
    if (c->kind == CARD_ORB) {
        if (overlay_command) return 0;
        /* Replaces this menu with the orb overlay; Chromium (and its audio) keeps running. */
        pid_t pid = command_start("/opt/piplayer/browser/bin/piplayer-orb-overlay", "orb", NULL);
        if (!pid) menu.error_until = now + 4.;
        else overlay_command = pid;
        return pid != 0;
    }
    if (c->kind == CARD_SITE || c->kind == CARD_EXIT) {
        if (overlay_command) return 0;
        int exit_browser = c->kind == CARD_EXIT;
        const char *url = exit_browser ? NULL : themes.sites[c->index].url;
        pid_t pid = command_start("/opt/piplayer/browser/bin/piplayer-mode", exit_browser ? "orb" : "browser", url);
        if (!pid) menu.error_until = now + 4.;
        else if (O.overlay) overlay_command = pid;
        else menu.open = 0;
        return pid != 0;
    }
    if (c->kind == CARD_AUTO) look.automatic = !look.automatic;
    else if (c->kind == CARD_PRESET) {
        const preset_t *preset = &themes.presets[c->index];
        look.automatic = 0;
        for (int k = 0; k < LAYER_KINDS; k++)
            if (preset->layer[k][0]) strcpy(look.layer[k], preset->layer[k]);
    } else {
        int kind = c->kind == CARD_OBJECT ? OBJECT : BACKGROUND;
        /* If Auto was active, keep the other currently visible layer. */
        if (look.automatic && f->holiday.preset) {
            int other = kind == OBJECT ? BACKGROUND : OBJECT;
            if (f->holiday.preset->layer[other][0])
                strcpy(look.layer[other], f->holiday.preset->layer[other]);
        }
        look.automatic = 0;
        strcpy(look.layer[kind], c->index < 0 ? "none" : themes.layers[kind][c->index].id);
    }
    if (c->kind >= CARD_PRESET && !menu.live_valid && !O.snapshot) return 0;
    if (!look_write(&themes, &look)) {
        fprintf(stderr, "orb: could not write %s\n", themes.look_file);
        menu.error_until = now + 4.;
        return 0;
    }
    apply_look(f, 0);
    menu.error_until = 0;
    return 1;
}

static const char *look_card_id(const card_t *c) {
    if (c->kind == CARD_PRESET) return themes.presets[c->index].id;
    if (c->index < 0) return "none";
    int kind = c->kind == CARD_OBJECT ? OBJECT : BACKGROUND;
    return themes.layers[kind][c->index].id;
}

static void modal_layout(void) {
    int W = menu.W, H = menu.H, s = ui_height(W, H);
    int w = (int)(W * 0.68f), h = (int)(H * 0.68f);
    int head = (int)fmaxf(22.f, s * 0.095f), foot = (int)fmaxf(28.f, s * 0.15f);
    if (h + head + foot > H - 8) {
        h = H - 8 - head - foot;
        w = (int)lroundf((float)h * W / H);
    }
    int pad = (int)fmaxf(5.f, s * 0.018f);
    int top = (H - h - head - foot) / 2;
    menu.view = (SDL_Rect){(W - w) / 2, top + head, w, h};
    SDL_Rect v = menu.view;
    menu.dialog = (SDL_Rect){v.x - pad, top, w + 2 * pad, h + head + foot};
    int aw = (int)fminf(w * 0.42f, fmaxf(42.f, s * 0.18f));
    int ah = (int)fminf(foot * 0.58f, fmaxf(18.f, s * 0.064f));
    menu.actions[0] = (SDL_Rect){W / 2 - aw - pad / 2, v.y + h + pad, aw, ah};
    menu.actions[1] = (SDL_Rect){W / 2 + pad / 2, v.y + h + pad, aw, ah};
    int side = (int)fminf(v.x - 2, fmaxf(18.f, s * 0.072f));
    menu.arrows[0] = (SDL_Rect){(v.x - side) / 2, v.y + (h - side) / 2, side, side};
    menu.arrows[1] = (SDL_Rect){W - menu.arrows[0].x - side, menu.arrows[0].y, side, side};
    menu.modal_hint = menu_text("← → browse  ·  Enter apply  ·  Esc back", f_small, NULL, w, UI_MUTED);
    menu.loading = menu_text("Loading preview…", f_artist, NULL, w, UI_MUTED);
    menu.action_labels[0] = menu_text("Apply", f_artist, NULL, aw - 4, UI_WHITE);
    menu.action_labels[1] = menu_text("Back", f_artist, NULL, aw - 4, UI_WHITE);
    /* Allocate before opening a dialog. Two frames prepare its native backing. */
    target_resize(&menu.modal_backdrop, W, H);
    if (w > 0 && h > 0 && target_resize(&menu.live, (w * 2) / 3, (h * 2) / 3))
        scene_resize(&menu.preview_scene, menu.live.w, menu.live.h);
}

static void modal_labels(void) {
    const card_t *c = &menu.cards[menu.focus];
    const char *kind = c->kind == CARD_PRESET ? "Preset" :
                       c->kind == CARD_OBJECT ? "Visualizer" : "Background";
    int position = 0, count = 0;
    for (int i = 0; i < menu.count; i++) {
        if (menu.cards[i].kind != c->kind) continue;
        count++;
        if (i == menu.focus) position = count;
    }
    char label[48];
    snprintf(label, sizeof label, "%d of %d", position, count);
    tex_free(&menu.modal_name); tex_free(&menu.modal_kind); tex_free(&menu.modal_position);
    menu.modal_kind = menu_text(kind, f_small, NULL, menu.view.w, UI_MUTED);
    menu.modal_position = menu_text(label, f_small, NULL, menu.view.w, UI_MUTED);
    int width = menu.view.w - menu.modal_position.w - menu.gap;
    menu.modal_name = menu_text(c->label, f_title, f_title_cjk, width, UI_WHITE);
}

static void modal_open(double now) {
    menu.modal = 1;
    menu.modal_backdrop_phase = 0;
    menu.action = 0;
    menu.arrow_hover = -1;
    menu.live_start = now;
    menu.live_valid = 0;
    menu.live_after = now + 0.045;
    modal_labels();
}

static int modal_open_id(const char *selection, double now) {
    for (int i = 0; i < menu.count; i++) {
        const card_t *c = &menu.cards[i];
        if (c->kind < CARD_PRESET) continue;
        const char *kind = c->kind == CARD_PRESET ? "preset" :
                           c->kind == CARD_OBJECT ? "object" : "background";
        size_t n = strlen(kind);
        if (!strncmp(selection, kind, n) && selection[n] == ':' && !strcmp(selection + n + 1, look_card_id(c))) {
            menu.focus = i;
            menu_reveal_focus();
            modal_open(now);
            return 1;
        }
    }
    return 0;
}

static void modal_step(int direction, double now) {
    int kind = menu.cards[menu.focus].kind;
    int index = menu.focus;
    do {
        index = (index + direction + menu.count) % menu.count;
    } while (menu.cards[index].kind != kind);
    if (index == menu.focus) return;
    menu.focus = index;
    menu_reveal_focus();
    menu.live_start = now;
    menu.live_valid = 0;
    menu.live_after = now + 0.045;
    modal_labels();
}

static void modal_close(double now) {
    menu.modal = 0;
    menu.hover = -1;
    menu.preview_after = now + 0.08;
}

static void menu_activate(int index, frame_t *f, double now) {
    if (index < 0) return;
    menu.focus = index;
    if (menu.cards[index].kind >= CARD_PRESET) modal_open(now);
    else menu_select(index, f, now);
}

static void modal_event(const SDL_Event *ev, frame_t *f, double now) {
    if (ev->type == SDL_KEYDOWN) {
        menu.interacted = now;
        menu.pointer = 0;
        menu.arrow_hover = -1;
        switch (ev->key.keysym.sym) {
        case SDLK_LEFT: modal_step(-1, now); break;
        case SDLK_RIGHT: modal_step(1, now); break;
        case SDLK_TAB: case SDLK_UP: case SDLK_DOWN: menu.action = !menu.action; break;
        case SDLK_ESCAPE:
            if (!ev->key.repeat) modal_close(now);
            break;
        case SDLK_RETURN: case SDLK_KP_ENTER: case SDLK_SPACE:
            if (!ev->key.repeat && (menu.action || menu_select(menu.focus, f, now))) modal_close(now);
            break;
        default: break;
        }
    } else if (ev->type == SDL_MOUSEWHEEL) {
        menu.interacted = now;
        float wheel = fabsf(ev->wheel.preciseX) > fabsf(ev->wheel.preciseY)
                      ? ev->wheel.preciseX : -ev->wheel.preciseY;
        if (ev->wheel.direction == SDL_MOUSEWHEEL_FLIPPED) wheel = -wheel;
        if (wheel) modal_step(wheel > 0 ? 1 : -1, now);
    } else if (ev->type == SDL_MOUSEMOTION || ev->type == SDL_MOUSEBUTTONDOWN) {
        menu.interacted = now;
        SDL_Point point = {menu.cursor_x, menu.cursor_y};
        int action = -1;
        menu.arrow_hover = -1;
        for (int i = 0; i < 2; i++) {
            if (SDL_PointInRect(&point, &menu.actions[i])) action = i;
            if (SDL_PointInRect(&point, &menu.arrows[i])) menu.arrow_hover = i;
        }
        if (action >= 0) menu.action = action;
        if (ev->type != SDL_MOUSEBUTTONDOWN) return;
        if (ev->button.button == SDL_BUTTON_RIGHT) modal_close(now);
        else if (ev->button.button == SDL_BUTTON_LEFT) {
            if (action >= 0) {
                if (action || menu_select(menu.focus, f, now)) modal_close(now);
            } else if (menu.arrow_hover >= 0) modal_step(menu.arrow_hover ? 1 : -1, now);
            else if (!SDL_PointInRect(&point, &menu.dialog)) modal_close(now);
        }
    }
}

static SDL_Rect arrow_rect(int i, int W, int H) {
    float side = fmaxf(36.f, ui_height(W, H) * 0.104f), half = 0.40f * fminf(W, H);
    float x = W * 0.5f + (i ? 1 : -1) * (half + side * 0.63f);
    x = clampf(x, side * 0.5f + 4, W - side * 0.5f - 4);
    return (SDL_Rect){(int)(x - side * 0.5f), (int)(0.425f * H - side * 0.5f),
                      (int)side, (int)side};
}

static int arrow_hit(int x, int y, int W, int H) {
    SDL_Point p = {x, y};
    for (int i = 0; i < 2; i++) {
        SDL_Rect r = arrow_rect(i, W, H);
        if ((menu.caps & (1u << i)) && SDL_PointInRect(&p, &r)) return i;
    }
    return -1;
}

static void menu_event(const SDL_Event *ev, int W, int H, int ww, int wh, frame_t *f, double now, int np_valid) {
    if (ev->type == SDL_MOUSEMOTION || ev->type == SDL_MOUSEBUTTONDOWN) {
        menu.cursor_x = ev->type == SDL_MOUSEMOTION ? ev->motion.x : ev->button.x;
        menu.cursor_y = ev->type == SDL_MOUSEMOTION ? ev->motion.y : ev->button.y;
        if (ww > 0) menu.cursor_x = (int)((double)menu.cursor_x * W / ww);
        if (wh > 0) menu.cursor_y = (int)((double)menu.cursor_y * H / wh);
        menu.pointer = 1;
    }
    if (!menu.open) {
        if (ev->type == SDL_MOUSEMOTION) {
            if (ev->motion.xrel || ev->motion.yrel) menu.moved = now;
        } else if (ev->type == SDL_KEYDOWN && !ev->key.repeat) menu_open(W, H, now, 0);
        else if (ev->type == SDL_MOUSEBUTTONDOWN) {
            int arrow = np_valid && (O.arrows || (menu.arrow_alpha > 0.05f && now - menu.moved < 3.25))
                        ? arrow_hit(menu.cursor_x, menu.cursor_y, W, H) : -1;
            if (arrow >= 0) {
                if (command_start("/opt/piplayer/control/bin/piplayer-control", arrow ? "next" : "prev", NULL))
                    menu.pulse[arrow] = now + 0.32;
            } else menu_open(W, H, now, 1);
        }
        return;
    }
    if (O.overlay && ev->type == SDL_MOUSEBUTTONDOWN && ev->button.button == SDL_BUTTON_LEFT) {
        int s = ui_height(W, H);
        float y = s * 0.035f, x = fmaxf(0, menu.x - 2.f * fmaxf(5.f, s * 0.012f));
        if (menu.cursor_x < x || menu.cursor_x >= W - x || menu.cursor_y < y || menu.cursor_y >= H - y) {
            menu.open = 0;
            return;
        }
    }
    if (menu.modal) { modal_event(ev, f, now); return; }
    switch (ev->type) {
    case SDL_KEYDOWN: {
        SDL_Keycode key = ev->key.keysym.sym;
        menu.interacted = now;
        menu.hover = -1;
        menu.pointer = 0;
        if (!ev->key.repeat && (key == SDLK_ESCAPE || (O.overlay && (key == SDLK_AC_BACK || key == SDLK_BACKSPACE))))
            menu.open = 0;
        else if ((key == SDLK_RETURN || key == SDLK_KP_ENTER || key == SDLK_SPACE) && !ev->key.repeat)
            menu_activate(menu.focus, f, now);
        else {
            int scroll = menu.scroll;
            int focus = menu.focus;
            menu_focus_key(key, ev->key.keysym.mod & KMOD_SHIFT);
            if (scroll != menu.scroll || focus != menu.focus) menu.preview_after = now + 0.08;
        }
        break;
    }
    case SDL_MOUSEMOTION:
        menu.interacted = now;
        menu.hover = menu_hit(menu.cursor_x, menu.cursor_y);
        if (menu.hover >= 0 && menu.focus != menu.hover) {
            menu.focus = menu.hover;
            menu.preview_after = now + 0.08;
        }
        break;
    case SDL_MOUSEBUTTONDOWN: {
        menu.interacted = now;
        if (O.overlay && (ev->button.button == SDL_BUTTON_RIGHT || ev->button.button == SDL_BUTTON_X1))
            menu.open = 0;
        else if (ev->button.button == SDL_BUTTON_LEFT)
            menu_activate(menu_hit(menu.cursor_x, menu.cursor_y), f, now);
        break;
    }
    case SDL_MOUSEWHEEL: {
        menu.interacted = now;
        float dy = ev->wheel.preciseY;
        if (ev->wheel.direction == SDL_MOUSEWHEEL_FLIPPED) dy = -dy;
        int scroll = menu.scroll;
        menu.scroll = (int)clampf(menu.scroll - dy * ui_height(W, H) * 0.12f, 0, scroll_limit());
        if (scroll != menu.scroll) menu.preview_after = now + 0.08;
        menu.hover = menu.pointer ? menu_hit(menu.cursor_x, menu.cursor_y) : -1;
        if (menu.hover >= 0) menu.focus = menu.hover;
        break;
    }
    default: break;
    }
}

static int preset_preview_layer(const preset_t *p, int kind) {
    const char *id = p->layer[kind][0] ? p->layer[kind] : themes.look.layer[kind];
    int index = layer_index(&themes, kind, id);
    return index == -2 ? 0 : index;
}

static int card_picture_height(const card_t *card, float pad) {
    return (int)fmaxf(6.f, floorf(card->rect.h - card->title.h - 2.f * pad - 2.f));
}

static int card_inset(void) {
    return (int)fmaxf(3.f, roundf(ui_height(menu.W, menu.H) * 0.003f) + 1.f);
}

static void card_load_snapshot(card_t *c, float pad);

/* Each card keeps the texture it was rendered into, including offscreen cards.
 * A preset with an omitted layer depends on the user's current choice. */
static int card_preview(card_t *card, const frame_t *f, float pad) {
    if (card->preview_ready || card->kind < CARD_PRESET) return 0;
    if (!card->snapshot_tried) {
        card_load_snapshot(card, pad);
        if (card->preview_ready) return 1;
    }
    if (card->index < 0) return 0;
    int layers[LAYER_KINDS] = {-1, -1};
    if (card->kind == CARD_PRESET) {
        const preset_t *p = &themes.presets[card->index];
        for (int k = 0; k < LAYER_KINDS; k++) layers[k] = preset_preview_layer(p, k);
    } else {
        layers[card->kind == CARD_OBJECT ? OBJECT : BACKGROUND] = card->index;
    }
    for (int k = 0; k < LAYER_KINDS; k++) if (layer_status(k, layers[k]) == 0) return 0;
    int width = (int)fminf(GPU_CARD_FALLBACK_W, card->rect.w - 2 * card_inset());
    int height = (int)fminf(GPU_CARD_FALLBACK_H, card_picture_height(card, pad));
    card->preview_ready = 1;
    card->preview_flip = 1;
    if (!target_resize(&card->preview, width, height)) return 0;
    clear_target(card->preview.fbo, width, height, 1.f);
    for (int k = 0; k < LAYER_KINDS; k++)
        draw_layer(k, layers[k], f, 0., width, height, menu.W, menu.H, 0);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glViewport(0, 0, menu.W, menu.H);
    return 1;
}

static void menu_clipping(void) {
    glEnable(GL_SCISSOR_TEST);
    glScissor(0, menu.H - menu.bottom, menu.W, menu.bottom - menu.top);
}

static void menu_auto_title(card_t *c, const frame_t *f) {
    char key[220];
    const char *name = f->holiday.preset ? f->holiday.preset->name : "No holiday preset today";
    snprintf(key, sizeof key, "%d|%s", themes.look.automatic, name);
    if (!strcmp(key, menu.auto_key)) return;
    strcpy(menu.auto_key, key);
    tex_free(&c->title);
    tex_free(&menu.auto_sub);
    c->title = menu_text(themes.look.automatic ? "Auto holidays: On" : "Auto holidays: Off",
                           f_label, NULL, c->rect.w * 0.55f, UI_WHITE);
    menu.auto_sub = menu_text(name, f_small, f_artist_cjk, c->rect.w * 0.34f, UI_MUTED);
}

static int card_active(const card_t *c) {
    if (c->kind == CARD_AUTO) return themes.look.automatic;
    if (c->kind == CARD_PRESET) {
        const preset_t *p = &themes.presets[c->index];
        int matches = 0;
        for (int k = 0; k < LAYER_KINDS; k++) {
            if (p->layer[k][0]) {
                matches = 1;
                if (preset_preview_layer(p, k) != transitions[k].current) return 0;
            }
        }
        return matches;
    }
    if (c->kind < CARD_AUTO) return 0;
    int k = c->kind == CARD_OBJECT ? OBJECT : BACKGROUND;
    return c->index == transitions[k].current;
}

static int card_visible(const card_t *c) {
    return c->rect.y + c->rect.h > menu.scroll &&
           c->rect.y < menu.scroll + menu.bottom - menu.top;
}

static float site_icon_size(const card_t *c, int s) {
    return fminf(c->rect.h - 4, s * (c->index == 0 ? 0.054f : 0.031f));
}

static void card_load_snapshot(card_t *c, float pad) {
    if (c->kind < CARD_PRESET) return;
    c->snapshot_tried = 1;
    const char *dir = c->kind == CARD_PRESET ? "presets" :
                      c->kind == CARD_OBJECT ? "objects" : "backgrounds";
    char path[PATH_MAX];
    if (snprintf(path, sizeof path, "%s/thumbs/%s/%s.png", themes.root, dir, look_card_id(c)) >= (int)sizeof path)
        return;
    SDL_Surface *png = IMG_Load(path);
    if (!png) return;
    SDL_Surface *src = SDL_ConvertSurfaceFormat(png, SDL_PIXELFORMAT_RGBA32, 0);
    SDL_FreeSurface(png);
    if (!src) return;
    int w = c->rect.w - 2 * card_inset(), h = card_picture_height(c, pad);
    SDL_Surface *dst = SDL_CreateRGBSurfaceWithFormat(0, w, h, 32, SDL_PIXELFORMAT_RGBA32);
    if (dst) {
        SDL_Rect crop = {0, 0, src->w, src->h};
        if ((int64_t)src->w * h > (int64_t)src->h * w) {
            crop.w = (int)fmaxf(1, (int64_t)src->h * w / h);
            crop.x = (src->w - crop.w) / 2;
        } else {
            crop.h = (int)fmaxf(1, (int64_t)src->w * h / w);
            crop.y = (src->h - crop.h) / 2;
        }
        if (SDL_SoftStretchLinear(src, &crop, dst, NULL) == 0) {
            tex_t t = tex_from_surface(dst);
            c->preview = (target_t){.tex = t.tex, .w = t.w, .h = t.h};
            c->preview_ready = t.tex != 0;
        }
        SDL_FreeSurface(dst);
    }
    SDL_FreeSurface(src);
}

static void menu_backdrop_build(int W, int H, float y, float pad, float radius);

static void menu_prepare(void) {
    int s = ui_height(menu.W, menu.H);
    float pad = fmaxf(5.f, s * 0.012f);
    for (int i = 0; i < menu.count; i++) {
        card_t *c = &menu.cards[i];
        if (c->kind == CARD_AUTO) continue;
        int inner = c->rect.w - 2 * (int)pad;
        TTF_Font *font = c->kind == CARD_BACK || c->kind == CARD_ORB || c->kind == CARD_EXIT ? f_small : f_label;
        if (c->kind == CARD_SITE) {
            int hero = c->index == 0;
            inner -= (int)(site_icon_size(c, s) + pad * (hero ? 1.25f : 0.6f));
            font = hero ? f_title : f_small;
        }
        c->title = menu_text(c->label, font, f_artist_cjk, inner, UI_WHITE);
        if (!O.overlay || c->rect.y < menu.bottom - menu.top) card_load_snapshot(c, pad);
    }
    modal_layout();
    menu_backdrop_build(menu.W, menu.H, s * 0.035f, pad, fmaxf(5.f, s * 0.011f));
}

static void menu_backdrop_panel(int W, int H, float y, float pad, float radius) {
    float x = fmaxf(0, menu.x - 2.f * pad);
    shape(W, H, x, y, W - x * 2.f, H - 2.f * y, radius * 2, MENU_FILL, 0.94f, 0);
}

static void menu_backdrop_build(int W, int H, float y, float pad, float radius) {
    float scale = fminf(0.5f, 960.f / fmaxf(W, H));
    int w = (int)lroundf(W * scale), h = (int)lroundf(H * scale);
    if (!target_resize(&menu.backdrop, w, h)) return;
    clear_target(menu.backdrop.fbo, w, h, 1.f);
    menu_backdrop_panel(W, H, y, pad, radius);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    glViewport(0, 0, W, H);
}

static void menu_backdrop_draw(int W, int H, float y, float pad, float radius, GLuint output) {
    glBindFramebuffer(GL_FRAMEBUFFER, output);
    glViewport(0, 0, W, H);
    if (menu.backdrop.fbo) target_present(&menu.backdrop, W, H, -1.f);
    else {
        clear_target(output, W, H, 1.f);
        menu_backdrop_panel(W, H, y, pad, radius);
    }
}

static int menu_draw(const frame_t *f, double now, GLuint output) {
    int W = menu.W, H = menu.H;
    int s = ui_height(W, H);
    float radius = fmaxf(5.f, s * 0.011f), pad = fmaxf(5.f, s * 0.012f);
    /* Draw at most one missing preview on a quiet frame, before setting the
     * menu scissor. Prioritise the selected card when it is in view. */
    int preview = 0;
    if (!menu.modal && now >= menu.preview_after) {
        card_t *focused = &menu.cards[menu.focus];
        if (card_visible(focused)) preview = card_preview(focused, f, pad);
        for (int i = 0; !preview && i < menu.count; i++)
            if (i != menu.focus && card_visible(&menu.cards[i])) preview = card_preview(&menu.cards[i], f, pad);
    }

    const float *accent = active_accent();
    float y = s * 0.035f;
    menu_backdrop_draw(W, H, y, pad, radius, output);
    ui_label(&menu.title, W, H, menu.x, y + s * 0.022f);
    shape(W, H, menu.x, menu.top - pad, menu.width, 1, 0, CARD_EDGE, 0.8f, 0);
    menu_clipping();
    for (int i = 0; i < menu.heading_count; i++) {
        heading_t *h = &menu.headings[i];
        float hy = menu.top + h->y - menu.scroll;
        if (hy + h->text.h > menu.top && hy < menu.bottom) ui_label(&h->text, W, H, menu.x, hy);
    }
    for (int i = 0; i < menu.count; i++) {
        card_t *c = &menu.cards[i];
        if (!card_visible(c)) continue;
        SDL_Rect r = c->rect;
        r.y += menu.top - menu.scroll;
        int hero = c->kind == CARD_SITE && c->index == 0;
        int focused = i == menu.focus;
        int active = card_active(c);
        int border = focused ? (int)fmaxf(2.f, roundf(s * 0.003f)) : 2;
        shape(W, H, r.x, r.y, r.w, r.h, radius, focused ? WHITE : active ? accent : CARD_EDGE, 1.f, 0);
        shape(W, H, r.x + border, r.y + border, r.w - 2 * border, r.h - 2 * border, radius - 1, CARD_FILL, 1.f, 0);
        if (hero) {
            shape(W, H, r.x + border, r.y + border, r.w - 2 * border, r.h - 2 * border, radius - 1,
                  themes.sites[0].color, focused ? 0.14f : 0.09f, 0);
        }
        float tx = r.x + pad, ty = r.y + (r.h - c->title.h) * 0.5f;
        if (c->kind == CARD_SITE) {
            const site_t *site = &themes.sites[c->index];
            float d = site_icon_size(c, s);
            shape(W, H, tx, r.y + (r.h - d) * 0.5f, d, d, d * 0.28f, site->color, 0.82f, 0);
            ui_tex(&menu.play, W, H, tx, r.y + (r.h - d) * 0.5f, d, d, 0, 1.f, WHITE, 0);
            tx += d + pad * (hero ? 1.25f : 0.6f);
        } else if (c->kind == CARD_AUTO) {
            menu_auto_title(c, f);
            ty = r.y + (r.h - c->title.h) * 0.5f;
            float d = fmaxf(8.f, s * 0.025f);
            float ax = r.x + r.w - 2.f * d - pad;
            float ay = r.y + (r.h - d) * 0.5f;
            shape(W, H, ax, ay, 2.f * d, d, d * 0.5f, active ? accent : CARD_EDGE, 1.f, 0);
            shape(W, H, ax + (active ? d + 2 : 2), ay + 2, d - 4, d - 4, d * 0.5f - 2, WHITE, 0.98f, 0);
            ui_label(&menu.auto_sub, W, H, ax - pad - menu.auto_sub.w, r.y + (r.h - menu.auto_sub.h) * 0.5f);
        } else if (c->kind == CARD_BACK || c->kind == CARD_ORB || c->kind == CARD_EXIT) {
            tx = r.x + (r.w - c->title.w) * 0.5f;
        } else {
            int inset = card_inset();
            tex_t thumbnail = {c->preview.tex, c->preview.w, c->preview.h};
            ui_tex(&thumbnail, W, H, r.x + inset, r.y + inset, r.w - 2 * inset, card_picture_height(c, pad),
                   radius - 2, 1.f, WHITE, c->preview_flip);
            ty = r.y + r.h - pad - c->title.h;
            if (active) {
                float d = fmaxf(14.f, s * 0.026f);
                float x = r.x + r.w - pad - d, yy = r.y + pad;
                shape(W, H, x, yy, d, d, d * 0.5f, CARD_FILL, 0.97f, 0);
                ui_tex(&menu.check, W, H, x + 2, yy + 2, d - 4, d - 4, 0, 1.f, WHITE, 0);
            }
        }
        ui_label(&c->title, W, H, tx, ty);
    }
    glDisable(GL_SCISSOR_TEST);
    if (scroll_limit()) {
        float track = menu.bottom - menu.top;
        float thumb = fmaxf(16.f, track * track / menu.height);
        float sy = menu.top + (track - thumb) * menu.scroll / scroll_limit();
        shape(W, H, W - menu.x + pad * 0.8f, menu.top, 3, track, 1.5f, CARD_EDGE, 0.65f, 0);
        shape(W, H, W - menu.x + pad * 0.8f, sy, 3, thumb, 1.5f, accent, 0.9f, 0);
    }
    const tex_t *hint = &menu.grid_hint;
    if (menu.error_until > now) {
        if (!menu.error.tex) menu.error = menu_text("Couldn't apply selection", f_small, NULL, menu.width, UI_WHITE);
        hint = &menu.error;
    }
    ui_label(hint, W, H, (W - hint->w) * 0.5f, menu.bottom + pad * 0.5f);
    return preview;
}

static void modal_backing(int W, int H, SDL_Rect panel, SDL_Rect view, float radius) {
    shape(W, H, 0, 0, W, H, 0, BLACK, 0.68f, 0);
    shape(W, H, panel.x, panel.y, panel.w, panel.h, radius, CARD_EDGE, 1.f, 0);
    shape(W, H, panel.x + 1, panel.y + 1, panel.w - 2, panel.h - 2, radius, MENU_FILL, 1.f, 0);
    shape(W, H, view.x, view.y, view.w, view.h, radius, BLACK, 1.f, 0);
}

static int modal_draw(const frame_t *f, double now) {
    int W = menu.W, H = menu.H, s = ui_height(W, H);
    SDL_Rect v = menu.view, panel = menu.dialog;
    float radius = fmaxf(5.f, s * 0.013f);
    const float *accent = active_accent();
    target_t *backing = &menu.modal_backdrop;
    if (backing->fbo && menu.modal_backdrop_phase == 0) {
        menu_draw(f, now, backing->fbo);
        menu.modal_backdrop_phase = 1;
        if (!O.snapshot) {
            glBindFramebuffer(GL_FRAMEBUFFER, 0);
            target_present(backing, W, H, -1.f);
            return 0;
        }
    }
    int preparing = backing->fbo && menu.modal_backdrop_phase == 1;
    if (preparing) {
        glBindFramebuffer(GL_FRAMEBUFFER, backing->fbo);
        glViewport(0, 0, W, H);
        modal_backing(W, H, panel, v, radius);
        menu.modal_backdrop_phase = 2;
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
    }
    int live = menu.live.fbo && now >= menu.live_after && (!preparing || O.snapshot);
    if (live) {
        const card_t *c = &menu.cards[menu.focus];
        int layers[] = {transitions[BACKGROUND].current, transitions[OBJECT].current};
        if (c->kind == CARD_PRESET) {
            const preset_t *p = &themes.presets[c->index];
            for (int k = 0; k < LAYER_KINDS; k++) layers[k] = preset_preview_layer(p, k);
        } else layers[c->kind == CARD_OBJECT ? OBJECT : BACKGROUND] = c->index;
        frame_t preview = *f;
        preview.time = now - menu.live_start;
        scene_draw(&menu.preview_scene, &preview, layers, menu.live.fbo, O.snapshot != NULL);
        menu.live_valid = scene_matches(&menu.preview_scene, layers);
        glBindFramebuffer(GL_FRAMEBUFFER, 0);
        glViewport(0, 0, W, H);
    }
    if (backing->fbo) target_present(backing, W, H, -1.f);
    else {
        menu_draw(f, now, 0);
        modal_backing(W, H, panel, v, radius);
    }
    float title_y = v.y - menu.modal_name.h - fmaxf(4.f, s * 0.012f);
    ui_label(&menu.modal_kind, W, H, v.x, title_y - menu.modal_kind.h);
    ui_label(&menu.modal_name, W, H, v.x, title_y);
    ui_label(&menu.modal_position, W, H, v.x + v.w - menu.modal_position.w,
             title_y + menu.modal_name.h - menu.modal_position.h);
    if (live) {
        tex_t frame = {menu.live.tex, menu.live.w, menu.live.h};
        ui_tex(&frame, W, H, v.x, v.y, v.w, v.h, radius, 1.f, WHITE, 1);
    } else {
        const tex_t *label = menu.live.fbo ? &menu.loading : &menu.error;
        ui_label(label, W, H, v.x + (v.w - label->w) / 2, v.y + (v.h - label->h) / 2);
    }
    for (int i = 0; i < 2; i++) {
        SDL_Rect a = menu.arrows[i], r = menu.actions[i];
        const tex_t *label = &menu.action_labels[i];
        float outer = fmaxf(2.f, roundf(s * 0.003f));
        shape(W, H, a.x, a.y, a.w, a.h, a.w * 0.28f,
              menu.arrow_hover == i ? WHITE : CARD_FILL, 1.f, 0);
        float glyph = a.w * 0.48f;
        ui_tex(&menu.chevron[i], W, H, a.x + (a.w - glyph) * 0.5f, a.y + (a.h - glyph) * 0.5f,
               glyph, glyph, 0, 1.f, menu.arrow_hover == i ? BLACK : WHITE, 0);
        shape(W, H, r.x, r.y, r.w, r.h, radius, menu.action == i ? WHITE : CARD_EDGE, 1.f, 0);
        shape(W, H, r.x + outer, r.y + outer, r.w - 2 * outer, r.h - 2 * outer, radius,
              CARD_FILL, 1.f, 0);
        if (i == 0)
            shape(W, H, r.x + outer, r.y + outer, r.w - 2 * outer, r.h - 2 * outer, radius, accent, 0.35f, 0);
        ui_label(label, W, H, r.x + (r.w - label->w) / 2, r.y + (r.h - label->h) / 2);
    }
    const tex_t *hint = menu.error_until > now ? &menu.error : &menu.modal_hint;
    ui_label(hint, W, H, (W - hint->w) / 2, panel.y + panel.h - hint->h - menu.gap);
    return live;
}

static void pointer_draw(int W, int H, float alpha) {
    float d = fmaxf(15.f, ui_height(W, H) * 0.027f), x = menu.cursor_x - d * 0.1f, y = menu.cursor_y - d * 0.06f;
    ui_tex(&menu.mouse, W, H, x + 1.5f, y + 1.5f, d, d, 0.f, alpha, BLACK, 0);
    ui_tex(&menu.mouse, W, H, x, y, d, d, 0.f, alpha, WHITE, 0);
}

static void transport_draw(int W, int H, int valid, float dt, double now) {
    float want = (valid || O.arrows) && menu.caps && (O.arrows || now - menu.moved < 3.0) ? 1.f : 0.f;
    if ((!valid && !O.arrows) || !menu.caps) menu.arrow_alpha = 0.f;
    else if (want > menu.arrow_alpha) menu.arrow_alpha = fminf(want, menu.arrow_alpha + dt / 0.15f);
    else menu.arrow_alpha = fmaxf(want, menu.arrow_alpha - dt / 0.25f);
    if (menu.arrow_alpha <= 0.f) return;
    if (O.arrows && !menu.pointer) {
        SDL_Rect r = arrow_rect(1, W, H);
        menu.cursor_x = r.x + r.w * 3 / 4;
        menu.cursor_y = r.y + r.h * 2 / 3;
    }
    int hover = arrow_hit(menu.cursor_x, menu.cursor_y, W, H);
    const float *accent = active_accent();
    for (int i = 0; i < 2; i++) {
        if (!(menu.caps & (1u << i))) continue;
        SDL_Rect r = arrow_rect(i, W, H);
        float pulse = clampf((float)(menu.pulse[i] - now) / 0.32f, 0.f, 1.f);
        float alpha = menu.arrow_alpha * (hover == i ? 0.92f : 0.53f);
        if (hover == i || pulse > 0.f)
            shape(W, H, r.x, r.y, r.w, r.h, r.h * 0.27f, accent, alpha * (0.15f + 0.30f * pulse), 0);
        ui_tex(&menu.chevron[i], W, H, r.x, r.y, r.w, r.h, 0.f,
               fmaxf(pulse, alpha), hover == i || pulse > 0.f ? accent : WHITE, 0);
    }
    pointer_draw(W, H, menu.arrow_alpha);
}

static void menu_layout_free(void) {
    for (int i = 0; i < menu.count; i++) {
        tex_free(&menu.cards[i].title);
        target_free(&menu.cards[i].preview);
    }
    for (int i = 0; i < menu.heading_count; i++) tex_free(&menu.headings[i].text);
    tex_free(&menu.title); tex_free(&menu.grid_hint); tex_free(&menu.auto_sub); tex_free(&menu.error);
    tex_free(&menu.modal_name); tex_free(&menu.modal_kind); tex_free(&menu.modal_position);
    tex_free(&menu.modal_hint); tex_free(&menu.loading);
    for (int i = 0; i < 2; i++) tex_free(&menu.action_labels[i]);
    target_free(&menu.live);
    scene_free(&menu.preview_scene);
    target_free(&menu.backdrop);
    target_free(&menu.modal_backdrop);
    menu.modal_backdrop_phase = 0;
    menu.count = menu.heading_count = 0;
    menu.auto_key[0] = 0;
}

static void menu_relayout(int W, int H, int ww, int wh, double now) {
    int old_limit = scroll_limit();
    float position = old_limit ? (float)menu.scroll / old_limit : 0.f;
    menu_layout_free();
    menu_build(W, H);
    menu_prepare();
    if (!menu.open) return;
    menu.scroll = (int)lroundf(position * scroll_limit());
    menu.preview_after = now + 0.08;
    if (menu.modal) {
        menu_reveal_focus();
        modal_labels();
    } else if (menu.pointer) {
        int x, y;
        SDL_GetMouseState(&x, &y);
        menu.cursor_x = ww > 0 ? (int)((double)x * W / ww) : x;
        menu.cursor_y = wh > 0 ? (int)((double)y * H / wh) : y;
        menu.hover = menu_hit(menu.cursor_x, menu.cursor_y);
        if (menu.hover >= 0) menu.focus = menu.hover;
    } else menu_reveal_focus();
}

static void menu_dispose(void) {
    menu_layout_free();
    tex_free(&menu.mouse); tex_free(&menu.play);
    tex_free(&menu.check);
    for (int i = 0; i < 2; i++) tex_free(&menu.chevron[i]);
}

/* ------------------------------------------------------------------ */
/* main                                                               */
/* ------------------------------------------------------------------ */

/* Pick the DRM card that owns a connected connector (Pi 5: card0 may be v3d render-only,
 * card1 the vc4 display controller; numbering can vary). Uses sysfs only. */
static void pick_drm_card(void) {
    if (getenv("SDL_KMSDRM_DEVICE_INDEX")) return;
    const char *vd = getenv("SDL_VIDEODRIVER");
    if (!vd || strcmp(vd, "kmsdrm")) return;
    DIR *d = opendir("/sys/class/drm");
    if (!d) return;
    struct dirent *e; int best = -1;
    while ((e = readdir(d))) {
        int n;
        if (sscanf(e->d_name, "card%d-%*s", &n) != 1 || !strchr(e->d_name, '-')) continue;
        char p[512], st[32] = "";
        snprintf(p, sizeof p, "/sys/class/drm/%.200s/status", e->d_name);
        FILE *f = fopen(p, "r");
        if (!f) continue;
        if (fgets(st, sizeof st, f) && !strncmp(st, "connected", 9) && (best < 0 || n < best)) best = n;
        fclose(f);
    }
    closedir(d);
    if (best >= 0) {
        char v[16]; snprintf(v, sizeof v, "%d", best);
        setenv("SDL_KMSDRM_DEVICE_INDEX", v, 0);
        printf("orb: using DRM card%d (connected connector)\n", best);
    }
}

/* Some SDL2 KMSDRM versions retain the old display after kernel hotplug.
 * Read the connector state so the service can reopen SDL in that case. */
static uint64_t drm_outputs(void) {
    const char *device = getenv("SDL_KMSDRM_DEVICE_INDEX");
    int card = device ? atoi(device) : -1;
    DIR *d = opendir("/sys/class/drm");
    if (!d) return 0;
    uint64_t outputs = 1;
    struct dirent *e;
    while ((e = readdir(d))) {
        int n;
        if (sscanf(e->d_name, "card%d-", &n) != 1 || !strchr(e->d_name, '-') || (card >= 0 && n != card))
            continue;
        char path[512], status[32];
        snprintf(path, sizeof path, "/sys/class/drm/%.200s/status", e->d_name);
        FILE *fp = fopen(path, "r");
        if (!fp) continue;
        int connected = fgets(status, sizeof status, fp) && !strcmp(status, "connected\n");
        fclose(fp);
        if (!connected) continue;
        uint64_t hash = 14695981039346656037ULL;
        for (const unsigned char *p = (const unsigned char *)e->d_name; *p; p++)
            hash = (hash ^ *p) * 1099511628211ULL;
        snprintf(path, sizeof path, "/sys/class/drm/%.200s/edid", e->d_name);
        fp = fopen(path, "rb");
        if (fp) {
            unsigned char edid[4096];
            size_t bytes = fread(edid, 1, sizeof edid, fp);
            fclose(fp);
            for (size_t i = 0; i < bytes; i++) hash = (hash ^ edid[i]) * 1099511628211ULL;
        }
        outputs ^= hash;
    }
    closedir(d);
    return outputs;
}

static void usage(void) {
    fprintf(stderr, "usage: piplayer-orb [--windowed WxH] [--snapshot out.png --frames N] [--fake-audio [LEVEL|song|pad|kick|mix]]\n"
                    "                    [--no-audio] [--nowplaying-dir DIR] [--scale S] [--overlay] [--menu] [--stay]\n"
                    "                    [--menu-preview preset:ID|object:ID|background:ID]\n"
                    "                    [--bake-thumbs DIR] [--record DIR [--fps N] [--seconds S]]\n");
}

static float output_refresh(SDL_Window *win) {
    SDL_DisplayMode mode;
    if (SDL_GetCurrentDisplayMode(SDL_GetWindowDisplayIndex(win), &mode) == 0 &&
        mode.refresh_rate > 20 && mode.refresh_rate < 250) return mode.refresh_rate;
    return 60.f;
}

static void output_log(SDL_Window *win, int W, int H, float refresh, float scale) {
    int display = SDL_GetWindowDisplayIndex(win), ww, wh;
    SDL_GetWindowSize(win, &ww, &wh);
    SDL_DisplayMode mode = {0};
    SDL_GetCurrentDisplayMode(display, &mode);
    float dpi = 0;
    char density[32] = "unknown";
    if (SDL_GetDisplayDPI(display, &dpi, NULL, NULL) == 0 && dpi > 0)
        snprintf(density, sizeof density, "%.0f", dpi);
    printf("orb: mode=%dx%d @%.0fHz drawable=%dx%d window=%dx%d dpi=%s driver=%s GL=%s "
           "menu=%d cols ui=%d background-scale=%.2f visualizer=native\n",
           mode.w, mode.h, refresh, W, H, ww, wh, density, SDL_GetCurrentVideoDriver(),
           (const char *)glGetString(GL_RENDERER), menu_columns(W, H), ui_height(W, H), scale);
}

static void track_text(const sel_t *shown, int W, int H, tex_t *title, tex_t *artist) {
    tex_free(title);
    tex_free(artist);
    if (!have_fonts || !shown->valid) return;
    int s = ui_height(W, H);
    int width = (int)fminf(W * 0.90f - s * 0.106f, s * 0.94f);
    SDL_Color c1 = {255, 255, 255, 255}, c2 = {176, 176, 176, 255};
    *title = render_line(shown->np.title[0] ? shown->np.title : "Unknown title",
                         f_title, f_title_cjk, width, c1);
    *artist = render_line(shown->np.artist, f_artist, f_artist_cjk, width, c2);
}

typedef struct {
    sel_t selection;
    SDL_Surface *art;
    tex_t labels[2], cover;
    int textured;
    float color[3];
    unsigned caps, sources;
    char code[40], net[160];
} media_t;

static SDL_mutex *media_mutex;
static SDL_Thread *media_thread;
static atomic_int media_exit, media_size;
static EGLDisplay media_display;
static EGLContext media_context;
static media_t media_latest;

static void media_read(media_t *out, const char *previous, int refresh_net) {
    np_poll(&out->selection);
    if (!O.overlay) {
        out->caps = transport_capabilities("/opt/piplayer/control/capabilities.json", out->selection.np.source);
        out->sources = sources_detect();
        code_poll(out->code, sizeof out->code);
        if (refresh_net) net_line(out->net, sizeof out->net);
    }
    out->art = strcmp(out->selection.key, previous) && out->selection.np.art[0]
        ? decode_art(out->selection.np.art, 192, out->color) : NULL;
}

static void media_textures_free(media_t *media) {
    tex_free(&media->cover);
    for (int i = 0; i < 2; i++) tex_free(&media->labels[i]);
}

static int watch_media(void *unused) {
    (void)unused;
    int gpu = media_context != EGL_NO_CONTEXT &&
              eglMakeCurrent(media_display, EGL_NO_SURFACE, EGL_NO_SURFACE, media_context);
    media_t found = {0};
    char previous[sizeof found.selection.key] = "";
    int previous_size = 0;
    TTF_Font *fonts[4] = {0};
    for (unsigned step = 0; !atomic_load(&media_exit); step++) {
        int size = atomic_load(&media_size), resized = size != previous_size;
        if (step % 20 == 0 || resized) {
            media_read(&found, resized ? "" : previous, step % 100 == 0);
            int changed = strcmp(found.selection.key, previous);
            if (gpu && (changed || resized)) {
                int w = size >> 16, h = size & 0xffff, s = ui_height(w, h);
                if (resized && TTF_WasInit()) {
                    int title = (int)fmaxf(12, s * 0.031f), artist = (int)fmaxf(10, s * 0.021f);
                    for (int i = 0; i < 4; i++) if (fonts[i]) TTF_CloseFont(fonts[i]);
                    fonts[0] = open_first(title_p, title);
                    fonts[1] = open_first(cjk_p, title);
                    fonts[2] = open_first(art_p, artist);
                    fonts[3] = open_first(cjk_p, artist);
                }
                found.cover = (tex_t){0};
                memset(found.labels, 0, sizeof found.labels);
                if (found.selection.valid) {
                    int width = (int)fminf(w * 0.90f - s * 0.106f, s * 0.94f);
                    const np_t *np = &found.selection.np;
                    found.labels[0] = render_line(np->title[0] ? np->title : "Unknown title", fonts[0], fonts[1],
                                                  width, (SDL_Color){255, 255, 255, 255});
                    found.labels[1] = render_line(np->artist, fonts[2], fonts[3],
                                                  width, (SDL_Color){176, 176, 176, 255});
                    found.cover = tex_from_surface(found.art);
                }
                SDL_FreeSurface(found.art);
                found.art = NULL;
                found.textured = 1;
                glFinish();
            }
            SDL_LockMutex(media_mutex);
            if (changed || resized) {
                SDL_FreeSurface(media_latest.art);
                if (gpu) media_textures_free(&media_latest);
            } else {
                found.art = media_latest.art;
                found.cover = media_latest.cover;
                memcpy(found.labels, media_latest.labels, sizeof found.labels);
                found.textured = media_latest.textured;
            }
            media_latest = found;
            SDL_UnlockMutex(media_mutex);
            strcpy(previous, found.selection.key);
            previous_size = size;
        }
        SDL_Delay(50);
    }
    for (int i = 0; i < 4; i++) if (fonts[i]) TTF_CloseFont(fonts[i]);
    if (gpu) eglMakeCurrent(media_display, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    return 0;
}

typedef struct {
    double since, total, max, submit;
    int count, previews, scene_frames;
} profile_t;

static void profile_frame(profile_t *p, double start, double submitted, int previews, int scene_frames,
                          int mode, int final) {
    double now = now_sec(), ms = (now - start) * 1000.;
    if (!p->count) p->since = start;
    p->total += ms;
    p->max = fmax(p->max, ms);
    p->submit += (submitted - start) * 1000.;
    p->count++;
    p->previews += previews;
    p->scene_frames += scene_frames;
    if (final || now - p->since >= 1.) {
        printf("orb: profile %s frames=%d avg=%.3fms max=%.3fms submit=%.3fms previews=%d scene=%d\n",
               mode == 2 ? "preview" : mode == 1 ? "menu" : "orb", p->count, p->total / p->count, p->max,
               p->submit / p->count, p->previews, p->scene_frames);
        *p = (profile_t){0};
    }
}

static int write_snapshot(const char *path, int W, int H) {
    uint8_t *px = malloc((size_t)W * H * 4);
    if (!px) return 0;
    glPixelStorei(GL_PACK_ALIGNMENT, 1);
    glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px);
    uint8_t *fl = malloc((size_t)W * H * 4);
    if (!fl) { free(px); return 0; }
    for (int y = 0; y < H; y++) memcpy(fl + (size_t)y * W * 4, px + (size_t)(H - 1 - y) * W * 4, (size_t)W * 4);
    SDL_Surface *s = SDL_CreateRGBSurfaceWithFormatFrom(fl, W, H, 32, W * 4, SDL_PIXELFORMAT_RGBA32);
    int ok = s && IMG_SavePNG(s, path) == 0;
    if (s) SDL_FreeSurface(s);
    free(fl); free(px);
    return ok;
}

static int bake_thumb(const char *dir, const char *id, int bg, int obj, const frame_t *f, int W, int H) {
    char path[PATH_MAX];
    if (snprintf(path, sizeof path, "%s/%s.png", dir, id) >= (int)sizeof path) return 0;
    if (access(path, R_OK) == 0) return 1;
    clear_target(0, W, H, 1.f);
    draw_layer(BACKGROUND, bg, f, 0., W, H, W, H, 0);
    draw_layer(OBJECT, obj, f, 0., W, H, W, H, 0);
    if (!write_snapshot(path, W, H)) {
        fprintf(stderr, "orb: thumbnail %s: %s\n", path, IMG_GetError());
        return 0;
    }
    printf("orb: baked %s\n", path);
    return 1;
}

static int bake_thumbs(int W, int H) {
    const char *parts[] = {"backgrounds", "objects", "presets"};
    frame_t f = {.time = 9., .phase = 9., .twist = 0.5f, .breath = 0.55f, .dim = 1.f, .playing = 1.f,
                 .art = {0.4f, 0.55f, 0.9f}, .date = {2026, 6, 1}, .weekday = 1};
    A.env[0] = 0.26f; A.env[1] = 0.24f; A.env[2] = 0.16f; A.env[3] = 0.22f;
    memcpy(f.bands, A.env, sizeof f.bands);
    for (int i = 0; i < 64; i++) {
        A.spectrum[4 * i] = A.spectrum[4 * i + 1] = (uint8_t)(90 - i);
        A.spectrum[4 * i + 3] = 255;
    }
    glBindTexture(GL_TEXTURE_2D, spectrum_tex);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 64, 1, GL_RGBA, GL_UNSIGNED_BYTE, A.spectrum);
    if (mkdir(O.bake_thumbs, 0755) && errno != EEXIST) return 0;
    for (int kind = 0; kind < 3; kind++) {
        char dir[PATH_MAX];
        if (snprintf(dir, sizeof dir, "%s/%s", O.bake_thumbs, parts[kind]) >= (int)sizeof dir ||
            (mkdir(dir, 0755) && errno != EEXIST)) return 0;
        if (kind == 2) {
            for (int i = 0; i < themes.preset_count && !g_quit; i++) {
                const preset_t *p = &themes.presets[i];
                int bg = layer_index(&themes, BACKGROUND, p->layer[BACKGROUND]);
                int obj = layer_index(&themes, OBJECT, p->layer[OBJECT]);
                if (!bake_thumb(dir, p->id, bg == -2 ? 0 : bg, obj == -2 ? 0 : obj, &f, W, H)) return 0;
            }
        } else {
            for (int i = 0; i < themes.layer_count[kind] && !g_quit; i++) {
                const layer_t *l = &themes.layers[kind][i];
                if (l->valid && !bake_thumb(dir, l->id, kind == BACKGROUND ? i : -1,
                                           kind == OBJECT ? i : -1, &f, W, H)) return 0;
            }
            if (kind == OBJECT && !g_quit && !bake_thumb(dir, "none", 0, -1, &f, W, H)) return 0;
        }
    }
    return !g_quit;
}

int main(int argc, char **argv) {
    O.ww = 1280; O.wh = 800; O.fake_level = 1.f; O.frames = 120; O.fps = 30; O.seconds = 8.f;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--windowed") && i + 1 < argc) {
            O.windowed = 1;
            if (sscanf(argv[++i], "%dx%d", &O.ww, &O.wh) != 2 || O.ww < 160 || O.wh < 120 || O.ww > 8192 || O.wh > 8192) { usage(); return 2; }
        } else if (!strcmp(argv[i], "--snapshot") && i + 1 < argc) O.snapshot = argv[++i];
        else if (!strcmp(argv[i], "--frames") && i + 1 < argc) O.frames = atoi(argv[++i]);
        else if (!strcmp(argv[i], "--fake-audio")) {
            O.fake_audio = 1;
            if (i + 1 < argc && !strcmp(argv[i + 1], "song")) { O.fake_signal = SIGNAL_SONG; i++; }
            else if (i + 1 < argc && !strcmp(argv[i + 1], "pad")) { O.fake_signal = SIGNAL_PAD; i++; }
            else if (i + 1 < argc && !strcmp(argv[i + 1], "mix")) { O.fake_signal = SIGNAL_MIX; i++; }
            else if (i + 1 < argc && !strcmp(argv[i + 1], "kick")) i++;
            else if (i + 1 < argc && argv[i + 1][0] != '-') O.fake_level = clampf(strtof(argv[++i], NULL), 0.f, 1.f);
        } else if (!strcmp(argv[i], "--no-audio")) O.no_audio = 1;
        else if (!strcmp(argv[i], "--overlay")) O.overlay = 1;
        else if (!strcmp(argv[i], "--record") && i + 1 < argc) O.record = argv[++i];
        else if (!strcmp(argv[i], "--fps") && i + 1 < argc) O.fps = atoi(argv[++i]);
        else if (!strcmp(argv[i], "--seconds") && i + 1 < argc) O.seconds = strtof(argv[++i], NULL);
        else if (!strcmp(argv[i], "--nowplaying-dir") && i + 1 < argc) O.np_dir = argv[++i];
        else if (!strcmp(argv[i], "--themes-dir") && i + 1 < argc) O.themes_dir = argv[++i];
        else if (!strcmp(argv[i], "--background") && i + 1 < argc) O.background = argv[++i];
        else if (!strcmp(argv[i], "--object") && i + 1 < argc) O.object = argv[++i];
        else if (!strcmp(argv[i], "--resolve-date") && i + 1 < argc) O.resolve_date = argv[++i];
        else if (!strcmp(argv[i], "--menu")) O.menu = 1;
        else if (!strcmp(argv[i], "--stay")) O.stay = 1;
        else if (!strcmp(argv[i], "--menu-preview") && i + 1 < argc) { O.menu = 1; O.menu_preview = argv[++i]; }
        else if (!strcmp(argv[i], "--bake-thumbs") && i + 1 < argc) O.bake_thumbs = argv[++i];
        else if (!strcmp(argv[i], "--arrows")) O.arrows = 1;
        else if (!strcmp(argv[i], "--check-layers")) O.check_layers = 1;
        else if (!strcmp(argv[i], "--scale") && i + 1 < argc) O.fixed_scale = clampf(strtof(argv[++i], NULL), 0.2f, 1.f);
        else { usage(); return 2; }
    }
    if (!O.themes_dir) O.themes_dir = getenv("PIPLAYER_THEMES_DIR");
    if (!O.themes_dir || !*O.themes_dir) O.themes_dir = "/opt/piplayer/themes";
    const char *look_file = getenv("PIPLAYER_LOOK_FILE");
    if (!look_file || !*look_file) look_file = "/home/player/.config/piplayer/look.json";
    if (O.resolve_date) {
        date_t date;
        if (!date_parse(O.resolve_date, &date)) {
            fprintf(stderr, "orb: invalid date %s (expected YYYY-MM-DD)\n", O.resolve_date);
            return 2;
        }
        themes_load(&themes, O.themes_dir, look_file);
        holiday_t result = holiday_resolve(themes.presets, themes.preset_count, date);
        puts(result.preset ? result.preset->id : "none");
        themes_free(&themes);
        return 0;
    }
    if (O.check_layers) {
        setenv("SDL_VIDEODRIVER", "offscreen", 1);
        O.windowed = 1; O.ww = 160; O.wh = 120;
    }
    if (O.frames < 1) O.frames = 1;
    int rec = O.record != NULL, snap = O.snapshot != NULL || rec || O.bake_thumbs;
    int rec_skip = 0;
    if (rec) {
        if (O.snapshot || O.fps < 1 || O.fps > 120 || O.seconds < 0.1f || O.seconds > 600.f) { usage(); return 2; }
        if (mkdir(O.record, 0755) != 0 && errno != EEXIST) { fprintf(stderr, "orb: cannot create %s\n", O.record); return 2; }
        if (!O.fake_audio) { O.fake_audio = 1; O.fake_signal = SIGNAL_SONG; }   /* default: the scripted song */
        rec_skip = 2 * O.fps;                          /* 2 s warm-up so frame 0 is a settled scene */
        O.frames = rec_skip + (int)(O.seconds * O.fps + 0.5f);
    }
    if (snap) {
        setenv("SDL_VIDEODRIVER", "offscreen", O.bake_thumbs != NULL);
        if (!O.windowed) { O.ww = O.bake_thumbs ? 1000 : 1680; O.wh = O.bake_thumbs ? 600 : 1050; }
        O.windowed = 1; rng_state = 0x1234567u;
    }

    struct sigaction sa; memset(&sa, 0, sizeof sa);
    sa.sa_handler = on_signal; sigemptyset(&sa.sa_mask);
    sigaction(SIGTERM, &sa, NULL); sigaction(SIGINT, &sa, NULL); sigaction(SIGHUP, &sa, NULL);
    signal(SIGPIPE, SIG_IGN);
    setvbuf(stdout, NULL, _IOLBF, 0);
    fft_init();

    pick_drm_card();
    SDL_SetHint(SDL_HINT_VIDEO_ALLOW_SCREENSAVER, "0");
    SDL_SetHint("SDL_APP_ID", "piplayer-orb");   /* Wayland app_id: the browser session matches its window rule on it */
    if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_TIMER) != 0) {
        fprintf(stderr, "orb: SDL_Init failed: %s\n", SDL_GetError());
        return 1;
    }
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_ES);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 2);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 0);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    SDL_GL_SetAttribute(SDL_GL_RED_SIZE, 8); SDL_GL_SetAttribute(SDL_GL_GREEN_SIZE, 8);
    SDL_GL_SetAttribute(SDL_GL_BLUE_SIZE, 8);

    Uint32 wflags = SDL_WINDOW_OPENGL | SDL_WINDOW_SHOWN | SDL_WINDOW_ALLOW_HIGHDPI;
    int cw = 0, ch = 0;
    if (!O.windowed) {
        wflags |= SDL_WINDOW_FULLSCREEN_DESKTOP;
        /* KMSDRM sizes the window itself; a Wayland compositor wants a non-zero nominal size */
        const char *drv = SDL_GetCurrentVideoDriver();
        if (drv && strcmp(drv, "kmsdrm") != 0) { cw = 1280; ch = 720; }
    }
    else {
        cw = O.ww; ch = O.wh;
        if (!snap && !O.check_layers) wflags |= SDL_WINDOW_RESIZABLE;
    }
    SDL_Window *win = SDL_CreateWindow("piplayer-orb", SDL_WINDOWPOS_UNDEFINED, SDL_WINDOWPOS_UNDEFINED, cw, ch, wflags);
    if (!win && !O.windowed) {   /* some drivers (Wayland) want a nominal size even for fullscreen-desktop */
        win = SDL_CreateWindow("piplayer-orb", SDL_WINDOWPOS_UNDEFINED, SDL_WINDOWPOS_UNDEFINED, 1280, 720, wflags);
    }
    if (!win) { fprintf(stderr, "orb: window failed: %s\n", SDL_GetError()); SDL_Quit(); return 1; }
    if (O.windowed && !snap && !O.check_layers) SDL_SetWindowMinimumSize(win, 160, 120);
    SDL_GLContext ctx = SDL_GL_CreateContext(win);
    if (!ctx) { fprintf(stderr, "orb: GL context failed: %s\n", SDL_GetError()); SDL_DestroyWindow(win); SDL_Quit(); return 1; }
    SDL_ShowCursor(SDL_DISABLE);
    int offscreen = !strcmp(SDL_GetCurrentVideoDriver(), "offscreen");
    int vsync_ok = !snap && !O.check_layers && !offscreen && SDL_GL_SetSwapInterval(1) == 0;
    if (!snap && !O.check_layers && !vsync_ok) fprintf(stderr, "orb: vsync unavailable, falling back to timed loop\n");

    int W = 0, H = 0;
    int kms = !strcasecmp(SDL_GetCurrentVideoDriver(), "kmsdrm");
    int compositor = !snap && !kms && !offscreen;
    if (compositor) {   /* Wayland/X11: wait (bounded) for the compositor to settle the fullscreen size */
        int lw = -1, lh = -1, stable = 0;
        for (int i = 0; i < 60 && stable < 6; i++) {
            SDL_PumpEvents();
            int tw, th; SDL_GL_GetDrawableSize(win, &tw, &th);
            if (tw == lw && th == lh) stable++; else { stable = 0; lw = tw; lh = th; }
            SDL_Delay(10);
        }
    }
    SDL_GL_GetDrawableSize(win, &W, &H);
    if (W < 16 || H < 16) { fprintf(stderr, "orb: bad drawable size %dx%d\n", W, H); return 1; }
    float refresh = output_refresh(win);
    int ww, wh;
    SDL_GetWindowSize(win, &ww, &wh);

    if (!gl_init()) { fprintf(stderr, "orb: GL init failed\n"); return 1; }
    themes_load(&themes, O.themes_dir, look_file);
    if (O.bake_thumbs) {
        IMG_Init(IMG_INIT_PNG);
        int ok = bake_thumbs(W, H);
        IMG_Quit();
        themes_free(&themes);
        SDL_GL_DeleteContext(ctx);
        SDL_DestroyWindow(win);
        SDL_Quit();
        return ok ? 0 : 3;
    }
    if (O.check_layers) {
        int result = check_layers();
        if (!check_gpu_passes()) result = 1;
        themes_free(&themes);
        SDL_GL_DeleteContext(ctx);
        SDL_DestroyWindow(win);
        SDL_Quit();
        return result;
    }

    if (TTF_Init() != 0) fprintf(stderr, "orb: TTF_Init: %s\n", TTF_GetError());
    else fonts_open(ui_height(W, H));
    IMG_Init(IMG_INIT_JPG | IMG_INIT_PNG);

    if (!O.overlay || !O.menu) scene_resize(&main_scene, W, H);
    output_log(win, W, H, refresh, live_scale());

    int has_menu = !O.overlay || O.menu;
    if (has_menu && (!snap || O.menu)) {
        menu_build(W, H);
        menu_prepare();
        /* Exercise the textured UI programs before the first real open.
         * This frame stays in the back buffer and skips missing thumbnails. */
        frame_t warm = {.dim = 1.f};
        menu_draw(&warm, -1., 0);
        glFinish();
    }

    if (!snap) {
        if (!check_gpu_passes()) fprintf(stderr, "orb: common shader warm-up incomplete\n");
        shader_worker_start();
    }
    if (!O.fake_audio && !O.no_audio && !snap) {
        audio_mutex = SDL_CreateMutex();
        if (audio_mutex) audio_thread = SDL_CreateThread(monitor_audio, "orb-audio", NULL);
    }
    /* state */
    double t0 = now_sec(), tprev = t0, tsim = 0;
    double phase = 0;          /* swirl clock */
    float twist_phase = 0;
    float breath_phase = 0;
    float dim = 1.f, dim_tgt = 1.f;
    frame_t look_frame = {.dim = 1.f};
    double look_next = 0;
    float album_color[3] = {0};
    menu.moved = -1000;
    menu.caps = 3;
    if (has_menu) {
        menu.mouse = glyph_make(ICON_POINTER, 64, UI_WHITE);
        menu.play = glyph_make(ICON_PLAY, 48, UI_WHITE);
        menu.check = glyph_make(ICON_CHECK, 64, UI_WHITE);
        menu.chevron[0] = glyph_make(ICON_LEFT, 128, UI_WHITE);
        menu.chevron[1] = glyph_make(ICON_RIGHT, 128, UI_WHITE);
        if (O.menu) {
            menu_open(W, H, t0, 0);
            if (O.menu_preview && !modal_open_id(O.menu_preview, t0)) {
                fprintf(stderr, "orb: unknown preview %s\n", O.menu_preview);
                return 2;
            }
        }
    }
    if (!snap) {
        media_mutex = SDL_CreateMutex();
        if (media_mutex) {
            atomic_store(&media_size, W << 16 | H);
            media_context = create_shared_context(&media_display);
            media_thread = SDL_CreateThread(watch_media, "orb-media", NULL);
        }
    }
    media_t media = {0}, pending = {0};
    sel_t cur = {0}, shown = {0};
    double np_next = 0;
    float ov_a = 0, ov_tgt = 0;
    double ov_changed = -1000;
    tex_t t_title = {0}, t_artist = {0}, t_art = {0};
    int paused_now = 0;
    char hint_name[128], hint_code[40] = "", hint_net[160] = "";
    device_name(hint_name, sizeof hint_name);
    panel_t panel; memset(&panel, 0, sizeof panel);
    unsigned hint_mask = 0;
    double net_next = 0;
    float hint_a = 0;
    tex_t t_ret = {0, 0, 0};          /* screensaver menu hint */
    double ret_shown = t0;            /* hint: last time it was asked for (start, or mouse motion in Show orb) */
    float ret_a = 0;
    double ov_input_px = 0, overlay_unfocused = 0;           /* overlay: accumulated pointer travel */
    /* Ignore the synthetic motion generated when the idle window first takes focus. */
    const double ov_grace = 0.8;
    double output_next = t0 + 1.;
    uint64_t drm_state = kms ? drm_outputs() : 0;
    const char *profile_env = getenv("PIPLAYER_ORB_PROFILE");
    int profiling = profile_env && !strcmp(profile_env, "1");
    profile_t profiles[3] = {{0}};
    double idle_since = t0;   /* idle-hint clock starts now: the panel fades in ~5 s after launch */
    double log_next = t0 + 60, log_frames_t = t0; int log_frames = 0;
    int frame = 0;
    int exit_code = 0;

    for (; !g_quit; frame++) {
        double now = now_sec();
        double wall_start = now;
        float dt;
        if (snap) { dt = rec ? 1.f / O.fps : 1.f / 60.f; tsim += dt; now = t0 + tsim; }
        else { dt = clampf((float)(now - tprev), 0.0005f, 0.1f); tsim = now - t0; }
        tprev = now;
        look_frame.time = tsim;
        if (now >= look_next) {
            time_t wall = time(NULL);
            struct tm local;
            if (localtime_r(&wall, &local)) {
                date_t date = {local.tm_year + 1900, local.tm_mon + 1, local.tm_mday};
                date_t old = look_frame.date;
                if (date.year != old.year || date.month != old.month || date.day != old.day) {
                    look_frame.date = date;
                    look_frame.weekday = local.tm_wday;
                    look_frame.holiday = holiday_resolve(themes.presets, themes.preset_count, date);
                }
            }
            look_poll(&themes);
            apply_look(&look_frame, frame == 0);
            if (!frame) memcpy(look_frame.art, active_accent(), sizeof look_frame.art);
            look_next = now + 1.;
        }

        int output_check = !snap && now >= output_next;
        for (;;) {
            SDL_Event ev;
            int pending = SDL_PollEvent(&ev);
            if (pending && ev.type == SDL_QUIT) { g_quit = 1; break; }
            if (pending && O.overlay && ev.type == SDL_WINDOWEVENT) {
                if (ev.window.event == SDL_WINDOWEVENT_FOCUS_LOST) overlay_unfocused = now;
                else if (ev.window.event == SDL_WINDOWEVENT_FOCUS_GAINED) overlay_unfocused = 0;
                else if (ev.window.event == SDL_WINDOWEVENT_MINIMIZED) { g_quit = 1; break; }
            }
            if (pending && (ev.type == SDL_DISPLAYEVENT ||
                (ev.type == SDL_WINDOWEVENT && (ev.window.event == SDL_WINDOWEVENT_SIZE_CHANGED ||
                 ev.window.event == SDL_WINDOWEVENT_DISPLAY_CHANGED))))
                output_check = 1;
            if (output_check && !g_quit) {
                int tw, th;
                SDL_GetWindowSize(win, &ww, &wh);
                SDL_GL_GetDrawableSize(win, &tw, &th);
                float hz = output_refresh(win);
                int resized = tw >= 16 && th >= 16 && (tw != W || th != H);
                if (kms) {
                    uint64_t state = drm_outputs();
                    if (state && drm_state && state != drm_state && !resized && hz == refresh) {
                        printf("orb: DRM connector changed, reopening display through supervisor\n");
                        g_quit = 1;
                        break;
                    }
                    if (state) drm_state = state;
                }
                if (resized) {
                    int old_s = ui_height(W, H);
                    W = tw; H = th;
                    int s = ui_height(W, H);
                    if (old_s != s && TTF_WasInit()) {
                        fonts_close();
                        fonts_open(s);
                    }
                    if (media_thread && media_context != EGL_NO_CONTEXT)
                        atomic_store(&media_size, W << 16 | H);
                    else track_text(&shown, W, H, &t_title, &t_artist);
                    tex_free(&t_ret);
                    panel_free(&panel);
                    if (has_menu) menu_relayout(W, H, ww, wh, now);
                    memset(streaks, 0, sizeof streaks);
                    if (!O.overlay || !O.menu) scene_resize(&main_scene, W, H);
                }
                if (resized || hz != refresh) {
                    refresh = hz;
                    output_log(win, W, H, refresh, live_scale());
                }
                output_next = now + 1.;
                output_check = 0;
            }
            if (!pending) break;
            if (O.overlay && !O.menu && O.stay) {   /* Show orb: works with a mouse alone, ignores stray input */
                if (ev.type == SDL_MOUSEMOTION && !snap && now - t0 > ov_grace) ret_shown = now;   /* re-show the hint briefly */
                if (ev.type == SDL_KEYDOWN && !ev.key.repeat) {
                    SDL_Keycode k = ev.key.keysym.sym;
                    if (k == SDLK_ESCAPE || k == SDLK_AC_BACK || k == SDLK_BACKSPACE) g_quit = 1;
                } else if (ev.type == SDL_MOUSEBUTTONDOWN && !snap && now - t0 > ov_grace) {
                    Uint8 b = ev.button.button;
                    if (b == SDL_BUTTON_RIGHT || b == SDL_BUTTON_X1) g_quit = 1;   /* back to the website */
                    else if (b == SDL_BUTTON_LEFT && !overlay_command) {
                        /* the menu replaces this orb, as F9 / the Menu key do */
                        overlay_command = command_start("/opt/piplayer/browser/bin/piplayer-orb-overlay", "menu", NULL);
                    }
                }
            } else if (O.overlay && !O.menu && !O.stay && !snap && now - t0 > ov_grace) {   /* screensaver mode: any real input closes it */
                if (ev.type == SDL_KEYDOWN || ev.type == SDL_MOUSEBUTTONDOWN || ev.type == SDL_MOUSEWHEEL || ev.type == SDL_FINGERDOWN) g_quit = 1;
                if (ev.type == SDL_MOUSEMOTION) { ov_input_px += abs(ev.motion.xrel) + abs(ev.motion.yrel); if (ov_input_px > 10) g_quit = 1; }
            }
            if (has_menu && !g_quit) menu_event(&ev, W, H, ww, wh, &look_frame, now, cur.valid || O.arrows);
            if (O.overlay && O.menu && !menu.open) g_quit = 1;
            if (g_quit) break;
        }
        if (g_quit || (overlay_unfocused && now - overlay_unfocused > 0.4)) break;

        if (menu.open && now - menu.interacted >= 60.) {
            if (O.overlay) break;
            menu.open = 0;
        }
        commands_reap(now);
        if (g_quit) break;

        /* audio */
        audio_render(dt, now, tsim);
        float mid = A.env[1], energy = A.env[3];

        /* now playing */
        int have_media = 0;
        if (media_thread) {
            if (!SDL_TryLockMutex(media_mutex)) {
                media = media_latest;
                media_latest.art = NULL;
                media_latest.cover = (tex_t){0};
                memset(media_latest.labels, 0, sizeof media_latest.labels);
                media_latest.textured = 0;
                have_media = 1;
                SDL_UnlockMutex(media_mutex);
            }
        } else if (now >= np_next) {
            media_read(&media, cur.key, now >= net_next);
            if (now >= net_next) net_next = now + 5.;
            np_next = now + 1.;
            have_media = 1;
        }
        if (have_media) {
            if (media.textured || strcmp(cur.key, media.selection.key)) {
                SDL_FreeSurface(pending.art);
                media_textures_free(&pending);
                pending = media;
            } else SDL_FreeSurface(media.art);
            cur = media.selection;
            if (!O.overlay) {
                menu.caps = media.caps;
                hint_mask = media.sources;
                memcpy(hint_code, media.code, sizeof hint_code);
                memcpy(hint_net, media.net, sizeof hint_net);
            }
        }
        if (cur.valid && (!shown.valid || strcmp(cur.key, shown.key) != 0)) {
            /* track changed: fade out, then swap */
            ov_tgt = 0;
            if (ov_a < 0.03f || !shown.valid) {
                tex_free(&t_art);
                shown = cur;
                if (!pending.textured) {
                    track_text(&shown, W, H, &t_title, &t_artist);
                    if (pending.art) {
                        t_art = tex_from_surface(pending.art);
                        SDL_FreeSurface(pending.art);
                        pending.art = NULL;
                    }
                    memcpy(album_color, pending.color, sizeof album_color);
                }
                ov_changed = now;
            }
        } else if (!cur.valid) {
            ov_tgt = 0;
            if (ov_a < 0.03f && shown.valid) {
                tex_free(&t_title); tex_free(&t_artist); tex_free(&t_art);
                memset(&shown, 0, sizeof shown);
            }
        }
        if (pending.textured && shown.valid && !strcmp(shown.key, pending.selection.key)) {
            tex_free(&t_title);
            tex_free(&t_artist);
            tex_free(&t_art);
            t_title = pending.labels[0];
            t_artist = pending.labels[1];
            t_art = pending.cover;
            memcpy(album_color, pending.color, sizeof album_color);
            pending = (media_t){0};
        }
        if (cur.valid && shown.valid && !strcmp(cur.key, shown.key)) {
            paused_now = cur.valid == 2;
            float base = (now - ov_changed < 10.0) ? 1.f : 0.62f;
            ov_tgt = base * (paused_now ? 0.6f : 1.f);
        }
        ov_a += (ov_tgt - ov_a) * (1.f - expf(-dt * (ov_tgt > ov_a ? 2.2f : 4.0f)));
        dim_tgt = shown.valid && paused_now ? 0.55f : 1.f;
        dim += (dim_tgt - dim) * (1.f - expf(-dt * 1.5f));


        /* animation clocks: continuous, speed modulated by audio */
        float speed = 1.0f + 0.9f * energy + 0.5f * mid;
        phase += dt * speed;
        twist_phase += dt * (0.07f + 0.05f * mid);
        breath_phase += dt * 0.55f;
        float twist = 0.85f * sinf(twist_phase) + 0.35f * sinf(twist_phase * 2.3f + 1.f);
        float breath = 0.5f + 0.5f * sinf(breath_phase);
        float idle = 1.f - clampf(energy * 3.f, 0.f, 1.f);
        float breath_eff = breath * (0.6f + 0.4f * idle);

        memcpy(look_frame.bands, A.env, sizeof A.env);
        look_frame.beat = A.beat;
        look_frame.beat_strength = A.beat_strength;
        look_frame.phase = phase;
        look_frame.twist = twist;
        look_frame.breath = breath_eff;
        look_frame.dim = dim;
        int playing = cur.valid == 1 || O.fake_audio || A.env[3] > 0.01f || A.beat > 0.04f;
        look_frame.playing = lerpf(look_frame.playing, (float)playing,
                                    1.f - expf(-dt * (playing ? 12.f : 3.5f)));
        const float *art = t_art.tex ? album_color : active_accent();
        for (int i = 0; i < 3; i++) look_frame.art[i] = lerpf(look_frame.art[i], art[i], 1.f - expf(-dt * 2.f));
        update_streaks(dt, W, H, snap);
        int rendered_scene = !menu.open;
        float text[3] = {1.f, 1.f, 1.f};
        if (rendered_scene) {
            int layers[] = {transitions[BACKGROUND].current, transitions[OBJECT].current};
            if (!snap) scene_background_quality(&main_scene, dt, refresh, tsim);
            scene_draw(&main_scene, &look_frame, layers, 0, snap);
            layer_t *bg = active_background();
            transition_t *bg_transition = &transitions[BACKGROUND];
            int previous = effective_layer(BACKGROUND, bg_transition->previous);
            layer_t *old_bg = &themes.layers[BACKGROUND][previous];
            float mix = clampf((float)(tsim - bg_transition->changed), 0.f, 1.f);
            for (int i = 0; i < 3; i++) text[i] = lerpf(old_bg->text[i], bg->text[i], mix);
            int cols = panel_cols(W, H, SRC_COUNT);
            float scrim_h = lerpf(0.15f, cols < SRC_COUNT ? 0.32f : 0.24f, hint_a) * H;
            shape(W, H, 0, H - scrim_h, W, scrim_h, 0, BLACK,
                  lerpf(old_bg->scrim, bg->scrim, mix), 1);
        }

        /* overlay */
        if (!menu.open && ov_a > 0.004f && (t_title.tex || t_artist.tex || t_art.tex)) {
            glEnable(GL_BLEND);
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
            glUseProgram(P_tex.prog);
            bind_quad();
            glActiveTexture(GL_TEXTURE0);
            glUniform1i(P_tex.u[3], 0);
            glUniform2f(P_tex.u[1], (float)W, (float)H);
            glUniform1f(P_tex.u[2], 0.f);
            int s = ui_height(W, H);
            float artpx = t_art.tex ? 0.088f * s : 0.f, gap = 0.018f * s;
            int tw = t_title.w > t_artist.w ? t_title.w : t_artist.w;
            float lh1 = (float)t_title.h, lh2 = (float)t_artist.h;
            float block_h = lh1 + (t_artist.tex ? lh2 + 0.004f * s : 0.f);
            float row_h = block_h > artpx ? block_h : artpx;
            float total_w = artpx + (artpx > 0 && tw > 0 ? gap : 0) + tw;
            float x0 = floorf((W - total_w) * 0.5f);
            float y0 = floorf(H - 0.027f * s - row_h);
            float rise = (1.f - ov_a) * fminf(6.f, 0.018f * s);
            if (t_art.tex) {
                glUniform3fv(P_tex.u[7], 1, WHITE);
                glBindTexture(GL_TEXTURE_2D, t_art.tex);
                glUniform4f(P_tex.u[0], x0, y0 + (row_h - artpx) * 0.5f + rise, artpx, artpx);
                glUniform1f(P_tex.u[4], ov_a); glUniform1f(P_tex.u[5], 0.012f * s);
                glUniform2f(P_tex.u[6], artpx, artpx);
                draw_quad();
            }
            float tx = x0 + (artpx > 0 ? artpx + gap : 0);
            float ty = y0 + (row_h - block_h) * 0.5f + rise;
            glUniform1f(P_tex.u[5], 0.f);
            glUniform3fv(P_tex.u[7], 1, text);
            if (t_title.tex) {
                glBindTexture(GL_TEXTURE_2D, t_title.tex);
                float cx = artpx > 0 ? tx : x0 + (total_w - t_title.w) * 0.5f;
                glUniform4f(P_tex.u[0], floorf(cx), floorf(ty), (float)t_title.w, (float)t_title.h);
                glUniform1f(P_tex.u[4], ov_a);
                draw_quad();
            }
            if (t_artist.tex) {
                glBindTexture(GL_TEXTURE_2D, t_artist.tex);
                float cx = artpx > 0 ? tx : x0 + (total_w - t_artist.w) * 0.5f;
                glUniform4f(P_tex.u[0], floorf(cx), floorf(ty + lh1 + 0.004f * s), (float)t_artist.w, (float)t_artist.h);
                glUniform1f(P_tex.u[4], ov_a * 0.9f);
                draw_quad();
            }
        }
        /* idle panel: device name + every way to connect (see panel_build) */
        {
            int idle = !cur.valid && !shown.valid;
            if (!idle) idle_since = now;
            float htgt = (idle && now - idle_since > 5.0 && have_fonts && !O.overlay) ? 1.f : 0.f;
            hint_a += (htgt - hint_a) * (1.f - expf(-dt * (htgt > hint_a ? 0.7f : 6.0f)));
            if (!menu.open && hint_a > 0.004f) {
                panel_build(&panel, hint_mask, hint_name, hint_code, hint_net, W, H);
                panel_draw(&panel, W, H, hint_a, text);
            }
            if (O.overlay && !O.menu && have_fonts) {
                if (!t_ret.tex) {
                    SDL_Color c = {150, 165, 205, 255};
                    t_ret = render_line(O.stay ? "Click for the menu  ·  Right-click or Esc returns to the website"
                                                       : "Press F9 or Menu for the menu", f_small, NULL, (int)(W * 0.8f), c);
                }
                /* Visible for a few seconds after start (or the last mouse motion), then fades away
                 * so the visualizer is left clean. */
                double since = now - ret_shown;
                float tgt = (now - t0 > 0.5 && since < 4.5) ? 1.f : 0.f;
                ret_a += (tgt - ret_a) * (1.f - expf(-dt * (tgt > ret_a ? 3.0f : 1.2f)));
                float a = ret_a;
                if (a > 0.004f && t_ret.tex) {
                    glEnable(GL_BLEND);
                    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
                    glUseProgram(P_tex.prog);
                    bind_quad();
                    glActiveTexture(GL_TEXTURE0);
                    glUniform1i(P_tex.u[3], 0);
                    glUniform2f(P_tex.u[1], (float)W, (float)H);
                    glUniform1f(P_tex.u[2], 0.f); glUniform1f(P_tex.u[5], 0.f);
                    glUniform3fv(P_tex.u[7], 1, text);
                    /* Top of the screen, above the now-playing row. */
                    panel_quad(&t_ret, (W - t_ret.w) * 0.5f, H * 0.045f, a * 0.8f);
                }
            }
        }
        int previews = 0;
        if (menu.open) {
            if (menu.modal) rendered_scene = modal_draw(&look_frame, now);
            else previews = menu_draw(&look_frame, now, 0);
            if (menu.pointer) pointer_draw(W, H, 1.f);
        } else if (!O.overlay) transport_draw(W, H, cur.valid, dt, now);
        glDisable(GL_BLEND);
        double submitted = profiling ? now_sec() : 0.;
        int profile_mode = menu.open ? (menu.modal ? 2 : 1) : 0;

        if (snap) {
            glFinish();
            if (profiling) profile_frame(&profiles[profile_mode], wall_start, submitted, previews,
                                         rendered_scene, profile_mode, frame + 1 >= O.frames);
            if (rec) {
                if (frame >= rec_skip) {
                    char fn[1100]; snprintf(fn, sizeof fn, "%s/frame_%05d.png", O.record, frame - rec_skip);
                    if (!write_snapshot(fn, W, H)) { fprintf(stderr, "orb: frame write failed\n"); exit_code = 3; break; }
                }
                if (frame + 1 >= O.frames) { printf("orb: recorded %d frames to %s\n", frame + 1 - rec_skip, O.record); break; }
                continue;
            }
            if (frame + 1 >= O.frames) {
                if (!write_snapshot(O.snapshot, W, H)) { fprintf(stderr, "orb: snapshot write failed\n"); exit_code = 3; }
                else printf("orb: wrote %s\n", O.snapshot);
                break;
            }
            if (frame == 0) log_frames_t = now_sec();
            continue;
        }

        SDL_GL_SwapWindow(win);
        /* A headless pbuffer can queue work without a display's swap fence. */
        if (offscreen) glFinish();
        if (!vsync_ok) { double el = now_sec() - now; if (el < 1.0 / refresh) usleep((useconds_t)((1.0 / refresh - el) * 1e6)); }
        if (profiling) profile_frame(&profiles[profile_mode], wall_start, submitted, previews, rendered_scene, profile_mode, 0);

        double done = now_sec();
        log_frames++;
        if (now >= log_next) {
            double el = done - log_frames_t;
            printf("orb: fps=%.1f scale=%.2f audio=%s b/m/h=%.2f/%.2f/%.2f track=%s\n", log_frames / (el > 0 ? el : 1), live_scale(),
                   O.fake_audio ? "fake" : (A.have_audio ? "on" : "idle"), A.env[0], A.env[1], A.env[2], shown.valid ? "yes" : "no");
            log_frames = 0; log_frames_t = done; log_next = now + 60;
        }
    }

    if (O.overlay) SDL_HideWindow(win);
    atomic_store(&media_exit, 1);
    if (media_thread) SDL_WaitThread(media_thread, NULL);
    if (media_mutex) SDL_DestroyMutex(media_mutex);
    SDL_FreeSurface(media_latest.art);
    SDL_FreeSurface(pending.art);
    media_textures_free(&media_latest);
    media_textures_free(&pending);
    if (media_context != EGL_NO_CONTEXT) eglDestroyContext(media_display, media_context);
    shader_worker_stop();
    atomic_store(&audio_exit, 1);
    if (audio_thread) SDL_WaitThread(audio_thread, NULL);
    if (audio_mutex) SDL_DestroyMutex(audio_mutex);
    audio_stop(&A);
    commands_reap(now_sec());
    menu_dispose();
    themes_free(&themes);
    scene_free(&main_scene);
    tex_free(&t_title); tex_free(&t_artist); tex_free(&t_art); tex_free(&t_ret); panel_free(&panel);
    fonts_close();
    if (TTF_WasInit()) TTF_Quit();
    IMG_Quit();
    SDL_GL_DeleteContext(ctx);
    SDL_DestroyWindow(win);
    SDL_Quit();
    return exit_code;
}
