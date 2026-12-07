// liberty-torch — gilded flame sculpture on a bronze torch, wrapped in a living fire glow.
// SDF shapes, bevel lighting via SDF finite differences, fbm fire, rising embers.

float hash11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s + 0.03125;
}
float g2(float x){ return exp(-x * x); }
float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }

// fake environment reflection for polished metal (warm fire above, dark night around)
vec3 envMetal(vec3 n, float fireI){
  vec3 r = vec3(0.0, 0.0, -1.0) + 2.0 * n.z * n;
  float up = smoothstep(-0.2, 0.9, r.y);
  vec3 e = mix(vec3(0.035, 0.025, 0.02), vec3(0.95, 0.55, 0.22) * fireI, up * up);
  e += vec3(1.0, 0.93, 0.80) * pow(max(dot(r, normalize(vec3(-0.55, 0.45, 0.70))), 0.0), 40.0) * 2.2;
  e += vec3(0.95, 0.62, 0.30) * pow(max(dot(r, normalize(vec3(0.65, 0.15, 0.74))), 0.0), 10.0) * 0.55;
  e += vec3(0.20, 0.17, 0.15) * (0.5 + 0.5 * r.z);
  return e;
}

// one flame tongue: base centre c, height h, half-width w, lean (x offset at the tip)
float tongue(vec2 p, vec2 c, float h, float w, float lean){
  vec2 l = p - c;
  float u = clamp(l.y / h, 0.0, 1.0);
  float x = l.x - lean * u * u;
  float wy = w * pow(1.0 - u, 0.85) * (0.72 + 0.28 * sin(min(u * 4.0, 1.5708)));
  float d = abs(x) - wy;
  d *= 0.75;                                             // approx Lipschitz fix for the taper
  d = max(d, -l.y);
  d = max(d, l.y - h);
  float bulb = length(l - vec2(0.0, w * 0.80)) - w * 1.0;
  return smin(d, bulb, 0.035);
}

// gilded flame sculpture
float flameSD(vec2 p){
  vec2 q = p;
  q.x -= 0.018 * sin(q.y * 14.0 - 0.6) * smoothstep(0.02, 0.2, q.y);   // gentle S-curve
  return tongue(q, vec2(0.0, 0.0), 0.285, 0.100, 0.020) - 0.002;
}
// engraved inner flame lines (relief), returns 0..1 groove mask
float flameGroove(vec2 p){
  vec2 q = p;
  q.x -= 0.018 * sin(q.y * 14.0 - 0.6) * smoothstep(0.02, 0.2, q.y);
  float outer = tongue(q, vec2(0.0, 0.0), 0.285, 0.100, 0.020) - 0.002;
  float g = abs(outer + 0.020);                                   // raised border
  // two flowing lines rising from the base and curling toward the tip
  float u = clamp(q.y / 0.26, 0.0, 1.0);
  float l1 = abs(q.x - (-0.040 + 0.020 * u + 0.040 * u * u)) + 0.03 * smoothstep(0.62, 0.80, u) + 0.03 * smoothstep(0.10, 0.03, q.y);
  g = min(g, l1);
  return 1.0 - smoothstep(0.0, 0.005, g);
}

