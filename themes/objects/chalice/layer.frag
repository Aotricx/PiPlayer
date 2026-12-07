// Chalice and Bread — Holy Thursday: a golden chalice of wine (a surface of revolution, its
// normal from the profile slope by finite differences, mirror-gold with a warm environment and
// candle highlights), a round loaf scored with a cross and a broken piece showing its crumb,
// between two beeswax candles. The flames dance with the mids/highs, the gold glints on the
// beat, and the halo breathes with the bass.

#define PI 3.14159265

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under){ return top + under * (1.0 - top.a); }

const float RIM = 0.175;
// chalice half-width profile r(y)
float prof(float y){
    float r = 0.0;
    // foot
    r = max(r, mix(0.125, 0.026, smoothstep(-0.355, -0.255, y)) * step(-0.362, y) * step(y, -0.24));
    r = max(r, 0.125 * step(-0.362, y) * step(y, -0.346));
    // stem with knop
    r = max(r, (0.020 + 0.030 * exp(-pow((y + 0.15) / 0.022, 2.0)) + 0.010 * exp(-pow((y + 0.235) / 0.01, 2.0)) + 0.010 * exp(-pow((y + 0.065) / 0.01, 2.0))) * step(-0.26, y) * step(y, -0.04));
    // bowl
    float u = clamp((y + 0.06) / (RIM + 0.06), 0.0, 1.0);
    r = max(r, (0.018 + 0.122 * sqrt(max(1.0 - (1.0 - u) * (1.0 - u), 0.0)) * (1.0 - 0.06 * u)) * step(-0.06, y) * step(y, RIM));
    return r;
}

vec3 goldShade(vec3 n, vec2 p, float glint, float f1, float f2){
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 R = reflect(-V, n);
    // warm room environment: dark ceiling, lamplit wall band, dark linen below
    float env = 0.14 + 0.75 * exp(-pow((R.y - 0.05) * 3.0, 2.0)) + 0.10 * smoothstep(0.2, 0.9, -R.y);
    env += 0.25 * smoothstep(0.6, 1.0, R.z);
    vec3 gold = vec3(1.0, 0.70, 0.26);
    vec3 c = gold * env;
    // candle highlights (left and right)
    vec3 L1 = normalize(vec3(-0.75, 0.25, 0.6)), L2 = normalize(vec3(0.75, 0.15, 0.6));
    c += vec3(1.0, 0.85, 0.55) * (pow(max(dot(R, L1), 0.0), 50.0) * f1 + pow(max(dot(R, L2), 0.0), 50.0) * f2) * 1.6;
    c += gold * 0.5 * pow(max(dot(R, normalize(vec3(0.0, 0.6, 0.8))), 0.0), 8.0);
    // travelling glint on the beat
    c *= 1.0 + 0.35 * glint;
    return c;
}

