// paper-lantern — ribbed red lantern lit from within, gold caps + medallion, swaying tassel, sparks
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

const vec2 RAD = vec2(0.255, 0.205);   // lantern body radii
const float NR = 7.0;                  // rib frequency

// body height field: ellipsoid with soft rib ridges
float bodyH(vec2 q){
    vec2 e = q / RAD;
    float r2 = dot(e, e);
    if (r2 >= 1.0) return 0.0;
    float z = sqrt(1.0 - r2);
    float u = clamp(e.x / max(sqrt(max(1.0 - e.y * e.y, 0.0)), 0.04), -1.0, 1.0);
    float ph = asin(u) * NR;
    float rib = pow(abs(cos(ph)), 6.0);              // ridges at the ribs
    return z * (1.0 + 0.035 * rib) * RAD.y;
}

void main(){
    vec2 P = (gl_FragCoord.xy - uCenter) / uScale;
    float t = uTime;
    float play = clamp(uPlaying, 0.0, 1.0);
    float bass = uBass * play, beat = uBeat * play, hi = uHigh * play, en = uEnergy * play;
    float px = 1.5 / uScale;

    // swing about a pivot above the lantern
    vec2 pivot = vec2(0.0, 0.47);
    float sw = 0.045 * sin(t * 0.85) + 0.012 * sin(t * 2.1) + 0.02 * beat * sin(t * 5.0);
    vec2 p = rot(sw) * (P - pivot) + pivot;
    p -= vec2(0.0, 0.03);

    mediump vec3 col = vec3(0.0);
    float a = 0.0;

    // ---- body ----
    vec2 e = p / RAD;
    float r = length(e);
    float body = 1.0 - smoothstep(1.0 - px / RAD.y, 1.0 + px / RAD.y, r);
    float glowPulse = 0.85 + 0.35 * bass + 0.12 * sin(t * 1.1) * (1.0 - play) + 0.25 * beat;
    if (body > 0.0) {
        float eps = 0.0025;
        float hx = bodyH(p + vec2(eps, 0.0)) - bodyH(p - vec2(eps, 0.0));
        float hy = bodyH(p + vec2(0.0, eps)) - bodyH(p - vec2(0.0, eps));
        vec3 n = normalize(vec3(-hx, -hy, 2.0 * eps));
        float z = sqrt(max(1.0 - r * r, 0.0));
        // ribs: darker frame lines where the bamboo ribs sit
        float u = clamp(e.x / max(sqrt(max(1.0 - e.y * e.y, 0.0)), 0.04), -1.0, 1.0);
        float ph = asin(u) * NR;
        float ribLine = 1.0 - smoothstep(0.0, 0.10 + 0.25 * (1.0 - z), abs(sin(ph * 0.5)));
        // light from within: transmission strongest facing us, hot spot slightly below centre
        float core = exp(-dot(e - vec2(0.0, -0.1), e - vec2(0.0, -0.1)) * 1.4);
        vec3 deep = vec3(0.36, 0.0, 0.01);
        vec3 red = vec3(0.80, 0.04, 0.03);
        vec3 hot = vec3(1.0, 0.36, 0.10);
        vec3 c = mix(deep, red, smoothstep(0.0, 0.8, z));
        c = mix(c, hot, core * 0.45 * glowPulse);
        c *= 0.5 + 0.55 * glowPulse;
        // silk sheen from a soft key light (finite-difference normal shows the rib ridges)
        vec3 L = normalize(vec3(-0.5, 0.6, 0.65));
        float sheen = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 18.0);
        c += vec3(1.0, 0.55, 0.45) * sheen * 0.25;
        c *= 0.8 + 0.3 * max(dot(n, L), 0.0);
        c = mix(c, c * 0.35, ribLine * 0.75);
        // gold medallion on the front (quatrefoil inside a ring), subtle
        vec2 m = p - vec2(0.0, -0.005);
        float mr = length(m);
        float ring = abs(mr - 0.085) - 0.004;
        float ma = atan(m.y, m.x + 1e-5);
        float petal = mr - 0.062 * (0.55 + 0.45 * abs(cos(ma * 2.0)));
        float inner = abs(petal) - 0.0035;
        float dot0 = mr - 0.012;
        float md = min(min(ring, inner), dot0);
        float gm = 1.0 - smoothstep(-px, px, md);
        vec3 goldM = vec3(1.0, 0.72, 0.28) * (0.75 + 0.4 * glowPulse);
        c = mix(c, goldM, gm * 0.85);
        // thin gold bands near top and bottom
        float band = 1.0 - smoothstep(0.004 - px, 0.004 + px, abs(abs(p.y) - 0.15));
        c = mix(c, goldM * 0.85, band * 0.7 * smoothstep(0.98, 0.9, r));
        col = c;
        a = body;
    }

    // ---- gold caps ----
    for (int i = 0; i < 2; i++) {
        float sgn = i == 0 ? 1.0 : -1.0;
        vec2 cq = vec2(p.x, (p.y - sgn * 0.19) * sgn);   // local, +y outward
        float w = 0.115 - 0.02 * clamp(cq.y / 0.04, 0.0, 1.0);
        vec2 bq = vec2(abs(cq.x) - w, abs(cq.y - 0.012) - 0.022);
        float cd = length(max(bq, 0.0)) + min(max(bq.x, bq.y), 0.0) - 0.004;
        float cm = 1.0 - smoothstep(-px, px, cd);
        // cylinder shading
        float cyl = sqrt(max(1.0 - (cq.x / w) * (cq.x / w), 0.0));
        float ridge = 0.85 + 0.15 * sin(cq.y * 260.0);
        vec3 g = vec3(0.85, 0.55, 0.16) * (0.3 + 0.8 * cyl) * ridge;
        g += vec3(1.0, 0.92, 0.65) * pow(max(cyl * (0.6 - 0.4 * cq.x / w), 0.0), 10.0) * 0.6;
        g += vec3(1.0, 0.35, 0.1) * 0.25 * glowPulse * smoothstep(0.03, 0.0, cq.y);   // lit by the body
        col = mix(col, g, cm);
        a = max(a, cm);
    }

    // ---- hanging cord (fades out toward the top edge) ----
    float cordD = abs(p.x) - 0.004;
    float cord = (1.0 - smoothstep(-px, px, cordD)) * step(0.23, p.y) * (1.0 - smoothstep(0.36, 0.45, p.y));
    col = mix(col, vec3(0.75, 0.42, 0.12), cord * (1.0 - a));
    a = max(a, cord);

    // ---- tassel: lags the swing ----
    vec2 tp = p - vec2(0.0, -0.22);
    tp = rot(-sw * 0.8 + 0.03 * sin(t * 1.7)) * tp;
    float ty = -tp.y;
    float tcord = (1.0 - smoothstep(-px, px, abs(tp.x) - 0.005)) * step(0.0, ty) * step(ty, 0.06);
    float knot = 1.0 - smoothstep(-px, px, length(vec2(tp.x, (ty - 0.055) * 0.9)) - 0.022);
    float fw = 0.022 + 0.035 * clamp((ty - 0.075) / 0.14, 0.0, 1.0);
    float fx = tp.x + 0.006 * sin(ty * 30.0 + t * 2.0) * smoothstep(0.08, 0.2, ty);
    float fringe = (1.0 - smoothstep(-px, px, abs(fx) - fw)) * step(0.075, ty) * (1.0 - smoothstep(0.205, 0.215, ty + 0.008 * sin(fx * 300.0)));
    float threads = 0.65 + 0.35 * sin(fx * 420.0);
    vec3 fc = mix(vec3(0.85, 0.06, 0.04), vec3(0.4, 0.0, 0.01), smoothstep(0.08, 0.21, ty)) * threads * (0.7 + 0.3 * glowPulse);
    fc += vec3(1.0, 0.3, 0.1) * 0.25 * smoothstep(0.12, 0.075, ty);
    vec3 kc = vec3(1.0, 0.7, 0.25) * (0.6 + 0.5 * smoothstep(0.02, -0.01, length(vec2(tp.x + 0.007, ty - 0.062))));
    float tas = max(max(tcord, knot), fringe);
    vec3 tcol = fc;
    tcol = mix(tcol, vec3(0.8, 0.5, 0.15), tcord);
    tcol = mix(tcol, kc, knot);
    col = mix(col, tcol, tas * (1.0 - a));
    a = max(a, tas);

    // ---- warm glow halo (fades fully inside the square) ----
    float rr = length(P);
    float edgeFade = 1.0 - smoothstep(0.36, 0.47, max(rr, length(P * vec2(1.1, 1.0))));
    float gd = max(length(p / (RAD * 1.08)) - 1.0, 0.0);
    float glow = (exp(-gd * 3.2) * 0.28 + exp(-gd * 9.0) * 0.12) * (0.55 + 0.45 * bass + 0.4 * beat) * edgeFade;
    vec3 glowCol = vec3(1.0, 0.28, 0.08);

    // ---- sparks rising on beats / highs ----
    vec2 g = P * vec2(18.0, 10.0) + vec2(0.0, -t * 0.6);
    vec2 cell = floor(g);
    float rnd = hash(cell);
    vec2 sp = vec2(0.5 + 0.3 * sin(t * 1.3 + rnd * 20.0), hash(cell + 1.7));
    float sd = length((fract(g) - sp) / vec2(18.0, 10.0));
    float spark = step(0.86, rnd) * (smoothstep(0.004, 0.0, sd) + 0.3 * exp(-sd * 250.0));
    spark *= (0.15 + 0.7 * hi + 1.2 * beat) * (0.5 + 0.5 * sin(t * 5.0 + rnd * 40.0));
    spark *= smoothstep(0.2, 0.3, rr) * edgeFade;

    vec3 halo = glowCol * glow + vec3(1.0, 0.7, 0.3) * spark;
    col = 1.0 - exp(-col * 1.35);
    vec3 rgb = col * a + halo * (1.0 - a);
    gl_FragColor = vec4(rgb * uDim, a);
}
