// Old Rugged Cross — weathered, hand-hewn timbers with checks, grain and knots; three iron
// nails. Lit by a dim warm key from the front and a cold rim from behind (as from an eclipsed
// sun). Surface normals come from finite differences of a wood height field. Solemn: the rim
// and back-glow swell softly with the bass, a faint cold flicker follows the beat.

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

const float CY = 0.165;      // crossbeam height
const float TILT = 0.025;    // crossbeam not quite level

vec2 beamUpCoord(vec2 p){ return vec2(p.x, p.y); }
vec2 beamXCoord(vec2 p){
    vec2 r = p - vec2(0.0, CY);
    float c = cos(TILT), s = sin(TILT);
    return vec2(c * r.x + s * r.y, -s * r.x + c * r.y);
}
// rough-hewn edges
float dUp(vec2 p){
    float e = 0.0045 * (noise(vec2(p.y * 38.0, 1.0)) - 0.5) + 0.0025 * (noise(vec2(p.y * 140.0, 7.0)) - 0.5);
    float d = sdBox(p - vec2(0.0, -0.035), vec2(0.044 + e, 0.43));
    return d + 0.006 * smoothstep(0.37, 0.40, p.y) * noise(vec2(p.x * 80.0, 3.0));
}
float dX(vec2 b){
    float e = 0.004 * (noise(vec2(b.x * 38.0, 4.0)) - 0.5) + 0.0025 * (noise(vec2(b.x * 140.0, 9.0)) - 0.5);
    float d = sdBox(b, vec2(0.255, 0.037 + e));
    return d + 0.006 * smoothstep(0.23, 0.25, abs(b.x)) * noise(vec2(b.y * 80.0, 5.0));
}
// wood height: bevelled edges, grain grooves, drying checks, knots. a = along, c = across
float woodH(float d, float a, float c, float seed){
    float h = 0.010 * smoothstep(0.0, 0.016, -d);
    float wob = noise(vec2(a * 2.5, c * 9.0 + seed)) * 5.0 + noise(vec2(a * 9.0, c * 3.0 + seed)) * 1.5;
    float g = sin(c * 520.0 + wob * 3.0);
    h -= 0.0010 * smoothstep(0.3, 1.0, g);
    h -= 0.0012 * noise(vec2(a * 14.0, c * 300.0));
    float ck = abs(noise(vec2(a * 3.2 + seed, c * 34.0)) - 0.5);
    h -= 0.004 * smoothstep(0.035, 0.0, ck) * smoothstep(0.2, 0.6, noise(vec2(a * 6.0, seed)));
    vec2 kp = vec2(a - (0.12 + seed * 0.07), c * 1.4);
    float kr = length(kp * vec2(0.8, 1.6));
    h -= 0.003 * exp(-kr * kr * 1500.0) - 0.0008 * sin(kr * 420.0) * exp(-kr * 60.0);
    return h;
}

// height of whichever timber covers p (crossbeam in front)
float heightAt(vec2 p, out float dd, out float isX){
    vec2 b = beamXCoord(p);
    float dx = dX(b);
    float du = dUp(p);
    if (dx < 0.0){ isX = 1.0; dd = dx; return woodH(dx, b.x, b.y, 3.0) + 0.006; }
    isX = 0.0; dd = du;
    // shadow cast by the crossbeam onto the upright (just beneath it)
    return woodH(du, p.y, p.x, 0.0);
}

