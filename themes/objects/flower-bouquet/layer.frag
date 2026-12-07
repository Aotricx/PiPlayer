// Flower Bouquet — PiPlayer object (holiday / Mother's Day)
// Roses/peonies (spiral petal height-field lit with finite-difference normals),
// tulips, waxflower sprigs, leaves, stems and a satin ribbon bow.

float gPx;
vec3 gL = vec3(0.0);
float gBeat;

float hash11(float x){ return fract(sin(x * 127.1 + 11.3) * 43758.5453); }

vec2 rot(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

void over(inout vec4 acc, vec3 c, float a){
    acc.rgb = c * a + acc.rgb * (1.0 - a);
    acc.a = a + acc.a * (1.0 - a);
}

// ---------------------------------------------------------------- rose / peony
// height field: dome + rings of overlapping cupped petals (more petals per outer ring)
float roseF(vec2 d, float R, float seed, float dens){
    float r = length(d) / R;
    float a = atan(d.y, d.x + 1e-6);
    float rk = r * dens + seed;
    float k = floor(rk);
    float n = 3.0 + k;
    float u = a * 0.159155 * n + k * 0.37 + seed * 3.0;
    float su = fract(u) - 0.5;
    return fract(rk + 0.9 * su * su * (0.8 + 0.1 * k) - 0.08 * su);
}
float roseH(vec2 d, float R, float seed, float dens){
    float r = length(d) / R;
    float f = roseF(d, R, seed, dens);
    float h = sqrt(max(1.0 - 0.85 * r * r, 0.0));
    h += 0.16 * f * f * (1.0 - 0.4 * r);
    return h;
}

vec4 rose(vec2 p, vec2 c, float R, vec3 base, float seed, float dens){
    vec2 d = p - c;
    float rr = length(d);
    if (rr > R * 1.15) return vec4(0.0);
    float a = atan(d.y, d.x + 1e-6);
    float edge = R * (0.94 + 0.07 * abs(cos(a * 3.5 + seed * 5.0)) + 0.025 * cos(a * 11.0 + seed * 9.0));
    float alpha = smoothstep(gPx, -gPx, rr - edge);
    if (alpha <= 0.0) return vec4(0.0);

    float e = 1.5 * gPx;
    float h0 = roseH(d, R, seed, dens);
    float hx = roseH(d + vec2(e, 0.0), R, seed, dens);
    float hy = roseH(d + vec2(0.0, e), R, seed, dens);
    vec2 g = vec2(hx - h0, hy - h0) / e * R * 0.38;
    g = clamp(g, -1.1, 1.1);
    vec3 n = normalize(vec3(-g, 1.0));

    float r = rr / R;
    float f = roseF(d, R, seed, dens);
    float wF = dens * gPx / R * 2.0;
    float lip = smoothstep(0.5, 1.0, f) * smoothstep(1.0, 1.0 - wF, f);
    float diff = clamp(dot(n, gL) * 0.65 + 0.35, 0.0, 1.0);
    float ao = mix(0.5, 1.0, smoothstep(0.0, 0.8, f)) * mix(0.45, 1.0, smoothstep(0.0, 0.5, r));
    mediump vec3 col = base * (0.36 + 1.0 * diff) * mix(vec3(0.80, 0.42, 0.45), vec3(1.0), ao);
    col += mix(base, vec3(1.0, 0.95, 0.9), 0.3) * 0.28 * lip;                                 // translucent curled lips
    col += mix(base, vec3(1.0), 0.5) * pow(max(dot(reflect(-gL, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0) * 0.12;
    col *= mix(0.72, 1.0, smoothstep(edge, edge * 0.82, rr)); // outer petals turn away
    col += base * gBeat * 0.16 * (1.0 - r);                   // soft beat glow from the heart
    return vec4(col, alpha);
}

// ---------------------------------------------------------------- tulip
float tulipSD(vec2 d, float R){
    float body = length(d / vec2(0.78, 1.0)) - R;
    float tipLine = R * (0.30 + 0.42 * pow(abs(cos(d.x / R * 2.4)), 2.0));
    return max(body, d.y - tipLine);
}
vec4 tulip(vec2 p, vec2 c, float R, float ang, vec3 base){
    vec2 d = rot(p - c, -ang);
    if (length(d) > R * 1.3) return vec4(0.0);
    float sd = tulipSD(d, R);
    float alpha = smoothstep(gPx, -gPx, sd);
    if (alpha <= 0.0) return vec4(0.0);
    // cylinder-ish cup normal + petal seams
    float u = clamp(d.x / (0.78 * R), -1.0, 1.0);
    float v = clamp(d.y / R, -1.0, 1.0);
    vec3 n = normalize(vec3(rot(vec2(u, v * 0.5), ang), sqrt(max(1.0 - u * u, 0.05))));
    float diff = clamp(dot(n, gL) * 0.65 + 0.35, 0.0, 1.0);
    float seam = smoothstep(0.06, 0.0, abs(abs(u) - 0.42)) * smoothstep(0.0, 0.5, v + 0.4);
    mediump vec3 col = base * (0.36 + 0.95 * diff);
    col *= 1.0 - 0.25 * seam;
    col = mix(col, col * vec3(1.15, 1.05, 0.95) + 0.05, smoothstep(0.0, 0.8, v) * 0.6);   // sunlit petal tips
    col *= mix(0.75, 1.0, smoothstep(-0.006, -0.02, sd));
    col += base * gBeat * 0.12;
    return vec4(col, alpha);
}

// ---------------------------------------------------------------- leaf (vesica)
float sdVesica(vec2 p, float r, float d){
    p = abs(p);
    float b = sqrt(max(r * r - d * d, 0.0));
    return ((p.y - b) * d > p.x * b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
vec4 leaf(vec2 p, vec2 base, float ang, float len, float wid, float shade){
    vec2 d = rot(p - base, -ang);           // leaf points along +y
    float b = len * 0.5;
    d.y -= b;
    if (abs(d.y) > b + 0.01 || abs(d.x) > wid + 0.01) return vec4(0.0);
    float r = (b * b / wid + wid) * 0.5;
    float dd = (b * b / wid - wid) * 0.5;
    d.x += 0.12 * wid * sin(d.y / b * 1.6);  // gentle curve
    float sd = sdVesica(d, r, dd);
    float alpha = smoothstep(gPx, -gPx, sd);
    if (alpha <= 0.0) return vec4(0.0);
    float side = d.x / wid;
    vec3 n = normalize(vec3(rot(vec2(side * 0.9, 0.15), ang), 1.0));
    float diff = clamp(dot(n, gL) * 0.6 + 0.4, 0.0, 1.0);
    mediump vec3 col = mix(vec3(0.07, 0.20, 0.08), vec3(0.20, 0.42, 0.16), diff) * (0.55 + 0.6 * diff) * shade;
    col *= 1.0 - 0.35 * smoothstep(gPx * 1.5, 0.0, abs(d.x)) * step(-b * 0.9, d.y);   // midrib
    col += vec3(0.25, 0.45, 0.12) * 0.25 * smoothstep(-0.004, 0.0, sd);               // backlit rim
    return vec4(col, alpha);
}

// ---------------------------------------------------------------- small 5-petal blossom
vec4 blossom(vec2 p, vec2 c, float R, vec3 base){
    vec2 d = p - c;
    float rr = length(d);
    if (rr > R * 1.2) return vec4(0.0);
    float a = atan(d.y, d.x + 1e-6);
    float petal = R * (0.62 + 0.38 * abs(cos(a * 2.5)));
    float alpha = smoothstep(gPx, -gPx, rr - petal);
    float t = rr / max(petal, 1e-4);
    float lit = 0.5 + 0.5 * dot(d / max(rr, 1e-5), gL.xy);
    mediump vec3 col = base * (0.65 + 0.35 * t + 0.25 * lit);
    col = mix(col, vec3(1.0, 0.78, 0.30), smoothstep(R * 0.24, R * 0.14, rr));
    return vec4(col, alpha);
}

// ---------------------------------------------------------------- stem segment
float sdSeg(vec2 p, vec2 a, vec2 b){
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    gPx = 1.0 / uScale;
    float pl = uPlaying;
    float bass = uBass * pl;
    gBeat = uBeat * pl;
    gL = normalize(vec3(-0.55, 0.65, 0.70));

    // whole bouquet sways about the bow
    vec2 pivot = vec2(0.0, -0.20);
    float sway = 0.035 * sin(uTime * 0.45) + 0.02 * sin(uTime * 0.23 + 1.0) + 0.02 * uMid * pl * sin(uTime * 1.1);
    vec2 q = rot(p - pivot, -sway) + pivot;
    float br = 1.0 + 0.03 * bass;                             // blooms breathe

    vec4 acc = vec4(0.0);
    float boxFade = smoothstep(0.495, 0.40, max(abs(p.x), abs(p.y)));

    // soft warm halo behind (light only)
    float hr = length((p - vec2(0.0, 0.10)) * vec2(1.0, 1.15));
    vec3 halo = vec3(1.0, 0.62, 0.70) * (exp(-hr * 6.0) * 0.16 + exp(-hr * 12.0) * 0.12) * (0.7 + 0.35 * bass + 0.4 * gBeat) * smoothstep(0.42, 0.12, hr);

    vec2 cc = vec2(0.0, 0.10);
    // ---- leaves (back)
    vec4 L;
    L = leaf(q, cc, 2.45, 0.27, 0.045, 0.85); over(acc, L.rgb, L.a);
    L = leaf(q, cc, -2.40, 0.27, 0.045, 0.85); over(acc, L.rgb, L.a);
    L = leaf(q, cc, 1.05, 0.29, 0.05, 1.0); over(acc, L.rgb, L.a);
    L = leaf(q, cc, -1.00, 0.30, 0.05, 1.0); over(acc, L.rgb, L.a);
    L = leaf(q, cc, 0.35, 0.28, 0.045, 0.9); over(acc, L.rgb, L.a);
    L = leaf(q, cc, -0.40, 0.27, 0.045, 0.9); over(acc, L.rgb, L.a);
    L = leaf(q, cc + vec2(0.0, -0.06), 1.75, 0.26, 0.05, 0.75); over(acc, L.rgb, L.a);
    L = leaf(q, cc + vec2(0.0, -0.06), -1.80, 0.25, 0.05, 0.75); over(acc, L.rgb, L.a);

    // ---- stems: fan from the flowers to the tie, then straight to the cut
    {
        float sd = 1e5;
        float sx;
        for (int i = 0; i < 7; i++) {
            float fi = float(i) - 3.0;
            vec2 top = vec2(fi * 0.05, 0.02);
            vec2 tie = vec2(fi * 0.010, -0.20);
            vec2 bot = vec2(fi * 0.018, -0.41 + 0.008 * hash11(fi + 4.0));
            float s1 = min(sdSeg(q, top, tie), sdSeg(q, tie, bot));
            if (s1 < sd) { sd = s1; sx = fi; }
        }
        float w = 0.0085;
        float a = smoothstep(w + gPx, w - gPx, sd);
        float t = clamp(sd / w, 0.0, 1.0);
        vec3 sc = mix(vec3(0.24, 0.45, 0.16), vec3(0.08, 0.20, 0.06), t) * (0.8 + 0.2 * hash11(sx));
        over(acc, sc, a);
    }

    // ---- waxflower sprigs peeking out
    for (int i = 0; i < 12; i++) {
        float fi = float(i);
        float an = fi * 2.399 + 0.4;
        float rad = 0.20 + 0.07 * hash11(fi + 1.0);
        vec2 c = cc + vec2(cos(an) * rad * 1.05, sin(an) * rad * 0.95 + 0.04);
        if (c.y < cc.y - 0.07) c.y = cc.y - 0.07 + 0.3 * (c.y - cc.y + 0.07);
        c += 0.004 * vec2(sin(uTime * 0.9 + fi), cos(uTime * 0.7 + fi * 1.3));
        vec3 bc = mix(vec3(1.0, 0.95, 0.92), vec3(0.88, 0.75, 1.0), step(0.6, hash11(fi + 9.0)));
        L = blossom(q, c, 0.022 * br, bc); over(acc, L.rgb, L.a);
    }

    // ---- flowers (back to front)
    vec3 pink = vec3(0.96, 0.50, 0.60);
    vec3 coral = vec3(1.00, 0.52, 0.40);
    vec3 cream = vec3(1.00, 0.91, 0.80);
    vec3 blush = vec3(0.98, 0.70, 0.74);
    vec3 lav = vec3(0.76, 0.62, 0.95);
    float t = uTime;
    L = rose(q, cc + vec2(0.215, -0.08) + 0.004 * vec2(sin(t * 0.8), cos(t * 0.6)), 0.066 * br, lav, 0.3, 3.0); over(acc, L.rgb, L.a);
    L = rose(q, cc + vec2(-0.220, -0.07) + 0.004 * vec2(sin(t * 0.7 + 1.0), cos(t * 0.9)), 0.064 * br, cream, 0.7, 3.0); over(acc, L.rgb, L.a);
    L = tulip(q, cc + vec2(-0.165, 0.165), 0.055 * br, 0.38 + 0.03 * sin(t * 0.6), coral); over(acc, L.rgb, L.a);
    L = tulip(q, cc + vec2(0.170, 0.175), 0.055 * br, -0.36 + 0.03 * sin(t * 0.5 + 2.0), pink); over(acc, L.rgb, L.a);
    L = tulip(q, cc + vec2(0.055, 0.255), 0.048 * br, -0.10 + 0.03 * sin(t * 0.7 + 1.0), lav); over(acc, L.rgb, L.a);
    L = tulip(q, cc + vec2(-0.070, 0.250), 0.046 * br, 0.12 + 0.03 * sin(t * 0.55 + 3.0), cream); over(acc, L.rgb, L.a);
    L = rose(q, cc + vec2(0.0, 0.135), 0.088 * br, cream, 0.1, 3.6); over(acc, L.rgb, L.a);
    L = rose(q, cc + vec2(-0.118, 0.025), 0.098 * br, pink, 0.5, 3.4); over(acc, L.rgb, L.a);
    L = rose(q, cc + vec2(0.112, 0.040), 0.094 * br, coral, 0.9, 3.2); over(acc, L.rgb, L.a);
    L = rose(q, cc + vec2(-0.005, -0.065), 0.080 * br, blush, 0.25, 3.8); over(acc, L.rgb, L.a);

    // ---- satin ribbon bow at the tie
    {
        vec2 b = q - pivot;
        vec3 rib = vec3(0.97, 0.50, 0.64);
        // tails
        for (int k = 0; k < 2; k++) {
            float sgn = (k == 0) ? -1.0 : 1.0;
            vec2 bt = vec2(b.x * sgn, b.y);
            float along = clamp(-bt.y / 0.17, 0.0, 1.0);
            float cx = 0.015 + 0.06 * along + 0.012 * sin(along * 4.0 + uTime * 0.8 + float(k));
            float hw = 0.016 - 0.004 * along;
            float sd = abs(bt.x - cx) - hw;
            float cut = bt.y + 0.17 - 0.012 * (1.0 - abs(bt.x - cx) / hw);
            sd = max(sd, -cut);
            sd = max(sd, bt.y + 0.005);
            float a = smoothstep(gPx, -gPx, sd);
            float tw = sin(along * 5.0 + float(k) * 1.5 + uTime * 0.8);
            vec3 c = rib * (0.55 + 0.35 * (0.5 + 0.5 * tw)) + vec3(1.0, 0.9, 0.92) * pow(0.5 + 0.5 * tw, 8.0) * 0.25;
            over(acc, c, a);
        }
        // loops: solid satin teardrops with a shaded opening
        for (int k = 0; k < 2; k++) {
            float sgn = (k == 0) ? -1.0 : 1.0;
            vec2 lb = vec2(b.x * sgn, b.y);
            vec2 lp = rot(lb - vec2(0.050, 0.014), -0.22);
            float pinch = 1.0 - 0.45 * smoothstep(0.03, -0.05, lp.x);      // narrows toward the knot
            vec2 ls = lp / vec2(0.060, 0.034 * pinch);
            float e = length(ls) - 1.0;
            float a = smoothstep(gPx, -gPx, e * 0.032);
            vec3 n = normalize(vec3(ls.x * 0.7 * sgn, ls.y * 0.9, sqrt(max(1.0 - dot(ls, ls) * 0.8, 0.08))));
            float diff = clamp(dot(n, gL) * 0.6 + 0.4, 0.0, 1.0);
            float fold = sin(lp.y / 0.034 * 2.2 + lp.x * 30.0);
            vec3 c = rib * (0.40 + 0.75 * diff) * (0.92 + 0.08 * fold);
            c += vec3(1.0, 0.92, 0.94) * pow(max(dot(reflect(-gL, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0) * 0.30;
            // opening of the loop (inner shadow) toward the outer end
            vec2 op = (lp - vec2(0.018, -0.002)) / vec2(0.030, 0.012);
            float oe = length(op) - 1.0;
            c = mix(c, rib * 0.30, smoothstep(0.08, -0.08, oe) * 0.9);
            c *= mix(0.75, 1.0, smoothstep(0.0, -0.25, e));                 // edge darkening
            over(acc, c, a);
        }
        // knot
        float kd = length(b / vec2(0.022, 0.018)) - 1.0;
        float ka = smoothstep(gPx, -gPx, kd * 0.018);
        vec3 kn = normalize(vec3(b / vec2(0.022, 0.018) * 0.8, 1.0));
        vec3 kc = rib * (0.35 + 0.8 * clamp(dot(kn, gL) * 0.6 + 0.4, 0.0, 1.0));
        over(acc, kc, ka);
    }

    // ---- drifting petals + sparkles (light, inside the box)
    vec3 glow = halo;
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float ph = fract(uTime * (0.035 + 0.01 * fi) + fi * 0.27);
        vec2 pc = vec2((fi - 1.5) * 0.19 + 0.05 * sin(uTime * 0.6 + fi * 2.0), 0.40 - ph * 0.80);
        vec2 pd = rot(p - pc, uTime * (0.8 + 0.3 * fi) + fi);
        float sd = length(pd / vec2(0.011, 0.0065)) - 1.0;
        float a = smoothstep(0.12, -0.12, sd) * smoothstep(0.0, 0.1, ph) * smoothstep(1.0, 0.85, ph) * boxFade;
        vec3 pcol = mix(pink, blush, step(0.5, hash11(fi + 2.0))) * (0.95 + 0.2 * clamp(pd.y / 0.0065, -1.0, 1.0));
        over(acc, pcol, a * 0.9);
    }
    for (int i = 0; i < 6; i++) {
        float fi = float(i);
        float an = fi * 1.9 + 0.7;
        vec2 sp = cc + vec2(cos(an) * 0.33, sin(an) * 0.30 + 0.03);
        vec2 sd = abs(p - sp);
        float tw = 0.5 + 0.5 * sin(uTime * (1.1 + 0.3 * fi) + fi * 4.0);
        float star = (gPx * 1.4 / (sd.x * sd.y * 900.0 + gPx * 1.4)) * exp(-length(sd) * 90.0);
        glow += vec3(1.0, 0.92, 0.85) * star * (0.25 * tw + 0.9 * uHigh * pl) * boxFade;
    }

    vec3 rgb = acc.rgb + glow * (1.0 - acc.a * 0.6);
    float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
    rgb = max(mix(vec3(lum), rgb, 1.18), 0.0);
    rgb = 1.0 - exp(-rgb * 1.35);
    float a = acc.a;
    gl_FragColor = vec4(rgb * uDim, a);
}
