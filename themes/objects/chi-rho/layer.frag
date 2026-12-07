// Chi-Rho — burnished gold Chi-Rho with Alpha and Omega on a deep blue enamel medallion,
// ringed by a gilded laurel wreath. Bass warms a glow behind the letters, a specular glint sweeps
// across the gold (brighter with highs), wreath leaves shimmer with the spectrum around the ring.

#define PI  3.14159265
#define TAU 6.28318531

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
// stroke with flared (serif-like) terminals
float stroke(vec2 p, vec2 a, vec2 b, float w){
  vec2 ba = b - a; float L = length(ba); vec2 dir = ba/L;
  vec2 pa = p - a;
  float s = dot(pa, dir), c = dot(pa, vec2(-dir.y, dir.x));
  float h = clamp(s/L, 0.0, 1.0);
  float flare = smoothstep(0.78, 1.0, abs(2.0*h - 1.0));
  float wd = w*(1.0 + 0.75*flare*flare);
  vec2 q = vec2(abs(c) - wd, abs(s - 0.5*L) - 0.5*L);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.002;
}
float plain(vec2 p, vec2 a, vec2 b, float w){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0);
  return length(pa - ba*h) - w;
}

const float MED_R = 0.300;   // medallion radius
const float WR    = 0.352;   // wreath radius

float glyphs(vec2 p){
  // Chi
  vec2 cc = vec2(0.0, -0.035);
  float d = stroke(p, cc + vec2(-0.145, -0.128), cc + vec2(0.145, 0.128), 0.0175);
  d = min(d, stroke(p, cc + vec2(-0.145, 0.128), cc + vec2(0.145, -0.128), 0.0175));
  // Rho: stem + bowl
  d = min(d, stroke(p, vec2(0.0, -0.250), vec2(0.0, 0.236), 0.0180));
  vec2 c = vec2(0.040, 0.172); float R = 0.060;
  float bowl = p.x > c.x ? abs(length(p - c) - R) : length(vec2(p.x - c.x, abs(p.y - c.y) - R));
  bowl = min(bowl, min(plain(p, vec2(0.0, c.y + R), vec2(c.x, c.y + R), 0.0), plain(p, vec2(0.0, c.y - R), vec2(c.x, c.y - R), 0.0)));
  d = min(d, bowl - 0.0160);
  // Alpha (left)
  vec2 A = vec2(-0.232, -0.035);
  float al = plain(p, A + vec2(0.0, 0.058), A + vec2(-0.044, -0.056), 0.0085);
  al = min(al, plain(p, A + vec2(0.0, 0.058), A + vec2(0.044, -0.056), 0.0085));
  al = min(al, plain(p, A + vec2(-0.024, -0.016), A + vec2(0.024, -0.016), 0.0070));
  al = min(al, plain(p, A + vec2(-0.058, -0.056), A + vec2(-0.032, -0.056), 0.0060));
  al = min(al, plain(p, A + vec2(0.032, -0.056), A + vec2(0.058, -0.056), 0.0060));
  d = min(d, al);
  // Omega (right): open arc + outward feet
  vec2 O = vec2(0.232, -0.030);
  vec2 oq = p - O; float OR = 0.040;
  float gap = 0.80;                                   // half opening angle at the bottom
  float oa = atan(oq.x, -oq.y + 1e-7);                // 0 = straight down
  vec2 e1 = vec2(sin(gap), -cos(gap))*OR;
  float om = abs(oa) > gap ? abs(length(oq) - OR) : min(length(oq - e1), length(oq - vec2(-e1.x, e1.y)));
  om -= 0.0100;
  om = min(om, plain(oq, e1, e1 + vec2(0.030, -0.006), 0.0065));
  om = min(om, plain(oq, vec2(-e1.x, e1.y), vec2(-e1.x - 0.030, e1.y - 0.006), 0.0065));
  d = min(d, om);
  return d;
}

