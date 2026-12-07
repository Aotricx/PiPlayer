// rose-petals — velvety petals tumbling in depth through wine-dark bokeh
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return v + 0.03125;
}
float dot2(vec2 v){ return dot(v, v); }
float sdHeart(vec2 p){
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355339;
    return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}

// one petal layer; returns premult rgb + alpha
vec4 petalLayer(vec2 uv, float scale, float speed, float blur, float bright, float seed, float t, float en){
    vec2 g = uv * scale;
    // diagonal fall with a gentle sway; energy pushes petals further along (bounded, eased)
    g += vec2(-0.35, 1.0) * (t * speed + en * 0.5) ;
    g.x += 0.25 * sin(g.y * 0.6 + t * 0.4 + seed);
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float r = hash(cell + seed);
    if (r < 0.58) return vec4(0.0);
    vec2 j = hash2(cell + seed * 1.7);
    vec2 c = (j - 0.5) * 0.3;
    vec2 q = f - c;
    // spin + tumble (3D flip faked by squashing one axis)
    float ang = t * (0.4 + j.x * 0.6) * (j.y > 0.5 ? 1.0 : -1.0) + r * 6.28;
    float ca = cos(ang), sa = sin(ang);
    q = mat2(ca, -sa, sa, ca) * q;
    float tumble = cos(t * (0.7 + 0.8 * j.y) + r * 12.0);
    float flip = max(abs(tumble), 0.18);
    q.x /= flip;
    float sz = 0.22 + 0.08 * j.x;
    q /= sz;
    // petal: rounded top with soft notch, tapering to a narrow base
    float taper = 0.45 + 0.55 * smoothstep(-1.1, 0.5, q.y);
    vec2 pq = vec2(q.x / taper, q.y);
    float d = length(pq * vec2(1.0, 0.92)) - 0.85;
    d += 0.06 * smoothstep(0.25, 0.0, abs(q.x)) * smoothstep(0.3, 0.9, q.y);   // notch at the top
    d += 0.03 * sin(atan(q.y, q.x + 1e-4) * 5.0 + r * 9.0);                     // wavy rim
    float aa = (0.04 + blur) ;
    float m = 1.0 - smoothstep(-aa, aa, d);
    if (m <= 0.0) return vec4(0.0);
    // shading: cupped petal (lighter rim, deeper base), backside darker
    float cup = 1.0 - clamp(dot(q / vec2(0.9, 1.0), q / vec2(0.9, 1.0)) * 0.6, 0.0, 1.0);
    float side = tumble > 0.0 ? 1.0 : 0.62;
    float rim = smoothstep(-0.35, 0.0, d);
    float light = 0.45 + 0.55 * clamp(0.5 + 0.5 * (q.y * 0.6 - q.x * 0.3 * sign(tumble)), 0.0, 1.0);
    vec3 velvet = mix(vec3(0.20, 0.004, 0.03), vec3(0.78, 0.05, 0.12), pow(light * (0.55 + 0.45 * cup), 1.4));
    velvet = mix(velvet, vec3(1.0, 0.38, 0.42), rim * rim * 0.45 * side);             // translucent edge
    velvet *= mix(0.55, 1.0, smoothstep(-1.0, -0.2, q.y));                       // darker at the base
    // fine velvet veins
    velvet *= 0.94 + 0.06 * sin(atan(q.x, q.y + 1.3) * 34.0);
    velvet *= side * bright;
    return vec4(velvet * m, m);
}

