// Trinity Knot — Trinity Sunday: a triquetra interlaced with a circle, made of ribbons of
// light. Each lobe is drawn from arcs of three circles (the parts of each circle that lie
// inside another), with an over/under weave decided by a depth that alternates along each
// strand. The ribbons are lit as rounded bands; light flows along them, the knot breathes
// with the bass and glows with the energy.

#define PI 3.14159265
#define TAU 6.2831853

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fill(float d, float w){ return clamp(0.5 - 0.5 * d / w, 0.0, 1.0); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }

void main(){
    vec2 p0 = (gl_FragCoord.xy - uCenter) / uScale;
    float px = 1.0 / uScale;
    float t = uTime, pl = uPlaying;
    float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl, hi = uHigh * pl;

    float sc = 1.0 + 0.025 * bass + 0.01 * sin(t * 0.6);
    float rotA = 0.04 * sin(t * 0.2);
    vec2 p = mat2(cos(rotA), sin(rotA), -sin(rotA), cos(rotA)) * (p0 - vec2(0.0, 0.01)) / sc;

    float R = 0.25, A = 0.19, W = 0.015;     // circle radius, centre distance, ribbon half-width
    float RING = 0.188;

    // per strand: distance, depth, along-parameter
    float bestZ = -9.0; float bestD = 1.0; float bestS = 0.0; float bestId = -1.0; float bestAlong = 0.0;
    float cov = 0.0;
    float glowD = 1.0;
    for (int i = 0; i < 3; i++){
        float fi = float(i);
        float ang = PI * 0.5 + fi * TAU / 3.0;
        vec2 c = A * vec2(cos(ang), sin(ang));
        vec2 v = p - c;
        float r = length(v);
        float phi = atan(v.y, v.x) - ang;                       // 0 = pointing outward
        // keep the arc that lies inside one of the other two circles (the lobes)
        vec2 cj = A * vec2(cos(ang + TAU / 3.0), sin(ang + TAU / 3.0));
        vec2 ck = A * vec2(cos(ang - TAU / 3.0), sin(ang - TAU / 3.0));
        vec2 onC = c + R * normalize(v + 1e-5);
        float inside = max(smoothstep(R + 0.6 * W, R - 0.2 * W, length(onC - cj)), smoothstep(R + 0.6 * W, R - 0.2 * W, length(onC - ck)));
        float soft = max(smoothstep(R + 0.08, R - 0.01, length(onC - cj)), smoothstep(R + 0.08, R - 0.01, length(onC - ck)));
        inside = step(0.5, inside);
        float dIn = min(length(p - cj), length(p - ck)) - (R + W);   // clip by the outer edge of the partner strand: mitred tips
        float d = max(abs(r - R) - W, dIn);
        glowD = min(glowD, abs(r - R) + (1.0 - soft) * 0.08);
        float z = sin(phi * 3.0 + 0.0);                          // alternate over/under along the strand
        float m = fill(d, 1.2 * px);
        if (m > 0.0 && z > bestZ){ bestZ = z; bestD = d; bestS = (r - R) / W; bestId = fi; bestAlong = phi; }
        cov = max(cov, m);
    }
    // the encircling ring
    {
        float r = length(p);
        float phi = atan(p.y, p.x);
        float d = abs(r - RING) - W * 0.85;
        glowD = min(glowD, abs(r - RING));
        float z = sin(phi * 6.0 + PI * 0.5) * 0.9;
        float m = fill(d, 1.2 * px);
        if (m > 0.0 && z > bestZ){ bestZ = z; bestD = d; bestS = (r - RING) / (W * 0.85); bestId = 3.0; bestAlong = phi; }
        cov = max(cov, m);
    }

    mediump vec3 col = vec3(0.0);
    float a = 0.0;

    // ---- halo and bloom (light only) -------------------------------------------------------
    float rr = length(p0);
    vec3 glow = vec3(1.0, 0.85, 0.55) * exp(-glowD * 60.0) * (0.35 + 0.35 * en + 0.25 * beat);
    glow += vec3(1.0, 0.82, 0.5) * exp(-rr * 5.5) * (0.20 + 0.25 * en);
    float rays = pow(0.5 + 0.5 * sin(atan(p0.y, p0.x + 1e-5) * 12.0 + t * 0.1), 8.0);
    glow += vec3(1.0, 0.9, 0.7) * rays * exp(-rr * 4.0) * 0.12 * (1.0 + en) * smoothstep(0.15, 0.32, rr);

    if (bestId >= 0.0){
        float m = fill(bestD, 1.2 * px);
        // rounded band: bright core, darker edges; a groove line down the middle
        float s = clamp(bestS, -1.0, 1.0);
        float tube = sqrt(max(1.0 - s * s, 0.0));
        vec3 tint = bestId < 2.5 ? vec3(1.0, 0.82, 0.48) : vec3(1.0, 0.95, 0.86);
        // light flowing along the strand, shaped by the spectrum
        float flow = 0.5 + 0.5 * sin(bestAlong * 4.0 - t * 1.5 + bestId * 2.0);
        float band = spec(0.1 + 0.25 * bestId);
        vec3 c = tint * (0.35 + 0.75 * tube) * (0.85 + 0.35 * flow * (0.4 + band * pl));
        c *= 1.0 - 0.35 * exp(-s * s * 60.0) * 0.6;                    // fine central groove
        c += vec3(1.0, 0.95, 0.85) * pow(tube, 6.0) * 0.35 * (1.0 + 0.6 * beat);
        // shadow from the strand passing over (darken near crossings where this strand is under)
        c *= 0.75 + 0.25 * smoothstep(-0.6, 0.4, bestZ);
        col = c * m;
        a = m;
        // a dark outline makes the weave legible
        col *= 0.55 + 0.45 * smoothstep(0.0, -0.004, bestD);
    }

    // ---- sparkles drifting around ------------------------------------------------------
    vec2 g = p0 * 16.0 + vec2(t * 0.03, -t * 0.05);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float hh = hash(id);
    float sp = step(0.88, hh) * smoothstep(0.07, 0.0, length(f - (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5) * 0.6));
    glow += vec3(1.0, 0.9, 0.7) * sp * (0.4 + 0.5 * sin(t * 2.0 + hh * 40.0)) * (0.3 + 0.8 * hi) * smoothstep(0.45, 0.25, rr);

    glow *= smoothstep(0.5, 0.32, rr);
    glow = 1.0 - exp(-glow * 1.2);
    col = 1.0 - exp(-col * 1.6) + glow * (1.0 - a);
    float edge = smoothstep(0.5, 0.44, max(abs(p0.x), abs(p0.y)));
    col *= edge; a *= edge;
    gl_FragColor = vec4(col * uDim, a);
}