void main(){
    vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl;

    float dd, isX;
    float h0 = heightAt(p, dd, isX);
    float dUnion = min(dUp(p), dX(beamXCoord(p)));
    float m = fill(dUnion, 1.4 * px);

    mediump vec3 col = vec3(0.0);
    float a = 0.0;

    // ---- back glow + cold rim halo (premultiplied light, alpha 0) --------------------------
    float od = max(dUnion, 0.0);
    float bfade = smoothstep(-0.50, -0.30, p.y);
    float rimGlow = exp(-od * 38.0) * 0.30 + exp(-od * 9.0) * 0.07;
    rimGlow *= (0.75 + 0.30 * bass + 0.20 * beat + 0.06 * sin(t * 0.35)) * bfade;
    vec2 cr = p - vec2(0.0, CY);
    float aura = exp(-length(cr * vec2(1.0, 1.25)) * 5.5) * (0.10 + 0.06 * en);
    vec3 glow = vec3(0.58, 0.64, 0.82) * rimGlow + vec3(0.65, 0.60, 0.70) * aura;

    if (m > 0.0){
        float e = 0.0016;
        float d1, d2, i1, i2;
        float hx = heightAt(p + vec2(e, 0.0), d1, i1);
        float hy = heightAt(p + vec2(0.0, e), d2, i2);
        vec3 n = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));

        float along = isX > 0.5 ? beamXCoord(p).x : p.y;
        float across = isX > 0.5 ? beamXCoord(p).y : p.x;
        float tone = noise(vec2(along * 4.0, across * 30.0 + isX * 7.0));
        float streak = noise(vec2(along * 1.2, across * 90.0 + isX * 3.0));
        float fib = noise(vec2(along * 7.0, across * 260.0 + isX * 5.0));
        vec3 wood = mix(vec3(0.17, 0.125, 0.09), vec3(0.34, 0.27, 0.20), tone * 0.6 + fib * 0.4);
        wood = mix(wood, vec3(0.30, 0.29, 0.28), 0.45 * streak);               // silvered by weather
        wood *= 0.8 + 0.35 * fib;
        float groove = clamp(-h0 * 160.0, 0.0, 1.0);

        vec3 Lk = normalize(vec3(-0.5, 0.45, 0.75));
        float dif = max(dot(n, Lk), 0.0);
        vec3 Lr = normalize(vec3(0.0, 0.8, -0.2));          // rim from behind/above
        float rim = pow(clamp(1.0 - n.z, 0.0, 1.0), 1.5) * max(dot(normalize(n.xy + 1e-4), Lr.xy), 0.0);
        rim += exp(-max(-dUnion, 0.0) * 260.0) * 0.6 * smoothstep(-0.1, 0.4, normalize(cr + 1e-4).y);

        vec3 c = wood * (0.16 + 0.75 * dif);
        c *= 1.0 - 0.55 * smoothstep(0.1, 0.8, groove);
        c += vec3(0.55, 0.62, 0.82) * rim * (0.35 + 0.25 * bass + 0.25 * beat);
        c += vec3(0.10, 0.03, 0.03) * max(-n.y, 0.0) * 0.6;                    // faint blood-dark bounce
        // crossbeam casts a soft shadow on the upright just below it
        if (isX < 0.5){
            float sh = smoothstep(0.0, 0.05, -(beamXCoord(p).y + 0.037));
            c *= 0.45 + 0.55 * sh + 0.45 * (1.0 - step(abs(p.x), 0.05));
        }

        // nails: hands and feet
        vec2 nl[3];
        nl[0] = vec2(-0.205, CY - 0.205 * TILT * -1.0);
        nl[1] = vec2(0.205, CY + 0.205 * TILT);
        nl[2] = vec2(0.0, -0.20);
        for (int i = 0; i < 3; i++){
            vec2 np = p - nl[i];
            float dn = sdBox(np, vec2(0.0085)) - 0.003;
            float mn = fill(dn, 1.2 * px);
            vec3 nn = normalize(vec3(np * 60.0, 1.0));
            float nd = max(dot(nn, Lk), 0.0);
            vec3 iron = vec3(0.07, 0.065, 0.06) * (0.4 + 1.2 * nd) + vec3(0.6, 0.65, 0.8) * pow(nd, 12.0) * 0.25;
            // a dark weathered stain running down from each nail
            float st = smoothstep(0.016, 0.0, abs(np.x + 0.004 * sin(np.y * 90.0))) * smoothstep(0.0, -0.01, np.y) * exp(np.y * 14.0);
            c *= 1.0 - 0.45 * st * (1.0 - mn);
            c = mix(c, c * 0.5, smoothstep(0.02, 0.0, dn) * (1.0 - mn));        // recess
            c = mix(c, iron, mn);
        }

        c = 1.0 - exp(-c * 1.5);
        col = c * m;
        a = m;
    }

    // ---- drifting ash/dust motes in the back light -------------------------------------
    vec2 g = p * 16.0 + vec2(t * 0.05, -t * 0.03);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float hh = hash(id);
    vec2 o = (vec2(hash(id + 1.7), hash(id + 4.3)) - 0.5) * 0.6;
    float mote = step(0.86, hh) * smoothstep(0.08, 0.0, length(f - o)) * (0.5 + 0.5 * sin(t * 1.3 + hh * 40.0));
    glow += vec3(0.6, 0.62, 0.72) * mote * 0.35 * exp(-length(cr) * 3.0);

    glow = 1.0 - exp(-glow);
    float edge = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
    col = col + glow * (1.0 - a);
    a *= bfade;
    col *= mix(1.0, bfade, step(0.0, -p.y));       // the foot fades into the ground mist
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
