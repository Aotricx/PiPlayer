// Darkened Sky — Good Friday: "darkness came over the whole land ... the sun's light failed".
// A slow churning storm under an eclipsed sun with a pale corona; distant lightning flickers
// inside the clouds (and now and then a bolt) on the beat. A low blood-dark glow on the horizon
// behind the hill of Golgotha and the far walls of Jerusalem. Reactions are deliberately subdued.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; }
    return s + 0.03125;
}
float fbm3(vec2 p){
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++){ s += a * noise(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; }
    return s;
}
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }

void main(){
    float m  = min(uRes.x, uRes.y);
    vec2  uv = gl_FragCoord.xy / uRes;
    vec2  q  = (gl_FragCoord.xy - 0.5 * uRes) / m;
    float hw = 0.5 * uRes.x / m;
    float t  = uTime;
    float pl = uPlaying;
    float beat = uBeat * pl, bass = uBass * pl, en = uEnergy * pl;

    // ---- lightning event: a new place every ~2.5 s, fired by the beat ---------------------
    float slot = floor(t / 2.5);
    float side = hash1(slot * 3.7) < 0.5 ? -1.0 : 1.0;
    vec2  lp   = vec2(side * (0.35 + 0.35 * hash1(slot * 1.3)), 0.12 + 0.22 * hash1(slot * 5.1));
    float idleFl = pow(max(sin(t * 0.37) * sin(t * 1.13 + 1.0) * sin(t * 2.9), 0.0), 3.0) * 1.5; // rare, gentle
    float flash = clamp(beat * (0.55 + 0.45 * hash1(slot * 9.3)) * pl + idleFl * (1.0 - 0.6 * pl), 0.0, 1.0);
    float bolt  = step(0.55, hash1(slot * 2.9)) * flash;

    // ---- eclipsed sun ---------------------------------------------------------------------
    vec2 sunP = vec2(0.0, 0.215);
    float sd = length(q - sunP);
    float R = 0.068;

    // ---- storm clouds (domain-warped) -------------------------------------------------------
    vec2 cp = q * vec2(2.0, 3.4);
    vec2 w = vec2(fbm3(cp + vec2(t * 0.020, 0.0)), fbm3(cp + vec2(5.2, 1.3) - vec2(0.0, t * 0.015)));
    // swirl gently around the darkened sun
    vec2 rel = q - sunP;
    float swirl = 0.35 * exp(-length(rel) * 3.0);
    vec2 sw = vec2(-rel.y, rel.x) * swirl;
    float dens = fbm(cp * 1.3 + w * 1.6 + sw * 3.0 + vec2(t * 0.012, 0.0));
    float dens2 = fbm(cp * 1.3 + w * 1.6 + sw * 3.0 + vec2(t * 0.012, 0.0) + vec2(0.0, 0.05));
    float relief = clamp((dens - dens2) * 9.0 + 0.5, 0.0, 1.0);

    float hgt = q.y;
    vec3 skyTop = vec3(0.012, 0.013, 0.022);
    vec3 skyLow = vec3(0.10, 0.045, 0.06);
    mediump vec3 col = mix(skyLow, skyTop, smoothstep(-0.3, 0.35, hgt));

    // cloud body: dark slate with faint corona-lit edges near the sun
    vec3 cloudDark = vec3(0.030, 0.032, 0.048);
    vec3 cloudLit  = vec3(0.34, 0.34, 0.42);
    float coronaLight = exp(-sd * 4.0);
    float rl = relief * relief;
    vec3 cloud = mix(cloudDark, vec3(0.12, 0.12, 0.155), smoothstep(0.40, 0.80, dens));
    cloud = mix(cloud, cloudLit, rl * (0.35 + 0.65 * coronaLight) * smoothstep(0.45, 0.8, dens));
    cloud += vec3(0.30, 0.09, 0.07) * smoothstep(0.05, -0.25, hgt) * rl * 0.5;   // blood-dark underglow
    float cmask = smoothstep(0.34, 0.62, dens) * smoothstep(-0.30, -0.10, hgt);
    col = mix(col, cloud, cmask);

    // corona + diamond-dim sun behind the cloud veil
    float veil = 1.0 - 0.55 * smoothstep(0.45, 0.8, dens) * smoothstep(0.08, 0.2, sd);
    float ang = atan(rel.y, rel.x + 1e-5);
    float streak = 0.6 + 0.4 * noise(vec2(ang * 7.0, t * 0.05)) * noise(vec2(ang * 17.0, -t * 0.03));
    float corona = exp(-max(sd - R, 0.0) * 28.0) * 0.55 * streak + exp(-max(sd - R, 0.0) * 7.0) * 0.12;
    corona *= 1.0 + 0.15 * bass;
    col += vec3(0.62, 0.66, 0.80) * corona * veil * step(R, sd);
    float ring = exp(-abs(sd - R) * 260.0);
    col += vec3(0.9, 0.85, 0.8) * ring * 0.55 * veil;
    // the moon's disc: near black with faint earthshine
    col = mix(col, vec3(0.012, 0.012, 0.018) + vec3(0.03, 0.03, 0.04) * (1.0 - sd / R), fill(sd - R, 0.0012));

    // ---- lightning: in-cloud glow + optional distant bolt ----------------------------------
    float ld = length((q - lp) * vec2(1.0, 1.4));
    vec3 lc = vec3(0.55, 0.60, 0.85);
    col += lc * flash * exp(-ld * 5.0) * (0.25 + 0.75 * cmask) * (0.5 + relief) * 0.55;
    // bolt from cloud base toward the horizon
    float by = clamp((lp.y - q.y) / (lp.y + 0.24), 0.0, 1.0);
    float bx = lp.x + 0.06 * (noise(vec2(q.y * 9.0, slot)) - 0.5) + 0.025 * (noise(vec2(q.y * 31.0, slot + 4.0)) - 0.5)
             + 0.012 * (noise(vec2(q.y * 90.0, slot + 9.0)) - 0.5) + 0.05 * by * (hash1(slot * 7.7) - 0.5);
    float bd = abs(q.x - bx);
    float inSeg = smoothstep(lp.y, lp.y - 0.08, q.y) * step(-0.24, q.y);
    float boltI = (exp(-bd * 900.0) + 0.25 * exp(-bd * 90.0)) * inSeg * (1.0 - 0.6 * by);
    col += vec3(0.75, 0.80, 1.0) * boltI * bolt * 0.9;

    // ---- rain veils (very faint, slanted) ------------------------------------------------
    float rain = noise(vec2((q.x + q.y * 0.25) * 140.0, q.y * 3.0 + t * 2.0));
    col += vec3(0.06, 0.07, 0.09) * smoothstep(0.72, 1.0, rain) * smoothstep(0.1, -0.2, q.y) * smoothstep(0.25, 0.55, abs(q.x)) * 0.6;

    // ---- horizon: far walls of Jerusalem (left), hill of Golgotha ------------------------
    float glowH = exp(-abs(q.y + 0.24) * 9.0);
    col += vec3(0.22, 0.05, 0.04) * glowH * (0.8 + 0.2 * sin(t * 0.2)) * (1.0 + 0.2 * en);
    // distant walls of Jerusalem with towers and a dome, hazy in the glow
    float wx = q.x + hw;
    float cityM = 1.0 - smoothstep(0.42, 0.56, wx);
    float wallTop = -0.248 + 0.004 * step(0.5, fract(wx * 60.0))
                  + 0.020 * step(abs(fract(wx * 3.1 + 0.2) - 0.5), 0.05)
                  + 0.010 * step(abs(fract(wx * 7.3) - 0.5), 0.06);
    float dome = sqrt(max(0.0009 - pow(wx - 0.30, 2.0), 0.0)) * 1.1 + step(abs(wx - 0.30), 0.03) * 0.012;
    wallTop = max(wallTop, -0.248 + dome);
    wallTop = mix(-0.30, wallTop, cityM);
    col = mix(col, vec3(0.085, 0.035, 0.045), fill(q.y - wallTop, 0.0012));
    // Golgotha hill (centre-right), dark against the glow
    float hill = -0.285 + 0.11 * exp(-pow((q.x - 0.05) * 2.1, 2.0)) + 0.012 * (noise(vec2(q.x * 12.0, 5.0)) - 0.5);
    float hillM = fill(q.y - hill, 0.0015);
    vec3 hillC = vec3(0.022, 0.018, 0.024) + vec3(0.25, 0.08, 0.06) * exp(-max(hill - q.y, 0.0) * 80.0) * 0.4;
    hillC += lc * flash * 0.04 * exp(-max(hill - q.y, 0.0) * 40.0);
    col = mix(col, hillC, hillM);
    // foreground ground
    float fg = -0.34 + 0.015 * noise(vec2(q.x * 4.0, 8.0));
    col = mix(col, vec3(0.012, 0.010, 0.014), fill(q.y - fg, 0.002));

    // global faint flash ambience (subtle, never a full-screen strobe)
    col += lc * flash * 0.018;

    // ---- grade --------------------------------------------------------------------------
    col = 1.0 - exp(-col * 1.6);
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(lum), col, 0.8);
    col *= 1.0 - 0.5 * pow(length((uv - 0.5) * vec2(1.0, 1.2)), 2.2);
    col *= mix(0.55, 1.0, smoothstep(0.0, 0.2, uv.y));
    gl_FragColor = vec4(col * uDim, 1.0);
}
