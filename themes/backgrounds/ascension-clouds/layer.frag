// Ascension Clouds — "a cloud took him out of their sight": looking up from the Mount of
// Olives into billowing clouds that part around a radiant opening of heaven. Clouds are
// fbm density shaped into a ring around the light, lit by sampling the density toward the
// light (silver linings, blue shadowed bodies); light shafts fall through the gaps. The clouds
// rise slowly; the light and its rays swell with the music.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s + 0.03125;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }

vec2 LP = vec2(0.0, 0.40);     // the opening of heaven

float cloudD(vec2 q, float t){
    vec2 rel = q - LP;
    float r = length(rel * vec2(0.85, 1.0));
    // clouds parting around the light, thicker toward the sides and below
    float bias = smoothstep(0.10, 0.75, r) * 0.55 - 0.18;
    vec2 cq = q * vec2(2.1, 2.8) + vec2(0.0, -t * 0.012) + rel * 0.25 * sin(t * 0.05);
    float n = fbm(cq);
    // billowy: sharpen the tops
    return n + bias;
}

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float en = uEnergy * pl, mid = uMid * pl, beat = uBeat * pl, bass = uBass * pl;

    vec2 rel = q - LP;
    float ld = length(rel);
    float swell = 1.0 + 0.30 * en + 0.10 * beat + 0.05 * sin(t * 0.3);

    // ---- sky -----------------------------------------------------------------------------
    mediump vec3 col = mix(vec3(0.10, 0.20, 0.42), vec3(0.04, 0.08, 0.20), smoothstep(-0.4, 0.6, length(q * vec2(0.7, 1.0) - vec2(0.0, 0.1))));
    col = mix(col, vec3(0.55, 0.68, 0.90), exp(-ld * 3.0) * 0.8);
    col += vec3(1.3, 1.15, 0.85) * exp(-ld * 9.0) * 0.9 * swell;
    col += vec3(2.0, 1.8, 1.4) * exp(-ld * 30.0) * swell;

    // ---- clouds ----------------------------------------------------------------------------
    float d0 = cloudD(q, t);
    vec2 toL = rel / max(ld, 1e-3);
    float d1 = cloudD(q - toL * 0.035, t);
    float dens = smoothstep(0.44, 0.60, d0);
    float lit = clamp((d0 - d1) * 7.0 + 0.40, 0.0, 1.0);          // thinner toward the light = lit edge
    float near = exp(-ld * 1.6);
    vec3 shadowC = mix(vec3(0.16, 0.20, 0.34), vec3(0.30, 0.34, 0.50), near);
    vec3 litC = mix(vec3(0.85, 0.85, 0.92), vec3(1.35, 1.22, 0.98), near) * (0.8 + 0.3 * swell);
    vec3 cloud = mix(shadowC, litC, pow(lit, 1.6));
    cloud *= 0.85 + 0.3 * smoothstep(0.5, 0.9, d0);                  // denser cores read brighter
    // silver lining where the cloud edge faces the light
    float edge = smoothstep(0.42, 0.50, d0) * smoothstep(0.62, 0.50, d0);
    cloud += vec3(1.2, 1.1, 0.9) * edge * lit * (0.5 + 1.2 * near) * swell * 0.6;
    col = mix(col, cloud, dens);

    // ---- light shafts falling through the gaps --------------------------------------------
    float ang = atan(rel.x, -rel.y);
    float sh = noise(vec2(ang * 9.0, t * 0.05)) * 0.6 + noise(vec2(ang * 23.0, -t * 0.04)) * 0.4;
    float shaft = smoothstep(0.45, 0.95, sh) * smoothstep(0.0, -0.10, rel.y) * smoothstep(0.06, 0.30, ld) * exp(-ld * 1.4) * (1.0 - 0.6 * dens);
    col += vec3(1.0, 0.95, 0.8) * shaft * (0.18 + 0.30 * mid + 0.12 * beat);

    // ---- Mount of Olives below -------------------------------------------------------------
    float hy = -0.30 + 0.05 * exp(-pow(q.x / 0.6, 2.0)) + 0.012 * noise(vec2(q.x * 7.0, 2.0));
    // olive trees: rounded canopies along the crest
    float tx = q.x * 7.0;
    float tid = floor(tx);
    float th = hash(vec2(tid, 4.0));
    float ox = (hash(vec2(tid, 8.0)) - 0.5) * 0.5;
    vec2 tp = vec2((fract(tx) - 0.5 - ox) / 7.0, q.y - hy - 0.024);
    float sz = 0.020 * (0.7 + 0.6 * th);
    float canopy = min(length((tp - vec2(-0.012, 0.0)) * vec2(1.0, 1.5)) - sz, length((tp - vec2(0.014, 0.004)) * vec2(1.0, 1.6)) - sz * 0.8);
    canopy += 0.007 * (noise(q * 160.0) - 0.4);
    float trunk = max(abs(tp.x + 0.004 * tp.y / 0.03) - 0.003, max(tp.y + 0.004, -0.03 - tp.y));
    float tree = th > 0.55 ? min(canopy, trunk) : 1.0;
    float hillD = min(q.y - hy, tree);
    vec3 hillC = vec3(0.025, 0.035, 0.06) + vec3(0.25, 0.30, 0.45) * exp(-max(-(q.y - hy), 0.0) * 150.0) * 0.25;
    col = mix(col, hillC, fill(hillD, 0.0015));

    // ---- rising motes of light -------------------------------------------------------------
    vec2 g = q * 18.0 + vec2(0.0, -t * 0.12);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float hh = hash(id);
    float mote = step(0.88, hh) * smoothstep(0.08, 0.0, length(f - (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5) * 0.6));
    col += vec3(1.0, 0.95, 0.8) * mote * (0.25 + 0.5 * uHigh * pl) * (0.5 + 0.5 * sin(t * 2.0 + hh * 40.0)) * smoothstep(-0.25, 0.0, q.y);

    // ---- grade ---------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.25);
    col = pow(col, vec3(1.02, 1.0, 0.97));
    col *= 1.0 - 0.40 * pow(length((uv - 0.5) * vec2(1.0, 1.15)), 2.3);
    col *= mix(0.45, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
