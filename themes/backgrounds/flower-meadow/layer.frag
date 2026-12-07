// Flower Meadow — PiPlayer background (holiday / Mother's Day)
// Pastel morning sky, hazy hills + tree line, a meadow of swaying wildflowers
// (depth-of-field: sharp mid rows, soft blurred foreground), pollen, butterflies.

float hash12(vec2 p){
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float hash11(float x){ return fract(sin(x * 127.1 + 11.3) * 43758.5453); }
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

float gPx;
float gWind;

// one flower head; d = offset from head centre (s units), R = radius, w = edge softness
vec4 flowerHead(vec2 d, float R, float type, float hue, float w, float glow){
    d.y *= 1.55;                         // seen from a low angle
    float r = length(d);
    float a = atan(d.y, d.x + 1e-5);
    float petal;
    vec3 pc, cc;
    float n;
    if (type < 0.38) {                   // poppy
        n = 5.0;
        petal = R * (0.78 + 0.22 * abs(cos(a * 2.5)));
        pc = mix(vec3(0.95, 0.22, 0.14), vec3(1.0, 0.50, 0.32), hue);
        cc = vec3(0.10, 0.05, 0.07);
    } else if (type < 0.70) {            // daisy
        n = 13.0;
        petal = R * (0.50 + 0.50 * pow(abs(cos(a * 6.5)), 0.55));
        pc = vec3(0.99, 0.97, 0.93);
        cc = vec3(1.0, 0.70, 0.12);
    } else {                             // cosmos
        n = 8.0;
        petal = R * (0.66 + 0.34 * pow(abs(cos(a * 4.0)), 0.5));
        pc = mix(vec3(0.98, 0.58, 0.76), vec3(0.80, 0.58, 0.96), hue);
        cc = vec3(1.0, 0.82, 0.30);
    }
    float sd = r - petal;
    float alpha = smoothstep(w, -w, sd);
    float t = clamp(r / max(petal, 1e-4), 0.0, 1.0);
    // petal shading: cupped (darker inside), creases between petals, lit tips
    mediump vec3 col = pc * (0.55 + 0.55 * t) * (0.86 + 0.14 * cos(a * n));
    // sun from upper left: translucent rim on the lit edge
    float lit = 0.5 + 0.5 * dot(d / max(r, 1e-5), vec2(-0.6, 0.8));
    col += pc * smoothstep(0.55, 1.0, t) * lit * 0.35;
    // centre disc with a tiny dome highlight
    float cr = R * 0.26;
    float cd = smoothstep(cr + w, cr - w, r);
    vec3 cen = cc * (0.7 + 0.5 * smoothstep(cr, 0.0, length(d - vec2(-0.3, 0.3) * cr)));
    col = mix(col, cen, cd);
    col *= 1.0 + glow;
    return vec4(col, alpha);
}

// a layer of flowers on a jittered grid; band [y0,y1] in s-units from the bottom
vec4 meadowLayer(vec2 p, float scale, float y0, float y1, float blur, float seed, float density, float dark){
    if (p.y < y0 - 0.1 || p.y > y1 + 0.1) return vec4(0.0);
    vec2 g = vec2(p.x * scale, p.y * scale * 1.35);
    g.x += hash11(floor(g.y) + seed) * 7.31;
    vec2 id = floor(g);
    float rowY = (id.y + 0.5) / (scale * 1.35);
    if (rowY < y0 || rowY > y1) return vec4(0.0);
    float h1 = hash12(id + seed), h2 = hash12(id + seed + 7.7), h3 = hash12(id + seed + 3.1), h4 = hash12(id + seed + 5.5);
    float side = smoothstep(0.10, 0.55, abs(p.x));
    if (h1 > density * mix(0.30, 1.0, side)) return vec4(0.0);

    float cell = 1.0 / scale;
    float sway = sin(uTime * (0.7 + 0.4 * h2) + id.x * 0.9 + h3 * 6.0) * (0.04 + 0.10 * gWind) * cell;
    float xoff = hash11(id.y + seed) * 7.31;
    vec2 head = vec2((id.x + 0.5 + (h2 - 0.5) * 0.45 - xoff) * cell + sway,
                     (id.y + 0.60 + (h3 - 0.5) * 0.22 * (1.0 - blur)) / (scale * 1.35));
    float R = (0.24 + 0.14 * h4) * cell / (1.0 + blur);
    float w = gPx * 1.2 + blur * R;

    // stem: from the head down to the cell bottom, curving with the sway
    float bottom = id.y / (scale * 1.35);
    float tt = clamp((head.y - p.y) / max(head.y - bottom, 1e-4), 0.0, 1.0);
    float sx = head.x - sway * (1.0 - (1.0 - tt) * (1.0 - tt));
    float sw = 0.035 * cell + gPx * 0.6 + blur * R * 0.3;
    float stem = smoothstep(sw + w, sw - w * 0.3, abs(p.x - sx)) * step(p.y, head.y) * step(bottom, p.y);
    // a leaf
    vec2 lv = p - vec2(sx, mix(head.y, bottom, 0.55));
    lv.x *= (h4 > 0.5) ? 1.0 : -1.0;
    lv = vec2(lv.x * 0.8 + lv.y * 0.6, -lv.x * 0.6 + lv.y * 0.8);
    float leaf = smoothstep(w, -w, length(lv * vec2(1.0, 3.2) - vec2(0.16 * cell, 0.0)) - 0.16 * cell);
    float sa = max(stem, leaf) * (1.0 - smoothstep(0.0, 0.2, blur));
    vec3 stemCol = mix(vec3(0.16, 0.30, 0.10), vec3(0.30, 0.48, 0.16), tt) * (1.0 - dark);

    float glow = 0.18 * uBeat * uPlaying * step(0.85, h4);
    float type = h2;
    vec4 fh = flowerHead(p - head, R, type, h3, w, glow);
    fh.rgb *= (1.0 - dark);
    mediump vec3 col = mix(stemCol, fh.rgb, fh.a);
    float a = max(sa, fh.a);
    return vec4(col, a);
}

void main(){
    vec2 frag = gl_FragCoord.xy;
    float s = min(uRes.x, uRes.y);
    vec2 uv = frag / uRes;
    vec2 q = vec2((frag.x - 0.5 * uRes.x) / s, frag.y / s);   // x centred, y from bottom (s units)
    float top = uRes.y / s;
    gPx = 1.0 / s;
    float pl = uPlaying;
    gWind = 0.35 + 0.9 * uEnergy * pl + 0.3 * uBass * pl;

    float yh = uv.y;                                  // 0 bottom .. 1 top
    float horizon = 0.44 * top;

    // ---- sky ----------------------------------------------------------------
    vec3 skyTop = vec3(0.36, 0.58, 0.95);
    vec3 skyHz  = vec3(1.05, 0.80, 0.70);
    float sk = smoothstep(horizon / top, 1.0, yh);
    mediump vec3 col = mix(skyHz, skyTop, pow(sk, 0.7));
    vec2 sunP = vec2(-0.42 * uRes.x / s, 0.80 * top);
    float sd = length(q - sunP);
    col += vec3(1.0, 0.86, 0.62) * (exp(-sd * 2.6) * 0.55 + exp(-sd * 12.0) * 0.6 + smoothstep(0.032, 0.022, sd) * 0.9);
    // soft god rays from the sun
    float ra = atan(q.y - sunP.y, q.x - sunP.x);
    col += vec3(1.0, 0.88, 0.66) * 0.10 * smoothstep(0.35, 1.0, vnoise(vec2(ra * 9.0, uTime * 0.05))) * exp(-sd * 1.2) * step(horizon, q.y);
    // soft clouds
    float cl = fbm(vec2(q.x * 1.6 + uTime * 0.004, q.y * 4.0) + 3.0);
    float clouds = smoothstep(0.52, 0.78, cl) * smoothstep(horizon / top + 0.05, 0.75, yh);
    col = mix(col, vec3(1.0, 0.96, 0.95) * (0.95 + 0.1 * exp(-sd * 2.0)), clouds * 0.55);

    // ---- hills + tree line (atmospheric haze) --------------------------------
    float x = q.x;
    float hFar = horizon + 0.055 + 0.030 * sin(x * 2.3 + 1.0) + 0.015 * sin(x * 5.1 + 0.3);
    float clump = smoothstep(-0.2, 0.5, sin(x * 3.0 + 0.6) + 0.5 * sin(x * 7.7));
    // rounded tree crowns: two interleaved rows of domes
    float tx1 = x * 34.0, tx2 = x * 21.0 + 0.5;
    float f1 = fract(tx1) - 0.5, f2 = fract(tx2) - 0.5;
    float h1 = 0.006 + 0.010 * hash11(floor(tx1));
    float h2 = 0.010 + 0.016 * hash11(floor(tx2) + 50.0);
    float dome = max(h1 * sqrt(max(1.0 - 4.0 * f1 * f1, 0.0)), h2 * sqrt(max(1.0 - 4.0 * f2 * f2, 0.0)));
    float crowns = 1.0;
    float trees = hFar + clump * (0.006 + dome);
    vec3 hazeC = mix(skyHz, skyTop, 0.55) * vec3(0.92, 1.0, 0.95);
    float aT = smoothstep(gPx, -gPx, q.y - trees);
    col = mix(col, mix(vec3(0.16, 0.32, 0.22), hazeC, 0.42) * (0.88 + 0.25 * smoothstep(hFar, trees + 0.01, q.y)), aT);
    float hMid = horizon + 0.035 + 0.035 * sin(x * 1.7 - 0.8) + 0.01 * sin(x * 6.3);
    float aM = smoothstep(gPx, -gPx, q.y - hMid);
    vec3 midC = mix(vec3(0.32, 0.52, 0.20), hazeC, 0.28) * (0.9 + 0.15 * vnoise(vec2(x * 8.0, q.y * 20.0)));
    col = mix(col, midC, aM);

    // ---- meadow ground ---------------------------------------------------------
    float mg = smoothstep(gPx, -gPx, q.y - (horizon - 0.005 + 0.012 * sin(x * 2.1 + 2.0)));
    float depthT = clamp(q.y / horizon, 0.0, 1.0);          // 0 near .. 1 far
    float patches = fbm(vec2(x * 3.0, q.y * 9.0) + 21.0);
    vec3 grassNear = vec3(0.07, 0.19, 0.04);
    vec3 grassFar = vec3(0.48, 0.68, 0.22);
    vec3 ground = mix(grassNear, grassFar, pow(depthT, 1.3));
    ground *= 0.85 + 0.3 * patches;
    // distant flower drifts (speckle colour)
    // distant flower drifts: soft pink / lavender colour patches
    vec3 driftC = mix(vec3(0.95, 0.62, 0.72), vec3(0.80, 0.68, 0.95), vnoise(vec2(x * 4.0, q.y * 12.0)));
    ground = mix(ground, driftC * mix(vec3(0.9), hazeC, depthT * 0.4), smoothstep(0.58, 0.80, patches) * smoothstep(0.35, 0.8, depthT) * 0.35);
    // grass blades texture
    float blades = vnoise(vec2(x * 260.0 + sin(q.y * 40.0 + uTime * 0.6) * gWind * 0.8, q.y * 18.0));
    ground *= 0.88 + 0.22 * blades * (1.0 - depthT);
    ground = mix(ground, hazeC, depthT * depthT * 0.22);
    ground += vec3(1.0, 0.85, 0.55) * 0.10 * pow(depthT, 3.0);
    col = mix(col, ground, mg);

    // ---- wildflowers (far -> near) ------------------------------------------
    vec4 L;
    L = meadowLayer(q, 42.0, horizon * 0.50, horizon * 0.86, 0.0, 11.0, 0.45, 0.0);
    col = mix(col, mix(L.rgb, hazeC, 0.15), L.a);
    L = meadowLayer(q + vec2(0.37, 0.0), 22.0, horizon * 0.26, horizon * 0.58, 0.06, 23.0, 0.55, 0.05);
    col = mix(col, L.rgb, L.a);
    L = meadowLayer(q + vec2(0.11, 0.0), 6.0, 0.03, horizon * 0.32, 0.6, 37.0, 0.75, 0.40);   // blurred foreground
    col = mix(col, L.rgb, L.a * 0.9);

    // ---- butterflies --------------------------------------------------------
    for (int i = 0; i < 2; i++) {
        float fi = float(i);
        float ph = uTime * (0.11 + 0.03 * fi) + fi * 2.7;
        vec2 bc = vec2((fi < 0.5 ? -0.55 : 0.52) * uRes.x / s + 0.16 * sin(ph) + 0.05 * sin(ph * 2.3),
                       0.42 * top + 0.10 * sin(ph * 1.3 + fi) + 0.03 * sin(ph * 3.1));
        vec2 bd = q - bc;
        float flap = 0.25 + 0.75 * abs(sin(uTime * 7.5 + fi * 1.3));
        float bw = 0.022;
        vec2 wd = vec2(abs(bd.x) / max(flap, 0.12), bd.y);
        float up = length((wd - vec2(0.55, 0.35) * bw) * vec2(1.0, 1.25)) - bw * 0.62;
        float lo = length((wd - vec2(0.45, -0.40) * bw) * vec2(1.0, 1.1)) - bw * 0.42;
        float wing = min(up, lo);
        float wa = smoothstep(gPx * 1.2, -gPx * 1.2, wing);
        vec3 wc = mix(fi < 0.5 ? vec3(1.0, 0.55, 0.15) : vec3(0.55, 0.70, 1.0), vec3(1.0, 0.92, 0.75), smoothstep(-bw * 0.7, -bw * 0.1, wing) * 0.5);
        wc = mix(wc, vec3(0.15, 0.08, 0.05), smoothstep(-bw * 0.1, 0.0, wing) * 0.6);
        float body = smoothstep(gPx * 1.2, -gPx, length(bd * vec2(3.5, 1.0)) - bw * 0.55);
        col = mix(col, wc, wa);
        col = mix(col, vec3(0.08, 0.05, 0.04), body);
    }

    // ---- pollen / bokeh motes (glint with the highs) ------------------------
    for (int i = 0; i < 2; i++) {
        float fi = float(i);
        float sc = 9.0 + 7.0 * fi;
        vec2 mp = q * sc + vec2(uTime * 0.08 * (1.0 + fi), -uTime * 0.05);
        vec2 mid = floor(mp);
        float mh = hash12(mid + fi * 13.0);
        vec2 mo = vec2(hash12(mid + 3.0), hash12(mid + 9.0)) * 0.6 + 0.2;
        mo += 0.12 * vec2(sin(uTime * 0.7 + mh * 9.0), cos(uTime * 0.5 + mh * 7.0));
        float md = length(fract(mp) - mo) / sc;
        float rr = (0.0025 + 0.004 * fi);
        float mote = smoothstep(rr, rr * 0.2, md) * step(0.90, mh);
        float gl = 0.35 + 0.25 * sin(uTime * 1.3 + mh * 30.0) + 0.6 * uHigh * pl;
        col += vec3(1.0, 0.93, 0.70) * mote * gl * smoothstep(0.12, 0.3, uv.y) * smoothstep(0.75, 0.45, uv.y);
    }

    // ---- grade: warm light, vignette, dark bottom for the UI ---------------
    col *= 0.96 + 0.06 * uBass * pl;
    vec2 vq = uv - 0.5;
    col *= 1.0 - 0.42 * dot(vq * vec2(1.0, 1.2), vq * vec2(1.0, 1.2));
    col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
    col = 1.0 - exp(-col * 1.9);
    col = pow(col, vec3(1.05, 1.0, 0.97));
    gl_FragColor = vec4(col * uDim, 1.0);
}