// torch body (cup + gallery + handle) as a profile of revolution: half-width at height y
float bodyW(float y){
  float w = 0.0;
  // handle (taper) y in [-0.44, -0.15]
  w = mix(0.034, 0.050, smoothstep(-0.44, -0.15, y));
  // decorative rings
  w += 0.010 * g2((y + 0.31) / 0.010);
  w += 0.010 * g2((y + 0.215) / 0.010);
  w += 0.014 * g2((y + 0.43) / 0.014);
  // bowl flaring up to the gallery
  float bowl = smoothstep(-0.16, -0.045, y);
  w = mix(w, 0.128, bowl * bowl);
  // gallery rim band
  if (y > -0.050) w = 0.134;
  return w;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  vec2 p0 = p;                                            // square coords, for the edge fade
  p /= 0.86;                                              // torch fits inside the fade margin
  float t = uTime;
  float pl = uPlaying;
  float bass = uBass * pl, beat = uBeat * pl, en = uEnergy * pl;
  float px = 1.5 / (uScale * 0.86);                               // ~1.5 px AA width

  mediump vec3 col = vec3(0.0);
  float alpha = 0.0;

  // ---------- living fire (behind) ----------
  float lift = 0.06 + 0.13 * bass + 0.05 * en;            // fire leaps with the bass
  vec2 fq = p - vec2(0.0, 0.02);
  float n1 = fbm(vec2(fq.x * 7.0, fq.y * 4.5 - t * 2.1));
  float n2 = fbm(vec2(fq.x * 13.0 + 3.1, fq.y * 9.0 - t * 3.3));
  // fire envelope: wider than the sculpture, tapering upward
  float yy = fq.y / (0.33 + lift);
  float wy = 0.165 * pow(clamp(1.0 - yy, 0.0, 1.0), 0.8) * (0.55 + 0.45 * smoothstep(-0.05, 0.25, yy));
  float sway = 0.020 * sin(t * 1.3 + fq.y * 6.0) * smoothstep(0.0, 0.6, yy);
  float fd = abs(fq.x - sway + (n1 - 0.5) * 0.10 * smoothstep(0.0, 0.4, yy)) - wy;
  float fireMask = smoothstep(0.03, -0.05, fd + (n2 - 0.5) * 0.06) * smoothstep(-0.06, 0.02, fq.y);
  float heat = fireMask * (0.45 + 0.75 * n1) * smoothstep(1.05, 0.2, yy);
  vec3 fireCol = mix(vec3(0.55, 0.06, 0.01), vec3(1.0, 0.42, 0.06), smoothstep(0.15, 0.55, heat));
  fireCol = mix(fireCol, vec3(1.0, 0.86, 0.50), smoothstep(0.55, 1.0, heat));
  vec3 fire = fireCol * heat * (1.1 + 0.6 * bass + 0.5 * beat);

  // soft halo around the flame (breathes with energy)
  vec2 hq = (p - vec2(0.0, 0.11)) * vec2(1.0, 0.8);
  float halo = exp(-dot(hq, hq) * 26.0) * (0.30 + 0.25 * en + 0.25 * beat) + exp(-dot(hq, hq) * 8.0) * 0.10;
  fire += vec3(1.0, 0.55, 0.18) * halo;

  col += fire;
  alpha += clamp(heat * 0.55, 0.0, 0.8);

  // ---------- gilded flame sculpture ----------
  float d = flameSD(p);
  float e = 0.0025;
  vec2 g = vec2(flameSD(p + vec2(e, 0.0)) - d, flameSD(p + vec2(0.0, e)) - d) / e;
  float inside = 1.0 - smoothstep(-px, px, d);
  if (inside > 0.0){
    float bev = 0.030;
    float hgt = clamp(-d / bev, 0.0, 1.0);
    float hgt2 = clamp(-d / 0.075, 0.0, 1.0);
    vec2 slope = g * ((1.0 - hgt) * 2.0 + (1.0 - hgt2) * 0.9);
    // hammered-gold facets following the flame
    float gr = flameGroove(p);
    float gx = flameGroove(p + vec2(0.003, 0.0)) - gr, gy = flameGroove(p + vec2(0.0, 0.003)) - gr;
    vec3 n = normalize(vec3(slope.x - gx * 1.2, slope.y - gy * 1.2, 1.0));
    vec3 L = normalize(vec3(-0.45, 0.55, 0.70));
    vec3 V = vec3(0.0, 0.0, 1.0);
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(n, normalize(L + V)), 0.0), 36.0);
    float rim = pow(1.0 - n.z, 1.5);
    vec3 gold = vec3(1.00, 0.68, 0.26);
    vec3 m = gold * (envMetal(n, 1.0 + 0.5 * bass) * 1.0 + 0.22 * diff);
    m += gold * (0.20 + 0.10 * en + 0.10 * bass) * (0.5 + 0.5 * hgt);   // the gilding glows in its own fire
    m += vec3(1.0, 0.92, 0.70) * spec * 0.5;
    m += vec3(1.0, 0.45, 0.10) * rim * (0.6 + 0.6 * bass);           // fire light wraps the edges
    m *= 0.85 + 0.30 * smoothstep(0.0, 0.25, p.y);                    // brighter toward the tip
    m *= 1.0 - 0.35 * gr;
    m += vec3(1.0, 0.75, 0.40) * 0.25 * beat * hgt;                   // gentle glint on the beat
    col = mix(col, m, inside);
    alpha = mix(alpha, 1.0, inside);
  }

  // ---------- torch body: gallery, bowl, handle ----------
  if (p.y < 0.002 && p.y > -0.465){
    float w = bodyW(p.y);
    float topCap = p.y - (-0.002);
    float bd = max(abs(p.x) - w, topCap);
    bd = max(bd, -0.462 - p.y);
    float bin = 1.0 - smoothstep(-px, px, bd);
    if (bin > 0.0){
      float xr = clamp(p.x / w, -1.0, 1.0);
      vec3 n = normalize(vec3(xr, 0.12, sqrt(max(1.0 - xr * xr, 0.0)) + 0.05));
      vec3 L = normalize(vec3(-0.5, 0.4, 0.75));
      float diff = max(dot(n, L), 0.0);
      float spec = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 24.0);
      vec3 bronze = vec3(0.78, 0.50, 0.26);
      vec3 verd = vec3(0.30, 0.55, 0.46);
      float pat = smoothstep(0.45, 0.80, vnoise(p * vec2(60.0, 28.0)) * 0.6 + vnoise(p * vec2(17.0, 9.0)) * 0.4);
      vec3 base = mix(bronze, verd, pat * 0.35);
      // gallery band: balustrade openings glow with the fire behind
      float gal = step(-0.050, p.y);
      float sx = abs(fract(asin(clamp(xr, -0.999, 0.999)) * 2.6) - 0.5);
      float slats = smoothstep(0.16, 0.06, sx) * smoothstep(-0.040, -0.036, p.y) * smoothstep(-0.010, -0.014, p.y) * (1.0 - abs(xr));
      vec3 m = base * (envMetal(n, 0.75 + 0.4 * bass) + 0.10 * diff);
      // warm uplight from the flame onto the top surfaces
      m += vec3(1.0, 0.50, 0.15) * (0.12 + 0.25 * bass) * smoothstep(-0.22, 0.0, p.y) * (0.5 + 0.5 * n.z);
      m = mix(m, m * 1.15, gal);
      m = mix(m, vec3(1.0, 0.55, 0.16) * (0.55 + 0.5 * n1 + 0.4 * bass), slats * gal);
      // ring grooves on the handle
      float grooves = g2((p.y + 0.15) / 0.004) + g2((p.y + 0.05) / 0.004);
      m *= 1.0 - 0.55 * grooves;
      col = mix(col, m, bin);
      alpha = mix(alpha, 1.0, bin);
    }
  }

  // ---------- bloom over everything near the flame ----------
  vec2 bq = p - vec2(0.0, 0.08);
  col += vec3(1.0, 0.60, 0.22) * exp(-dot(bq, bq) * 60.0) * (0.10 + 0.25 * bass);

  // ---------- embers ----------
  float emb = 0.0;
  for (int i = 0; i < 18; i++){
    float fi = float(i);
    float sp = 0.10 + 0.10 * hash11(fi + 3.0);
    float ph = fract(t * sp + hash11(fi));
    float y = 0.10 + ph * 0.34;
    float x = (hash11(fi + 7.0) - 0.5) * (0.06 + 0.22 * ph) + 0.02 * sin(t * 1.7 + fi * 2.3);
    vec2 dp = p - vec2(x, y);
    float life = sin(3.14159 * ph);
    float tw = 0.6 + 0.4 * sin(t * 9.0 + fi * 4.0);
    emb += life * tw * 0.0000045 / (dot(dp, dp) + 0.0000045) * (0.25 + 0.55 * en + 0.9 * beat);
  }
  col += vec3(1.0, 0.55, 0.15) * emb;
  alpha += emb * 0.15;

  // fade everything before the square edge
  vec2 ap = abs(p0);
  float edge = smoothstep(0.50, 0.42, max(ap.x, ap.y));
  col *= edge; alpha *= edge;

  col = 1.0 - exp(-col * 1.25);                           // tone map
  alpha = clamp(alpha, 0.0, 1.0);
  col = min(col, vec3(1.0));
  gl_FragColor = vec4(col * uDim, alpha);
}
