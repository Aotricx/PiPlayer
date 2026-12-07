// Easter Sunrise — the garden tomb at dawn, the stone rolled away, light pouring from the
// empty tomb while a glorious sun rises behind the hills. Rays answer the spectrum, the sun
// swells with the bass, golden motes drift upward.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl;

    vec2  sunP = vec2(0.0, -0.155);
    vec2  sd   = q - sunP;
    float sdl  = length(sd);

    // ---- sky ----------------------------------------------------------------------------
    float h = q.y - sunP.y;
    vec3 zen = vec3(0.06, 0.08, 0.22);
    vec3 mid = vec3(0.50, 0.28, 0.46);
    vec3 low = vec3(1.30, 0.66, 0.30);
    mediump vec3 col = mix(low, mid, smoothstep(0.0, 0.32, h));
    col = mix(col, zen, smoothstep(0.20, 0.68, h));
    // warm horizon band widening toward the sun
    col += vec3(0.9, 0.45, 0.18) * exp(-abs(h) * 9.0) * (0.35 + 0.65 * exp(-abs(sd.x) * 2.5));

    // sun + bloom
    float swell = 1.0 + 0.30 * bass + 0.12 * beat + 0.05 * sin(t * 0.4);
    col += vec3(1.5, 0.95, 0.45) * exp(-sdl * 5.0) * 0.9 * swell;
    col += vec3(2.2, 1.7, 1.1) * exp(-sdl * 22.0) * swell;
    col += vec3(4.0, 3.6, 3.0) * smoothstep(0.052, 0.046, sdl);

    // rays (spectrum-shaped): vertical ray = lows, side rays = highs
    float ang = atan(sd.y, sd.x + 1e-4);
    float sx  = abs(cos(ang));
    float rn  = noise(vec2(ang * 11.0 + 3.0, t * 0.12)) * 0.6 + noise(vec2(ang * 23.0 - 5.0, -t * 0.09)) * 0.4;
    float rays = smoothstep(0.42, 0.85, rn);
    float sp  = spec(sx * 0.9);
    float rayAmt = (0.30 + 0.25 * en + 0.9 * sp * pl) * exp(-sdl * 2.2) * smoothstep(0.03, 0.1, sdl);
    col += vec3(1.2, 0.85, 0.45) * rays * rayAmt * step(0.0, sd.y + 0.02);

    // ---- clouds: thin dawn bands lit from beneath ---------------------------------------
    vec2 cp = vec2(q.x * 1.25 + t * 0.006, q.y * 5.5);
    float c0 = fbm(cp) + 0.08;
    float c1 = fbm(cp + vec2(0.0, -0.22));
    float band = smoothstep(0.02, 0.14, q.y) * (1.0 - smoothstep(0.42, 0.56, q.y));
    band *= 0.55 + 0.45 * smoothstep(0.05, 0.45, abs(q.x));          // thinner over the centre
    float dens = smoothstep(0.50, 0.78, c0) * band;
    float lit  = clamp((c0 - c1) * 4.0 + 0.5, 0.0, 1.0);           // underside catches the sun
    float sunNear = exp(-length(q - sunP) * 1.6);
    vec3 cShadow = vec3(0.26, 0.15, 0.30);
    vec3 cLit    = vec3(1.55, 0.78, 0.48) * (0.55 + 0.9 * sunNear);
    vec3 cloudC  = mix(cShadow, cLit, lit * (0.45 + 0.55 * sunNear));
    col = mix(col, cloudC, dens * 0.85);

    // ---- distant hills ------------------------------------------------------------------
    float yf = -0.185 + 0.030 * noise(vec2(q.x * 4.0, 1.0)) + 0.012 * noise(vec2(q.x * 13.0, 4.0))
             + 0.045 * smoothstep(0.15, 0.9, abs(q.x));
    float haze = exp(-abs(q.x) * 1.5);
    vec3 farC = mix(vec3(0.36, 0.20, 0.30), vec3(0.95, 0.52, 0.36), 0.55 * haze);
    farC += vec3(1.2, 0.6, 0.25) * exp(-max(yf - q.y, 0.0) * 55.0) * haze * 0.6;   // sunlit crest
    col = mix(col, farC, fill(q.y - yf, 0.002));

    // ---- near hills ---------------------------------------------------------------------
    float yn = -0.245 + 0.04 * noise(vec2(q.x * 2.4 + 5.0, 2.0)) + 0.01 * noise(vec2(q.x * 17.0, 7.0))
             + 0.07 * smoothstep(0.35, 1.0, abs(q.x));
    vec3 nearC = vec3(0.13, 0.07, 0.11) + vec3(0.30, 0.14, 0.08) * haze;
    nearC += vec3(1.3, 0.65, 0.25) * exp(-max(yn - q.y, 0.0) * 90.0) * (0.25 + 0.75 * haze);
    col = mix(col, nearC, fill(q.y - yn, 0.002));

    // ---- cypresses on the right ---------------------------------------------------------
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
        vec3 tc = vec3(0.035, 0.035, 0.04) * (0.7 + 0.6 * fol)
                + vec3(1.0, 0.5, 0.2) * exp(min(dx, 0.0) * 260.0) * step(q.x, tx) * 0.55 * (0.6 + 0.4 * fol);
        col = mix(col, tc, inT);
    }

    // ---- the garden tomb (left) ---------------------------------------------------------
    float lx = q.x + hw;
    float ytop = mix(0.15, -0.28, smoothstep(0.08, 0.60, lx))
               + 0.035 * (noise(vec2(lx * 7.0, 3.0)) - 0.5) + 0.012 * (noise(vec2(lx * 31.0, 5.0)) - 0.5);
    float dR = q.y - ytop;                       // < 0 inside the rock
    float rockM = fill(dR, 0.0015);
    vec2 rp = vec2(lx * 4.5, q.y * 16.0 + 0.6 * noise(vec2(lx * 3.0, q.y * 4.0)));
    float rk = fbm(rp);
    float strata = smoothstep(0.08, 0.0, abs(fract(rp.y * 0.35 + rk * 0.8) - 0.5) - 0.42);
    float crack = smoothstep(0.035, 0.0, abs(rk - 0.52));
    vec3 rockC = vec3(0.085, 0.055, 0.065) * (0.45 + 1.0 * rk);
    rockC *= 1.0 - 0.35 * strata - 0.45 * crack;
    rockC += vec3(0.36, 0.17, 0.07) * smoothstep(0.15, 0.6, lx) * rk * rk;          // faces toward the dawn
    float rim = exp(min(dR, 0.0) * 120.0) + 0.10 * exp(min(dR, 0.0) * 30.0);
    rockC += vec3(1.5, 0.72, 0.28) * rim * (0.25 + 0.75 * smoothstep(0.05, 0.5, lx)) * (0.7 + 0.3 * rk);

    // doorway (arched), filled with resurrection light
    vec2 dp = vec2(lx - 0.25, q.y + 0.205);
    float dDoor = (dp.y > 0.0) ? length(dp) - 0.042 : max(abs(dp.x) - 0.042, -dp.y - 0.075);
    float doorM = fill(dDoor, 0.0015);
    float inner = clamp(1.0 - length(dp * vec2(1.0, 0.7)) / 0.06, 0.0, 1.0);
    vec3 doorC = vec3(1.9, 1.45, 0.85) * (0.6 + 0.6 * inner) * (1.0 + 0.25 * en);
    // carved frame around the opening
    float frame = smoothstep(0.012, 0.004, dDoor) * (1.0 - doorM);
    rockC = mix(rockC, rockC * 0.55 + vec3(0.25, 0.14, 0.07), frame * 0.8);
    rockC += vec3(1.3, 0.9, 0.45) * exp(-max(dDoor, 0.0) * 40.0) * 0.30 * (1.0 + 0.3 * en);
    rockC = mix(rockC, doorC, doorM);

    // the great stone, rolled away
    vec2 sc = vec2(lx - 0.39, q.y + 0.212);
    vec2 sr = vec2(0.056, 0.064);
    vec2 se = sc / sr;
    float e = length(se);
    float dS = (e - 1.0) * min(sr.x, sr.y);
    float stoneM = fill(dS, 0.0015);
    vec3 nS = normalize(vec3(se * 1.2, sqrt(max(1.0 - e * e, 0.0))));
    float sn = noise(sc * 120.0) * 0.4 + noise(sc * 40.0) * 0.4 + noise(sc * 12.0) * 0.2;
    vec3 stC = vec3(0.11, 0.08, 0.075) * (0.5 + 0.9 * sn);
    stC *= 0.75 + 0.25 * nS.z;
    stC += vec3(1.5, 0.78, 0.3) * pow(max(dot(nS, normalize(vec3(0.95, 0.35, 0.2))), 0.0), 5.0) * 0.9;  // dawn rim
    stC += vec3(1.2, 0.85, 0.45) * pow(max(dot(nS, normalize(vec3(-1.0, 0.1, 0.35))), 0.0), 3.0) * 0.45; // tomb light
    rockC = mix(rockC, stC, stoneM);
    col = mix(col, stC, stoneM * (1.0 - rockM));
    col = mix(col, rockC, rockM);

    // ground glow spilling from the tomb
    col += vec3(1.0, 0.7, 0.35) * exp(-length(vec2(lx - 0.25, (q.y + 0.27) * 3.0)) * 9.0) * 0.35 * (1.0 - doorM);

    // ---- foreground garden grass --------------------------------------------------------
    float yg = -0.34 + 0.02 * noise(vec2(q.x * 5.0, 9.0));
    float bx = q.x * 110.0;
    float bid = floor(bx);
    float bh = 0.012 + 0.035 * hash(vec2(bid, 3.0)) * hash(vec2(bid, 7.0));
    float lean = (hash(vec2(bid, 11.0)) - 0.5) * 0.6 + 0.15 * sin(t * 0.6 + bid * 0.3);
    float bu = clamp((q.y - yg) / bh, 0.0, 1.0);
    float bf = abs(fract(bx) - 0.5 - lean * bu) - 0.45 * (1.0 - bu);
    float grass = max(fill(q.y - yg, 0.0015), fill(bf / 110.0, 0.0012) * step(q.y, yg + bh));
    vec3 gC = vec3(0.022, 0.02, 0.03) + vec3(0.7, 0.36, 0.14) * bu * bu * 0.25 * haze;
    col = mix(col, gC, grass);

    // ---- drifting golden motes ----------------------------------------------------------
    float mot = 0.0;
    for (int i = 0; i < 2; i++){
        float fi = float(i);
        vec2 g = q * (11.0 + 7.0 * fi) + vec2(t * 0.03, -t * (0.06 + 0.03 * fi));
        vec2 id = floor(g), f = fract(g) - 0.5;
        float hh = hash(id + fi * 17.0);
        vec2 o = vec2(hash(id + 3.1), hash(id + 5.7)) - 0.5;
        o = o * 0.6 + 0.12 * vec2(sin(t * 0.7 + hh * 30.0), cos(t * 0.5 + hh * 20.0));
        float dd = length(f - o);
        mot += (1.0 - rockM) * step(0.78, hh) * smoothstep(0.09, 0.0, dd) * (0.55 + 0.45 * sin(t * 1.7 + hh * 40.0));
    }
    col += vec3(1.3, 0.95, 0.5) * mot * (0.25 + 0.5 * uHigh * pl) * smoothstep(-0.3, 0.0, q.y) * (0.5 + sunNear);

    // ---- grade ------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.05);
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.35);
    col = pow(col, vec3(0.95, 1.0, 1.08));
    float vig = 1.0 - 0.45 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.4);
    col *= vig;
    col *= mix(0.45, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
