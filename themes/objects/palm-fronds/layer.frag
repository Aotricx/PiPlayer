// Palm Fronds — Palm Sunday: three date-palm branches, bound at the stems with a crimson
// ribbon, wave in a warm golden light. Each frond is a curved rachis (an arc) with staggered
// leaflets placed by domain repetition along the arc length. The fronds wave with the bass;
// a shimmer runs up the leaflets on the beat.

#define PI 3.14159265

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float sdSeg(vec2 p, vec2 a, vec2 b, out float h){
    vec2 pa = p - a, ba = b - a;
    h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
vec4 over(vec4 top, vec4 under){ return top + under * (1.0 - top.a); }

// one frond: starts at B heading a0, length L, signed radius R (+ curls left)
vec4 frond(vec2 p, vec2 B, float a0, float L, float R, float px, float t, float shimmer, float seed){
    vec2 d0 = vec2(cos(a0), sin(a0));
    vec2 C = B + R * vec2(-d0.y, d0.x);
    vec2 v = p - C;
    vec2 vb = B - C;
    float th0 = atan(vb.y, vb.x);
    float th = atan(v.y, v.x);
    float dA = th - th0;
    dA = dA - 2.0 * PI * floor((dA + PI) / (2.0 * PI));
    float s = dA * R;                              // arc length along the rachis
    float n = (length(v) - abs(R)) * sign(R) * -1.0; // signed lateral offset
    if (s < -0.03 || s > L + 0.08) return vec4(0.0);
    float u = clamp(s / L, 0.0, 1.0);

    // rachis
    float rw = mix(0.0075, 0.0015, u);
    float dR = max(abs(n) - rw, max(-s, s - L));
    float mR = fill(dR, 1.3 * px);
    vec3 rC = mix(vec3(0.55, 0.62, 0.25), vec3(0.42, 0.58, 0.20), u) * (0.7 + 0.3 * smoothstep(rw, -rw, n));

    // leaflets: staggered on both sides, leaning toward the tip
    float side = n > 0.0 ? 1.0 : -1.0;
    float an = abs(n);
    float P = 0.016;
    float off = side > 0.0 ? 0.0 : 0.5 * P;
    float lean = 0.62;                                  // radians from the perpendicular
    vec2 ld = vec2(sin(lean), cos(lean));               // (along s, outward)
    float best = 1.0, bh = 0.0, bk = 0.0, bcross = 0.0, blen = 0.0;
    float k0 = floor((s - off) / P);
    for (int j = 0; j < 5; j++){
        float k = k0 - float(j);
        float sk = k * P + off;
        if (sk < 0.02 || sk > L) continue;
        float uk = sk / L;
        float len = 0.17 * pow(sin(PI * min(uk * 0.92 + 0.06, 1.0)), 0.7) * (0.55 + 0.45 * uk) + 0.02;
        len *= 0.9 + 0.2 * hash(vec2(k, side + seed));
        // leaflets droop outward a little toward their tips
        vec2 a = vec2(sk, 0.0);
        vec2 b = a + ld * len;
        float h;
        vec2 q = vec2(s, an);
        float dd = sdSeg(q, a, b, h);
        float w = 0.0065 * (1.0 - h * h) * (0.6 + 0.4 * (1.0 - uk)) + 0.0006;
        float dl = dd - w;
        if (dl < best){ best = dl; bh = h; bk = k; blen = len;
            vec2 ab = normalize(b - a); bcross = (q.x - a.x) * ab.y - (q.y - a.y) * ab.x; bcross /= max(w, 1e-4); }
    }
    float mL = fill(best, 1.2 * px);
    // V-folded leaflet: lit along one half, a bright midrib
    float fold = clamp(bcross, -1.0, 1.0);
    vec3 green = mix(vec3(0.10, 0.34, 0.10), vec3(0.42, 0.62, 0.18), bh * 0.7 + 0.15 * hash(vec2(bk, seed)));
    vec3 lC = green * (0.65 + 0.35 * fold * side) + vec3(0.55, 0.62, 0.3) * exp(-fold * fold * 30.0) * 0.25;
    float sh = smoothstep(0.85, 1.0, sin(u * 9.0 - t * 4.0)) * shimmer;
    lC += vec3(1.0, 0.85, 0.4) * (0.08 + 0.35 * sh) * bh * bh;            // gold back-light at the tips
    vec4 res = vec4(lC * mL, mL);
    return over(vec4(rC * mR, mR), res);
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl, hi = uHigh * pl;

    // ---- warm light behind ---------------------------------------------------------------
    float r = length(p - vec2(0.0, 0.05));
    vec3 light = vec3(1.0, 0.80, 0.45) * (exp(-r * 5.0) * (0.35 + 0.3 * en + 0.12 * beat) + exp(-r * 2.4) * 0.08);
    light *= smoothstep(0.5, 0.25, r);

    float wave = sin(t * 0.9) * 0.06 + bass * 0.10;
    float shimmer = 0.2 + 0.9 * beat + 0.4 * hi;
    vec2 B = vec2(0.0, -0.40);
    vec4 acc = vec4(0.0);
    acc = over(frond(p, B + vec2(-0.004, 0.0), radians(120.0) + wave * 0.6, 0.50, 0.80 + wave, px, t, shimmer, 1.0), acc);
    acc = over(frond(p, B + vec2(0.004, 0.0), radians(60.0) - wave * 0.6, 0.50, -0.80 + wave, px, t, shimmer, 2.0), acc);
    acc = over(frond(p, B, radians(92.0) + wave * 0.3, 0.80, -1.6 - wave * 2.0, px, t, shimmer, 3.0), acc);

    // ---- crimson ribbon binding the stems ------------------------------------------------
    vec2 rp = p - vec2(0.0, -0.36);
    float band = max(abs(rp.y) - 0.016, abs(rp.x) - 0.022);
    float tails = 1.0;
    for (int i = 0; i < 2; i++){
        float sgn = i == 0 ? -1.0 : 1.0;
        float h;
        vec2 tp = rp;
        tp.x += 0.004 * sin(rp.y * 50.0 + t * 1.5 + sgn);
        float dt = sdSeg(tp, vec2(sgn * 0.006, -0.01), vec2(sgn * 0.040, -0.075 + 0.006 * sin(t + sgn)), h) - mix(0.011, 0.008, h);
        dt = max(dt, -(rp.y + 0.075 + 0.02 * sgn * (rp.x - sgn * 0.04) * 10.0));   // notched ends
        tails = min(tails, dt);
    }
    vec2 lp1 = (rp - vec2(-0.034, 0.010)) * mat2(0.85, 0.5, -0.5, 0.85);
    vec2 lp2 = (rp - vec2(0.034, 0.010)) * mat2(0.85, -0.5, 0.5, 0.85);
    float bow = min(length(lp1 * vec2(1.0, 1.7)) - 0.026, length(lp2 * vec2(1.0, 1.7)) - 0.026);
    float hole = min(length(lp1 * vec2(1.0, 1.7) - vec2(0.006, 0.0)) - 0.010, length(lp2 * vec2(1.0, 1.7) + vec2(0.006, 0.0)) - 0.010);
    bow = max(bow, -hole);
    float rib = min(min(band, tails), bow);
    float mRib = fill(rib, 1.2 * px);
    vec3 ribC = vec3(0.62, 0.05, 0.08) * (0.6 + 0.6 * clamp(-rib / 0.008, 0.0, 1.0)) * (1.0 - 0.35 * step(0.0, -band) * 0.0) + vec3(1.0, 0.5, 0.45) * exp(-abs(rp.y - 0.008) * 160.0) * 0.18 * step(band, 0.0);
    acc = over(vec4(ribC * mRib, mRib), acc);

    // ---- drifting light motes --------------------------------------------------------------
    vec2 g = p * 15.0 + vec2(t * 0.06, -t * 0.08);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float hh = hash(id);
    vec2 o = (vec2(hash(id + 1.3), hash(id + 3.9)) - 0.5) * 0.6;
    float mote = step(0.85, hh) * smoothstep(0.08, 0.0, length(f - o)) * (0.5 + 0.5 * sin(t * 2.0 + hh * 40.0));
    light += vec3(1.0, 0.9, 0.6) * mote * (0.25 + 0.6 * hi) * smoothstep(0.45, 0.2, r);

    light = 1.0 - exp(-light * 1.3);
    mediump vec3 col = acc.rgb + light * (1.0 - acc.a);
    float a = acc.a;
    float edge = smoothstep(0.5, 0.44, max(abs(p.x), abs(p.y)));
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
