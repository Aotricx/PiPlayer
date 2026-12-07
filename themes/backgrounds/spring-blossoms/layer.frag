// Spring Blossoms — cherry branches with blossom clusters, drifting petals, soft dawn sky.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float sdSegT(vec2 p, vec2 a, vec2 b, float ra, float rb){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h) - mix(ra, rb, h); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
// branches entering from the upper corners (q space, x mirrored per side)
float branches(vec2 q, float W){
  vec2 p = vec2((W - abs(q.x))*min(0.8/W, 1.3), q.y + 0.07);   // branch reach scales with the aspect                 // distance from the side edge
  float side = q.x < 0.0 ? 0.0 : 1.0;
  float o = side*0.07;
  float d = 1e3;
  d = min(d, sdSegT(p, vec2(-0.05, 0.42 - o), vec2(0.20, 0.36 - o), 0.020, 0.014));
  d = min(d, sdSegT(p, vec2(0.20, 0.36 - o), vec2(0.42, 0.40 - o), 0.014, 0.008));
  d = min(d, sdSegT(p, vec2(0.42, 0.40 - o), vec2(0.58, 0.47 - o), 0.008, 0.003));
  d = min(d, sdSegT(p, vec2(0.20, 0.36 - o), vec2(0.30, 0.24 - o), 0.010, 0.005));
  d = min(d, sdSegT(p, vec2(0.30, 0.24 - o), vec2(0.40, 0.20 - o), 0.005, 0.002));
  d = min(d, sdSegT(p, vec2(0.08, 0.39 - o), vec2(0.12, 0.52), 0.011, 0.005));
  d = min(d, sdSegT(p, vec2(0.42, 0.40 - o), vec2(0.47, 0.30 - o), 0.005, 0.002));
  return d;
}
// five-petal blossom
vec4 blossom(vec2 f, float sz, float h, float t){
  vec2 v = rot(h*6.28 + 0.2*sin(t*0.8 + h*10.0))*f;
  float r = length(v)/sz;
  float a = atan(v.y, v.x + 1e-5);
  float pet = 0.70 + 0.30*abs(cos(a*2.5)) - 0.12*pow(abs(sin(a*2.5)), 8.0);
  float m = smoothstep(pet, pet - 0.10, r);
  vec3 c = mix(vec3(1.0,0.93,0.95), vec3(1.0,0.62,0.78), smoothstep(0.1, 0.9, r));
  c = mix(c, vec3(0.95,0.35,0.55), smoothstep(0.22, 0.0, r));   // pink heart
  c += vec3(1.0,0.85,0.4)*smoothstep(0.12, 0.05, abs(r - 0.28))*step(0.5, fract(a*0.8 + 0.5))*0.4;
  return vec4(c, m);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float W = 0.5*uRes.x/m;
  float t = uTime;
  float aa = 1.5/m;
  // --- dawn sky
  mediump vec3 col = mix(vec3(1.00,0.74,0.62), vec3(0.86,0.66,0.84), smoothstep(0.22, 0.50, uv.y));
  col = mix(col, vec3(0.42,0.56,0.90), smoothstep(0.45, 1.0, uv.y));
  // sun haze + soft rays
  vec2 sp = vec2(-0.15*W, 0.32);
  float sd = length(q - sp);
  col += vec3(1.0,0.9,0.75)*exp(-sd/0.30)*0.35;
  float ang = atan(q.y - sp.y, q.x - sp.x);
  col += vec3(1.0,0.92,0.8)*pow(noise(vec2(ang*5.0, t*0.05)), 4.0)*exp(-sd/0.5)*0.08;
  // distant hills / blurred meadow
  float hz = -0.20 + 0.04*noise(vec2(q.x*2.5, 1.0)) + 0.02*noise(vec2(q.x*7.0, 3.0));
  float hill = smoothstep(0.02, -0.02, q.y - hz);
  col = mix(col, vec3(0.66,0.62,0.82), hill*0.85);
  float hz2 = -0.30 + 0.05*noise(vec2(q.x*1.8 + 4.0, 2.0));
  float hill2 = smoothstep(0.015, -0.015, q.y - hz2);
  col = mix(col, mix(vec3(0.30,0.46,0.36), vec3(0.42,0.52,0.50), smoothstep(-0.05, 0.0, q.y - hz2)), hill2);
  // out-of-focus blossom bokeh far away
  vec2 bg = q*7.0 + vec2(t*0.01, 0.0);
  vec2 bid = floor(bg);
  vec2 bf = fract(bg) - 0.5;
  float bh = hash(bid);
  float bk = smoothstep(0.32, 0.28, length(bf - (vec2(hash(bid+1.1), hash(bid+2.2)) - 0.5)*0.3))*step(0.6, bh);
  col = mix(col, vec3(1.0,0.78,0.86), bk*0.25*smoothstep(-0.1, 0.4, q.y));

  // --- branches
  float bd = branches(q, W);
  float bm = smoothstep(aa, -aa, bd);
  vec3 bc = vec3(0.20,0.11,0.10)*(0.7 + 0.3*noise(q*90.0));
  col = mix(col, bc, bm);
  // --- blossom clusters along the branches (cell grid, flowers near the wood)
  for (int L = 0; L < 2; L++) {
    float sc = 17.0 + float(L)*9.0;
    vec2 g = q*sc + float(L)*0.5;
    vec2 base = floor(g - 0.5);
    for (int j = 0; j < 4; j++) {
      vec2 id = base + vec2(mod(float(j), 2.0), floor(float(j)/2.0));
      vec2 ctr = (id + 0.5 - float(L)*0.5)/sc;
      float h = hash(id + float(L)*13.0);
      vec2 fpos = ctr + (vec2(hash(id+3.1), hash(id+4.7)) - 0.5)*0.7/sc;
      float near = branches(fpos, W);
      float sway = 0.002*sin(t*0.9 + ctr.x*8.0)*(1.0 + 2.0*uMid*uPlaying);
      if (near < 0.035 - float(L)*0.012 && h > 0.12) {
        vec4 b = blossom(q - fpos - vec2(sway, 0.0), (0.62 + 0.3*h)/sc, h, t);
        b.rgb *= 0.86 + 0.14*float(L) + 0.08*uBeat*uPlaying;
        b.rgb *= 0.9 + 0.1*h;
        col = mix(col, b.rgb, b.a);
      }
    }
  }
  // --- falling petals (three depths), tumbling as they fall
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 5.0 + fl*4.0;
    float spd = 0.10 + 0.05*fl;
    vec2 g = q*sc + vec2(t*spd*sc*0.9, t*spd*sc);
    g.x += sin(g.y*0.7 + fl)*0.5*(1.0 + uMid*uPlaying);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash(id + fl*7.7);
    if (h < 0.45) {
      vec2 c = (vec2(hash(id + 1.3), hash(id + 2.9)) - 0.5)*0.5;
      vec2 v = f - c;
      float spin = t*(1.0 + 2.0*h) + h*20.0;
      v = rot(spin*0.6)*v;
      v.x /= 0.35 + 0.65*abs(cos(spin));            // tumbling
      float pr = 0.10 + 0.03*h;
      float pd = length(v*vec2(1.0, 1.7)) - pr;
      pd += 0.03*smoothstep(0.0, 0.1, -v.y)*smoothstep(0.02, 0.0, abs(v.x)); // notch
      float blur = fl == 0.0 ? 0.05 : 0.012;
      float pm = smoothstep(blur, -blur, pd);
      vec3 pc = mix(vec3(1.0,0.72,0.82), vec3(1.0,0.9,0.93), 0.5 + 0.5*cos(spin));
      col = mix(col, pc, pm*(fl == 0.0 ? 0.55 : 0.9));
    }
  }
  // grade: dark bottom, warm centre glow, vignette
  col = mix(col, col*vec3(0.55,0.45,0.6), smoothstep(0.25, 0.0, uv.y));
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.2, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.55*dot(vq, vq);
  col *= 0.92 + 0.08*uEnergy*uPlaying;
  col = 1.0 - exp(-col*1.6);
  col = pow(col, vec3(1.08));
  gl_FragColor = vec4(col*uDim, 1.0);
}
