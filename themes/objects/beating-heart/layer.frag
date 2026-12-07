// beating-heart — glossy ruby heart, lub-dub pulse on beats (idle: calm ~60 bpm)
float dot2(vec2 v){ return dot(v,v); }
float sdHeart(vec2 p){
    p.x = sqrt(p.x * p.x + 0.0009);
    if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355339;
    return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5*max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// heart in object space; returns signed distance in p units
float S;      // heart scale
float heartD(vec2 p){
    vec2 q = p / S;
    q.y += 0.52;
    // slightly plump the lobes
    q.x *= 0.96;
    return sdHeart(q) * S;
}
// puffy height field from the SDF
float heightAt(vec2 p){
    float d = heartD(p);
    float w = 0.30 * S;
    float x = clamp(-d / w, 0.0, 1.0);
    return w * sqrt(x * (2.0 - x));
}
float pulseShape(float dt){
    // lub (strong) + dub (softer) after 0.16 s
    float a = exp(-dt * dt / 0.0016);
    float b = 0.55 * exp(-(dt - 0.17) * (dt - 0.17) / 0.0022);
    return a + b;
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float t = uTime;

    // --- heartbeat envelope ---
    float idleF = fract(t * 1.0);              // 60 bpm
    float idleBeat = pulseShape(idleF - 0.05);
    float musicBeat = 0.0;
    if (uBeat > 0.002) {
        float dt = -0.19 * log(clamp(uBeat/max(0.001, uBeatStrength), 0.001, 1.0));
        musicBeat = pulseShape(dt - 0.02);
    }
    float play = clamp(uPlaying, 0.0, 1.0);
    float beat = mix(idleBeat * 0.7, musicBeat, play);
    float bass = uBass * play;
    S = 0.43 * (1.0 + 0.055 * beat + 0.03 * bass);

    // gentle sway / breathing tilt
    float ang = 0.035 * sin(t * 0.6);
    mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 hp = R * (p - vec2(0.0, 0.0));

    float d = heartD(hp);
    float px = 1.5 / uScale;                    // ~1.5 px AA

    // --- normals via finite differences of the height field ---
    float e = 0.004;
    float h  = heightAt(hp);
    float hx = heightAt(hp + vec2(e, 0.0)) - heightAt(hp - vec2(e, 0.0));
    float hy = heightAt(hp + vec2(0.0, e)) - heightAt(hp - vec2(0.0, e));
    vec3 n = normalize(vec3(-hx, -hy, 2.0 * e));

    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L = normalize(vec3(-0.45, 0.6, 0.75));
    vec3 L2 = normalize(vec3(0.7, -0.3, 0.45));   // warm fill from lower right
    float diff = max(dot(n, L), 0.0);
    float fill = max(dot(n, L2), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(n, H), 0.0), 160.0);
    float spec2 = pow(max(dot(n, normalize(L2 + V)), 0.0), 24.0);
    float fres = pow(1.0 - max(n.z, 0.0), 3.0);

    // depth-based subsurface: thin edges glow brighter red
    float w = 0.30 * S;
    float thick = clamp(h / w, 0.0, 1.0);

    vec3 deep = vec3(0.32, 0.005, 0.03);
    vec3 ruby = vec3(0.95, 0.06, 0.14);
    vec3 pinkish = vec3(1.0, 0.35, 0.42);
    vec3 base = mix(ruby, deep, smoothstep(0.0, 1.0, thick) * 0.55);
    // gradient: brighter top-left
    base *= 0.75 + 0.35 * smoothstep(-0.3, 0.3, hp.y - hp.x * 0.5);

    mediump vec3 col = base * (0.10 + 1.05 * diff * diff + 0.15 * diff) + ruby * 0.35 * fill * vec3(1.0, 0.6, 0.6);
    col += vec3(0.9, 0.12, 0.18) * pow(1.0 - thick, 2.0) * 0.45 * (0.6 + 0.6 * beat);   // subsurface edge
    // clear coat: sharp key highlight + soft-box streak + fill spec
    col += vec3(1.0, 0.95, 0.95) * spec * 1.6;
    float box = smoothstep(0.92, 0.985, dot(n, normalize(vec3(-0.35, 0.45, 0.82))));
    col += vec3(1.0, 0.9, 0.92) * box * 0.35;
    col += vec3(1.0, 0.6, 0.55) * spec2 * 0.25;
    col += pinkish * fres * 0.35;
    // environment reflection: warm studio above, dark floor below
    vec3 rf = reflect(-V, n);
    vec3 env = mix(vec3(0.05, 0.0, 0.01), vec3(1.0, 0.78, 0.8), smoothstep(-0.1, 0.9, rf.y));
    col += env * (0.06 + 0.4 * fres);
    col *= 0.55 + 0.45 * smoothstep(-0.35, 0.15, hp.y);   // soft occlusion toward the tip
    // inner warmth on beat
    col += vec3(1.0, 0.15, 0.2) * beat * 0.25 * thick;

    float inside = 1.0 - smoothstep(-px, px, d);

    // --- glow halo (fades fully before the square edge) ---
    float r = length(p);
    float edgeFade = 1.0 - smoothstep(0.36, 0.48, r);
    float dOut = max(d, 0.0);
    float glowAmt = (0.16 + 0.22 * bass + 0.4 * beat);
    float glow = (exp(-dOut * 14.0) * 0.65 + exp(-dOut * 45.0) * 0.35) * glowAmt * edgeFade;
    vec3 glowCol = mix(vec3(1.0, 0.18, 0.32), vec3(1.0, 0.45, 0.55), 0.3 + 0.3 * uHigh * play);

    // sparkles around the heart on highs
    vec2 g = p * 22.0;
    vec2 cell = floor(g);
    float rnd = hash(cell);
    vec2 sp = cell + 0.5 + 0.35 * vec2(sin(t * 0.7 + rnd * 6.28), cos(t * 0.5 + rnd * 9.0));
    float sd = length(g - sp);
    float tw = 0.5 + 0.5 * sin(t * (1.5 + rnd * 2.0) + rnd * 40.0);
    float spark = step(0.86, rnd) * smoothstep(0.2, 0.0, sd) * tw * (0.25 + 0.9 * uHigh * play);
    spark *= smoothstep(0.0, 0.05, d) * (1.0 - smoothstep(0.08, 0.22, d)) * edgeFade;

    vec3 shade = 1.0 - exp(-col * 1.15);       // tone-map surface
    vec3 glowRGB = glowCol * glow + vec3(1.0, 0.75, 0.8) * spark;
    vec3 rgb = shade * inside + glowRGB * (1.0 - inside);
    float a = inside;
    rgb *= uDim;
    gl_FragColor = vec4(rgb, a);
}
