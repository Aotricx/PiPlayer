// Earth Orbit — PiPlayer background (holiday / Earth Day)
// Earthrise view from lunar orbit: Milky Way + stars above a cratered lunar
// horizon; the sun crests the limb at the left. Bottom stays dark for the UI.

float hash12(vec2 p){
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p){
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 3; i++) {
        s += a * vnoise(p);
        p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 1.7);
        a *= 0.5;
    }
    return s + 0.03125;
}

vec3 starLayer(vec2 q, float scale, float px, float twinkle, float seed, float thr){
    vec2 g = q * scale;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec2 o = (hash22(id + seed) - 0.5) * 0.7;
    float h = hash12(id + seed * 1.37);
    float d = length(f - o) / scale;
    float b = smoothstep(thr, 1.0, h);
    b *= b;
    float sz = px * (0.7 + 1.1 * b);
    float core = exp(-d * d / (sz * sz)) * step(thr, h);
    float halo = exp(-d / (px * 3.0)) * b * b * 0.08;
    float tw = 0.7 + 0.3 * sin(uTime * (0.7 + 2.5 * h) + h * 60.0);
    tw *= 1.0 + twinkle * (0.5 + 0.5 * sin(uTime * 9.0 + h * 90.0));
    vec3 c = mix(vec3(0.70, 0.80, 1.0), vec3(1.0, 0.86, 0.70), hash12(id + seed + 3.3));
    return c * (core * (0.10 + 1.5 * b) + halo) * tw;
}

