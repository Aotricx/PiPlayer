// Ash Cross — Ash Wednesday: a cross of charcoal, alligatored like burnt timber and dusted
// with grey ash, its fissures smouldering. Crumbling edges, embers and flakes of ash drifting
// upward. Lighting from finite differences of a char height field. Subdued: the embers glow
// with the bass, sparks and flakes rise faster with the highs.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 17.31)); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

const float CY = 0.15;

float crossD(vec2 p){
    float d = min(sdBox(p - vec2(0.0, -0.03), vec2(0.052, 0.40)), sdBox(p - vec2(0.0, CY), vec2(0.25, 0.052)));
    // crumbling, eaten edges
    d += 0.010 * (noise(p * 38.0) - 0.5) + 0.006 * (noise(p * 95.0) - 0.5);
    return d;
}
// alligator char: voronoi cell edge distance in a frame stretched along each timber
vec2 charCells(vec2 p){
    bool onX = abs(p.y - CY) < 0.052 && abs(p.x) > 0.052;
    vec2 g = onX ? vec2(p.x * 24.0, p.y * 46.0) : vec2(p.x * 46.0, p.y * 24.0);
    vec2 i = floor(g), f = fract(g);
    float d1 = 8.0, d2 = 8.0; float id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
        vec2 o = vec2(float(x), float(y));
        vec2 r = o + hash2(i + o) * 0.85 - f;
        float d = dot(r, r);
        if (d < d1){ d2 = d1; d1 = d; id = hash(i + o); } else if (d < d2){ d2 = d; }
    }
    return vec2(sqrt(d2) - sqrt(d1), id);       // (edge distance, cell id)
}
float charH(vec2 p, float dEdge){
    vec2 c = charCells(p);
    float h = 0.012 * smoothstep(0.0, 0.03, -dEdge);                 // rounded timber
    h += 0.006 * smoothstep(0.0, 0.35, c.x) * (0.7 + 0.3 * c.y);      // domed char blocks
    return h;
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, hi = uHigh * pl, beat = uBeat * pl, en = uEnergy * pl;

    float d = crossD(p);
    float m = fill(d, 1.4 * px);
    float bfade = smoothstep(-0.48, -0.36, p.y);
    mediump vec3 col = vec3(0.0);
    float a = 0.0;

    // ---- smoulder glow around the cross (light only) -------------------------------------
    float od = max(d, 0.0);
    float breath = 0.75 + 0.25 * sin(t * 0.7) * sin(t * 0.43 + 1.0);
    vec3 glow = vec3(1.0, 0.36, 0.10) * (exp(-od * 30.0) * 0.18 + exp(-od * 8.0) * 0.05) * (breath + 0.6 * bass + 0.2 * beat);
    glow += vec3(0.55, 0.50, 0.55) * exp(-length((p - vec2(0.0, CY)) * vec2(0.9, 1.1)) * 4.0) * 0.06;

    if (m > 0.0){
        vec2 c = charCells(p);
        float e = 0.002;
        float h0 = charH(p, d);
        float hx = charH(p + vec2(e, 0.0), crossD(p + vec2(e, 0.0)));
        float hy = charH(p + vec2(0.0, e), crossD(p + vec2(0.0, e)));
        vec3 n = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));
        vec3 L = normalize(vec3(-0.45, 0.55, 0.7));
        float dif = max(dot(n, L), 0.0);
        float spc = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);

        // charcoal with a satin sheen, grey ash settled on the upper faces of the blocks
        vec3 charC = vec3(0.045, 0.042, 0.045) * (0.7 + 0.6 * c.y);
        float ashN = fbm(p * 22.0 + 3.0);
        float ash = smoothstep(0.38, 0.62, ashN + 0.30 * n.y) * smoothstep(0.04, 0.25, c.x);
        vec3 ashC = vec3(0.42, 0.40, 0.40) * (0.75 + 0.35 * noise(p * 140.0));
        vec3 base = mix(charC, ashC, ash * 0.85);
        vec3 s = base * (0.25 + 0.95 * dif) + vec3(0.55, 0.55, 0.62) * spc * 0.07 * (1.0 - ash);

        // embers alive in the fissures
        float fis = smoothstep(0.10, 0.0, c.x);
        float hot = noise(p * 9.0 + vec2(0.0, t * 0.15)) * noise(p * 23.0 - vec2(t * 0.1, 0.0));
        hot = smoothstep(0.16, 0.50, hot) * (breath * 0.65 + 0.45 * bass + 0.2 * beat);
        vec3 emb = mix(vec3(0.55, 0.06, 0.02), vec3(1.4, 0.55, 0.12), hot);
        s = mix(s, s * 0.35, fis * 0.8);
        s += emb * fis * hot * 1.1;
        // the rim of the timbers glows where it is crumbling
        s += vec3(1.0, 0.35, 0.08) * smoothstep(-0.012, 0.0, d) * hot * 0.6;

        s = 1.0 - exp(-s * 1.6);
        col = s * m;
        a = m;
    }

    // ---- embers and ash flakes rising -----------------------------------------------------
    for (int i = 0; i < 2; i++){
        float fi = float(i);
        float sp = (0.05 + 0.03 * fi) * (1.0 + 1.2 * hi);
        vec2 g = p * (14.0 + 8.0 * fi) + vec2(0.4 * sin(p.y * 6.0 + t * 0.3 + fi), -t * (1.0 + fi) * 0.35);
        vec2 id = floor(g), f = fract(g) - 0.5;
        float hh = hash(id + fi * 31.0);
        vec2 o = (hash2(id + 5.0) - 0.5) * 0.6;
        float dd = length(f - o);
        float life = smoothstep(-0.30, 0.0, p.y) * smoothstep(0.48, 0.25, abs(p.y - 0.05)) * smoothstep(0.38, 0.12, abs(p.x));
        float tw = 0.5 + 0.5 * sin(t * 4.0 + hh * 50.0);
        if (hh > 0.86){
            // ember spark
            glow += vec3(1.4, 0.55, 0.15) * smoothstep(0.08, 0.0, dd) * tw * life * (0.5 + 0.8 * hi + 0.3 * beat);
        } else if (hh > 0.78){
            // grey ash flake (covers a little)
            float fl = smoothstep(0.07, 0.03, dd) * life * 0.5;
            col = col * (1.0 - fl) + vec3(0.30, 0.29, 0.30) * fl;
            a = a + fl * (1.0 - a);
        }
    }

    glow = 1.0 - exp(-glow * 1.2);
    col += glow * (1.0 - a);
    col *= mix(bfade, 1.0, step(0.0, p.y)); a *= bfade;
    float edge = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
