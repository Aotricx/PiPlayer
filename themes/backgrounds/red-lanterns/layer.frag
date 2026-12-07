// red-lanterns — Lunar New Year night: swaying red lanterns at three depths, gold cloud scrolls, sparks
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash1(float x){ return fract(sin(x * 91.345) * 47453.5453); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.03 + 5.3; a *= 0.5; }
    return v + 0.03125;
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float T, BASS, BLUR;

// lantern in local space (origin = lantern centre, units = lantern radius); returns premult rgba
vec4 lantern(vec2 q, float blur, float glowK, float seed){
    vec2 e = q / vec2(1.0, 0.82);
    float r2 = dot(e, e);
    float body = 1.0 - smoothstep(1.0 - blur, 1.0 + blur, sqrt(r2));
    // ellipsoid normal + ribs
    float z = sqrt(max(1.0 - r2, 0.0));
    float u = e.x / max(sqrt(max(1.0 - e.y * e.y, 0.0)), 0.05);
    float ribs = abs(sin(asin(clamp(u, -1.0, 1.0)) * 5.0));
    float ribLine = 1.0 - smoothstep(0.0, 0.18 + blur * 3.0, ribs);
    float inner = 0.55 + 0.45 * z;                     // light from inside: brighter where paper faces us
    float pulse = 0.85 + 0.35 * BASS + 0.08 * sin(T * 1.3 + seed * 6.0);
    vec3 paper = mix(vec3(0.42, 0.01, 0.015), vec3(1.0, 0.11, 0.04), inner * inner);
    paper += vec3(1.0, 0.45, 0.15) * pow(z, 4.0) * 0.4;  // hot core
    paper *= pulse;
    paper = mix(paper, paper * 0.45, ribLine * 0.7);
    mediump vec3 col = paper * body;
    float a = body;
    // gold caps top + bottom
    vec2 cq = vec2(abs(q.x), abs(q.y) - 0.86);
    float cap = (1.0 - smoothstep(0.42 - blur, 0.42 + blur, cq.x)) * (1.0 - smoothstep(0.10 - blur, 0.10 + blur, abs(cq.y)));
    float cyl = sqrt(max(1.0 - q.x * q.x / 0.18, 0.0));
    vec3 gold = vec3(0.95, 0.62, 0.18) * (0.35 + 0.75 * cyl) * (0.75 + 0.35 * smoothstep(0.08, -0.08, cq.y)) * (0.7 + 0.3 * pulse);
    gold += vec3(1.0, 0.9, 0.6) * pow(cyl, 8.0) * 0.25 * step(-0.3, q.x - 0.05);
    col = mix(col, gold, cap); a = max(a, cap);
    // tassel: cord + fringe
    float ty = -(q.y + 0.96);
    float cord = (1.0 - smoothstep(0.035, 0.035 + blur + 0.02, abs(q.x))) * step(0.0, ty) * step(ty, 0.35);
    float knot = 1.0 - smoothstep(0.09 - blur, 0.09 + blur, length(vec2(q.x, ty - 0.3)));
    float fw = 0.10 + 0.12 * clamp((ty - 0.35) / 0.65, 0.0, 1.0);
    float fringe = (1.0 - smoothstep(fw - blur, fw + blur + 0.01, abs(q.x))) * step(0.35, ty) * (1.0 - smoothstep(0.95, 1.0 + blur, ty));
    fringe *= 0.65 + 0.35 * sin(q.x * 90.0);
    float tas = max(max(cord, knot), fringe);
    vec3 tcol = mix(vec3(0.9, 0.12, 0.05), vec3(1.0, 0.7, 0.25), step(0.5, knot + cord * 0.0)) * (0.5 + 0.3 * pulse);
    tcol = mix(tcol, vec3(0.75, 0.08, 0.04) * (0.5 + 0.4 * pulse), fringe);
    col = mix(col, tcol, tas * (1.0 - a)); a = max(a, tas);
    // top hook cord
    float hook = (1.0 - smoothstep(0.02, 0.02 + blur + 0.015, abs(q.x))) * step(0.9, q.y);
    col = mix(col, vec3(0.5, 0.3, 0.1), hook * (1.0 - a)); a = max(a, hook);
    return vec4(col, a);
}

