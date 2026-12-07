// freedom-star — a faceted white-gold five-point star inside a nova burst of fine rays.
// Pyramidal facets (h = 1 - r / boundary(theta)), normals by finite differences.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

// radius of an N-point star polygon boundary in direction th (th measured from +y)
// R outer, rr inner; also returns the perpendicular-distance factor in ef
float starRb(float th, float N, float R, float rr, out float ef){
  float seg = 6.2831853 / N;
  float a = abs(mod(th + seg * 0.5, seg) - seg * 0.5);
  vec2 T = vec2(R, 0.0);
  vec2 V = rr * vec2(cos(seg * 0.5), sin(seg * 0.5));
  vec2 e = V - T;
  vec2 dir = vec2(cos(a), sin(a));
  float den = dir.x * e.y - dir.y * e.x;
  ef = abs(dot(dir, normalize(vec2(e.y, -e.x))));
  return (T.x * e.y - T.y * e.x) / (abs(den) < 1e-5 ? 1e-5 : den);
}

float gR;    // star outer radius (breathing)

float starH(vec2 p){
  float ef;
  float th = atan(p.x, p.y + 1e-6);
  float rb = starRb(th, 5.0, gR, gR * 0.40, ef);
  return 1.0 - length(p) / rb;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float t = uTime;
  float pl = uPlaying;
  float en = uEnergy * pl, bass = uBass * pl, beat = uBeat * pl, hi = uHigh * pl;
  float px = 1.5 / uScale;

  gR = 0.190 * (1.0 + 0.015 * sin(t * 0.7) + 0.025 * bass);
  float r = length(p);
  float th = atan(p.x, p.y + 1e-6);
  vec2 dir = p / max(r, 1e-5);

  mediump vec3 col = vec3(0.0);
  float alpha = 0.0;

  // ---------- halo: soft core + fine nova rays ----------
  float spec = texture2D(uSpectrum, vec2(clamp(abs(th) / 3.14159, 0.02, 0.98), 0.5)).r * pl;
  float nFine = vnoise(dir * 46.0 + vec2(t * 0.05, -t * 0.04));
  float nMid  = vnoise(dir * 13.0 - vec2(t * 0.03, t * 0.02));
  float rays = pow(nFine, 5.0) * 1.6 + pow(nMid, 3.0) * 0.6;
  float rayLen = 0.10 + 0.07 * nMid + 0.07 * en + 0.10 * spec;
  float rr0 = max(r - gR * 0.55, 0.0);
  float rayI = rays * exp(-rr0 / rayLen) * smoothstep(gR * 0.35, gR * 0.9, r);
  float core = exp(-r * r * 30.0) * 0.36 + exp(-r * r * 9.0) * 0.10;
  // solemn days (Memorial Day in May, Veterans Day in November): a quieter halo
  float solemn = (abs(uDate.y - 5.0) < 0.5 || abs(uDate.y - 11.0) < 0.5) ? 0.68 : 1.0;
  float glowAmt = (rayI * 0.32 + core) * (0.75 + 0.35 * en + 0.25 * beat) * solemn;

  // nova burst outline (12 points), slowly turning
  float ef12;
  float th12 = th + t * 0.025;
  float rb12 = starRb(th12, 12.0, 0.315 + 0.012 * bass, 0.255, ef12);
  float d12 = abs(r - rb12) * ef12;
  float fill12 = smoothstep(0.004, -0.004, r - rb12) * smoothstep(0.08, 0.33, r);
  float burst = exp(-d12 * d12 / (0.0016 * 0.0016)) * 0.13 + exp(-d12 / 0.016) * 0.06 + fill12 * 0.05;
  burst *= (0.55 + 0.25 * en + 0.35 * beat) * solemn * solemn * solemn;

  vec3 warm = vec3(1.0, 0.80, 0.48);
  vec3 white = vec3(1.0, 0.96, 0.90);
  col += mix(warm, white, exp(-r * 6.0)) * glowAmt;
  col += vec3(1.0, 0.92, 0.78) * burst;
  alpha += clamp((glowAmt + burst) * 0.22, 0.0, 0.6);

  // ---------- the star ----------
  float h = starH(p);
  float ef5;
  float rb5 = starRb(th, 5.0, gR, gR * 0.40, ef5);
  float dEdge = (r - rb5) * ef5;
  float inside = 1.0 - smoothstep(-px, px, dEdge);
  // edge glow just outside the star
  col += warm * exp(-max(dEdge, 0.0) / 0.010) * 0.35 * (1.0 + 0.6 * beat);

  if (inside > 0.0){
    float e = max(px * 0.8, 0.0008);                      // central differences ~1 px: soft-AA ridges
    float hx = starH(p + vec2(e, 0.0)) - starH(p - vec2(e, 0.0));
    float hy = starH(p + vec2(0.0, e)) - starH(p - vec2(0.0, e));
    float hs = 0.060;                                    // facet height (relative)
    vec3 n = normalize(vec3(-hx / (2.0 * e) * hs, -hy / (2.0 * e) * hs, 1.0));
    vec3 L = normalize(vec3(-0.45, 0.60, 0.65));
    vec3 V = vec3(0.0, 0.0, 1.0);
    float diff = max(dot(n, L), 0.0);
    float sp = pow(max(dot(n, normalize(L + V)), 0.0), 60.0);
    // environment: warm above, cool pearl below
    vec3 rf = vec3(0.0, 0.0, -1.0) + 2.0 * n.z * n;
    vec3 env = mix(vec3(0.62, 0.46, 0.30), vec3(1.0, 0.94, 0.80), smoothstep(-0.5, 0.5, rf.y + 0.4 * (-rf.x)));
    vec3 pearl = mix(vec3(1.0, 0.88, 0.92), vec3(0.88, 0.95, 1.0), clamp(0.5 + 1.5 * n.x, 0.0, 1.0));
    vec3 base = vec3(1.0, 0.88, 0.64);
    vec3 m = base * env * (0.80 + 1.05 * diff) + pearl * 0.15 * (1.0 - diff);
    m += white * sp * 2.2;
    // ridge highlight: a thin bright line along the crest
    m += vec3(1.0, 0.95, 0.85) * 0.6 * pow(max(h, 0.0), 4.0) * (1.0 + 0.6 * beat);   // luminous centre
    m *= 0.92 + 0.18 * en;
    // thin bevelled rim
    float rim = smoothstep(0.10, 0.0, h);
    m = mix(m, m * 0.75 + warm * 0.25, rim);
    col = mix(col, m, inside);
    alpha = mix(alpha, 1.0, inside);
  }

  // sparkle glints on high hats along the burst
  float gl = pow(max(0.0, sin(th12 * 6.0 + 1.0)), 40.0) * exp(-d12 / 0.010) * (0.2 + 0.8 * hi);
  col += white * gl * 0.5;

  // fade before the square edge
  float edge = smoothstep(0.49, 0.36, r);
  col *= edge; alpha *= edge;

  col = 1.0 - exp(-col * 1.35);
  alpha = clamp(alpha, 0.0, 1.0);
  gl_FragColor = vec4(col * uDim, alpha);
}