void main(){
    vec2 frag = gl_FragCoord.xy;
    float s = min(uRes.x, uRes.y);
    vec2 q = (frag - 0.5 * uRes) / s;
    vec2 uv = frag / uRes;
    float px = 1.0 / s;
    float pl = uPlaying;
    float bass = uBass * pl, high = uHigh * pl, beat = uBeat * pl;

    // ---- sky -------------------------------------------------------------
    vec2 drift = vec2(uTime * 0.0025, uTime * 0.0006);
    vec2 sq = q + drift;
    mediump vec3 col = vec3(0.004, 0.006, 0.014);

    // Milky Way band across the upper sky
    float ca = cos(-0.42), sa = sin(-0.42);
    vec2 m = vec2(ca * sq.x - sa * sq.y, sa * sq.x + ca * sq.y);
    float v = m.y - 0.20 - 0.05 * sin(m.x * 2.3);
    float band = exp(-v * v / 0.022);
    float cloud = fbm(m * vec2(2.2, 5.0) + 7.0);
    float dust = fbm(m * vec2(4.0, 11.0) - 3.0);
    float mw = band * (0.35 + 0.9 * cloud * cloud) * (1.0 - 0.75 * smoothstep(0.45, 0.7, dust) * exp(-v * v / 0.006));
    vec3 mwCol = mix(vec3(0.30, 0.42, 0.80), vec3(0.95, 0.86, 0.74), exp(-v * v / 0.005));
    float calm = 0.55 + 0.45 * smoothstep(0.1, 0.5, length(q - vec2(0.0, 0.075)));
    col += mwCol * mw * 0.22 * calm * (1.0 + 0.25 * uEnergy * pl);
    col += vec3(0.35, 0.25, 0.55) * 0.012 * smoothstep(0.3, 0.8, cloud);   // faint violet zodiacal haze

    // stars (denser along the band)
    float tw = high * 0.6;
    vec3 st = starLayer(sq, 30.0, px, tw, 1.0, 0.82);
    st += starLayer(sq, 70.0, px, tw, 17.0, 0.90) * 0.7;
    st += starLayer(sq, 150.0, px, tw, 41.0, 0.93) * (0.15 + 1.2 * band);
    col += st;

    // ---- lunar horizon ----------------------------------------------------
    vec2 pc = vec2(-0.30, -3.05);
    float PR = 2.78;
    float dpl = length(q - pc) - PR;             // > 0 sky, < 0 surface
    float surf = smoothstep(0.6 * px, -0.6 * px, dpl);

    // sun just cresting the limb at the left
    float sx = -0.5 * uRes.x / s + 0.13;
    vec2 sunP = vec2(sx, pc.y + sqrt(max(PR * PR - (sx - pc.x) * (sx - pc.x), 0.0)) + 0.004);
    float sd = length(q - sunP);
    float flare = 0.85 + 0.25 * bass;

    if (dpl < 2.0 * px) {
        float dl = max(-dpl, 0.0);
        // perspective ground plane: rows near the limb are far away
        float depth = 1.0 / (dl * 6.0 + 0.03);
        vec2 g = vec2(q.x * depth * 0.6, depth) * 1.0;
        g.x += uTime * 0.01 * depth * 0.0;       // static ground
        // regolith albedo
        float alb = fbm(vec2(q.x * 3.0 * min(depth, 6.0), log(depth) * 2.5) + 11.0);
        vec3 base = vec3(0.25, 0.24, 0.23) * (0.5 + 1.0 * alb);

        // craters (voronoi cells in ground space), slope-lit from the sun side
        vec2 cg = vec2(q.x * depth * 3.0, depth * 1.6);
        vec2 ci = floor(cg);
        float shade = 0.0;
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                vec2 cell = ci + vec2(float(i), float(j));
                vec2 c = cell + hash22(cell * 1.7 + 5.0);
                float rc = 0.12 + 0.30 * pow(hash12(cell + 9.1), 2.0);
                vec2 dv = (cg - c);
                float dd = length(dv) / rc;
                // height profile: bowl + raised rim; slope along dv
                float slope = (dd < 1.0) ? (1.2 * dd) : (-6.0 * (dd - 1.0) * exp(-(dd - 1.0) * (dd - 1.0) * 6.0) * 0.8);
                slope -= (dd < 1.0) ? 0.0 : 0.0;
                vec2 nrm = dv / max(length(dv), 1e-4);
                // sun comes from the left/behind: slopes facing -x lit
                float lit = dot(nrm, vec2(-0.9, 0.45));
                shade += lit * slope * smoothstep(1.6, 0.9, dd) * (-0.8);
            }
        }
        float far = smoothstep(9.0, 2.0, depth);    // fade crater detail near the limb (alias guard)
        float light = 0.9 + shade * far;

        // illumination: sun grazes from the left, falls into darkness toward the bottom
        float sunFall = exp(-max(q.x - sunP.x, 0.0) * 1.1);
        float bottomDark = smoothstep(-0.50, -0.30, q.y);
        vec3 lunar = base * max(light, 0.04) * (0.40 + 0.9 * sunFall) * (0.12 + 0.88 * bottomDark) * (0.6 + 0.4 * exp(-dl * 8.0));
        // earthshine (cool fill) and limb brightening
        lunar += vec3(0.05, 0.08, 0.14) * 0.25 * bottomDark;
        lunar += vec3(1.0, 0.86, 0.68) * exp(-dl * 140.0) * 0.35 * exp(-sd * 2.2) * flare;
        lunar *= 0.85 + 0.15 * smoothstep(-0.02, 0.0, dpl);
        col = mix(col, lunar, surf);
    }

    // thin sunlit limb line (no atmosphere: crisp, warm near the sun)
    float limb = exp(-abs(dpl) / (1.2 * px)) * exp(-sd * 1.8);
    col += vec3(1.0, 0.90, 0.75) * limb * 0.9 * flare;

    // sun + lens: core, soft bloom, anamorphic streak, a quiet ghost
    vec2 sv = q - sunP;
    float vis = smoothstep(-0.012, 0.010, length(sunP - pc) - PR);
    float core = exp(-sd * sd / 0.00012);
    float bloom = exp(-sd * 9.0) * 0.35 + exp(-sd * 2.6) * 0.10;
    float streak = exp(-abs(sv.y) / 0.0035) * exp(-abs(sv.x) * 2.2) * 0.35;
    vec2 gpos = -sunP * 0.55;
    float ghost = exp(-length(q - gpos) * 60.0) * 0.02 + exp(-length(q - gpos * 1.6) * 90.0) * 0.015;
    vec3 sunC = vec3(1.0, 0.92, 0.80) * (core * 3.0 + bloom * flare) + vec3(0.6, 0.75, 1.0) * streak * flare;
    sunC += vec3(0.4, 0.7, 1.0) * ghost * (0.6 + 1.4 * beat);
    col += sunC * vis * (1.0 - 0.6 * surf * (1.0 - exp(-sd * 6.0)));

    // ---- grade: vignette, bottom fade, tone map --------------------------
    vec2 vq = uv - 0.5;
    float vig = 1.0 - 0.55 * dot(vq * vec2(1.1, 1.3), vq * vec2(1.1, 1.3));
    col *= vig;
    col *= 0.6 + 0.4 * smoothstep(0.0, 0.18, uv.y);
    col = 1.0 - exp(-col * 1.35);
    col = pow(col, vec3(0.95, 0.97, 1.0));
    gl_FragColor = vec4(col * uDim, 1.0);
}
