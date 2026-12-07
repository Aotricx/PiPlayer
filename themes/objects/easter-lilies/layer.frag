// Easter Lilies — three white trumpet lilies (Lilium longiflorum) with a bud, green stems and
// leaves, golden stamens, inside a warm halo. Petals are SDFs, lit through finite differences
// of a petal height field. Blooms breathe with the bass, the halo with the energy, and motes of
// pollen-light rise with the highs.

#define PI 3.14159265
#define TAU 6.2831853

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float sdSeg(vec2 p, vec2 a, vec2 b){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

// petal along +y in local coords: returns (approx signed distance, height)
vec2 petal(vec2 l, float L, float W){
    float u  = l.y / L;
    float uc = clamp(u, 0.0, 1.0);
    float w  = W * pow(sin(PI * min(pow(uc, 0.75) * 0.94 + 0.06, 1.0)), 0.65) + 1e-4;
    w *= smoothstep(0.0, 0.22, uc) * 0.7 + 0.3;
    float d = max(abs(l.x) - w, max(-l.y, l.y - L));
    float xr = clamp(abs(l.x) / w, 0.0, 1.0);
    float h = w * sqrt(1.0 - xr * xr) * 0.9                  // rounded cross-section
            + L * 0.22 * sin(PI * uc * 0.85)                 // cupped trumpet
            - L * 0.10 * smoothstep(0.75, 1.0, uc)           // recurved tip
            - W * 0.10 * exp(-xr * xr * 25.0) * uc;          // midrib crease
    return vec2(d, h);
}

// three petals of one whorl; bloom space b (petal length 1)
vec2 whorl(vec2 b, float off, float W){
    float a = atan(b.y, b.x + 1e-5);
    float k = floor((a - off) / (TAU / 3.0) + 0.5);
    float ang = off + k * TAU / 3.0;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 l = vec2(dot(b, vec2(-dir.y, dir.x)), dot(b, dir));
    return petal(l, 1.0, W);
}

// shade one bloom. c: centre, R: petal length, th: rotation, sq: foreshortening (1 = facing us)
// returns colour in rgb, coverage in a
vec4 bloom(vec2 p, vec2 c, float R, float th, float sq, float px, float glowAmt){
    vec2 b = rot(th) * (p - c);
    b.y /= sq;
    b /= R;
    float aa = 1.6 * px / (R * sq);
    vec2 back  = whorl(b, PI * 0.5 + PI / 3.0, 0.36);
    vec2 front = whorl(b, PI * 0.5, 0.40);
    float mB = fill(back.x, aa), mF = fill(front.x, aa);
    float cov = max(mB, mF);
    if (cov <= 0.0) return vec4(0.0);

    // finite-difference normals of the visible surface
    float e = 0.012;
    bool isF = front.x < 0.0;
    float off = isF ? PI * 0.5 : PI * 0.5 + PI / 3.0;
    float W   = isF ? 0.40 : 0.36;
    float hx = whorl(b + vec2(e, 0.0), off, W).y - whorl(b - vec2(e, 0.0), off, W).y;
    float hy = whorl(b + vec2(0.0, e), off, W).y - whorl(b - vec2(0.0, e), off, W).y;
    vec3 n = normalize(vec3(-hx, -hy, 2.0 * e));
    vec3 Ld = normalize(vec3(-0.45, 0.6, 0.75));
    float dif = max(dot(n, Ld), 0.0);
    float spc = pow(max(dot(reflect(-Ld, n), vec3(0.0, 0.0, 1.0)), 0.0), 10.0);

    float r = length(b);
    float hgt = isF ? front.y : back.y;
    vec3 white = vec3(0.97, 0.96, 0.92);
    vec3 throat = vec3(0.62, 0.78, 0.30);
    vec3 pc = mix(throat, white, smoothstep(0.08, 0.55, r));
    pc = mix(pc, vec3(1.0, 0.93, 0.70), 0.25 * smoothstep(0.25, 0.45, r) * (1.0 - smoothstep(0.45, 0.7, r)));
    // fine parallel veins
    float vx = isF ? front.x : back.x;
    pc *= 1.0 - 0.05 * smoothstep(0.4, 1.0, sin(atan(b.y, b.x + 1e-5) * 40.0)) * smoothstep(0.15, 0.6, r);
    vec3 colr = pc * (0.58 + 0.50 * dif) + vec3(1.0, 0.97, 0.9) * spc * 0.18;
    colr += vec3(0.20, 0.14, 0.05) * (1.0 - dif) * smoothstep(0.2, 0.8, r);   // warm translucency
    // back whorl sits in the shadow of the front one; deep throat occlusion
    if (!isF) colr *= 0.78 + 0.22 * smoothstep(0.0, 0.10, front.x);
    colr *= 0.62 + 0.38 * smoothstep(0.0, 0.30, r);
    // translucent warm rim
    colr += vec3(1.0, 0.75, 0.4) * smoothstep(-0.05, 0.0, vx) * (0.25 + 0.6 * glowAmt) * smoothstep(0.3, 0.9, r);

    // stamens: six filaments with golden anthers, pistil in the middle
    vec2 bs = b;
    float sa = atan(bs.y, bs.x + 1e-5);
    float ks = floor(sa / (TAU / 6.0) + 0.5);
    float an = ks * TAU / 6.0 + 0.18;
    vec2 sdir = vec2(cos(an), sin(an));
    float ls = 0.60 + 0.07 * sin(ks * 2.3);
    float dFil = sdSeg(bs, vec2(0.0), sdir * ls) - 0.016;
    vec2 ap = bs - sdir * ls;
    ap = vec2(dot(ap, vec2(-sdir.y, sdir.x)), dot(ap, sdir));
    float dAn = length(ap / vec2(0.095, 0.036)) - 1.0;
    float dPis = sdSeg(bs, vec2(0.0), vec2(0.07, 0.68)) - 0.018;
    float dStig = length(bs - vec2(0.07, 0.70)) - 0.045;
    float mFil = fill(min(dFil, dPis), aa);
    colr = mix(colr, vec3(0.55, 0.70, 0.30) * (0.7 + 0.4 * dif), mFil);
    float mSt = fill(dStig * 0.03, aa);
    colr = mix(colr, vec3(0.80, 0.88, 0.55), mSt);
    float mAn = fill(dAn * 0.036, aa);
    vec3 anC = vec3(0.95, 0.50, 0.10) * (0.75 + 0.5 * (0.5 - 0.5 * clamp(ap.x / 0.095, -1.0, 1.0)));
    anC += vec3(1.0, 0.8, 0.4) * pow(clamp(1.0 - length(ap / vec2(0.095, 0.036) - vec2(-0.3, 0.3)), 0.0, 1.0), 3.0) * 0.6;
    colr = mix(colr, anC, mAn);

    return vec4(colr * cov, cov);
}

// trumpet tube behind a tilted bloom
vec4 tube(vec2 p, vec2 a, vec2 b, float w0, float w1, float px){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    float w = mix(w0, w1, pow(h, 0.7));
    vec2 nrm = normalize(vec2(-ba.y, ba.x));
    float side = dot(pa, nrm) / w;
    float d = length(pa - ba * h) - w;
    float m = fill(d, 1.6 * px);
    float sh = 0.55 + 0.45 * sqrt(max(1.0 - side * side, 0.0)) + 0.15 * side;
    vec3 c = mix(vec3(0.95, 0.95, 0.88), vec3(0.55, 0.72, 0.30), smoothstep(0.35, 1.0, h)) * sh;
    return vec4(c * m, m);
}

vec4 over(vec4 top, vec4 under){ return top + under * (1.0 - top.a); }

vec4 leaf(vec2 p, vec2 base, float ang, float L, float W, float px){
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 q = p - base;
    vec2 l = vec2(dot(q, vec2(-dir.y, dir.x)), dot(q, dir));
    l.x -= 0.18 * L * pow(clamp(l.y / L, 0.0, 1.0), 2.0) * sign(dir.x + 1e-3) * -1.0; // droop
    vec2 pt = petal(l, L, W);
    float m = fill(pt.x, 1.6 * px);
    float s = clamp(l.x / W, -1.0, 1.0);
    vec3 c = vec3(0.10, 0.30, 0.10) * (0.55 + 0.45 * s * sign(-dir.x + 1e-3) + 0.3)
           + vec3(0.18, 0.35, 0.10) * exp(-s * s * 40.0) * 0.6;
    c *= 0.6 + 0.6 * clamp(l.y / L, 0.0, 1.0);
    return vec4(c * m, m);
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime;
    float pl = uPlaying;
    float bass = uBass * pl, en = uEnergy * pl, hi = uHigh * pl, beat = uBeat * pl;

    // gentle sway of the whole bouquet about its base
    vec2 base = vec2(0.0, -0.46);
    p = base + rot(0.015 * sin(t * 0.5)) * (p - base);
    float r = length(p - vec2(0.0, 0.05));
    float edge = smoothstep(0.5, 0.40, max(abs(p.x), abs(p.y)));

    // ---- halo -----------------------------------------------------------------------------
    float halo = exp(-r * 6.5) * (0.42 + 0.35 * en + 0.15 * beat) + exp(-r * 2.8) * 0.18 * (1.0 + en);
    float rays = 0.5 + 0.5 * sin(atan(p.y - 0.05, p.x + 1e-5) * 12.0 + t * 0.15);
    halo += exp(-r * 4.0) * rays * 0.10 * (1.0 + 0.8 * en);
    halo *= smoothstep(0.48, 0.20, r);
    vec4 acc = vec4(vec3(1.0, 0.78, 0.42) * halo, 0.0);

    // ---- stems + leaves -----------------------------------------------------------------
    float breathe = 1.0 + 0.035 * bass + 0.012 * sin(t * 0.9);
    vec2 cC = vec2(0.0, 0.10), cL = vec2(-0.215, -0.03), cR = vec2(0.215, 0.0);
    vec2 cB = vec2(-0.10, 0.325);
    vec2 tL = cL + vec2(0.10, -0.10), tR = cR + vec2(-0.10, -0.10), tC = cC + vec2(0.0, -0.13);
    vec2 bud0 = cB + vec2(0.05, -0.12);
    float wob = 0.008 * sin(p.y * 9.0 + 1.0);
    float dSt = min(min(sdSeg(p, tC, vec2(0.0, -0.44)), sdSeg(p, tL, vec2(-0.01, -0.44))),
                    min(sdSeg(p, tR, vec2(0.01, -0.44)), sdSeg(p, bud0, vec2(-0.02, 0.02)))) + wob * 0.0 - 0.0075;
    float mS = fill(dSt, 1.6 * px);
    vec4 stems = vec4(vec3(0.16, 0.36, 0.12) * mS, mS);

    vec4 lv = leaf(p, vec2(-0.01, -0.42), 2.25, 0.26, 0.030, px);
    lv = over(leaf(p, vec2(0.01, -0.42), 0.85, 0.27, 0.030, px), lv);
    lv = over(leaf(p, vec2(-0.005, -0.30), 1.95, 0.19, 0.024, px), lv);
    lv = over(leaf(p, vec2(0.005, -0.27), 1.15, 0.18, 0.024, px), lv);
    lv = over(leaf(p, vec2(-0.003, -0.12), 2.5, 0.14, 0.018, px), lv);

    // bud: a closed, slightly green-tipped trumpet
    vec2 bb = rot(-0.35) * (p - cB);
    float bu = clamp((bb.y + 0.12) / 0.20, 0.0, 1.0);
    float bw = 0.034 * pow(sin(PI * min(bu * 0.85 + 0.15, 1.0)), 0.9) * (0.4 + 0.6 * smoothstep(0.0, 0.5, bu));
    float dBud = max(abs(bb.x) - bw, max(-(bb.y + 0.12), bb.y - 0.08));
    float mBud = fill(dBud, 1.6 * px);
    float bs = clamp(bb.x / max(bw, 1e-3), -1.0, 1.0);
    vec3 budC = mix(vec3(0.55, 0.72, 0.32), vec3(0.95, 0.95, 0.86), smoothstep(0.0, 0.6, bu));
    budC = mix(budC, vec3(0.70, 0.82, 0.45), smoothstep(0.85, 1.0, bu));
    budC *= 0.55 + 0.45 * sqrt(max(1.0 - bs * bs, 0.0)) - 0.12 * bs;
    vec4 bud = vec4(budC * mBud, mBud);

    vec4 tubes = tube(p, cL, tL, 0.045, 0.012, px);
    tubes = over(tube(p, cR, tR, 0.045, 0.012, px), tubes);
    tubes = over(tube(p, cC, tC, 0.040, 0.012, px), tubes);

    float ga = 0.5 * en + 0.5 * beat;
    vec4 fl = bloom(p, cL, 0.135 * breathe, -0.75, 0.62, px, ga);
    fl = over(bloom(p, cR, 0.135 * breathe, 0.70, 0.62, px, ga), fl);
    fl = over(bloom(p, cC, 0.165 * breathe, -0.05, 0.86, px, ga), fl);

    vec4 scene = over(fl, over(tubes, over(bud, over(lv, stems))));

    // ---- rising pollen-light ------------------------------------------------------------
    float mot = 0.0;
    for (int i = 0; i < 2; i++){
        float fi = float(i);
        vec2 g = p * (13.0 + 6.0 * fi) + vec2(0.0, -t * (0.12 + 0.05 * fi));
        vec2 id = floor(g), f = fract(g) - 0.5;
        float hh = hash(id + fi * 13.0);
        vec2 o = (vec2(hash(id + 2.3), hash(id + 7.1)) - 0.5) * 0.6 + 0.1 * vec2(sin(t * 0.8 + hh * 20.0), 0.0);
        mot += step(0.80, hh) * smoothstep(0.10, 0.0, length(f - o)) * (0.5 + 0.5 * sin(t * 2.0 + hh * 30.0));
    }
    mot *= smoothstep(0.46, 0.15, r) * (0.25 + 0.9 * hi);

    vec3 light = acc.rgb + vec3(1.0, 0.85, 0.5) * mot;
    light = 1.0 - exp(-light * 1.3);                          // tone-map the light
    mediump vec3 col = scene.rgb + light * (1.0 - scene.a * 0.85);   // surfaces stay display-referred
    col = col / (1.0 + 0.25 * max(col - 0.85, 0.0));          // soft shoulder on hot whites
    float a = scene.a;
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