// gold under a soft studio environment
vec3 goldShade(vec3 n, float glint, vec3 tint){
  vec3 R = vec3(2.0*n.z*n.x, 2.0*n.z*n.y, 2.0*n.z*n.z - 1.0);
  float sky = smoothstep(-0.6, 0.9, R.y + 0.25*R.x);
  vec3 env = mix(vec3(0.10, 0.05, 0.02), vec3(1.25, 1.05, 0.80), sky);
  env += vec3(1.4, 1.2, 0.9)*smoothstep(0.80, 0.98, dot(normalize(R), normalize(vec3(-0.45, 0.55, 0.70))));
  env += vec3(0.25, 0.18, 0.10)*(1.0 - n.z)*0.8;
  return tint*env + vec3(1.0, 0.80, 0.50)*glint;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float bass = uBass*play, beat = uBeat*play, en = uEnergy*play, hi = uHigh*play;
  float r = length(p);
  float ang = atan(p.y, p.x + 1e-7);
  vec3 goldT = vec3(1.0, 0.74, 0.36);
  // diagonal glint sweep (one pass every ~9 s)
  float sweepPos = fract(t/9.0)*1.6 - 0.8;
  float sweep = exp(-pow((p.x*0.7 + p.y*0.7 - sweepPos)/0.05, 2.0));

  mediump vec3 col = vec3(0.0); float a = 0.0;

  // ---------- medallion (enamel) ----------
  if (r < MED_R + 0.02) {
    float gd = glyphs(p);
    // enamel: deep lapis with guilloche rays and soft centre light
    // guilloche: fine engraved sunburst + waves, catching light
    float gl = abs(fract(ang*72.0/TAU + 0.02*sin(r*90.0)) - 0.5);
    float guil = smoothstep(0.10, 0.0, gl - 0.0)*0.5 + 0.5*smoothstep(0.35, 0.5, gl);
    vec3 enamel = mix(vec3(0.012, 0.030, 0.13), vec3(0.05, 0.13, 0.48), exp(-r*r*12.0));
    enamel *= 0.80 + 0.30*guil;
    enamel *= 0.92 + 0.16*vnoise(p*80.0);
    // light behind the letters (bass)
    float halo = exp(-max(gd, 0.0)/(0.012 + 0.014*bass));
    enamel = mix(enamel, vec3(1.0, 0.72, 0.32), clamp(halo*(0.10 + 0.05*sin(t*0.6) + 0.40*bass + 0.25*beat), 0.0, 0.8));
    // drop shadow of the letters
    float sh = smoothstep(-0.004, 0.022, glyphs(p + vec2(0.010, -0.013)));
    enamel *= mix(0.45, 1.0, sh);
    // gold letters, bevelled
    vec3 gcol = enamel;
    float la = smoothstep(px*0.5, -px*0.5, gd);
    if (gd < px) {
      vec2 e = vec2(0.0012, 0.0);
      vec2 gr = vec2(glyphs(p + e.xy) - glyphs(p - e.xy), glyphs(p + e.yx) - glyphs(p - e.yx));
      gr /= max(length(gr), 1e-5);
      float ins = clamp(-gd/0.0115, 0.0, 1.0);
      float slope = (1.0 - ins)*(1.0 - ins)*1.9 + 0.08;
      vec3 n = normalize(vec3(gr*slope, 1.0));
      float glint = sweep*(0.5 + 1.2*hi + 0.6*beat)*smoothstep(0.2, 0.9, 1.0 - ins*0.6);
      gcol = goldShade(n, glint, goldT*(0.92 + 0.08*vnoise(p*300.0)));
      gcol *= 1.0 + 0.25*bass;
    }
    vec3 mc = mix(enamel, gcol, la);
    // gilded rim of the medallion
    float rimD = abs(r - MED_R) - 0.0085;
    if (rimD < px) {
      float ins = clamp(-rimD/0.0085, 0.0, 1.0);
      vec2 nr = p/max(r, 1e-4)*sign(r - MED_R);
      vec3 n = normalize(vec3(nr*(1.0 - ins)*1.6, 1.0));
      vec3 rc = goldShade(n, sweep*(0.4 + hi)*0.6, goldT);
      float ra = smoothstep(px*0.5, -px*0.5, rimD);
      mc = mix(mc, rc, ra);
      // beaded inner edge
      float bead = length(vec2(r - (MED_R - 0.016), (fract(ang*96.0/TAU) - 0.5)*TAU/96.0*r)) - 0.0042;
      float ba = smoothstep(px*0.5, -px*0.5, bead);
      vec3 bn = normalize(vec3(vec2(r - (MED_R - 0.016), (fract(ang*96.0/TAU) - 0.5)*TAU/96.0*r)/0.0042, 1.2));
      mc = mix(mc, goldShade(bn, 0.0, goldT)*0.9, ba);
    }
    float ma = smoothstep(MED_R + 0.0085 + px*0.5, MED_R + 0.0085 - px*0.5, r);
    col = mc*ma; a = ma;
  }

  // ---------- laurel wreath ----------
  vec2 m = vec2(abs(p.x), p.y);
  float phi = atan(m.x, -m.y + 1e-7);           // 0 at bottom .. PI at top
  float NL = 15.0; float dphi = PI/NL;
  float best = 1e3; vec3 lcol = vec3(0.0);
  for (int j = -1; j <= 1; j++) {
    float k = floor(phi/dphi) + float(j);
    if (k < 1.0 || k > NL - 2.0) continue;
    float pc = (k + 0.5)*dphi;
    vec2 B = WR*vec2(sin(pc), -cos(pc));
    vec2 T = vec2(cos(pc), sin(pc));            // along the branch (upward)
    vec2 N = vec2(sin(pc), -cos(pc));           // outward
    for (int s = 0; s < 2; s++) {
      float sd = s == 0 ? 1.0 : -1.0;
      vec2 D = normalize(T + sd*0.85*N);
      vec2 C = B + D*0.031;
      vec2 lq = vec2(dot(m - C, D), dot(m - C, vec2(-D.y, D.x)));
      // laurel leaf: pointed ellipse
      float len = 0.034, wid = 0.0125;
      float lf = length(lq/vec2(len, wid)) - 1.0;
      lf = lf*wid*0.9 + 0.003*smoothstep(0.4, 1.0, lq.x/len);
      if (lf < best) {
        best = lf;
        // folded leaf: normal tilts across the midrib
        float acr = clamp(lq.y/wid, -1.0, 1.0);
        vec2 side = vec2(-D.y, D.x);
        vec3 n = normalize(vec3(side*acr*0.75 + D*(lq.x/len)*0.15, 1.0));
        float spk = texture2D(uSpectrum, vec2(0.05 + 0.85*(1.0 - pc/PI), 0.5)).r;
        float glint = sweep*0.7*(0.4 + hi) + play*spk*0.35*smoothstep(0.2, 1.0, acr*sd);
        vec3 tint = mix(goldT, vec3(0.78, 0.80, 0.36), 0.35);
        vec3 c = goldShade(n, glint, tint);
        c *= 0.82 + 0.18*smoothstep(0.0, 0.25, abs(acr));      // midrib groove
        c *= 0.9 + 0.25*play*spk;
        lcol = c;
      }
    }
  }
  // stem
  float stem = abs(length(m) - WR) - 0.0045;
  stem = max(stem, max(0.9*dphi - phi, phi - (NL - 1.3)*dphi));
  if (stem < best) {
    vec2 nr = m/max(length(m), 1e-4)*sign(length(m) - WR);
    lcol = goldShade(normalize(vec3(nr*0.8, 1.0)), 0.0, goldT*0.85);
    best = stem;
  }
  // clasp at the bottom with a ruby
  float clasp = length(p - vec2(0.0, -WR)) - 0.020;
  if (clasp < best) {
    vec2 cq = (p - vec2(0.0, -WR))/0.020;
    float cr = length(cq);
    vec3 n = normalize(vec3(cq*0.9, 1.0));
    vec3 ruby = vec3(0.75, 0.03, 0.08)*(0.5 + 0.9*pow(max(dot(n, normalize(vec3(-0.4, 0.5, 0.75))), 0.0), 6.0)) + vec3(1.0, 0.3, 0.35)*exp(-cr*cr*6.0)*(0.15 + 0.5*beat);
    vec3 setting = goldShade(normalize(vec3(cq*1.4, 1.0)), 0.0, goldT);
    lcol = mix(ruby, setting, smoothstep(0.62, 0.72, cr));
    best = clasp;
  }
  float wa = smoothstep(px*0.5, -px*0.5, best);
  // shadow of the wreath onto nothing (transparent), but darken the medallion edge under leaves
  col = mix(col, lcol, wa);
  a = max(a, wa);

  // ---------- soft golden aura ----------
  float aura = exp(-max(r - 0.30, 0.0)/0.035)*(0.10 + 0.06*sin(t*0.5) + 0.25*en + 0.15*beat);
  aura *= smoothstep(0.49, 0.42, r);
  vec3 glow = vec3(1.0, 0.70, 0.30)*aura*(1.0 - a);
  col = 1.0 - exp(-(col + glow)*1.15);
  float alpha = a + (1.0 - a)*clamp(aura*0.4, 0.0, 1.0);
  gl_FragColor = vec4(col*uDim, alpha);
}
