// Pentecost Flames — "tongues as of fire, distributed and resting on each one of them".
// A white dove descends in a golden halo; seven tongues of fire (the seven gifts) dance in an
// arc below it, joined to the dove by streams of descending light. Each flame follows its own
// spectrum band; the halo and rays pulse on the beat.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }
float sdSeg(vec2 p, vec2 a, vec2 b){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}
// iq's uneven capsule: circle r1 at origin, r2 at (0,h)
float sdUCap(vec2 p, float r1, float r2, float h){
    p.x = abs(p.x);
    float b = (r1 - r2) / h, a = sqrt(max(1.0 - b * b, 0.0));
    float k = dot(p, vec2(-b, a));
    if (k < 0.0) return length(p) - r1;
    if (k > a * h) return length(p - vec2(0.0, h)) - r2;
    return dot(p, vec2(a, b)) - r1;
}
float sdEll(vec2 p, vec2 r){ float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }

// descending dove, head down, wings raised. p relative to dove centre.
float sdDove(vec2 p, float flap){
    float body = sdEll(p - vec2(0.0, 0.0), vec2(0.034, 0.075));
    float head = length(p - vec2(0.0, -0.082)) - 0.028;
    float beak = sdUCap(vec2(p.x, -(p.y + 0.105)), 0.010, 0.002, 0.024);
    vec2 tp = p - vec2(0.0, 0.055);
    float tw = 0.018 + 0.30 * max(tp.y, 0.0);
    float tail = max(abs(tp.x) - tw, max(-tp.y, tp.y - 0.085 + 0.012 * abs(sin(tp.x * 90.0))));
    // wings: an arm from shoulder to wrist and a fan of primary feathers, raised
    vec2 w = vec2(abs(p.x), p.y);
    vec2 S = vec2(0.015, 0.035), Wr = vec2(0.125, 0.105 + 0.012 * flap);
    float dw = sdSeg(w, S, Wr) - mix(0.042, 0.03, clamp((w.x - S.x) / 0.11, 0.0, 1.0));
    for (int k = 0; k < 7; k++){
        float fk = float(k);
        float an = radians(22.0 + fk * 12.5) + 0.04 * flap;
        vec2 dir = vec2(cos(an), sin(an));
        float L = 0.150 - 0.012 * fk + 0.012 * sin(fk * 1.3);
        vec2 c = Wr + dir * (L * 0.5 - 0.02) - vec2(0.012 * fk, 0.0);
        vec2 l = vec2(dot(w - c, vec2(-dir.y, dir.x)), dot(w - c, dir));
        float fe = sdEll(l, vec2(0.024, L * 0.5));
        dw = smin(dw, fe, 0.010);
    }
    // secondaries filling between arm and body
    float sec = sdEll(w - vec2(0.07, 0.065), vec2(0.062, 0.042));
    dw = smin(dw, sec, 0.02);
    float d = smin(body, head, 0.02);
    d = min(d, beak);
    d = smin(d, tail, 0.012);
    d = smin(d, dw, 0.015);
    return d;
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl, hi = uHigh * pl;

    vec3 light = vec3(0.0);   // emissive, premultiplied (alpha from coverage below)
    float a = 0.0;

    vec2 dc = vec2(0.0, 0.145 + 0.008 * sin(t * 0.8));
    float r = length(p - dc);

    // ---- dove halo + rays ----------------------------------------------------------------
    float halo = exp(-r * 9.0) * (0.55 + 0.35 * bass + 0.35 * beat) + exp(-r * 3.5) * (0.14 + 0.12 * en);
    float ang = atan(p.y - dc.y, p.x - dc.x + 1e-5);
    float rn = noise(vec2(ang * 9.0, t * 0.15)) * 0.6 + noise(vec2(ang * 21.0, -t * 0.1)) * 0.4;
    float rays = smoothstep(0.45, 0.9, rn) * exp(-r * 4.5) * (0.30 + 0.45 * en + 0.2 * beat);
    light += vec3(1.0, 0.80, 0.45) * (halo + rays);

    // ---- seven tongues of fire + streams of light from the dove --------------------------
    vec3 fire = vec3(0.0);
    float fireA = 0.0;
    for (int i = 0; i < 7; i++){
        float fi = float(i);
        float xn = (fi - 3.0) / 3.0;
        vec2 fc = vec2(xn * 0.31, -0.27 + 0.085 * xn * xn);
        float band = spec(0.05 + fi * 0.12);
        float sz = 0.105 * (1.0 + 0.45 * band * pl + 0.08 * beat) * (0.9 + 0.1 * sin(t * 1.7 + fi * 2.1));
        // stream of light down to the flame
        float sd = sdSeg(p, dc + vec2(xn * 0.03, -0.09), fc + vec2(0.0, sz * 0.9));
        vec2 ba = fc - dc;
        float along = clamp(dot(p - dc, ba) / dot(ba, ba), 0.0, 1.0);
        float pulse = 0.5 + 0.5 * sin(along * 18.0 - t * 3.0 - fi);
        fire += vec3(1.0, 0.70, 0.35) * exp(-sd * 170.0) * (0.10 + 0.12 * pulse) * (0.5 + 0.8 * band * pl + 0.3 * (1.0 - pl));

        // the flame itself
        vec2 f = (p - fc) / sz;
        float fy = clamp(f.y, 0.0, 1.6);
        f.x += (noise(vec2(f.y * 2.5 - t * 3.2, fi * 7.0)) - 0.5) * 0.45 * fy;
        f.x += sin(f.y * 4.0 - t * 5.0 + fi) * 0.06 * fy;
        float d = sdUCap(f, 0.30, 0.02, 1.05 + 0.25 * band * pl);
        float tongue = noise(vec2(f.x * 6.0, f.y * 4.0 - t * 6.0 + fi * 3.0));
        d += (tongue - 0.5) * 0.12 * fy;
        float inner = clamp(-d / 0.30, 0.0, 1.0);
        float m = smoothstep(0.06, -0.10, d);
        float core = smoothstep(0.35, 1.0, inner) * smoothstep(0.9, 0.1, f.y);
        vec3 fc3 = mix(vec3(0.75, 0.10, 0.03), vec3(1.0, 0.45, 0.06), smoothstep(0.0, 0.5, inner));
        fc3 = mix(fc3, vec3(1.0, 0.92, 0.62), core);
        fire += fc3 * m * (0.9 + 0.5 * inner + 0.6 * band * pl);
        fire += vec3(1.0, 0.35, 0.08) * exp(-max(d, 0.0) * 9.0) * 0.22 * (1.0 + band * pl);
        fireA = max(fireA, m * inner * 0.7);
    }
    light += fire;

    // ---- dove ----------------------------------------------------------------------------
    vec2 dp = p - dc;
    float flap = sin(t * 1.2) * (1.0 + bass);
    float dd = sdDove(dp, flap);
    float dm = fill(dd, 1.3 * px);
    vec3 dove = vec3(0.0);
    if (dm > 0.0){
        float e = 0.004;
        float h0 = sqrt(clamp(-dd / 0.03, 0.0, 1.0));
        float hx = sqrt(clamp(-sdDove(dp + vec2(e, 0.0), flap) / 0.03, 0.0, 1.0));
        float hy = sqrt(clamp(-sdDove(dp + vec2(0.0, e), flap) / 0.03, 0.0, 1.0));
        vec3 n = normalize(vec3(-(hx - h0) * 0.35, -(hy - h0) * 0.35, e * 30.0));
        float dif = max(dot(n, normalize(vec3(-0.3, 0.6, 0.8))), 0.0);
        dove = vec3(1.0, 0.97, 0.92) * (0.62 + 0.42 * dif);
        // feather lines on the wings
        float fl = sin(atan(dp.y + 0.02, abs(dp.x) + 1e-4) * 26.0);
        dove *= 1.0 - 0.06 * smoothstep(0.6, 1.0, fl) * smoothstep(0.04, 0.10, abs(dp.x));
        dove += vec3(1.0, 0.85, 0.5) * (1.0 - h0) * 0.35;                        // glowing rim
        float eye = fill(length(dp - vec2(0.010, -0.088)) - 0.0045, 1.2 * px);
        dove = mix(dove, vec3(0.25, 0.2, 0.2), eye * 0.8);
    }

    // ---- sparks rising from the flames ----------------------------------------------------
    vec2 g = p * 18.0 + vec2(0.0, -t * 0.9);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float hh = hash(id);
    vec2 o = (vec2(hash(id + 1.3), hash(id + 3.9)) - 0.5) * 0.6 + vec2(0.12 * sin(t * 2.0 + hh * 30.0), 0.0);
    float spk = step(0.84, hh) * smoothstep(0.08, 0.0, length(f - o)) * (0.5 + 0.5 * sin(t * 3.0 + hh * 50.0));
    spk *= smoothstep(-0.35, -0.15, p.y) * smoothstep(0.2, -0.05, p.y) * smoothstep(0.42, 0.25, abs(p.x));
    light += vec3(1.0, 0.6, 0.2) * spk * (0.5 + 1.2 * hi);

    // ---- compose ---------------------------------------------------------------------------
    light *= smoothstep(0.50, 0.28, length(p - vec2(0.0, -0.02)));
    light = 1.0 - exp(-light * 1.2);
    float edge = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
    float la = clamp(fireA * 0.85, 0.0, 1.0);
    mediump vec3 col = dove * dm + light * (1.0 - dm);
    a = max(dm, la);
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
