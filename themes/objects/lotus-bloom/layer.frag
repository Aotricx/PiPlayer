// Lotus Bloom — three rings of petals that open with the music, on rippling water.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
float sdVesica(vec2 p, float r, float d){
  p = abs(p);
  float b = sqrt(max(r*r - d*d, 0.0));
  return ((p.y - b)*d > p.x*b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
// one ring of N petals. returns distance; lp = local petal coords of the nearest petal
float ring(vec2 p, float N, float off, float L, float W, out vec2 lp){
  float th = atan(p.x, p.y + 1e-6);
  float sec = 2.0*PI/N;
  float k = floor((th - off)/sec + 0.5);
  float best = 1e3;
  for (int j = 0; j < 2; j++) {
    float kk = k + (j == 0 ? 0.0 : (fract((th - off)/sec + 0.5) > 0.5 ? 1.0 : -1.0));
    float a = off + kk*sec;
    vec2 q = rot(a)*p;                           // petal points along +y
    q.y -= L*0.5 + 0.012;
    // petal from two circles: half-length L/2, half-width W
    float hb = L*0.5;
    float r = (hb*hb + W*W)/(2.0*W);
    float d = sdVesica(q, r, r - W);
    if (d < best){ best = d; lp = vec2(q.x/W, q.y/hb); }
  }
  return best;
}
vec3 petalShade(float d, vec2 lp, vec3 base, vec3 tip, float depth){
  float t = clamp(lp.y*0.5 + 0.5, 0.0, 1.0);    // 0 base .. 1 tip
  vec3 c = mix(base, tip, smoothstep(0.25, 1.0, t));
  // pseudo-3D: petal curls up along its midline (lit from upper-left)
  float cr = clamp(lp.x, -1.0, 1.0);
  float nx = cr*0.9;
  vec3 n = normalize(vec3(nx, 0.2 - 0.3*t, 1.0));
  float dif = 0.55 + 0.45*dot(n, normalize(vec3(-0.5, 0.5, 0.8)));
  c *= dif;
  c *= 1.0 - 0.18*exp(-abs(lp.x)*12.0)*(1.0 - t);                 // midrib crease
  c += vec3(1.0,0.9,0.95)*0.06*(0.5 + 0.5*sin(lp.x*26.0))*(1.0 - t)*0.6;   // veins
  c += vec3(1.0,0.85,0.92)*exp(d/0.004)*0.25;                     // translucent rim
  c *= depth;
  return c;
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  float t = uTime;
  vec2 c0 = vec2(0.0, 0.02);
  vec2 q = p - c0;
  q.y /= 0.86;                                   // slight perspective (seen from above, tilted)
  q /= 1.22;                                     // overall size
  float r = length(q);
  mediump vec3 col = vec3(0.0);
  float a = 0.0;
  float open = mix(0.55 + 0.05*sin(t*0.4), 0.70 + 0.30*uEnergy, uPlaying) + 0.05*uBass;
  float win = smoothstep(0.49, 0.40, max(abs(p.x), abs(p.y)));
  vec3 art = max(uArtColor, vec3(0.05));

  // --- water ripples (expand slowly; brighter on beats)
  float rp = 0.0;
  for (int i = 0; i < 3; i++) {
    float ph = fract(t*0.12 + float(i)/3.0);
    float rr = 0.20 + ph*0.17;
    rp += exp(-abs(r - rr)/0.004)*(1.0 - ph)*ph*4.0;
  }
  rp *= 0.015 + 0.10*uBass*uPlaying;
  col += vec3(0.55,0.8,1.0)*rp*win;  a += rp*0.15*win;
  // soft reflection/halo on the water
  float halo = exp(-r*r/0.035)*(0.18 + 0.22*uEnergy + 0.2*uBeat*uPlaying);
  col += mix(vec3(1.0,0.45,0.7), art, 0.3)*halo*win;  a += halo*0.25*win;

  // --- petal rings (back to front)
  vec3 pinkD = vec3(0.85,0.22,0.48), pinkL = vec3(1.0,0.62,0.78), white = vec3(1.0,0.92,0.95);
  pinkD = mix(pinkD, art, 0.25);
  float sw = 0.02*sin(t*0.5);
  vec2 lp1, lp2, lp3;
  float L1 = 0.17 + 0.08*open, W1 = 0.060 + 0.012*open;
  float L2 = 0.12 + 0.06*open, W2 = 0.050 + 0.010*open;
  float L3 = 0.07 + 0.05*open, W3 = 0.040 + 0.008*open;
  float d1 = ring(q, 8.0, 0.0 + sw, L1, W1, lp1);
  float d2 = ring(q, 8.0, PI/8.0 - sw*0.5, L2, W2, lp2);
  float d3 = ring(q, 6.0, 0.3 + sw, L3, W3, lp3);
  // shadows cast by upper rings
  float sh2 = smoothstep(-0.01, 0.03, d2);
  float sh3 = smoothstep(-0.01, 0.025, d3);

  float m1 = smoothstep(px, -px, d1);
  vec3 c1 = petalShade(d1, lp1, mix(white, pinkL, 0.5), pinkD, 0.75)*(0.5 + 0.5*sh2);
  col = mix(col, c1, m1);  a = mix(a, 1.0, m1);
  float m2 = smoothstep(px, -px, d2);
  vec3 c2 = petalShade(d2, lp2, white, mix(pinkL, pinkD, 0.5), 0.92)*(0.55 + 0.45*sh3);
  col = mix(col, c2, m2);  a = mix(a, 1.0, m2);
  float m3 = smoothstep(px, -px, d3);
  vec3 c3 = petalShade(d3, lp3, white, pinkL, 1.05);
  col = mix(col, c3, m3);  a = mix(a, 1.0, m3);

  // --- seed pod with stamen glow
  float pr = 0.045 + 0.006*uBass;
  float pd = r - pr;
  float pm = smoothstep(px, -px, pd);
  vec3 pc = mix(vec3(1.0,0.85,0.35), vec3(0.85,0.6,0.15), smoothstep(0.0, pr, r));
  // seed dots
  vec2 sq = q*55.0;
  vec2 sid = floor(sq);
  float sdot = length(fract(sq) - 0.5) - 0.18;
  pc *= 1.0 - 0.35*smoothstep(0.05, -0.05, sdot)*step(0.3, hash(sid));
  pc += vec3(1.0,0.9,0.6)*(0.2 + 0.6*uBeat*uPlaying)*exp(-r/0.03);
  col = mix(col, pc, pm);  a = mix(a, 1.0, pm);
  // stamens: glowing ring of tiny filaments around the pod
  float sa = atan(q.x, q.y + 1e-6);
  float st = (0.5 + 0.5*cos(sa*24.0))*exp(-abs(r - pr - 0.012)/0.006)*(1.0 - pm);
  col += vec3(1.0,0.8,0.3)*st*0.7*(0.6 + 0.6*uMid*uPlaying);

  // --- pollen motes drifting up (react to highs)
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float ph = fract(t*0.07 + hash(vec2(fi, 1.0)));
    vec2 mp = vec2((hash(vec2(fi, 2.0)) - 0.5)*0.5 + 0.03*sin(t*0.6 + fi), -0.05 + ph*0.42);
    float md = length(p - c0 - mp);
    float mb = exp(-md/0.004)*sin(ph*PI)*(0.4 + 0.9*uHigh*uPlaying);
    col += vec3(1.0,0.85,0.6)*mb;  a += mb*0.2;
  }

  col *= win;  a *= win;
  col = 1.0 - exp(-col*1.35);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
