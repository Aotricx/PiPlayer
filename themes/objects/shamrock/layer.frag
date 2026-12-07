// shamrock — three heart-shaped emerald leaflets with bevel lighting, veins, gold rim + motes
float dot2(vec2 v){ return dot(v, v); }
float sdHeart(vec2 p){
    p.x = sqrt(p.x * p.x + 0.0006);
    if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355339;
    return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float T, SW;            // time, sway amount
const float LS = 0.215; // leaflet scale (heart units -> object units)

// leaflet k at angle a: returns d, writes local coords
float leafD(vec2 p, float a, out vec2 q){
    q = rot(-a) * p;          // leaflet axis -> +y
    q.y += 0.012;             // tiny gap at the centre
    vec2 h = q / LS;
    h.x *= 0.92;
    return sdHeart(h) * LS;
}
float leafH(vec2 p, float a){
    vec2 q;
    float d = leafD(p, a, q);
    float w = 0.085;
    float x = clamp(-d / w, 0.0, 1.0);
    float h = w * sqrt(x * (2.0 - x));
    // midrib groove
    h -= 0.012 * exp(-q.x * q.x / 0.00006) * smoothstep(0.0, 0.03, q.y) * x;
    // lateral veins sweeping outward
    float v = sin((q.y - abs(q.x) * 0.75) * 95.0);
        return h + step(0.0, -d) * 0.0001;
}
float stemD(vec2 p){
    // gently curving stalk from centre down to the right
    float y = clamp(p.y, -0.42, 0.0);
    float cx = 0.05 * sin(y * 6.0) + 0.6 * y * y * 0.5;
    float w = 0.012 + 0.004 * (y / -0.42);
    float d = length(vec2(p.x - cx, p.y - y)) - w;
    return d;
}
vec3 angs(){
    return vec3(0.0, 2.0944, -2.0944) + SW * vec3(sin(T * 0.9), sin(T * 0.8 + 2.0), sin(T * 0.7 + 4.0));
}
float heightAt(vec2 p){
    vec3 A = angs();
    float h = max(max(leafH(p, A.x), leafH(p, A.y)), leafH(p, A.z));
    float sd = stemD(p);
    float hs = 0.012 * sqrt(clamp(1.0 - (sd + 0.016) * (sd + 0.016) / 0.000256, 0.0, 1.0)) * step(sd, 0.0);
    return max(h, hs);
}

void main(){
    vec2 P = (gl_FragCoord.xy - uCenter) / uScale;
    T = uTime;
    float play = clamp(uPlaying, 0.0, 1.0);
    float bass = uBass * play, beat = uBeat * play, hi = uHigh * play;
    SW = 0.035 + 0.03 * uMid * play;

    // whole plant: slow rotation + bass breathing
    vec2 p = rot(0.06 * sin(T * 0.35)) * (P - vec2(0.0, 0.06));
    p /= 1.0 + 0.03 * bass + 0.02 * beat;

    vec3 A = angs();
    vec2 q0, q1, q2;
    float d0 = leafD(p, A.x, q0), d1 = leafD(p, A.y, q1), d2 = leafD(p, A.z, q2);
    float dl = min(min(d0, d1), d2);
    float ds = stemD(p);
    float d = min(dl, ds);
    // local coords of the leaflet we're in
    vec2 q = q0; if (d1 < d0 && d1 <= d2) q = q1; if (d2 < d0 && d2 < d1) q = q2;

    float px = 1.5 / uScale;
    float inside = 1.0 - smoothstep(-px, px, d);

    // normals from the height field
    float e = 0.0025;
    float hx = heightAt(p + vec2(e, 0.0)) - heightAt(p - vec2(e, 0.0));
    float hy = heightAt(p + vec2(0.0, e)) - heightAt(p - vec2(0.0, e));
    vec3 n = normalize(vec3(-hx, -hy, 2.0 * e));
    float h = heightAt(p);

    vec3 L = normalize(vec3(-0.5, 0.65, 0.6));
    vec3 V = vec3(0.0, 0.0, 1.0);
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(n, normalize(L + V)), 0.0), 60.0);
    float fres = pow(1.0 - max(n.z, 0.0), 2.5);

    // emerald palette: deep at the heart of the clover, bright toward the lobes
    float r = clamp(length(q) / (LS * 1.1), 0.0, 1.0);
    vec3 deep = vec3(0.0, 0.16, 0.06);
    vec3 em = vec3(0.03, 0.58, 0.22);
    vec3 lime = vec3(0.28, 0.80, 0.30);
    vec3 base = mix(deep, em, smoothstep(0.0, 0.55, r));
    base = mix(base, lime, smoothstep(0.6, 1.0, r) * 0.45);
    // pale chevron band typical of clover leaves
    float cv = (q.y - abs(q.x) * 0.55) / LS;
    base = mix(base, vec3(0.45, 0.85, 0.5), smoothstep(0.05, 0.0, abs(cv - 0.42)) * 0.22);
    // fine pale veins (colour only)
    float vv = sin((q.y - abs(q.x) * 0.75) * 95.0);
    float vein = pow(abs(vv), 30.0) * smoothstep(0.004, 0.015, abs(q.x)) * smoothstep(0.0, 0.3, r) * (1.0 - smoothstep(0.75, 0.95, r));
    float midrib = exp(-q.x * q.x / 0.000012) * smoothstep(0.0, 0.03, q.y);
    base = mix(base, vec3(0.42, 0.82, 0.45), clamp(vein * 0.18 + midrib * 0.3, 0.0, 1.0));
    // stalk colour
    float isStem = step(ds, dl);
    base = mix(base, vec3(0.05, 0.34, 0.12), isStem);

    mediump vec3 col = base * (0.12 + 1.15 * diff * (0.6 + 0.4 * diff));
    col += vec3(0.75, 1.0, 0.7) * spec * 0.55;
    vec3 gold = vec3(1.0, 0.78, 0.35);
    col += gold * fres * (0.45 + 0.4 * beat);                  // gold rim sheen
    // backlight translucency near the leaf edge
    col += vec3(0.25, 0.75, 0.25) * smoothstep(0.03, 0.0, h) * 0.25;
    col *= 1.0 + 0.25 * beat;
    vec3 shade = 1.0 - exp(-col * 1.3);

    // --- emerald glow halo + gold motes (all inside r < 0.47) ---
    float rr = length(P);
    float edgeFade = 1.0 - smoothstep(0.38, 0.475, rr);
    float dOut = max(d, 0.0);
    float glow = (exp(-dOut * 13.0) * 0.32 + exp(-dOut * 45.0) * 0.35) * (0.12 + 0.3 * bass + 0.55 * beat) * edgeFade;
    vec3 glowCol = mix(vec3(0.12, 0.75, 0.38), vec3(0.6, 0.95, 0.5), 0.3 * hi);

    // motes drifting on a slow orbit
    float ang = atan(P.y, P.x + 1e-5) + T * 0.08;
    float N = 28.0;
    float sec = floor(ang / 6.2831853 * N);
    float rnd = hash(vec2(sec, 3.0));
    float ma = (sec + 0.5) / N * 6.2831853;
    float mr = 0.30 + 0.12 * rnd + 0.015 * sin(T * 0.7 + rnd * 20.0);
    vec2 mp = vec2(cos(ma - T * 0.08), sin(ma - T * 0.08)) * mr;
    float md = length(P - mp);
    float tw = 0.5 + 0.5 * sin(T * (1.3 + 2.0 * rnd) + rnd * 60.0);
    float sz = 0.0035 + 0.003 * rnd;
    float mote = (smoothstep(sz, 0.0, md) + 0.25 * exp(-md * 120.0)) * tw * step(0.35, rnd);
    mote *= (0.35 + 0.8 * hi + 0.6 * beat) * edgeFade;
    // tiny cross flare on the brightest motes
    vec2 mq = abs(P - mp);
    mote += step(0.8, rnd) * tw * exp(-mq.x * 600.0) * exp(-mq.y * 60.0) * 0.4 * edgeFade;
    mote += step(0.8, rnd) * tw * exp(-mq.y * 600.0) * exp(-mq.x * 60.0) * 0.4 * edgeFade;

    vec3 halo = glowCol * glow + gold * mote;
    vec3 rgb = shade * inside + halo * (1.0 - inside);
    gl_FragColor = vec4(rgb * uDim, inside);
}
