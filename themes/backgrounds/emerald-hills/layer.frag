// emerald-hills — golden-hour patchwork hills, valley mist, shimmering grass
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1(float x){ return fract(sin(x * 91.345) * 47453.5453); }
float vn1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.02 + 3.7; a *= 0.5; }
    return v + 0.03125;
}
// hill crest height (screen-y fraction) for layer k at x
float crest(float x, float k){
    float o = k * 17.3;
    return 0.035 * sin(x * (1.6 + 0.5 * k) + o) + 0.022 * sin(x * (3.1 + 0.7 * k) + o * 1.7)
         + 0.03 * (vn1(x * (2.2 + k) + o) - 0.5);
}

void main(){
    vec2 R = uRes;
    float mn = min(R.x, R.y);
    vec2 sv = gl_FragCoord.xy / R;
    float x = (gl_FragCoord.x - 0.5 * R.x) / mn;
    float y = sv.y;
    float t = uTime;
    float play = clamp(uPlaying, 0.0, 1.0);
    float bass = (0.30*uBass + 1.15*uBeat) * play, mid = uMid * play, hi = uHigh * play, en = uEnergy * play;
    float px = 1.5 / R.y;

    // --- sky: soft teal overhead to a peach-gold horizon ---
    vec2 sunP = vec2(-0.55, 0.50);
    vec2 sp = vec2(x, y);
    float sd = length((sp - sunP) * vec2(1.0, R.y / mn));
    vec3 sky = vec3(1.0, 0.80, 0.50);
    sky = mix(sky, vec3(1.0, 0.70, 0.56), smoothstep(0.42, 0.58, y));
    sky = mix(sky, vec3(0.80, 0.82, 0.80), smoothstep(0.56, 0.70, y));
    sky = mix(sky, vec3(0.48, 0.66, 0.90), smoothstep(0.66, 0.86, y));
    sky = mix(sky, vec3(0.22, 0.40, 0.70), smoothstep(0.80, 1.05, y));
    sky += vec3(1.0, 0.62, 0.3) * exp(-sd * 2.6) * (0.55 + 0.25 * bass);
    sky += vec3(1.0, 0.9, 0.7) * (exp(-sd * 14.0) * 0.8 + smoothstep(0.035, 0.03, sd) * 1.2);
    // soft drifting clouds, lit from the sun side
    float cl = fbm(vec2(x * 1.4 + t * 0.006, y * 3.2) + 2.0);
    float cm = smoothstep(0.42, 0.72, cl) * smoothstep(0.50, 0.72, y);
    vec3 cloudCol = mix(vec3(0.95, 0.72, 0.6), vec3(1.0, 0.86, 0.7), smoothstep(0.3, -0.6, x));
    sky = mix(sky, cloudCol * (0.9 + 0.2 * cl), cm * 0.6);

    // faint rainbow, high on the right — March only (St Patrick's)
    float rb = step(abs(uDate.y - 3.0), 0.5);
    vec2 rc = vec2(0.75, 0.05);
    float rr = length((sp - rc) * vec2(1.0, R.y / mn));
    float band = (rr - 0.78) / 0.07;
    if (rb > 0.5 && band > 0.0 && band < 1.0) {
        vec3 rcol = clamp(abs(fract(band * 0.85 + vec3(0.0, 0.33, 0.67)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
        float ra = sin(band * 3.14159) * smoothstep(0.42, 0.62, y) * smoothstep(-0.2, 0.4, x) * 0.13;
        sky = mix(sky, rcol, ra);
    }
    mediump vec3 col = sky;

    // --- hills, back to front ---
    vec3 hazeCol = vec3(0.86, 0.70, 0.52);
    float drift = t * 0.004;
    for (int i = 0; i < 5; i++) {
        float k = float(i);
        float base = 0.44 - k * 0.075 - (k > 3.5 ? 0.05 : 0.0);
        float xx = x + drift * (0.3 + k * 0.3);
        float c = base + crest(xx, k) * (0.8 + 0.25 * k);
        // tree clumps along the crests of the middle hills
        float tree = 0.0;
        if (i >= 1 && i <= 3) {
            float tx = xx * (14.0 - k * 2.0);
            float tc = floor(tx), tf = fract(tx) - 0.5;
            float th = hash1(tc + k * 13.0);
            float tw = 0.22 + 0.18 * hash1(tc * 1.7 + k);
            float tA = sqrt(max(1.0 - (tf + 0.1) * (tf + 0.1) / (tw * tw), 0.0));
            float tB = 0.8 * sqrt(max(1.0 - (tf - 0.12) * (tf - 0.12) / (tw * tw * 0.6), 0.0));
            tree = step(0.70, th) * (0.008 + 0.004 * k) * max(tA, tB);
        }
        float isTree = step(c + 0.0005, c + tree) * step(c, y);
        float c0 = c;
        c += tree;
        if (y > c + px) continue;
        float m = 1.0 - smoothstep(c - px, c + px, y);
        // slope lighting from the low sun on the left
        float e = 0.01;
        float dc = (base + crest(xx + e, k) * (0.8 + 0.25 * k)) - (base + crest(xx - e, k) * (0.8 + 0.25 * k));
        vec2 n = normalize(vec2(-dc / (2.0 * e), 1.0 / (R.y / mn)));
        float lit = clamp(dot(n, normalize(vec2(-0.85, 0.5))) , 0.0, 1.0);
        float depth = max(c0 - y, 0.0);                // below the (treeless) crest
        vec3 g1 = vec3(0.06, 0.36, 0.12), g2 = vec3(0.36, 0.70, 0.18);
        vec3 hc = mix(g1, g2, lit);
        // patchwork fields on the middle hills: hedgerows + tonal variation
        if (i >= 1 && i <= 3) {
            vec2 fq = vec2(xx * (4.0 + k * 1.5) + 0.12 * sin(depth * 14.0 + xx * 2.3 + k),
                           depth * (20.0 - k * 3.0) + 0.15 * sin(xx * 4.0 + k * 3.0));
            vec2 fc = floor(fq);
            float tone = hash(fc + k * 7.0);
            hc *= 0.86 + 0.26 * tone;
            hc = mix(hc, vec3(0.62, 0.66, 0.26), step(0.88, tone) * 0.3);
            vec2 ff = abs(fract(fq) - 0.5);
            float hedgeW = 0.47 + 0.02 * noise(fq * 6.0);
            float hedge = smoothstep(hedgeW, 0.5, max(ff.x, ff.y));
            hc = mix(hc, vec3(0.04, 0.17, 0.06), hedge * 0.4 * smoothstep(0.0, 0.03, depth));
        }
        // warm rim on the crest + self-shadow lower down
        hc += vec3(1.0, 0.7, 0.3) * smoothstep(0.012, 0.0, depth) * lit * 0.35;
        hc *= mix(1.0, 0.55, smoothstep(0.0, 0.14, depth));
        hc = mix(hc, vec3(0.02, 0.12, 0.05) + vec3(0.18, 0.12, 0.02) * lit, isTree * 0.9);
        // grass texture + music shimmer on the nearest two hills
        if (i >= 3) {
            float gr = noise(vec2(xx * 120.0, y * 160.0)) * 0.6 + 0.4 * noise(vec2(xx * 300.0, y * 90.0));
            float wave = sin(xx * 9.0 - t * (0.8 + 0.6 * mid) + y * 30.0) * 0.5 + 0.5;
            hc *= 0.85 + 0.25 * gr;
            hc += vec3(0.35, 0.55, 0.15) * wave * gr * (0.05 + 0.18 * en + 0.15 * bass) * smoothstep(0.08, 0.0, depth);
            float dew = step(0.985, hash(floor(gl_FragCoord.xy * 0.5))) * (0.5 + 0.5 * sin(t * 3.0 + hash(floor(gl_FragCoord.xy)) * 40.0));
            hc += vec3(1.0, 0.9, 0.6) * dew * (0.1 + 0.8 * hi) * smoothstep(0.1, 0.0, depth);
        }
        // atmospheric perspective: far hills fade into the warm haze
        float atm = (4.0 - k) / 4.0;
        if (i == 0) hc = vec3(0.20, 0.40, 0.40) * (0.8 + 0.3 * lit);
        hc = mix(hc, mix(hazeCol, vec3(0.62, 0.70, 0.74), 0.45), (i == 0 ? 0.32 : atm * atm * 0.6 + atm * 0.08));
        col = mix(col, hc, m);
        // valley mist pooling in front of this hill
        if (i <= 3) {
            float mist = smoothstep(0.0, 0.07, depth) * (0.35 + 0.4 * noise(vec2(xx * 3.0 - t * 0.02, k * 4.0 + depth * 8.0)));
            col = mix(col, hazeCol * 0.95, mist * m * 0.45 * (1.0 - k * 0.15));
        }
    }

    // --- grade: warm bloom, vignette, darker bottom band, tone-map ---
    col += vec3(1.0, 0.6, 0.3) * exp(-sd * 2.0) * 0.12;
    float vig = 1.0 - 0.45 * pow(length((sv - 0.5) * vec2(1.1, 1.0)), 2.0) * 2.0;
    col *= vig;
    col *= mix(0.4, 1.0, smoothstep(0.0, 0.22, y));
    col = 1.0 - exp(-col * 1.25);
    col = pow(col, vec3(1.02, 1.0, 1.05));
    col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.01;   // dither
    gl_FragColor = vec4(col * uDim, 1.0);
}
