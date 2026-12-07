// Rushing Wind — Pentecost: "suddenly a sound came from heaven like a mighty rushing wind".
// Streaks of gold and flame-red flow along the streamlines of an ideal flow around the centre
// (stream function / potential of flow past a cylinder), so the wind parts around whatever
// object sits there. Embers ride the same streamlines. Brightness gusts with the music.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}

// one layer of wind streaks in flow space (phi along the flow, psi across)
float streaks(float phi, float psi, float N, float spd, float seed, float t){
    float y = psi * N;
    float lane = floor(y);
    float fy = fract(y) - 0.5;
    float wid = 0.06 + 0.14 * hash(vec2(lane, seed));
    float line = exp(-fy * fy / (wid * wid));
    float sp = spd * (0.7 + 0.6 * hash(vec2(lane, seed + 1.0)));
    float dash = noise(vec2(phi * (1.2 + hash(vec2(lane, seed + 2.0))) - t * sp, lane * 3.7 + seed));
    dash = smoothstep(0.45, 0.85, dash);
    return line * dash;
}

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float t  = uTime;
    float pl = uPlaying;
    float bass = uBass * pl, mid = uMid * pl, hi = uHigh * pl, beat = uBeat * pl, en = uEnergy * pl;

    vec2 c = vec2(0.0, 0.075);
    vec2 d = q - c;
    // flow from upper-left, sweeping down and right
    float th = -0.42;
    vec2 z = vec2(cos(th) * d.x - sin(th) * d.y, sin(th) * d.x + cos(th) * d.y);
    float R = 0.30;
    float r2 = max(dot(z, z), 1e-4);
    float k = R * R / r2;
    float psi = z.y * (1.0 - k) + 0.035 * log(r2) ;           // stream function (+ slight circulation)
    float phi = z.x * (1.0 + k);                              // velocity potential (along the flow)
    float inside = smoothstep(R * 1.02, R * 0.92, sqrt(r2));
    // a little turbulence so it breathes
    float tw = fbm(q * 2.2 + vec2(-t * 0.08, t * 0.03));
    psi += 0.035 * (tw - 0.5);

    // ---- base: deep crimson, light from above -------------------------------------------
    mediump vec3 col = mix(vec3(0.05, 0.01, 0.02), vec3(0.20, 0.03, 0.04), smoothstep(-0.5, 0.5, q.y));
    col += vec3(0.35, 0.10, 0.04) * exp(-length((q - vec2(-0.35, 0.55)) * vec2(0.8, 1.2)) * 2.2) * 0.6;
    col += vec3(0.25, 0.06, 0.03) * (tw - 0.3) * 0.5;

    // ---- wind streaks ---------------------------------------------------------------------
    float gust = 0.75 + 0.55 * en + 0.35 * beat + 0.12 * sin(t * 0.7);
    float s1 = streaks(phi, psi, 11.0, 0.55 + 0.25 * bass, 1.0, t);
    float s2 = streaks(phi * 1.3, psi + 0.013, 23.0, 0.85 + 0.3 * bass, 7.0, t);
    float s3 = streaks(phi * 0.8, psi - 0.021, 6.0, 0.35, 13.0, t);
    // fade near the calm centre and in the bottom band
    float rr = sqrt(r2);
    float calm = smoothstep(R * 0.98, R * 1.45, rr);
    float low = smoothstep(0.03, 0.24, uv.y);
    vec3 gold = vec3(1.25, 0.78, 0.30), flame = vec3(1.0, 0.28, 0.08), white = vec3(1.3, 1.1, 0.85);
    vec3 w = gold * s1 * (0.55 + 0.6 * mid) + flame * s2 * (0.45 + 0.8 * hi) + white * s3 * 0.35;
    col += w * gust * calm * low;
    // glowing boundary layer hugging the centre
    float rim = exp(-abs(rr - R * 1.05) * 30.0) * (0.10 + 0.20 * en + 0.1 * beat);
    col += vec3(1.0, 0.45, 0.12) * rim * low * (0.6 + 0.4 * streaks(phi, psi, 30.0, 1.0, 21.0, t));

    // ---- embers riding the streamlines ----------------------------------------------------
    vec2 ep = vec2(phi * 7.0 - t * 1.6 * (1.0 + 0.5 * en), psi * 26.0);
    vec2 id = floor(ep), f = fract(ep) - 0.5;
    float hh = hash(id);
    vec2 o = (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * vec2(0.5, 0.4);
    vec2 e = (f - o) * vec2(0.45, 1.0);                       // stretched along the flow
    float ember = step(0.80, hh) * exp(-dot(e, e) * 120.0) * (0.6 + 0.4 * sin(t * 3.0 + hh * 40.0));
    col += vec3(1.4, 0.55, 0.15) * ember * calm * low * (0.5 + 0.9 * hi + 0.4 * beat);

    // inside the eye the air circles slowly and faintly
    float ang = atan(z.y, z.x + 1e-5);
    float sIn = streaks(ang * 1.6 + 0.5 * tw, rr + 0.02 * tw, 22.0, 0.6, 31.0, t);
    col += vec3(1.1, 0.55, 0.22) * sIn * (1.0 - calm) * smoothstep(0.05, 0.25, rr) * (0.10 + 0.10 * en) * low;
    // the calm eye: soft warm light
    col += vec3(0.35, 0.10, 0.05) * exp(-rr * 4.0) * 0.6 * (1.0 + 0.3 * bass);

    // ---- grade ---------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.15);
    col = pow(col, vec3(0.95, 1.02, 1.1));
    col *= 1.0 - 0.45 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.3);
    col *= mix(0.45, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
