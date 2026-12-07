// Jerusalem Gate — Palm Sunday: the great arched gate in the golden limestone walls, warm
// light pouring through it onto a road strewn with palm branches and cloaks; date palms sway
// beside the walls. Masonry is procedural ashlar with bevelled blocks lit from the west sun.
// The light in the gate swells with the music; palms sway with the bass.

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
float sdSeg(vec2 p, vec2 a, vec2 b){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

const float GY = -0.30;      // ground line

// ashlar masonry: returns colour multiplier for limestone at q
vec3 ashlar(vec2 q, float seed){
    float H = 0.034;
    float row = floor((q.y - GY) / H);
    float W = 0.065 + 0.035 * hash(vec2(row, seed));
    float x = q.x + hash(vec2(row, seed + 3.0)) * W;
    float col = floor(x / W);
    vec2 f = vec2(fract(x / W) * W, fract((q.y - GY) / H) * H);
    float e = min(min(f.x, W - f.x), min(f.y, H - f.y));
    float mortar = smoothstep(0.0010, 0.0028, e);
    float id = hash(vec2(col, row + seed * 7.0));
    // chiselled margin + pillowed face: light from the upper left
    float lit = smoothstep(0.007, 0.0, H - f.y) * 0.30 + smoothstep(0.007, 0.0, f.x) * 0.15
              - smoothstep(0.008, 0.0, f.y) * 0.32 - smoothstep(0.007, 0.0, W - f.x) * 0.18;
    float pit = noise(q * 300.0) * 0.10 + noise(q * 70.0) * 0.12 - 0.11;
    vec3 stone = mix(vec3(0.80, 0.60, 0.42), vec3(0.98, 0.80, 0.56), id);
    stone = mix(stone, vec3(0.70, 0.62, 0.55), 0.25 * hash(vec2(col * 3.1, row)));   // some greyer blocks
    stone *= 1.0 + pit + lit;
    // weathering stains running down from the joints
    stone *= 1.0 - 0.12 * smoothstep(0.55, 0.8, noise(vec2(q.x * 40.0, q.y * 6.0)));
    return mix(vec3(0.36, 0.26, 0.20), stone, mortar);
}

// a date palm silhouette with a sunlit edge; returns (coverage, rim)
vec2 palm(vec2 q, vec2 base, float h, float lean, float sway, float seed){
    float u = clamp((q.y - base.y) / h, 0.0, 1.0);
    float tx = base.x + lean * u * u * h + sway * u * u * u * 0.03;
    float tw = mix(0.012, 0.007, u);
    float ring = 0.0012 * sin((q.y - base.y) * 420.0);
    float dT = max(abs(q.x - tx) - tw - ring, max(base.y - q.y, q.y - base.y - h));
    float d = dT;
    vec2 top = vec2(base.x + lean * h + sway * 0.03, base.y + h);
    for (int i = 0; i < 9; i++){
        float fi = float(i);
        float an = -0.35 + fi * (PI + 0.7) / 8.0 + 0.12 * sin(fi * 1.7 + seed) + sway * 0.08;
        float L = 0.15 + 0.05 * hash(vec2(fi, seed));
        vec2 dir = vec2(cos(an), sin(an));
        // fronds arch upward then droop
        vec2 rel = q - top;
        float s = clamp(dot(rel, dir) / L, 0.0, 1.0);
        vec2 pt = top + dir * s * L - vec2(0.0, 1.0) * (s * s * L * 0.55 * (0.4 + 0.6 * abs(dir.x)));
        float dist = length(q - pt);
        float saw = fract(s * L * 120.0 + fi * 0.37);
        float wid = 0.020 * sin(PI * min(s * 1.05, 1.0)) * (0.45 + 0.55 * saw) + 0.0015;
        d = min(d, dist - wid);
    }
    return vec2(fill(d, 0.0015), exp(-abs(d) * 500.0));
}

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float bass = uBass * pl, en = uEnergy * pl, beat = uBeat * pl, hi = uHigh * pl;

    // ---- golden afternoon sky ------------------------------------------------------------
    mediump vec3 col = mix(vec3(1.05, 0.74, 0.46), vec3(0.42, 0.56, 0.80), smoothstep(-0.05, 0.42, q.y));
    col = mix(col, vec3(0.20, 0.30, 0.55), smoothstep(0.35, 0.6, q.y));
    vec2 sunP = vec2(-hw * 0.75, 0.40);
    col += vec3(1.0, 0.8, 0.5) * exp(-length(q - sunP) * 3.0) * 0.45;
    // soft clouds
    float cl = fbm(vec2(q.x * 1.6 + t * 0.006, q.y * 4.0));
    float cm = smoothstep(0.5, 0.78, cl) * smoothstep(0.08, 0.25, q.y);
    vec3 cc = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.62, 0.62), smoothstep(0.55, 0.85, cl));
    col = mix(col, cc, cm * 0.75);

    // ---- city beyond the wall: domes and towers in haze ----------------------------------
    float sky1 = -0.02 + 0.03 * step(0.6, noise(vec2(q.x * 9.0, 1.0))) + 0.015 * noise(vec2(q.x * 30.0, 2.0));
    vec2 domeP = vec2(mod(q.x + 0.1, 0.42) - 0.21, q.y - 0.045);
    float dome = length(domeP * vec2(1.0, 1.2)) - 0.035;
    float cityD = min(q.y - sky1 - 0.055, max(dome, -domeP.y));
    vec3 cityC = mix(col, vec3(0.78, 0.58, 0.48), 0.5);
    col = mix(col, cityC, fill(cityD, 0.0015));

    // ---- wall with crenellations -----------------------------------------------------------
    float wallTop = 0.02;
    float mer = step(0.4, fract(q.x / 0.05));
    float wTop = wallTop + 0.024 * mer;
    float dWall = q.y - wTop;
    // gatehouse
    float gTop = 0.25 + 0.026 * step(0.4, fract((q.x + 0.01) / 0.05));
    float dGate = max(sdBox(q - vec2(0.0, (gTop + GY) * 0.5), vec2(0.34, (gTop - GY) * 0.5)), -1.0);
    // flanking towers
    float tTop = 0.31 + 0.026 * step(0.4, fract((q.x + 0.02) / 0.05));
    float dTow = sdBox(vec2(abs(q.x) - 0.37, q.y - (tTop + GY) * 0.5), vec2(0.07, (tTop - GY) * 0.5));
    float dMason = min(min(dWall, dGate), dTow);
    // arch opening
    vec2 ap = q - vec2(0.0, 0.03);
    float AR = 0.17;
    float dArch = ap.y > 0.0 ? length(ap) - AR : max(abs(ap.x) - AR, GY - q.y);
    float archM = fill(dArch, 0.0015);
    float masonM = fill(dMason, 0.0015) * (1.0 - archM);

    vec3 st = ashlar(q, 0.0);
    // sunlight from the left, towers' side faces in shade
    float sideShade = 1.0 - 0.25 * smoothstep(0.30, 0.44, abs(q.x)) * step(0.0, q.x);
    st *= sideShade;
    // arch voussoirs
    float rr = length(ap);
    float vous = step(0.0, ap.y) * step(AR, rr) * step(rr, AR + 0.045);
    if (vous > 0.5){
        float a = atan(ap.y, ap.x);
        float k = fract(a / (PI / 13.0));
        float jn = smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.95, k) * smoothstep(0.0, 0.003, abs(rr - AR - 0.045));
        st = mix(vec3(0.45, 0.35, 0.27), mix(vec3(0.92, 0.78, 0.58), vec3(0.98, 0.86, 0.66), hash(vec2(floor(a / (PI / 13.0)), 4.0))) * (0.9 + 0.12 * noise(q * 200.0)), jn);
    }
    // shadow under the crenellations & warm bounce near the ground
    st *= 1.0 - 0.18 * exp(-max(wTop - q.y, 0.0) * 60.0) * step(0.34, abs(q.x));
    st += vec3(0.25, 0.12, 0.05) * exp(-(q.y - GY) * 12.0) * 0.4;
    float sunGrad = 1.12 - 0.35 * smoothstep(-hw, hw, q.x);
    st *= sunGrad * vec3(1.06, 0.98, 0.88);
    st *= 0.78 + 0.22 * smoothstep(GY, 0.15, q.y);                       // lower courses in shadow
    st *= 0.90 + 0.18 * fbm(q * 3.0);                                    // large-scale weathering
    // the gatehouse and towers stand proud of the curtain wall: cast shadow to the right
    float behind = step(0.44, q.x) * step(q.x, 0.56) * step(dTow, 0.0) * 0.0 + step(0.44, q.x) * step(q.x, 0.52 - (q.y - GY) * 0.12) * step(0.0, dGate) * step(0.0, dTow);
    st *= 1.0 - 0.38 * behind;
    // soft palm shadows thrown on the wall
    vec2 shL = palm(q + vec2(-0.09, 0.05), vec2(-hw + 0.13, GY - 0.01), 0.52, 0.10, 0.0, 1.0);
    vec2 shR = palm(q + vec2(-0.09, 0.05), vec2(hw - 0.24, GY - 0.01), 0.36, 0.05, 0.0, 9.0);
    st *= 1.0 - 0.30 * max(shL.x, shR.x);
    col = mix(col, st * 1.1, masonM);

    // ---- light through the gate ------------------------------------------------------------
    float glowAmt = 0.85 + 0.45 * en + 0.15 * beat + 0.05 * sin(t * 0.6);
    vec3 inside = mix(vec3(1.4, 1.05, 0.62), vec3(1.6, 1.3, 0.9), smoothstep(GY, 0.15, q.y)) * glowAmt;
    // inner reveal: the left jamb in shade (sun from the left), a sliver lit on the right
    float jamb = smoothstep(AR - 0.025, AR - 0.005, abs(ap.x)) * step(ap.y, 0.0);
    vec3 reveal = mix(vec3(0.42, 0.32, 0.26), vec3(0.85, 0.66, 0.46), step(0.0, ap.x));
    inside = mix(inside, reveal, jamb * 0.85);
    // faint street + far arch silhouette inside
    inside *= 1.0 - 0.25 * smoothstep(0.06, 0.0, abs(q.y - (GY + 0.08))) * 0.0;
    // barrel-vault soffit seen inside the top of the arch
    float sof = step(0.0, ap.y) * smoothstep(AR - 0.035, AR - 0.03, rr);
    inside = mix(inside, vec3(0.62, 0.46, 0.34) * (0.7 + 0.5 * smoothstep(-AR, AR, -ap.x)), sof * 0.9);
    // a far gate silhouette and the street beyond
    vec2 fp = q - vec2(0.0, -0.06);
    float far = fp.y > 0.0 ? length(fp) - 0.07 : max(abs(fp.x) - 0.07, GY + 0.05 - q.y);
    inside = mix(inside, inside * vec3(0.80, 0.70, 0.62), fill(-far, 0.002) * step(q.y, 0.06) * (1.0 - sof) * 0.0);
    inside *= 1.0 - 0.18 * smoothstep(0.02, 0.0, abs(q.y - (GY + 0.05))) ;
    col = mix(col, inside, archM);
    // rays spilling out of the gate
    float ray = noise(vec2(atan(q.x, q.y - 0.12) * 14.0, t * 0.1));
    col += vec3(1.0, 0.75, 0.4) * smoothstep(0.45, 0.85, ray) * exp(-length(q - vec2(0.0, -0.05)) * 3.5) * 0.22 * glowAmt * (1.0 - archM) * smoothstep(0.05, -0.20, q.y);

    // ---- road with strewn branches and cloaks -----------------------------------------------
    float gy = GY + 0.004 * noise(vec2(q.x * 30.0, 1.0));
    if (q.y < gy){
        float dep = (gy - q.y);
        vec3 road = mix(vec3(0.62, 0.48, 0.34), vec3(0.34, 0.24, 0.18), smoothstep(0.0, 0.12, dep));
        road *= 0.85 + 0.25 * noise(q * vec2(40.0, 90.0));
        // light pool from the gate
        road += vec3(0.8, 0.55, 0.25) * exp(-length(vec2(q.x * 2.2, dep * 3.0)) * 4.0) * 0.6 * glowAmt;
        // strewn palm branches / cloaks along the road edges
        vec2 sp = vec2(q.x * 9.0, dep * 22.0);
        vec2 id = floor(sp);
        float hh = hash(id);
        vec2 f = fract(sp) - 0.5;
        float an = (hash(id + 2.0) - 0.5) * 1.2;
        vec2 rf = vec2(cos(an) * f.x - sin(an) * f.y, sin(an) * f.x + cos(an) * f.y);
        float br = max(abs(rf.y) - 0.07 * (1.0 - abs(rf.x) * 1.6), abs(rf.x) - 0.45);
        float cloth = sdBox(rf, vec2(0.30, 0.22)) - 0.05;
        vec3 clothC = hh > 0.94 ? vec3(0.50, 0.12, 0.10) : vec3(0.42, 0.30, 0.20);
        float edgeOnly = smoothstep(0.12, 0.30, abs(q.x));
        road = mix(road, vec3(0.20, 0.36, 0.12) * (0.8 + 0.4 * noise(sp * 8.0)), step(0.55, hh) * step(hh, 0.86) * fill(br, 0.04) * edgeOnly);
        road = mix(road, clothC * (0.85 + 0.2 * noise(sp * 5.0)), step(0.88, hh) * fill(cloth, 0.05) * edgeOnly);
        col = road;
    }

    // ---- palms beside the walls ---------------------------------------------------------------
    float sway = sin(t * 0.7) * (0.6 + 1.2 * bass);
    vec2 pL = palm(q, vec2(-hw + 0.13, GY - 0.01), 0.52, 0.10, sway, 1.0);
    vec2 pR = palm(q, vec2(hw - 0.11, GY - 0.01), 0.46, -0.12, sway * 0.8, 5.0);
    vec2 pR2 = palm(q, vec2(hw - 0.24, GY - 0.01), 0.36, 0.05, sway * 1.1, 9.0);
    vec3 palmC = vec3(0.09, 0.11, 0.06);
    col = mix(col, palmC, pR2.x);
    col = mix(col, palmC * 0.9, max(pL.x, pR.x));
    col += vec3(1.0, 0.7, 0.35) * (pL.y + pR.y + pR2.y) * 0.25 * step(0.0, q.y - GY);

    // ---- dust motes in the light ------------------------------------------------------------
    vec2 g = q * 22.0 + vec2(t * 0.05, -t * 0.04);
    vec2 gid = floor(g), gf = fract(g) - 0.5;
    float gh = hash(gid);
    float mote = step(0.88, gh) * smoothstep(0.07, 0.0, length(gf - (vec2(hash(gid + 1.0), hash(gid + 2.0)) - 0.5) * 0.6));
    col += vec3(1.0, 0.85, 0.55) * mote * exp(-length(q - vec2(0.0, -0.05)) * 3.0) * (0.3 + 0.6 * hi);

    // ---- grade -------------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.25);
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.4);
    col = pow(col, vec3(0.97, 1.0, 1.08));
    col *= 1.0 - 0.40 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.3);
    col *= mix(0.40, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