vec3 bokeh(vec2 uv, float scale, float seed, float t, float hi){
    vec2 g = uv * scale + vec2(t * 0.015, t * 0.01) + seed;
    vec2 cell = floor(g);
    vec2 f = fract(g) - 0.5;
    float r = hash(cell + seed);
    if (r < 0.68) return vec3(0.0);
    vec2 j = hash2(cell + seed);
    vec2 q = f - (j - 0.5) * 0.5;
    float rad = 0.16 + 0.12 * j.x;
    float d;
    if (r > 0.88) d = sdHeart(q / rad * 1.6 + vec2(0.0, 0.55)) * rad / 1.6;    // heart bokeh
    else d = length(q) - rad;
    float disc = 1.0 - smoothstep(-0.05, 0.03, d);
    float ring = smoothstep(-0.06, 0.0, d) * disc;
    float tw = 0.55 + 0.45 * sin(t * (0.6 + j.y) + r * 30.0);
    tw *= 1.0 + 1.2 * hi * step(0.7, j.y);
    vec3 c = mix(vec3(1.0, 0.32, 0.45), vec3(1.0, 0.72, 0.62), j.y * j.y);
    float core = exp(-max(length(q), 0.0) / rad * 2.5);
    return c * (disc * 0.35 + ring * 0.5 + core * 0.35 * disc) * tw;
}

void main(){
    vec2 R = uRes;
    float mn = min(R.x, R.y);
    vec2 uv = (gl_FragCoord.xy - 0.5 * R) / mn;          // centred, aspect-safe
    vec2 sv = gl_FragCoord.xy / R;
    float t = uTime;
    float play = clamp(uPlaying, 0.0, 1.0);
    float en = uEnergy * play, hi = uHigh * play, bass = (0.30*uBass + 1.15*uBeat) * play;

    // --- backdrop: wine to plum velvet haze ---
    mediump vec3 col = mix(vec3(0.012, 0.001, 0.008), vec3(0.075, 0.008, 0.03), smoothstep(0.0, 1.0, sv.y));
    float haze = fbm(uv * 2.2 + vec2(t * 0.02, -t * 0.015));
    col += vec3(0.16, 0.02, 0.06) * haze * haze * 0.5;
    // candle-warm glow behind the centre
    float cg = exp(-dot(uv - vec2(0.0, 0.08), uv - vec2(0.0, 0.08)) * 3.0);
    col += vec3(0.22, 0.035, 0.05) * cg * (0.7 + 0.35 * bass);

    // --- bokeh lights (far, soft) ---
    vec3 bk = bokeh(uv, 5.0, 3.1, t, hi) * 0.5 + bokeh(uv, 3.0, 11.7, t * 0.7, hi) * 0.38;
    float centreCalm = smoothstep(0.12, 0.45, length(uv - vec2(0.0, 0.07)));
    col += bk * (0.45 + 0.55 * centreCalm);

    // gold dust motes
    vec2 dg = uv * 38.0 + vec2(t * 0.3, t * 0.5);
    vec2 dc = floor(dg);
    float dr = hash(dc + 4.2);
    float dd = length(fract(dg) - 0.5 - (hash2(dc) - 0.5) * 0.6);
    float mote = step(0.93, dr) * smoothstep(0.09, 0.0, dd) * (0.5 + 0.5 * sin(t * 2.0 + dr * 50.0));
    col += vec3(1.0, 0.75, 0.45) * mote * (0.25 + 0.6 * hi) * centreCalm;

    // --- petals in three depths ---
    vec4 far  = petalLayer(uv, 9.0, 0.10, 0.10, 0.45, 1.0, t, en);
    col = col * (1.0 - far.a * 0.8) + far.rgb * 0.8;
    vec4 mid  = petalLayer(uv + vec2(0.37, 0.11), 5.5, 0.14, 0.02, 0.85, 5.0, t, en);
    mid *= mix(0.55, 1.0, centreCalm);
    col = col * (1.0 - mid.a) + mid.rgb;
    vec4 near = petalLayer(uv + vec2(-0.21, 0.53), 2.6, 0.20, 0.22, 1.05, 9.0, t, en);
    near *= mix(0.25, 1.0, centreCalm) * 0.9;
    col = col * (1.0 - near.a) + near.rgb;

    // --- grade: vignette, darker bottom, tone-map ---
    float vig = 1.0 - 0.55 * dot(sv - 0.5, sv - 0.5) * 2.2;
    col *= vig;
    col *= mix(0.35, 1.0, smoothstep(0.0, 0.2, sv.y));
    col = 1.0 - exp(-col * 1.35);
    col = pow(col, vec3(0.95, 1.0, 1.02));
    col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.012;   // dither
    gl_FragColor = vec4(col * uDim, 1.0);
}