// a row of hanging lanterns; ofs/sp in screen units; returns premult rgba + adds glow
vec4 row(vec2 uv, float topY, float sz, float sp, float blur, float bright, float seed, float calm, inout vec3 glow){
    vec4 acc = vec4(0.0);
    float cx = floor(uv.x / sp);
    for (int k = -1; k <= 1; k++) {
        float c = cx + float(k);
        float h = hash1(c * 3.7 + seed);
        if (h < 0.15) continue;
        float x0 = (c + 0.5) * sp + (hash1(c + seed * 2.0) - 0.5) * sp * 0.3;
        // keep the very centre clear on near rows
        float centre = smoothstep(0.08, 0.35, abs(x0));
        if (calm > 0.9 && abs(x0) < 0.32) continue;
        float drop = sz * (1.4 + 2.6 * hash1(c * 1.3 + seed) * mix(0.35, 1.0, centre * calm + (1.0 - calm)));
        vec2 hang = vec2(x0, topY);
        float sw = 0.05 * sin(T * (0.5 + 0.3 * h) + h * 20.0) + 0.04 * BASS * sin(T * 3.0 + h * 9.0);
        vec2 q = rot(sw) * (uv - hang);
        q.y += drop;
        vec2 lq = q / sz;
        // string from the hanging point
        float str = (1.0 - smoothstep(0.0, 0.0012 + blur * sz * 0.3, abs(q.x))) * step(0.0, q.y) * step(q.y, drop) * (0.5 - blur);
        vec4 L = lantern(lq, blur, 1.0, h);
        L.rgb *= bright;
        float sa = str * (1.0 - L.a);
        acc.rgb = acc.rgb * (1.0 - L.a) + L.rgb;
        acc.rgb += vec3(0.22, 0.10, 0.04) * sa * bright * (1.0 - acc.a);
        acc.a = max(acc.a, max(L.a, sa));
        float gd = length(lq / vec2(1.0, 0.85));
        glow += vec3(1.0, 0.25, 0.08) * exp(-gd * 1.3) * 0.12 * bright * (0.8 + 0.5 * BASS);
    }
    return acc;
}

// faint gold cloud scroll (xiangyun) outline
float cloudScroll(vec2 p){
    float d = 1e3;
    d = min(d, abs(length(p - vec2(-0.12, 0.0)) - 0.10));
    d = min(d, abs(length(p - vec2(0.05, 0.03)) - 0.13));
    d = min(d, abs(length(p - vec2(0.2, -0.01)) - 0.08));
    d = max(d, -(p.y + 0.02) * 1.0);
    // spiral curl
    vec2 c = p - vec2(0.05, 0.03);
    float ang = atan(c.y, c.x + 1e-5);
    float rr = length(c);
    float sp = abs(fract((rr - 0.012 * ang) / 0.045) - 0.5) * 0.045;
    d = min(d, max(sp, rr - 0.09));
    return d;
}

