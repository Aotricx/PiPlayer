// Earth Globe — PiPlayer object (holiday / Earth Day)
// A sunlit Earth: fbm continents, ocean glint, clouds, night-side city lights,
// polar aurora and atmospheric scattering. A small moon orbits in front/behind.

float hash3(vec3 p){
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x){
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i + vec3(0.0,0.0,0.0)), hash3(i + vec3(1.0,0.0,0.0)), f.x),
                   mix(hash3(i + vec3(0.0,1.0,0.0)), hash3(i + vec3(1.0,1.0,0.0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0.0,0.0,1.0)), hash3(i + vec3(1.0,0.0,1.0)), f.x),
                   mix(hash3(i + vec3(0.0,1.0,1.0)), hash3(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z);
}
float fbm3(vec3 p){
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 3; i++) {
        s += a * noise3(p);
        p = p * 2.03 + vec3(1.7, 9.2, 3.1);
        a *= 0.5;
    }
    return s + 0.03125;
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float r = length(p);
    float pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, high = uHigh * pl;

    float R = 0.295;
    vec3 L = normalize(vec3(-0.78, 0.38, 0.50));      // sun: upper left, a bit in front
    vec2 dir = p / max(r, 1e-4);
    float sunSide = 0.5 + 0.5 * dot(dir, normalize(L.xy));

    // spectrum ripples gently along the atmosphere (mirrored left/right)
    float ang = atan(p.y, p.x + 1e-5);
    float sx = abs(ang) / 3.14159;
    float spec = texture2D(uSpectrum, vec2(0.05 + 0.6 * sx, 0.5)).r * pl;

    float amp = 0.85 + 0.55 * bass + 0.35 * beat + 0.35 * spec;
    vec3 atmLit = mix(vec3(0.10, 0.30, 0.95), vec3(0.42, 0.72, 1.0), sunSide);

    // ---- outer atmosphere glow (fades to 0 well before the square edge)
    float d = max(r - R, 0.0);
    float halo = exp(-d * 42.0) * 0.9 + exp(-d * 11.0) * 0.18;
    halo *= (0.18 + 0.82 * pow(sunSide, 1.6)) * amp;
    halo *= smoothstep(0.485, 0.33, r);
    vec3 glow = atmLit * halo;

    // ---- moon (orbits; hidden when behind the planet)
    float mt = uTime * 0.11 + 1.3;
    vec3 mpos = vec3(cos(mt) * 0.405, sin(mt) * 0.345, sin(mt));
    float mr = 0.021 + 0.004 * mpos.z;
    vec2 md = p - mpos.xy;
    float mdist = length(md);
    vec3 moonCol = vec3(0.0);
    float moonA = 0.0;
    {
        float mz = sqrt(max(mr * mr - mdist * mdist, 0.0));
        vec3 mn = vec3(md, mz) / mr;
        float ml = max(dot(mn, L), 0.0);
        float crater = noise3(vec3(md * 260.0, 3.0));
        moonCol = vec3(0.80, 0.79, 0.76) * (0.04 + 1.1 * ml) * (0.82 + 0.2 * crater);
        moonA = smoothstep(mr + px, mr - px, mdist);
        moonCol += vec3(0.6, 0.7, 0.9) * 0.10 * exp(-max(mdist - mr, 0.0) * 160.0) * smoothstep(0.49, 0.43, length(p));
    }
    float moonFront = step(0.0, mpos.z);

    vec3 planet = vec3(0.0);
    float disc = smoothstep(R + 1.2 * px, R - 1.2 * px, r);
    if (r < R + 2.0 * px) {
        float rr = min(r, R * 0.9999);
        float z = sqrt(max(R * R - rr * rr, 0.0));
        vec3 n = normalize(vec3(p, z));

        // body frame: undo axial tilt, then spin
        float tilt = 0.41;
        float ct = cos(tilt), st = sin(tilt);
        vec3 q = vec3(ct * n.x + st * n.y, -st * n.x + ct * n.y, n.z);
        float spin = uTime * 0.045 + 2.2 + 0.06 * uEnergy * pl;
        float cs = cos(spin), ss = sin(spin);
        q = vec3(cs * q.x - ss * q.z, q.y, ss * q.x + cs * q.z);

        float h = fbm3(q * 1.9 + vec3(3.0, 1.0, 7.0));
        float lat = q.y;
        float landW = 0.006 + 0.02 * (1.0 - n.z);
        float land = smoothstep(0.545 - landW, 0.545 + landW, h);
        float shallow = smoothstep(0.47, 0.545, h);

        // terrain palette
        float elev = clamp((h - 0.545) / 0.2, 0.0, 1.0);
        float desert = smoothstep(0.45, 0.7, noise3(q * 3.1 + 4.0)) * (1.0 - smoothstep(0.25, 0.55, abs(lat)));
        vec3 green = mix(vec3(0.07, 0.17, 0.05), vec3(0.16, 0.25, 0.08), elev);
        vec3 landCol = mix(green, vec3(0.50, 0.38, 0.21), desert * 0.85);
        landCol = mix(landCol, vec3(0.30, 0.24, 0.16), smoothstep(0.55, 1.0, elev));
        float ice = smoothstep(0.90, 0.94, abs(lat) + 0.25 * (h - 0.5));
        vec3 ocean = mix(vec3(0.006, 0.03, 0.11), vec3(0.02, 0.17, 0.30), shallow * shallow);
        vec3 surf = mix(ocean, landCol, land);
        surf = mix(surf, vec3(0.85, 0.90, 0.95), ice);

        // clouds (warped by the land field, drifting)
        vec3 cq = q;
        float cd = uTime * 0.012;
        cq.xz = vec2(cos(cd) * q.x - sin(cd) * q.z, sin(cd) * q.x + cos(cd) * q.z);
        float cl = fbm3(cq * 3.2 + vec3(h * 1.4, 0.0, -h) + vec3(0.0, uTime * 0.01, 0.0));
        float band = 0.75 + 0.25 * cos(lat * 9.0);
        float clouds = smoothstep(0.45, 0.70, cl * band + 0.03);
        clouds *= 0.55 + 0.45 * smoothstep(0.35, 0.65, noise3(cq * 11.0 + 5.0));

        float ndl = dot(n, L);
        float diff = max(ndl, 0.0);
        float day = smoothstep(-0.10, 0.20, ndl);

        mediump vec3 col = surf * (0.02 + 1.35 * diff) * (1.0 - 0.35 * clouds);
        // ocean glint
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float nh = max(dot(n, H), 0.0);
        float wet = (1.0 - land) * (1.0 - ice);
        col += wet * (1.0 - clouds) * (vec3(1.0, 0.90, 0.74) * pow(nh, 160.0) * 0.9 + vec3(0.45, 0.6, 0.85) * pow(nh, 14.0) * 0.16) * day;
        // clouds
        vec3 cloudCol = vec3(1.0, 0.99, 0.97) * (0.02 + 1.15 * diff);
        col = mix(col, cloudCol, clouds * 0.92);
        // warm terminator
        col += vec3(1.0, 0.42, 0.16) * exp(-ndl * ndl * 90.0) * 0.10 * (0.4 + clouds);

        // city lights on the night side
        float night = 1.0 - smoothstep(-0.18, 0.04, ndl);
        float cities = smoothstep(0.62, 0.92, noise3(q * 55.0)) * smoothstep(0.35, 0.7, noise3(q * 7.0 + 11.0));
        cities *= land * (1.0 - ice) * (1.0 - 0.8 * clouds) * night;
        col += vec3(1.0, 0.62, 0.26) * cities * (1.1 + 0.6 * high);


        // atmosphere: rim scattering + limb haze
        float mu = clamp(n.z, 0.0, 1.0);
        float fres = pow(1.0 - mu, 2.6);
        float atmLight = smoothstep(-0.35, 0.45, ndl);
        col = mix(col, atmLit * 0.55 * atmLight, fres * 0.65);
        col += atmLit * fres * (0.10 + 0.75 * atmLight) * amp;
        col += vec3(0.15, 0.30, 0.6) * 0.04 * atmLight;     // blue daylight haze

        planet = col;
    }

    // compose: back-moon -> glow -> planet -> front-moon (premultiplied)
    vec3 rgb = vec3(0.0);
    float a = 0.0;
    float mb = moonA * (1.0 - moonFront);
    rgb = moonCol * mb;
    a = mb;
    rgb = glow + rgb;               // atmosphere is light (additive)
    rgb = planet * disc + rgb * (1.0 - disc);
    a = disc + max(a, clamp(halo * 0.45, 0.0, 0.5)) * (1.0 - disc);
    float mf = moonA * moonFront;
    rgb = moonCol * mf + rgb * (1.0 - mf);
    a = mf + a * (1.0 - mf);
    // faint moonlit halo
    rgb += vec3(0.55, 0.62, 0.8) * 0.12 * exp(-max(mdist - mr, 0.0) * 120.0) * (1.0 - moonA) * (1.0 - disc * (1.0 - moonFront));

    rgb = 1.0 - exp(-rgb * 1.25);
    gl_FragColor = vec4(rgb * uDim, a);
}
