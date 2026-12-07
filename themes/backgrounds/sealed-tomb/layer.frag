// Sealed Tomb — Holy Saturday: the same garden as Easter morning, but at night. The great
// stone is rolled across the tomb and bound with a cord and red Roman seals; the full
// Passover moon silvers the rock and the cypresses, mist lies in the garden, and a guard's
// torch flickers warm against the cold. Quiet and waiting: the torch and stars stir softly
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

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float en = uEnergy * pl, hi = uHigh * pl, mid = uMid * pl, beat = uBeat * pl;

    vec2 moonP = vec2(hw * 0.55, 0.30);
    float md = length(q - moonP);

    // ---- night sky -----------------------------------------------------------------------
    mediump vec3 col = mix(vec3(0.07, 0.09, 0.17), vec3(0.015, 0.02, 0.05), smoothstep(-0.2, 0.5, q.y));
    col += vec3(0.25, 0.30, 0.45) * exp(-md * 4.0) * 0.45 * (1.0 + 0.1 * en);
    col += vec3(0.6, 0.65, 0.8) * exp(-md * 18.0) * 0.35;
    // stars
    vec2 sg = q * 110.0;
    vec2 sid = floor(sg);
    float sh = hash(sid);
    vec2 so = (vec2(hash(sid + 3.1), hash(sid + 5.3)) - 0.5) * 0.5;
    float star = step(0.975, sh) * smoothstep(0.30, 0.0, length(fract(sg) - 0.5 - so));
    star *= 0.55 + 0.45 * sin(t * (0.8 + 2.0 * hash(sid + 9.0)) + sh * 60.0) * (0.7 + 0.3 * hi);
    col += vec3(0.85, 0.88, 1.0) * star * smoothstep(-0.1, 0.3, q.y) * (1.0 - exp(-md * 6.0)) * 0.9;
    // moon
    float maria = fbm((q - moonP) * 40.0);
    vec3 moonC = vec3(1.0, 0.97, 0.88) * (0.92 - 0.22 * smoothstep(0.45, 0.7, maria));
    col = mix(col, moonC * 1.2, fill(md - 0.045, 0.0015));
    // thin moonlit clouds
    float cl = fbm(vec2(q.x * 1.4 + t * 0.005, q.y * 5.0 + 3.0));
    float cm = smoothstep(0.55, 0.8, cl) * smoothstep(0.05, 0.2, q.y) * (1.0 - smoothstep(0.42, 0.55, q.y));
    vec3 cc = mix(vec3(0.06, 0.07, 0.12), vec3(0.35, 0.38, 0.50), exp(-md * 3.0));
    col = mix(col, cc, cm * 0.7);

    // ---- distant hills (as on Easter morning) --------------------------------------------
    float yf = -0.185 + 0.030 * noise(vec2(q.x * 4.0, 1.0)) + 0.012 * noise(vec2(q.x * 13.0, 4.0))
             + 0.045 * smoothstep(0.15, 0.9, abs(q.x));
    vec3 farC = vec3(0.05, 0.06, 0.11) + vec3(0.10, 0.12, 0.20) * exp(-max(yf - q.y, 0.0) * 60.0) * 0.6;
    col = mix(col, farC, fill(q.y - yf, 0.002));
    float yn = -0.245 + 0.04 * noise(vec2(q.x * 2.4 + 5.0, 2.0)) + 0.01 * noise(vec2(q.x * 17.0, 7.0))
             + 0.07 * smoothstep(0.35, 1.0, abs(q.x));
    vec3 nearC = vec3(0.025, 0.03, 0.055) + vec3(0.18, 0.21, 0.32) * exp(-max(yn - q.y, 0.0) * 120.0) * 0.4;
    col = mix(col, nearC, fill(q.y - yn, 0.002));
    // mist in the valley
    float mist = fbm(vec2(q.x * 2.0 - t * 0.01, q.y * 9.0));
    col += vec3(0.16, 0.19, 0.28) * smoothstep(0.4, 0.8, mist) * exp(-abs(q.y + 0.25) * 14.0) * 0.5;

    // ---- cypresses ------------------------------------------------------------------------
    for (int i = 0; i < 2; i++){
        float fi = float(i);
        float tx = hw - 0.16 - 0.10 * fi;
        float base = -0.33, ht = 0.50 - 0.14 * fi;
        float u = (q.y - base) / ht;
        float uc = clamp(u, 0.0, 1.0);
        float w = 0.034 * pow(uc, 0.45) * pow(1.0 - uc, 0.75) / 0.52 * (1.0 - 0.15 * fi);
        w *= 0.88 + 0.22 * noise(vec2(q.y * 140.0, fi * 9.0)) + 0.08 * noise(vec2(q.y * 35.0, fi * 3.0));
        float dx = abs(q.x - tx) - w;
        float inT = fill(dx, 0.0015) * step(0.0, u) * step(u, 1.0);
        float fol = noise(vec2((q.x - tx) * 160.0, q.y * 90.0));
        vec3 tc = vec3(0.012, 0.016, 0.022) * (0.7 + 0.6 * fol)
                + vec3(0.30, 0.36, 0.50) * exp(min(dx, 0.0) * 260.0) * step(tx, q.x) * 0.35 * (0.6 + 0.4 * fol);
        col = mix(col, tc, inT);
    }

    // ---- the tomb (left), sealed ------------------------------------------------------------
    float lx = q.x + hw;
    float ytop = mix(0.15, -0.28, smoothstep(0.08, 0.60, lx))
               + 0.035 * (noise(vec2(lx * 7.0, 3.0)) - 0.5) + 0.012 * (noise(vec2(lx * 31.0, 5.0)) - 0.5);
    float dR = q.y - ytop;
    float rockM = fill(dR, 0.0015);
    vec2 rp = vec2(lx * 4.5, q.y * 16.0 + 0.6 * noise(vec2(lx * 3.0, q.y * 4.0)));
    float rk = fbm(rp);
    float strata = smoothstep(0.08, 0.0, abs(fract(rp.y * 0.35 + rk * 0.8) - 0.5) - 0.42);
    float crack = smoothstep(0.035, 0.0, abs(rk - 0.52));
    vec3 rockC = vec3(0.045, 0.05, 0.075) * (0.5 + 1.0 * rk);
    rockC *= 1.0 - 0.35 * strata - 0.45 * crack;
    rockC += vec3(0.30, 0.36, 0.52) * (exp(min(dR, 0.0) * 120.0) * 0.5 + exp(min(dR, 0.0) * 30.0) * 0.08) * (0.4 + 0.6 * smoothstep(0.05, 0.5, lx));

    // torch light (guard's torch, planted right of the tomb)
    vec2 torchP = vec2(-hw + 0.53, -0.20);
    float tfl = 0.80 + 0.20 * noise(vec2(t * 8.0, 1.0)) + 0.18 * mid * noise(vec2(t * 15.0, 2.0)) + 0.08 * beat;
    float tl = tfl / (1.0 + dot(q - torchP, q - torchP) * 90.0);
    rockC += vec3(0.9, 0.45, 0.15) * tl * (0.4 + 0.6 * rk) * 0.9;

    // the great stone rolled across the doorway
    vec2 sc = vec2(lx - 0.26, q.y + 0.195);
    vec2 sr = vec2(0.075, 0.082);
    vec2 se = sc / sr;
    float e = length(se);
    float dS = (e - 1.0) * min(sr.x, sr.y);
    float stoneM = fill(dS, 0.0015);
    float bev = smoothstep(0.72, 1.0, e);
    vec3 nS = normalize(vec3(se / max(e, 1e-3) * bev * 0.95, 1.0 - 0.65 * bev));
    float sn = noise(sc * 120.0) * 0.4 + noise(sc * 40.0) * 0.4 + noise(sc * 12.0) * 0.2;
    vec3 stC = vec3(0.075, 0.075, 0.09) * (0.55 + 0.8 * sn);
    stC += vec3(0.30, 0.36, 0.52) * pow(max(dot(nS, normalize(vec3(0.7, 0.6, 0.35))), 0.0), 3.0) * 0.35;   // moonlight
    vec3 toS = normalize(vec3(torchP - vec2(q.x, q.y), 0.08));
    stC += vec3(1.0, 0.5, 0.18) * max(dot(nS, toS), 0.0) * tl * 1.2;
    // carved rim groove
    stC *= 1.0 - 0.25 * smoothstep(0.025, 0.0, abs(e - 0.70));
    // the seal: a cord across the stone, fixed to the rock with red wax at both ends
    vec2 a1 = vec2(-hw + 0.17, -0.17), a2 = vec2(-hw + 0.35, -0.155);
    float sag = 0.02 * (1.0 - pow((q.x - (a1.x + a2.x) * 0.5) / ((a2.x - a1.x) * 0.5), 2.0));
    float cord = abs(q.y - (mix(a1.y, a2.y, (q.x - a1.x) / (a2.x - a1.x)) - sag)) - 0.0018;
    cord = max(cord, max(a1.x - q.x, q.x - a2.x));
    float wax = min(length((q - a1) * vec2(1.0, 1.25)) - 0.0105, length((q - a2) * vec2(1.0, 1.25)) - 0.0105) + 0.002 * (noise(q * 400.0) - 0.5);
    rockC = mix(rockC, stC, stoneM);
    vec3 cordC = vec3(0.30, 0.24, 0.17) * (0.3 + 1.4 * tl) * (0.8 + 0.4 * step(0.5, fract(q.x * 300.0))) + vec3(0.1, 0.11, 0.15) * 0.3;
    rockC = mix(rockC, cordC, fill(cord, 0.0012) * rockM);
    vec3 waxC = vec3(0.32, 0.02, 0.03) * (0.5 + 1.4 * tl) + vec3(1.0, 0.5, 0.4) * smoothstep(0.012, 0.0, length(q - a2 - vec2(0.004, 0.005))) * 0.25 * (0.5 + tl);
    rockC = mix(rockC, waxC, fill(wax, 0.0012) * rockM);
    col = mix(col, rockC, rockM);

    // ---- the torch itself -----------------------------------------------------------------
    float pole = max(abs(q.x - torchP.x) - 0.0035, max(q.y - torchP.y, -0.34 - q.y));
    col = mix(col, vec3(0.03, 0.02, 0.015) + vec3(0.5, 0.25, 0.08) * tl * 0.3, fill(pole, 0.0012));
    vec2 fp = q - torchP - vec2(0.0, 0.004);
    fp.x += 0.006 * sin(t * 6.0 + fp.y * 60.0) * smoothstep(0.0, 0.06, fp.y);
    float fh = 0.055 * tfl;
    float fy = clamp(fp.y / fh, 0.0, 1.0);
    float fw = 0.012 * pow(1.0 - fy, 0.7) + 0.001;
    float fd = length(vec2(fp.x / fw, (fp.y - fh * 0.35) / (fh * 0.65)));
    float fm = smoothstep(1.1, 0.4, fd) * step(-0.008, fp.y);
    col += mix(vec3(1.2, 0.40, 0.08), vec3(1.6, 1.2, 0.6), smoothstep(0.4, 1.0, 1.0 - fd + 0.3)) * fm;
    col += vec3(1.0, 0.45, 0.12) * exp(-length(fp) * 18.0) * 0.35 * tfl;
    // light on the ground around the torch
    col += vec3(0.6, 0.28, 0.08) * exp(-length((q - vec2(torchP.x, -0.30)) * vec2(1.0, 3.0)) * 8.0) * 0.25 * tfl * (1.0 - rockM);

    // ---- garden grass ----------------------------------------------------------------------
    float yg = -0.34 + 0.02 * noise(vec2(q.x * 5.0, 9.0));
    float bx = q.x * 110.0;
    float bid = floor(bx);
    float bh = 0.012 + 0.035 * hash(vec2(bid, 3.0)) * hash(vec2(bid, 7.0));
    float lean = (hash(vec2(bid, 11.0)) - 0.5) * 0.6 + 0.08 * sin(t * 0.5 + bid * 0.3);
    float bu = clamp((q.y - yg) / bh, 0.0, 1.0);
    float bf = abs(fract(bx) - 0.5 - lean * bu) - 0.45 * (1.0 - bu);
    float grass = max(fill(q.y - yg, 0.0015), fill(bf / 110.0, 0.0012) * step(q.y, yg + bh));
    vec3 gC = vec3(0.01, 0.012, 0.02) + vec3(0.15, 0.18, 0.28) * bu * bu * 0.25;
    col = mix(col, gC, grass);

    // ---- grade -------------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.4);
    col = pow(col, vec3(1.02, 1.0, 0.96));
    col *= 1.0 - 0.45 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.3);
    col *= mix(0.45, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