void main(){
    vec2 R = uRes;
    float mn = min(R.x, R.y);
    vec2 sv = gl_FragCoord.xy / R;
    vec2 uv = (gl_FragCoord.xy - vec2(0.5 * R.x, 0.0)) / mn;   // x centred, y from bottom
    float top = R.y / mn;
    T = uTime;
    float play = clamp(uPlaying, 0.0, 1.0);
    BASS = uBass * play;
    float hi = uHigh * play, beat = uBeat * play;

    // --- night sky, warm towards the lanterns ---
    mediump vec3 col = mix(vec3(0.02, 0.004, 0.008), vec3(0.11, 0.015, 0.02), smoothstep(0.1, 1.0, sv.y));
    float haze = fbm(uv * 1.8 + vec2(T * 0.01, 0.0));
    col += vec3(0.16, 0.03, 0.02) * haze * smoothstep(0.3, 1.0, sv.y) * 0.8;
    col += vec3(0.25, 0.08, 0.02) * exp(-length((uv - vec2(0.0, top * 0.58)) * vec2(0.8, 1.2)) * 2.5) * 0.35;

    // --- faint gold cloud scrolls in the upper corners ---
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec2 cp = vec2((fi < 2.0 ? -1.0 : 1.0) * (0.55 + 0.25 * mod(fi, 2.0)), top * (0.62 + 0.12 * mod(fi, 2.0)) + 0.01 * sin(T * 0.2 + fi));
        vec2 lp = (uv - cp - vec2(T * 0.004 * (fi < 2.0 ? 1.0 : -1.0), 0.0)) / (0.45 + 0.12 * fi);
        lp.x *= (fi < 2.0 ? 1.0 : -1.0);
        float d = cloudScroll(lp);
        col += vec3(0.75, 0.5, 0.18) * (1.0 - smoothstep(0.0, 0.007, d)) * 0.07 * smoothstep(-0.05, 0.02, lp.y + 0.02);
        col += vec3(0.6, 0.35, 0.1) * exp(-d * 60.0) * 0.04;
    }

    // --- distant blurred lantern lights low in the haze ---
    vec2 bg = uv * vec2(7.0, 9.0) + vec2(T * 0.01, 0.0);
    vec2 bc = floor(bg);
    float br = hash(bc + 2.0);
    vec2 bo = (vec2(hash(bc + 5.0), hash(bc + 9.0)) - 0.5) * 0.4;
    float bd = length((fract(bg) - 0.5 - bo) / vec2(7.0, 9.0)) * 7.0;
    float bk = step(0.6, br) * smoothstep(0.22, 0.17, bd) * smoothstep(0.18, 0.32, sv.y) * smoothstep(0.62, 0.45, sv.y);
    col += mix(vec3(0.9, 0.12, 0.04), vec3(1.0, 0.45, 0.12), hash(bc)) * bk * (0.12 + 0.08 * sin(T * 0.8 + br * 30.0)) * (1.0 + BASS);

    // --- lantern rows: far (bokeh), mid, near ---
    vec3 glow = vec3(0.0);
    vec4 far = row(uv, top * 0.98, 0.035, 0.13, 0.25, 0.55, 1.0, 0.0, glow);
    col = col * (1.0 - far.a * 0.85) + far.rgb * 0.85;
    col += glow * 0.6; glow = vec3(0.0);
    vec4 midr = row(uv + vec2(0.07, 0.0), top * 1.0, 0.06, 0.27, 0.07, 0.85, 7.0, 0.6, glow);
    col = col * (1.0 - midr.a) + midr.rgb;
    col += glow * 0.8; glow = vec3(0.0);
    vec4 near = row(uv + vec2(0.31, 0.0), top * 1.02, 0.11, 0.62, 0.03, 1.0, 13.0, 1.0, glow);
    col = col * (1.0 - near.a) + near.rgb;
    col += glow;

    // --- rising sparks ---
    vec2 g = uv * vec2(14.0, 7.0) + vec2(0.0, -T * 0.35);
    vec2 cell = floor(g);
    float rnd = hash(cell);
    vec2 sp = vec2(0.5 + 0.35 * sin(T * 0.9 + rnd * 30.0), hash(cell + 3.1));
    float sd = length((fract(g) - sp) * vec2(1.0, 0.5));
    sd = length((fract(g) - sp) * vec2(14.0, 7.0)) / 7.0;
    float spark = step(0.9, rnd) * (smoothstep(0.03, 0.0, sd) + 0.25 * exp(-sd * 40.0)) * (0.4 + 0.6 * sin(T * 4.0 + rnd * 50.0) * 0.5 + 0.5);
    spark *= (0.35 + 0.9 * hi + 0.8 * beat) * smoothstep(0.1, 0.4, sv.y);
    col += vec3(1.0, 0.7, 0.3) * spark;

    // --- grade ---
    float vig = 1.0 - 0.5 * pow(length((sv - vec2(0.5, 0.55)) * vec2(1.0, 1.1)), 2.0) * 2.0;
    col *= vig;
    col *= mix(0.3, 1.0, smoothstep(0.0, 0.22, sv.y));
    col = 1.0 - exp(-col * 1.4);
    col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.01;   // dither
    gl_FragColor = vec4(col * uDim, 1.0);
}
