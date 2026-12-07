// Holy Spirit Dove — a descending dove of white-gold light (head down, wings spread and raised,
// tail fanned above) inside a Bernini-style golden glory. Wings glide slowly when idle and lift
// with the bass; the glory rays follow the spectrum around the circle; beats brighten the halo.

#define PI  3.14159265
#define TAU 6.28318531

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// tapered capsule; returns distance, h (0 root .. 1 tip) and signed across-offset
float sdFeather(vec2 p, vec2 a, vec2 b, float ra, float rb, out float h, out float ac){
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0);
  vec2 d = pa - ba*h;
  vec2 nrm = normalize(vec2(-ba.y, ba.x));
  ac = dot(d, nrm);
  return length(d) - mix(ra, rb, h*h);
}

// Dove in its own space (q.x >= 0 mirrored). Returns SDF; layer = feather-edge distance (for shading),
// part: 0 body/head, 1 wing covert, 2 wing feather, 3 tail; fh/fac: feather coords.
float dove(vec2 q, float lift, out float edge, out float part, out float fh, out float fac){
  vec2 m = vec2(abs(q.x), q.y);
  // body + head + neck
  float body = length((m - vec2(0.0, 0.005))/vec2(0.050, 0.092)) - 1.0; body *= 0.050;
  float head = length(m - vec2(0.0, -0.112)) - 0.040;
  float k = 0.025; float hb = clamp(0.5 + 0.5*(head - body)/k, 0.0, 1.0);
  float bd = mix(head, body, hb) - k*hb*(1.0 - hb);
  float d = bd; edge = -bd; part = 0.0; fh = 0.0; fac = 0.0;
  // wing (rotated about the shoulder by the lift angle)
  vec2 sh = vec2(0.035, 0.020);
  vec2 w = rot(-lift)*(m - sh) + sh;
  float best = 1e3, bedge = 0.0, bh = 0.0, bac = 0.0, bpart = 2.0;
  for (int i = 0; i < 12; i++) {
    float s = float(i)/11.0;
    vec2 root = vec2(0.045 + 0.190*s, 0.030 + 0.080*pow(s, 1.25));
    float an = mix(-1.50, 0.32, pow(s, 0.80));
    float len = 0.110 + 0.105*s*s + 0.02*s;
    vec2 tip = root + len*vec2(cos(an), sin(an));
    float hh, aa;
    float fd = sdFeather(w, root, tip, 0.024 + 0.004*s, 0.021 + 0.002*s, hh, aa);
    if (fd < 0.0 && best >= 0.0) { bedge = -fd; bh = hh; bac = aa; }
    best = min(best, fd);
  }
  // coverts: the arm of the wing, overlapping the feather roots
  float ch, cac;
  float cov = sdFeather(w, vec2(0.02, 0.012), vec2(0.215, 0.112), 0.050, 0.026, ch, cac);
  float cv2 = sdFeather(w, vec2(0.06, 0.0), vec2(0.17, 0.05), 0.040, 0.030, ch, cac);
  cov = min(cov, cv2);
  if (cov < 0.0) { bedge = -cov; bh = ch; bac = cac; bpart = 1.0; }
  best = min(best, cov);
  // tail fan above the body
  float tb = 1e3, tedge = 0.0, th = 0.0, tac = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float an = PI*0.5 - fi*0.17;
    vec2 root = vec2(0.0, 0.055);
    vec2 tip = root + (0.150 - fi*0.012)*vec2(cos(an), sin(an));
    float hh, aa;
    float fd = sdFeather(m, root, tip, 0.020, 0.032, hh, aa);
    if (fd < 0.0 && tb >= 0.0) { tedge = -fd; th = hh; tac = aa; }
    tb = min(tb, fd);
  }
  // compose: body over wings over tail
  if (tb < 0.0 && best >= 0.0 && bd >= 0.0) { edge = tedge; part = 3.0; fh = th; fac = tac; }
  if (best < 0.0 && bd >= 0.0) { edge = bedge; part = bpart; fh = bh; fac = bac; }
  d = min(bd, min(best, tb));
  return d;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float bass = uBass*play, beat = uBeat*play, en = uEnergy*play;

  // ---- glory behind the dove
  vec2 gc = vec2(0.0, 0.02);
  vec2 gp = p - gc;
  float r = length(gp);
  float ang = atan(gp.y, gp.x + 1e-7);
  float NR = 36.0;
  float rf = ang/TAU*NR + 0.5;
  float ri = floor(rf);
  float local = abs(fract(rf) - 0.5)*2.0;           // 0 ray centre .. 1 between rays
  float longRay = mod(ri, 2.0);
  float sx = abs(fract(ri/NR + 0.25) - 0.5)*2.0;    // 0 top .. 1 bottom, mirrored
  float sp = texture2D(uSpectrum, vec2(0.04 + 0.86*sx, 0.5)).r;
  float rlen = (longRay > 0.5 ? 0.43 : 0.33)*(0.90 + 0.05*sin(t*0.4 + ri) + play*(0.04 + 0.10*sp));
  rlen = min(rlen, 0.455);
  float taper = clamp(1.0 - r/rlen, 0.0, 1.0);
  float wdt = (longRay > 0.5 ? 0.42 : 0.30)*taper;
  float ray = smoothstep(wdt + 0.08, wdt - 0.08, local)*smoothstep(0.06, 0.12, r)*taper;
  ray *= 0.55 + 0.45*vnoise(vec2(ri*3.1, r*6.0 - t*0.25));
  vec3 gold = vec3(1.0, 0.72, 0.28);
  vec3 glory = gold*ray*(0.55 + 0.35*play*(sp + 0.4*en));
  // radiant core + halo ring
  glory += vec3(1.0, 0.86, 0.55)*exp(-r*r*28.0)*(0.55 + 0.25*sin(t*0.5) + 0.6*bass + 0.5*beat);
  glory += vec3(1.0, 0.80, 0.45)*exp(-pow((r - 0.215)/0.010, 2.0))*(0.18 + 0.25*en + 0.35*beat);
  // drifting motes of light
  vec2 mq = gp*22.0 + vec2(0.0, t*0.35);
  vec2 mc = floor(mq); vec2 mf = fract(mq) - 0.5;
  float mh = hash12(mc);
  vec2 mo = vec2(hash12(mc + 3.1), hash12(mc + 7.3)) - 0.5;
  float mote = smoothstep(0.09, 0.0, length(mf - mo*0.6))*step(0.86, mh)*smoothstep(0.42, 0.18, r);
  glory += vec3(1.0, 0.9, 0.7)*mote*(0.5 + 0.5*sin(t*1.7 + mh*40.0))*(0.6 + 0.8*play*uHigh);

  // ---- dove
  float bob = 0.008*sin(t*0.45);
  vec2 q = (p - vec2(0.0, 0.035 + bob))/0.86;
  float lift = 0.10*sin(t*0.55) + play*(0.10*bass + 0.05*beat) - 0.02;
  float edge, part, fh, fac;
  float d = dove(q, lift, edge, part, fh, fac)*0.86;
  float a = smoothstep(px*0.5, -px*0.5, d);
  mediump vec3 col = vec3(0.0);
  if (d < 0.01) {
    // feather detail: soft rounded vanes, faint rachis, gilded rims (no hard outlines)
    float rach = exp(-fac*fac/0.000004)*step(1.5, part)*step(part, 2.5)*smoothstep(1.0, 0.5, fh);
    float vane = smoothstep(0.0, 0.022, edge);           // 0 at a feather's rim .. 1 inside
    vec3 white = vec3(1.0, 0.975, 0.93);
    vec3 gilt = vec3(1.0, 0.78, 0.42);
    vec3 c = mix(gilt*0.95, white*1.12, vane);
    // light from within: brightest toward the glory centre, feather tips warmer
    float inner = exp(-length(p - gc)*2.6);
    c *= 0.84 + 0.42*inner;
    c = mix(c, gilt, smoothstep(0.55, 1.0, fh)*0.22*step(1.5, part));
    c = mix(c, vec3(1.0, 0.84, 0.55), rach*0.35);
    if (part > 0.5 && part < 1.5) {
      // coverts: rows of small scalloped feathers along the arm
      vec2 m = vec2(abs(q.x), q.y);
      vec2 sh = vec2(0.035, 0.020);
      vec2 w = rot(-lift)*(m - sh);
      vec2 ax = normalize(vec2(0.195, 0.10));
      vec2 sc = vec2(dot(w, ax), dot(w, vec2(-ax.y, ax.x)))*vec2(42.0, 34.0);
      sc.x += 0.5*mod(floor(sc.y), 2.0);
      vec2 cf = fract(sc) - vec2(0.5, 1.0);
      float arc = abs(length(cf*vec2(1.0, 0.8)) - 0.55);
      c *= 1.0 - 0.10*smoothstep(0.10, 0.0, arc);
    }
    if (part < 0.5) {
      // body volume (top-lit ellipsoid) and soft breast scallops
      vec2 m = vec2(abs(q.x), q.y);
      float e2 = dot((m - vec2(0.0, 0.005))/vec2(0.050, 0.092), (m - vec2(0.0, 0.005))/vec2(0.050, 0.092));
      float hgt = sqrt(max(1.0 - e2, 0.0));
      c *= 0.86 + 0.22*hgt;
      float scl = 0.5 + 0.5*sin(m.x*150.0)*sin(m.y*130.0);
      c *= 0.96 + 0.04*scl;
      float beak = max(length((m - vec2(0.0, -0.152))/vec2(0.010, 0.020)) - 1.0, -m.y - 0.168);
      c = mix(c, vec3(1.0, 0.66, 0.34), smoothstep(0.08, -0.08, beak));
      float eye = length(m - vec2(0.024, -0.116)) - 0.0032;
      c = mix(c, vec3(0.55, 0.38, 0.20), smoothstep(0.003, -0.002, eye)*0.5);
    }
    c *= 0.95 + 0.25*bass + 0.15*beat;
    col = c;
  }
  // luminous bloom around the dove silhouette
  float bloom = exp(-max(d, 0.0)/0.022)*(0.35 + 0.25*en + 0.3*beat);
  vec3 glow = glory*(1.0 - a) + vec3(1.0, 0.88, 0.62)*bloom*(1.0 - a);
  glow *= smoothstep(0.49, 0.43, max(abs(p.x), abs(p.y)))*smoothstep(0.50, 0.42, r);
  vec3 rgb = col*a + glow;
  rgb = 1.0 - exp(-rgb*1.25);
  float alpha = a + (1.0 - a)*clamp(max(rgb.r, max(rgb.g, rgb.b))*0.35, 0.0, 1.0);
  gl_FragColor = vec4(rgb*uDim, alpha);
}
