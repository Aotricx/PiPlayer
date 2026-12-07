// Desert Wilderness — Lent: the Judean wilderness at dusk. Layered barren ridges recede into
// a muted lavender haze under a pale, low sun; the first stars come out; dust drifts low over
// stony ground beside a dry thorn bush. Muted and contemplative: dust and stars stir gently
// with the music.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float sdSeg(vec2 p, vec2 a, vec2 b){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
// sharp eroded ridge profile
float ridge(float x, float seed){
    float s = 0.0, a = 0.5, f = 1.0;
    for (int i = 0; i < 4; i++){
        float n = noise(vec2(x * f + seed, seed * 1.7));
        s += a * (1.0 - abs(n * 2.0 - 1.0));
        f *= 2.1; a *= 0.48;
    }
    return s;
}

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float en = uEnergy * pl, hi = uHigh * pl, bass = (0.30*uBass + 1.15*uBeat) * pl;

    vec2 sunP = vec2(hw * 0.60, -0.005);
    float sd = length((q - sunP) * vec2(1.0, 1.3));

    // ---- sky ----------------------------------------------------------------------------
    mediump vec3 col = mix(vec3(0.50, 0.36, 0.40), vec3(0.24, 0.18, 0.30), smoothstep(-0.12, 0.18, q.y));
    col = mix(col, vec3(0.055, 0.05, 0.11), smoothstep(0.12, 0.55, q.y));
    col += vec3(0.55, 0.36, 0.26) * exp(-sd * 4.0) * 0.55;
    col += vec3(0.9, 0.7, 0.5) * exp(-sd * 18.0) * 0.5;
    col += vec3(1.0, 0.88, 0.72) * fill(length(q - sunP) - 0.028, 0.0015) * 0.7;

    // high thin clouds, barely there
    float cl = fbm(vec2(q.x * 1.2 + t * 0.004, q.y * 6.0));
    col = mix(col, col * 0.75 + vec3(0.30, 0.20, 0.24) * exp(-sd * 1.5), smoothstep(0.55, 0.8, cl) * smoothstep(0.02, 0.15, q.y) * smoothstep(0.45, 0.25, q.y) * 0.7);

    // first stars
    vec2 sg = q * 90.0;
    vec2 sid = floor(sg);
    float sh = hash(sid);
    float star = step(0.985, sh) * smoothstep(0.35, 0.0, length(fract(sg) - 0.5 - (vec2(hash(sid + 3.1), hash(sid + 5.3)) - 0.5) * 0.4));
    star *= 0.5 + 0.5 * sin(t * (1.0 + 2.0 * hash(sid + 9.0)) + sh * 60.0) * (0.6 + 0.4 * hi);
    col += vec3(0.85, 0.85, 1.0) * star * smoothstep(0.15, 0.45, q.y) * 0.8;

    // ---- ridges, far to near -------------------------------------------------------------
    vec3 haze = vec3(0.46, 0.34, 0.40);
    for (int i = 0; i < 4; i++){
        float fi = float(i);
        float base = -0.075 - 0.062 * fi;
        float amp = 0.30 - 0.06 * fi;
        float fx = 1.0 + 0.45 * fi;
        float xs = q.x * fx + fi * 13.1;
        float r0 = ridge(xs, fi * 3.3);
        float y = base + amp * (r0 - 0.45);
        y -= 0.045 * exp(-q.x * q.x * 5.0) * (1.0 - 0.2 * fi);     // open valley in the middle
        float dep = fi / 3.0;
        float below = max(y - q.y, 0.0);
        vec3 top = mix(haze * 0.95, vec3(0.16, 0.11, 0.15), pow(dep, 0.8));
        vec3 bot = mix(haze * 0.55, vec3(0.05, 0.04, 0.06), pow(dep, 0.7));
        vec3 rc = mix(top, bot, smoothstep(0.0, 0.10 + 0.03 * fi, below));
        // sun-side warmth and a grazing rim on the crest
        float sunSide = exp(-abs(q.x - sunP.x) * 1.4);
        rc += vec3(0.30, 0.18, 0.12) * sunSide * exp(-below * 18.0) * (0.5 - 0.1 * fi);
        rc += vec3(0.60, 0.40, 0.28) * exp(-below * (90.0 + 40.0 * fi)) * (0.30 - 0.05 * fi) * (0.4 + 0.6 * sunSide);
        // faint erosion texture on the nearer ridges
        rc *= 1.0 - 0.10 * dep * smoothstep(0.55, 0.9, noise(vec2(q.x * 22.0, q.y * 60.0)));
        // mist pooling at the foot of each ridge (from the ridge in front)
        rc = mix(rc, haze * (0.9 - 0.3 * dep), 0.30 * smoothstep(0.06, 0.18, below) * (1.0 - 0.5 * dep));
        col = mix(col, rc, fill(q.y - y, 0.0015));
    }

    // ---- stony foreground -----------------------------------------------------------------
    float gy = -0.33 + 0.018 * noise(vec2(q.x * 6.0, 2.0)) + 0.01 * noise(vec2(q.x * 25.0, 5.0));
    vec3 gc = vec3(0.055, 0.042, 0.052) * (0.85 + 0.3 * noise(q * 60.0));
    gc += vec3(0.25, 0.16, 0.12) * exp(-max(gy - q.y, 0.0) * 80.0) * 0.25;
    col = mix(col, gc, fill(q.y - gy, 0.0015));
    // a few boulders
    for (int i = 0; i < 3; i++){
        float fi = float(i);
        vec2 bc = vec2((fi - 1.0) * hw * 0.62 + 0.12 * sin(fi * 4.0), gy + 0.0);
        bc.y = -0.335;
        vec2 bp = (q - bc) / vec2(0.07 - 0.015 * fi, 0.035 - 0.006 * fi);
        float bd = length(bp) - 1.0 + 0.15 * noise(bp * 3.0 + fi);
        float bm = fill(bd * 0.03, 0.0015) * step(bc.y - 0.01, q.y);
        vec3 bcol = vec3(0.045, 0.035, 0.045) + vec3(0.30, 0.20, 0.16) * smoothstep(0.2, 1.0, bp.x * 0.6 + bp.y) * 0.25;
        col = mix(col, bcol, bm);
    }
    // dry thorn bush (right)
    vec2 tb = vec2(hw - 0.24, -0.33);
    float dB = 1.0;
    for (int i = 0; i < 7; i++){
        float fi = float(i);
        float an = 0.35 + fi * 0.40 + 0.15 * sin(fi * 2.7);
        vec2 dir = vec2(cos(an), sin(an));
        float L = 0.06 + 0.05 * hash(vec2(fi, 2.0));
        vec2 e1 = tb + dir * L;
        dB = min(dB, sdSeg(q, tb, e1) - 0.0022 * (1.0 - 0.5 * fi / 7.0));
        vec2 dir2 = vec2(cos(an + 0.6), sin(an + 0.6));
        dB = min(dB, sdSeg(q, e1 - dir * L * 0.35, e1 - dir * L * 0.35 + dir2 * L * 0.45) - 0.0014);
        vec2 dir3 = vec2(cos(an - 0.7), sin(an - 0.7));
        dB = min(dB, sdSeg(q, e1, e1 + dir3 * L * 0.3) - 0.0011);
    }
    col = mix(col, vec3(0.035, 0.028, 0.035), fill(dB, 0.0012));

    // ---- drifting dust ---------------------------------------------------------------------
    float dust = fbm(vec2(q.x * 2.5 - t * (0.05 + 0.05 * en), q.y * 7.0 + 0.3 * sin(t * 0.1)));
    float dl = smoothstep(-0.36, -0.20, q.y) * smoothstep(0.02, -0.18, q.y);
    col += vec3(0.42, 0.30, 0.30) * smoothstep(0.45, 0.85, dust) * dl * (0.18 + 0.20 * en + 0.08 * bass);

    // ---- grade -----------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.35);
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(lum), col, 0.82);
    col *= 1.0 - 0.45 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.3);
    col *= mix(0.5, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
