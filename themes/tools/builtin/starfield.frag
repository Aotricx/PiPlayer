// Procedural equivalents of FS_STAR and FS_STREAK in orb/orb.c.
float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec3 stars(vec2 px, float height) {
    float cellSize = height / 32.0;
    vec2 grid = px / cellSize;
    vec2 cell = floor(grid);
    float seed = hash(cell + 7.3);
    vec2 jitter = vec2(hash(cell + 22.0), hash(cell + 65.1)) - 0.5;
    vec2 local = fract(grid);
    vec2 center = vec2(0.5) + 0.76 * jitter;
    float size = seed > 0.975 ? 22.0 : (seed > 0.93 ? 13.0 : (seed > 0.7 ? 3.2 : 2.2));
    if (length((px - vec2(uRes.x * 0.5, height * 0.575)) / height) < 0.30) {
        size = min(size, 3.2);
    }
    float d = length(local - center) * cellSize / max(0.75, size * height / 2100.0);
    float halo = smoothstep(4.0, 9.0, size);
    float core = exp(-d * d * mix(9.0, 90.0, halo));
    float fall = max(0.0, 1.0 - d);
    float phase = hash(cell + 37.2);
    float twinkle = 0.70 + 0.30 * sin(uTime * (0.6 + size * 0.18) + phase * 6.2831);
    float brightness = (0.32 + 0.68 * seed * seed) * twinkle * (1.0 + 0.35 * uHigh);
    vec3 tint = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.90, 0.72),
                    smoothstep(0.55, 0.95, fract(phase * 37.17)));
    tint = mix(tint, vec3(dot(tint, vec3(0.33))), 0.5 * core * halo);
    vec2 edge = min(local, 1.0 - local);
    return tint * brightness * (core + fall * fall * 0.42 * halo) * 1.6
           * smoothstep(0.0, 0.05, min(edge.x, edge.y));
}

vec3 shootingStar(vec2 px, float height) {
    float cycle = floor(uTime / 4.5);
    float seed = hash(vec2(cycle, 15.7));
    float age = mod(uTime, 4.5) - (0.55 + 1.4 * seed);
    float life = 0.9 + 0.6 * seed;
    if (age <= 0.0 || age >= life) return vec3(0.0);

    float fade = sin(3.141593 * age / life);
    float width = max(0.6, (1.9 + 0.6 * seed) * height / 1050.0);
    float tailLength = uRes.x * (0.12 + 0.10 * seed) * (0.4 + 0.6 * fade);
    float angle = 0.18 + 0.42 * hash(vec2(cycle, 27.0));
    float side = seed < 0.5 ? 1.0 : -1.0;
    vec2 direction = vec2(side * cos(angle), -sin(angle));
    vec2 start = vec2(mix(0.2, 0.8, hash(vec2(cycle, 92.0))) * uRes.x,
                      mix(0.56, 0.96, seed) * height);
    vec2 delta = px - start - direction * (0.55 + 0.35 * seed + 0.2 * uHigh) * uRes.x * age;
    float back = -dot(delta, direction);
    float across = dot(delta, vec2(-direction.y, direction.x)) / width;
    if (back < -4.0 * width || back > tailLength || abs(across) > 4.0) return vec3(0.0);

    float t = clamp(back / tailLength, 0.0, 1.0);
    float taper = mix(1.0, 0.25, t);
    float distanceSquared = across * across / (taper * taper);
    float line = exp(-distanceSquared / 1.2);
    float glow = 0.35 * exp(-distanceSquared / 7.0);
    float along = pow(1.0 - t, 1.7) * smoothstep(-width, width * 1.5, back);
    vec2 headDistance = vec2(back / width, across);
    float head = exp(-dot(headDistance, headDistance) / 5.0);
    vec3 tail = mix(vec3(0.50, 0.68, 1.0), vec3(0.95, 0.97, 1.0), pow(1.0 - t, 3.0));
    return (tail * (line * 1.15 + glow) * along + vec3(1.0, 0.97, 0.92) * head * 1.4) * fade;
}

void main() {
    vec2 px = gl_FragCoord.xy;
    float height = max(uRes.y, 1.0);
    vec3 color = stars(px, height) + shootingStar(px, height);
    color *= mix(0.40, 1.0, smoothstep(0.0, 0.17, px.y / height));
    gl_FragColor = vec4((1.0 - exp(-color * 1.4)) * uDim, 1.0);
}
