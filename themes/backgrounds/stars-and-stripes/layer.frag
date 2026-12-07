// stars-and-stripes — a great silk flag rippling in a slow wind, low warm key light.
// Height field = sum of travelling sines; normals by finite differences; silk sheen.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// iq 5-point star SDF (r = outer radius, rf = inner ratio)
float sdStar5(vec2 p, float r, float rf){
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

float gWind;   // phase offset (energy-driven, smooth)
float gAmp;    // amplitude multiplier

// cloth height at flag coords f (hoist units), time t
float clothH(vec2 f, float t){
  float x = f.x, y = f.y;
  float grow = 0.35 + 0.65 * smoothstep(-0.2, 1.6, x);   // flutter grows away from the hoist
  float w = t * 0.9 + gWind;
  float h = 0.0;
  h += 0.085 * sin(x * 3.6 - w * 1.00 + y * 1.1);
  h += 0.050 * sin(x * 5.9 - w * 1.37 - y * 2.6 + 1.7);
  h += 0.030 * sin(x * 2.3 + y * 4.4 - w * 0.61 + 0.6);
  h += 0.016 * sin(x * 10.3 - w * 1.91 + y * 3.7 + 4.1);
  h += 0.007 * sin(x * 17.0 - w * 2.60 - y * 5.3 + 2.3);
  // beat ripple: a quick travelling crease
  h += 0.012 * uBeat * uPlaying * sin(x * 22.0 - t * 9.0 + y * 2.0);
  return h * grow * gAmp;
}

void main(){
  vec2 res = uRes;
  float m = min(res.x, res.y);
  vec2 s = (gl_FragCoord.xy - 0.5 * res) / m;            // screen, y in [-0.5,0.5]
  vec2 uv = gl_FragCoord.xy / res;
  float t = uTime;

  gWind = 1.6 * uEnergy * uPlaying;
  gAmp = 1.0 + 0.45 * uEnergy * uPlaying + 0.25 * uBass * uPlaying;

  // flag placement: slight diagonal hang, hoist 1.12 screen heights tall
  float ang = -0.075;
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(ca * s.x - sa * s.y, sa * s.x + ca * s.y);
  vec2 f = vec2((r.x + 0.5 * res.x / m) / 1.12 + 0.22, r.y / 1.12 + 0.50);

  // finite-difference normal of the height field
  float e = 0.004;
  float h0 = clothH(f, t);
  float hx = clothH(f + vec2(e, 0.0), t);
  float hy = clothH(f + vec2(0.0, e), t);
  vec3 n = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));

  // fabric displacement (folds drag the pattern)
  vec2 fd = f + vec2(0.0, h0 * 0.55) + n.xy * 0.010;

  float px = 1.6 / (1.12 * m);                           // ~1.5 px in flag units (soft AA)

  // stripes: 13, top stripe red
  float sy = fd.y * 13.0;
  float sf = fract(sy);
  float sidx = floor(sy);
  float edge = min(sf, 1.0 - sf) / 13.0;
  float isRed = mod(sidx, 2.0) < 0.5 ? 1.0 : 0.0;          // idx 12 (top) red, 0 (bottom) red
  float aa = smoothstep(0.0, px, edge);
  float redAmt = mix(0.5, isRed, aa);

  vec3 cRed   = vec3(0.50, 0.060, 0.075);
  vec3 cWhite = vec3(0.84, 0.77, 0.64);
  vec3 cNavy  = vec3(0.045, 0.070, 0.180);
  vec3 base = mix(cWhite, cRed, redAmt);

  // canton
  float cantonD = max(fd.x - 0.76, 6.0 / 13.0 - fd.y);
  float inCanton = 1.0 - smoothstep(-px, px, cantonD);
  vec3 cant = cNavy;
  // nearest star on the checkerboard lattice (x = 0.063 i, y = 1 - 0.054 (r+1), i + r odd)
  float a = fd.x / 0.063;
  float b = (1.0 - fd.y) / 0.054 - 1.0;
  float i0 = floor(a), r0 = floor(b);
  float dStar = 1.0;
  for (int k = 0; k < 4; k++){
    float di = mod(float(k), 2.0), dr = floor(float(k) / 2.0);
    float ii = i0 + di, rr = r0 + dr;
    if (mod(ii + rr, 2.0) > 0.5 && ii >= 1.0 && ii <= 11.0 && rr >= 0.0 && rr <= 8.0){
      vec2 c = vec2(ii * 0.063, 1.0 - 0.054 * (rr + 1.0));
      dStar = min(dStar, sdStar5(fd - c, 0.0308, 0.40));
    }
  }
  float star = 1.0 - smoothstep(-px * 0.6, px * 0.6, dStar);
  cant = mix(cant, cWhite * 1.05, star);
  base = mix(base, cant, inCanton);

  // weave micro texture
  base *= 0.97 + 0.06 * hash12(floor(fd * 900.0));

  // lighting: warm key from upper left, cool fill, silk sheen
  vec3 L = normalize(vec3(-0.55, 0.55, 0.62));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float diff = max(dot(n, L), 0.0);
  float wrap = 0.5 + 0.5 * dot(n, normalize(vec3(0.4, -0.2, 0.9)));
  float sheen = pow(max(dot(n, H), 0.0), 40.0);
  float ao = clamp(0.62 + h0 * 4.0, 0.22, 1.15);                // troughs sit in shadow

  // spatial key light: a soft pool falling from upper left
  float pool = exp(-dot(s - vec2(-0.45, 0.40), s - vec2(-0.45, 0.40)) * 1.5);
  float pool2 = exp(-dot(s - vec2(0.75, -0.05), s - vec2(0.75, -0.05)) * 3.0);
  float keyI = 0.35 + 1.25 * pool + 0.5 * pool2;

  mediump vec3 col = base * (diff * keyI * vec3(1.05, 0.92, 0.78) + wrap * 0.22 * vec3(0.55, 0.65, 0.9)) * ao;
  col += sheen * keyI * 0.35 * vec3(1.0, 0.88, 0.70) * mix(mix(1.0, 0.5, redAmt), 0.45 + 0.6 * star, inCanton);
  // music: a slow warm breath of light across the cloth
  col *= 1.0 + 0.18 * uEnergy * uPlaying + 0.10 * uBeat * uPlaying * pool;

  // calm centre: soft shadow behind the object
  vec2 oc = (gl_FragCoord.xy - vec2(0.5 * res.x, 0.575 * res.y)) / m;
  float cent = exp(-dot(oc, oc) * 5.0);
  col *= 1.0 - 0.42 * cent;
  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), 0.25 * cent);

  // vignette + darker bottom band
  vec2 vq = uv - 0.5;
  float vig = 1.0 - smoothstep(0.25, 0.95, length(vq * vec2(1.0, 1.15)));
  col *= 0.35 + 0.65 * vig;
  col *= mix(0.30, 1.0, smoothstep(0.02, 0.24, uv.y));

  // tone map + grade
  col = 1.0 - exp(-col * 1.6);
  col = pow(col, vec3(1.05, 1.0, 0.97));
  col += (hash12(gl_FragCoord.xy + fract(t) * 91.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uDim, 1.0);
}