vec4 candle(vec2 p, vec2 base, float h, float px, float t, float fl, float seed){
    vec2 c = p - base;
    float w = 0.022;
    float drip = 0.006 * smoothstep(0.6, 1.0, noise(vec2(c.x * 160.0, seed))) * step(c.y, h) * step(h - 0.05 - 0.04 * noise(vec2(c.x * 90.0, seed + 2.0)), c.y);
    float d = max(abs(c.x) - w - drip * 0.3, max(-c.y, c.y - h - 0.003 * cos(c.x / w * 1.5)));
    float m = fill(d, 1.2 * px);
    float sx = clamp(c.x / w, -1.0, 1.0);
    vec3 wax = vec3(0.95, 0.86, 0.66) * (0.35 + 0.65 * sqrt(1.0 - sx * sx)) * (0.55 + 0.45 * smoothstep(-0.2, 0.0, c.y - h));
    wax += vec3(1.0, 0.6, 0.25) * exp(-(h - c.y) * 25.0) * 0.45;       // glow through the top of the wax
    vec4 res = vec4(wax * m, m);
    // wick
    float dw = max(abs(c.x) - 0.0016, max(h - c.y, c.y - h - 0.012));
    res = over(vec4(vec3(0.05) * fill(dw, px), fill(dw, px)), res);
    // flame
    vec2 fp = c - vec2(0.0, h + 0.006);
    float fh = 0.050 * fl;
    fp.x += 0.006 * sin(t * 7.0 + seed) * smoothstep(0.0, fh, fp.y) * (0.5 + fl);
    float fy = clamp(fp.y / fh, 0.0, 1.0);
    float fw = 0.010 * pow(max(1.0 - fy, 0.0), 0.8) * (0.6 + 0.6 * sqrt(fy + 0.05)) + 0.0005;
    float fd = length(vec2(fp.x / fw, (fp.y - fh * 0.3) / (fh * 0.7)));
    float fm = smoothstep(1.1, 0.5, fd) * step(-0.01, fp.y);
    vec3 fc = mix(vec3(1.0, 0.45, 0.10), vec3(1.0, 0.95, 0.75), smoothstep(0.5, 1.0, 1.0 - fd + 0.2));
    fc = mix(fc, vec3(0.3, 0.4, 0.9), smoothstep(0.15, 0.0, fy) * smoothstep(0.6, 0.2, abs(fp.x / fw)) * 0.5);
    res.rgb = res.rgb * (1.0 - fm) + fc * fm * 1.2;
    res.a = max(res.a, fm * 0.9);
    return res;
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, mid = uMid * pl, hi = uHigh * pl, beat = uBeat * pl, en = uEnergy * pl;

    float f1 = 0.85 + 0.15 * noise(vec2(t * 6.0, 1.0)) + 0.35 * mid + 0.15 * hi * noise(vec2(t * 14.0, 2.0));
    float f2 = 0.85 + 0.15 * noise(vec2(t * 5.3, 4.0)) + 0.35 * mid + 0.15 * hi * noise(vec2(t * 12.0, 6.0));

    // ---- warm light behind + candle glows ----------------------------------------------------
    vec3 light = vec3(0.0);
    float r = length(p - vec2(0.0, 0.02));
    light += vec3(1.0, 0.72, 0.38) * exp(-r * 5.0) * (0.22 + 0.25 * bass + 0.08 * beat);
    vec2 c1 = vec2(-0.30, -0.36 + 0.33 + 0.03), c2 = vec2(0.30, -0.36 + 0.27 + 0.03);
    light += vec3(1.0, 0.6, 0.25) * (exp(-length(p - c1) * 14.0) * f1 + exp(-length(p - c2) * 14.0) * f2) * 0.55;
    light += vec3(1.0, 0.6, 0.25) * (exp(-length(p - c1) * 4.5) * f1 + exp(-length(p - c2) * 4.5) * f2) * 0.10;
    light *= smoothstep(0.5, 0.3, max(abs(p.x), abs(p.y)));

    vec4 acc = vec4(0.0);
    // contact shadow on the linen
    float sh = exp(-pow(length((p - vec2(0.0, -0.365)) * vec2(1.0, 6.0)) / 0.34, 2.0));
    acc = vec4(vec3(0.0), sh * 0.45);

    // ---- candles (behind) --------------------------------------------------------------------
    acc = over(candle(p, vec2(-0.30, -0.36), 0.33, px, t, f1, 1.0), acc);
    acc = over(candle(p, vec2(0.30, -0.36), 0.27, px, t, f2, 7.0), acc);

    // ---- chalice -----------------------------------------------------------------------------
    float rr = prof(p.y);
    float dC = rr > 0.0 ? abs(p.x) - rr : 1.0;
    // foot seen from slightly above (ellipse at the base), rim ellipse at the top
    float dFoot = length((p - vec2(0.0, -0.352)) / vec2(0.125, 0.016)) - 1.0;
    dC = min(dC, dFoot * 0.016);
    vec2 rimE = (p - vec2(0.0, RIM)) / vec2(0.138, 0.026);
    float dRimTop = (length(rimE) - 1.0) * 0.026;
    dC = min(dC, dRimTop);
    float mC = fill(dC, 1.2 * px);
    if (mC > 0.0){
        float e = 0.003;
        float rp = (prof(p.y + e) - prof(p.y - e)) / (2.0 * e);
        float nx = clamp(p.x / max(rr, 1e-3), -1.0, 1.0);
        vec3 n = normalize(vec3(nx, -rp * sqrt(1.0 - nx * nx) * 0.0 - rp, sqrt(max(1.0 - nx * nx, 0.0)) + 0.05));
        if (dFoot < 0.0 && abs(p.x) > rr) n = normalize(vec3(p.x * 4.0, 0.6, 0.6));
        vec3 g = goldShade(n, p, 0.4 * beat + 0.15 * hi, f1, f2);
        // engraved band and a small cross on the bowl
        float band = smoothstep(0.004, 0.0, abs(p.y - 0.035) - 0.007) * step(abs(p.x), rr);
        g *= 1.0 - 0.25 * band * (0.6 + 0.4 * step(0.5, fract(p.x * 60.0)));
        vec2 cp = p - vec2(0.0, 0.105);
        float cr = min(max(abs(cp.x) - 0.006, abs(cp.y) - 0.030), max(abs(cp.x) - 0.020, abs(cp.y - 0.010) - 0.006));
        g = mix(g, g * 0.45 + vec3(0.25, 0.15, 0.05), fill(cr, px) * 0.8);
        g += vec3(1.0, 0.85, 0.5) * fill(abs(cr) - 0.0012, px) * 0.25 * step(0.0, cp.y + 0.03);
        // garnets on the knop
        float gem = 1.0;
        for (int i = 0; i < 3; i++){
            float gx = (float(i) - 1.0) * 0.028;
            gem = min(gem, length((p - vec2(gx, -0.15)) * vec2(1.0, 1.2)) - 0.0075 * (1.0 - abs(gx) * 12.0));
        }
        g = mix(g, vec3(0.55, 0.03, 0.06) + vec3(1.0, 0.6, 0.6) * smoothstep(0.004, 0.0, length(p - vec2(-0.002, -0.147))), fill(gem, px));
        // wine in the cup (inside of the rim ellipse, slightly inset)
        float dWine = (length((p - vec2(0.0, RIM - 0.002)) / vec2(0.126, 0.021)) - 1.0) * 0.021;
        float mW = fill(dWine, px);
        vec3 wine = mix(vec3(0.16, 0.01, 0.03), vec3(0.45, 0.04, 0.08), smoothstep(-0.02, 0.02, p.y - RIM));
        wine += vec3(1.0, 0.6, 0.5) * exp(-length((p - vec2(-0.05, RIM + 0.004)) * vec2(1.0, 3.0)) * 60.0) * f1 * 0.8;
        g = mix(g, wine, mW);
        // the gold lip around the wine
        g += vec3(1.0, 0.8, 0.45) * exp(-abs(dRimTop) * 900.0) * 0.4 * step(RIM - 0.03, p.y);
        g = 1.0 - exp(-g * 1.5);
        acc = over(vec4(g * mC, mC), acc);
    }

    // ---- bread: a round loaf scored with a cross, and a broken piece ---------------------------
    {
        vec2 bp = p - vec2(0.175, -0.31);
        vec2 be = bp / vec2(0.105, 0.060);
        float e = length(be);
        float dB = (e - 1.0) * 0.06;
        dB = max(dB, -(bp.y + 0.045));                 // flat underside
        float mB = fill(dB, 1.2 * px);
        if (mB > 0.0){
            vec3 n = normalize(vec3(be.x * 0.9, be.y * 1.2 + 0.3, sqrt(max(1.0 - e * e, 0.0)) + 0.2));
            float dif = max(dot(n, normalize(vec3(-0.5, 0.5, 0.7))), 0.0);
            vec3 crust = mix(vec3(0.42, 0.20, 0.07), vec3(0.85, 0.55, 0.26), smoothstep(-0.6, 0.6, be.y));
            crust *= 0.9 + 0.12 * noise(bp * 90.0) + 0.08 * noise(bp * 25.0);
            // flour dusting and a scored cross on top
            crust = mix(crust, vec3(0.92, 0.85, 0.72), smoothstep(0.55, 0.9, noise(bp * 60.0)) * smoothstep(0.0, 0.6, be.y) * 0.35);
            vec2 sc = bp - vec2(0.0, 0.018);
            float score = min(abs(sc.x * 1.0 + sc.y * 0.15) - 0.003, abs(sc.y - sc.x * 0.05) * 1.7 - 0.003);
            score = max(score, length(sc / vec2(0.07, 0.035)) - 1.0);
            crust = mix(crust, vec3(0.30, 0.15, 0.06), fill(score + 0.0015, px) * 0.6);
            crust = mix(crust, vec3(0.92, 0.76, 0.52), fill(score + 0.004, px) * 0.8);
            vec3 bc = crust * (0.35 + 0.85 * dif) + vec3(1.0, 0.7, 0.4) * pow(dif, 8.0) * 0.12;
            acc = over(vec4(bc * mB, mB), acc);
        }
        // broken piece on the left, crumb facing us
        vec2 kp = p - vec2(-0.165, -0.335);
        vec2 ke = kp / vec2(0.070, 0.040);
        float ek = length(ke);
        float tear = kp.x - 0.025 - 0.010 * (noise(vec2(kp.y * 80.0, 3.0)) - 0.5) - 0.012 * sin(kp.y * 50.0);
        float dK = max((ek - 1.0) * 0.04, tear);
        dK = max(dK, -(kp.y + 0.028));
        float mK = fill(dK, 1.2 * px);
        if (mK > 0.0){
            vec3 n = normalize(vec3(ke.x, ke.y + 0.3, sqrt(max(1.0 - ek * ek, 0.0)) + 0.2));
            float dif = max(dot(n, normalize(vec3(-0.5, 0.5, 0.7))), 0.0);
            vec3 crust = mix(vec3(0.40, 0.19, 0.07), vec3(0.82, 0.52, 0.25), smoothstep(-0.6, 0.6, ke.y)) * (0.35 + 0.85 * dif);
            float crumbZone = smoothstep(-0.018, -0.006, tear);
            float pores = smoothstep(0.55, 0.75, noise(kp * 420.0)) * 0.35 + smoothstep(0.6, 0.8, noise(kp * 160.0)) * 0.25;
            vec3 crumb = vec3(0.93, 0.83, 0.64) * (1.0 - pores) * (0.65 + 0.35 * smoothstep(-0.03, 0.03, kp.y));
            vec3 kc = mix(crust, crumb, crumbZone);
            acc = over(vec4(kc * mK, mK), acc);
        }
    }

    light = 1.0 - exp(-light * 1.2);
    mediump vec3 col = acc.rgb + light * (1.0 - acc.a);
    float a = acc.a;
    float edge = smoothstep(0.5, 0.44, max(abs(p.x), abs(p.y)));
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
