// Upper Room — Holy Thursday: a lamplit room at night. Warm plaster walls under heavy
// ceiling beams, two arched windows (the full Passover moon in one), oil lamps in wall niches
// throwing flickering pools of light, and the long table with its linen below. Flames flicker
// with the mids and highs; the light breathes gently with the energy.

#define PI 3.14159265

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdArchW(vec2 p, float w, float h){   // arched opening: half-width w, straight part h below the spring line
    return p.y > 0.0 ? length(p) - w : max(abs(p.x) - w, -p.y - h);
}

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float en = uEnergy * pl, mid = uMid * pl, hi = uHigh * pl, beat = uBeat * pl;

    // lamp positions (wall niches) and their flicker
    vec2 L1 = vec2(-hw * 0.48, 0.02), L2 = vec2(hw * 0.48, 0.02);
    float f1 = 0.85 + 0.15 * noise(vec2(t * 7.0, 1.0)) + 0.12 * hi * noise(vec2(t * 13.0, 3.0)) + 0.06 * beat;
    float f2 = 0.85 + 0.15 * noise(vec2(t * 6.3, 5.0)) + 0.12 * hi * noise(vec2(t * 11.0, 7.0)) + 0.06 * beat;
    float breathe = 1.0 + 0.18 * en;

    // ---- plaster wall --------------------------------------------------------------------
    float pn = fbm(q * vec2(5.0, 6.0));
    vec3 plaster = vec3(0.50, 0.36, 0.25) * (0.80 + 0.30 * pn);
    plaster *= 0.94 + 0.06 * noise(q * vec2(180.0, 120.0));                       // trowel grain
    plaster *= 1.0 - 0.06 * smoothstep(0.6, 0.9, noise(vec2(q.x * 30.0, q.y * 4.0)));   // faint streaks
    // light from the lamps and from the table candles below (centre)
    float lit = 0.0;
    lit += f1 * 0.60 / (1.0 + dot(q - L1, q - L1) * 60.0);
    lit += f2 * 0.60 / (1.0 + dot(q - L2, q - L2) * 60.0);
    lit += 0.42 / (1.0 + dot((q - vec2(0.0, -0.21)) * vec2(0.55, 1.0), (q - vec2(0.0, -0.21)) * vec2(0.55, 1.0)) * 16.0);
    lit *= breathe;
    mediump vec3 col = plaster * (0.05 + 1.35 * lit) * vec3(1.0, 0.86, 0.68);

    // ---- arched windows with the night sky ------------------------------------------------
    for (int i = 0; i < 2; i++){
        float sx = i == 0 ? -1.0 : 1.0;
        vec2 wc = vec2(sx * hw * 0.74, 0.14);
        vec2 wp = q - wc;
        float dW = sdArchW(wp, 0.085, 0.16);
        float dF = sdArchW(wp, 0.105, 0.18);            // stone surround
        // sky inside
        vec3 sky = mix(vec3(0.02, 0.03, 0.08), vec3(0.06, 0.08, 0.18), smoothstep(-0.16, 0.08, wp.y));
        vec2 sg = q * 120.0;
        float star = step(0.975, hash(floor(sg))) * smoothstep(0.4, 0.0, length(fract(sg) - 0.5));
        sky += vec3(0.8, 0.85, 1.0) * star * (0.5 + 0.5 * sin(t * 2.0 + hash(floor(sg)) * 30.0));
        if (i == 1){
            vec2 mp = wp - vec2(-0.015, 0.02);
            float md = length(mp) - 0.038;
            float maria = fbm(mp * 50.0);
            vec3 moon = vec3(0.95, 0.92, 0.80) * (0.85 - 0.25 * smoothstep(0.45, 0.7, maria));
            sky += vec3(0.25, 0.28, 0.40) * exp(-max(md, 0.0) * 30.0) * 0.6;
            sky = mix(sky, moon, fill(md, 0.0015));
        }
        // mullion and cross bar (window frame)
        float bars = min(abs(wp.x) - 0.004, abs(wp.y + 0.03) - 0.004);
        sky = mix(sky, vec3(0.06, 0.04, 0.03), fill(bars, 0.0015));
        // surround: lit stone with a deep reveal
        vec3 sur = vec3(0.55, 0.42, 0.30) * (0.12 + 1.2 * lit) * (0.85 + 0.2 * noise(wp * 90.0));
        float reveal = smoothstep(0.0, 0.012, -dW + 0.012) * 0.0;
        col = mix(col, sur, fill(dF, 0.0015));
        col = mix(col, sur * 0.35, fill(dW - 0.010, 0.0015));                 // inner reveal in shadow
        col = mix(col, sky, fill(dW, 0.0015));
        // moonlight spilling on the sill
        col += vec3(0.10, 0.12, 0.20) * exp(-length((wp - vec2(0.0, -0.17)) * vec2(1.0, 3.0)) * 10.0) * 0.4;
    }

    // ---- lamp niches with oil lamps -------------------------------------------------------
    for (int i = 0; i < 2; i++){
        vec2 Lp = i == 0 ? L1 : L2;
        float fl = i == 0 ? f1 : f2;
        vec2 np = q - Lp - vec2(0.0, 0.02);
        float dN = sdArchW(np, 0.045, 0.05);
        vec3 niche = vec3(0.35, 0.22, 0.12) * (0.6 + 1.6 * fl * exp(-length(np - vec2(0.0, -0.02)) * 18.0));
        col = mix(col, niche, fill(dN, 0.0015));
        // clay lamp body
        vec2 lp = q - Lp + vec2(0.0, 0.035);
        float dl = length(lp * vec2(1.0, 2.2)) - 0.024;
        dl = min(dl, length((lp - vec2(0.022, 0.004)) * vec2(1.6, 3.0)) - 0.010);
        vec3 clay = vec3(0.45, 0.24, 0.12) * (0.5 + 0.9 * smoothstep(-0.01, 0.012, lp.y + 0.006));
        col = mix(col, clay, fill(dl, 0.0012));
        // flame on the nozzle
        vec2 fp = q - Lp - vec2(0.026, -0.022);
        fp.x += 0.004 * sin(t * 9.0 + float(i) * 2.0) * (1.0 + mid) * (fp.y * 30.0);
        float fy = clamp(fp.y / (0.030 * fl), 0.0, 1.0);
        float fdist = length(vec2(fp.x / (0.007 * (1.0 - fy * 0.85) + 0.0006), (fp.y - 0.008) / (0.020 * fl)));
        float flame = smoothstep(1.2, 0.3, fdist);
        col += mix(vec3(1.4, 0.55, 0.12), vec3(1.8, 1.5, 0.9), smoothstep(0.4, 1.0, flame)) * flame;
        col += vec3(1.0, 0.55, 0.2) * exp(-length(fp) * 30.0) * 0.35 * fl * breathe;
    }

    // ---- ceiling beams ------------------------------------------------------------------
    float ceil = 0.36;
    if (q.y > ceil){
        float bx = fract(q.x * 3.2 + 0.5);
        float beam = smoothstep(0.0, 0.04, bx) * smoothstep(1.0, 0.96, bx);
        float grain = noise(vec2(q.x * 6.0, q.y * 140.0));
        vec3 wood = vec3(0.16, 0.09, 0.05) * (0.7 + 0.5 * grain) * (0.25 + 0.9 * lit);
        col = wood * mix(0.45, 1.0, beam);
    }
    // main cross beam
    float dBeam = abs(q.y - ceil) - 0.022;
    vec3 bw = vec3(0.20, 0.11, 0.06) * (0.6 + 0.5 * noise(vec2(q.x * 3.0, q.y * 160.0))) * (0.35 + 1.0 * lit);
    bw *= 1.0 + 0.4 * smoothstep(0.0, 0.02, q.y - ceil + 0.02) * 0.5;
    col = mix(col, bw, fill(dBeam, 0.0015));
    col *= 1.0 - 0.35 * exp(-max(ceil - 0.022 - q.y, 0.0) * 40.0) * step(q.y, ceil);   // shadow under the beam

    // ---- the long table and linen below --------------------------------------------------
    float ty = -0.215;
    if (q.y < ty){
        float dep = ty - q.y;
        float pool = exp(-length(vec2(q.x * 1.1, dep * 3.0)) * 2.6) * breathe;
        vec3 linen = vec3(0.86, 0.68, 0.46) * (0.06 + 0.9 * pool);
        linen *= 0.90 + 0.10 * sin(q.x * 55.0 + 3.0 * noise(q * 6.0)) * smoothstep(0.0, 0.08, dep);   // folds
        col = linen * exp(-dep * 4.0);
    }
    // table edge highlight
    col += vec3(0.6, 0.38, 0.18) * exp(-abs(q.y - ty) * 400.0) * 0.20 * exp(-abs(q.x) * 2.0);

    // dust in the lamplight
    vec2 g = q * 26.0 + vec2(t * 0.03, t * 0.02);
    vec2 gid = floor(g), gf = fract(g) - 0.5;
    float gh = hash(gid);
    col += vec3(1.0, 0.75, 0.4) * step(0.9, gh) * smoothstep(0.06, 0.0, length(gf)) * lit * 0.5 * (0.5 + 0.5 * sin(t + gh * 30.0));

    // ---- grade ---------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.5);
    col = pow(col, vec3(0.95, 1.0, 1.1));
    col *= 1.0 - 0.5 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.2);
    col *= mix(0.5, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
