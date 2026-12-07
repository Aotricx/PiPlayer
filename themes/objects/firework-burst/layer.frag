// firework-burst — one big chrysanthemum firework in the centre.
// Two overlapping shell cycles (so the sky is never empty), each with a pistil of a second colour,
// drooping glitter tails and late crackle; on every beat a ring of sparks re-bursts from the core.
// Gold/white, tinted a little toward the album colour. Additive light (premultiplied, low alpha).

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }

vec3 shell(vec2 d, float age, float R, float K, float seed, vec3 c, float px, float t, float trailK){
  float k = 1.0 - exp(-age*2.4);
  float Rc = R*max(k, 0.03);
  float g = 0.018*age*age;
  float s0 = length(d)/Rc;
  vec2 q = d + vec2(0.0, g*min(s0*s0, 1.5));
  float rho = length(q);
  float ang = atan(q.y, q.x + 1e-5);
  float cell = ang/6.28318*K;
  float idx = floor(cell + 0.5);
  float hA = hash(vec2(idx, seed)), hB = hash(vec2(seed + 3.7, idx));
  float fr = cell - idx - (hA - 0.5)*0.5;
  float rHead = Rc*(0.74 + 0.26*hB);
  float perp = abs(fr)*6.28318/K*rho;
  float w = max(0.0022 + 0.0022*exp(-age*2.0), 1.0*px);
  float tl = (0.25 + trailK*0.45*exp(-age*0.9))*rHead;
  float da = rho - rHead;
  float along = da > 0.0 ? exp(-da*da/(w*w*1.2)) : exp(da/(tl*0.5));
  float taper = mix(0.3, 1.0, along);
  float prof = exp(-perp*perp/(w*w*taper*taper));
  float spk = hash(vec2(floor(rho*300.0), idx + seed + floor(t*6.0)));
  float trail = along*prof*(0.5 + 0.9*step(0.7, spk));
  float head = exp(-(da*da + perp*perp)/(w*w*2.2))*smoothstep(0.0, 0.15, age);
  float fade = exp(-age*0.55)*smoothstep(4.6, 3.0, age);
  float tw = hash(vec2(idx + seed, floor(t*7.0)));
  float glit = mix(1.0, 0.15 + 2.4*step(0.5, tw), smoothstep(1.0, 2.0, age));
  vec3 hot = mix(vec3(1.0, 0.96, 0.88), c, smoothstep(0.05, 1.0, age));
  vec3 tailc = mix(hot, c*c*1.1, smoothstep(0.7, 0.0, along));
  float halo = exp(-rho*rho/(Rc*Rc*0.45))*0.07;
  float core = exp(-rho*rho/(0.0006 + Rc*Rc*0.1))*exp(-age*6.0)*0.3;
  return (tailc*trail*0.8 + hot*head*1.5*glit + c*halo)*fade + vec3(1.0, 0.93, 0.82)*core;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.0/uScale;
  float r = length(p);
  float mask = smoothstep(0.495, 0.40, r);
  if (mask <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  float play = uPlaying;

  vec3 art = uArtColor/max(max(uArtColor.r, max(uArtColor.g, uArtColor.b)), 0.05);
  vec3 gold = mix(vec3(1.0, 0.72, 0.34), art*vec3(1.0, 0.85, 0.7), 0.22);
  vec3 champ = vec3(1.0, 0.88, 0.66);
  vec3 silver = vec3(0.82, 0.88, 1.0);

  mediump vec3 col = vec3(0.0);
  float P = 5.2;
  for (int i = 0; i < 2; i++){
    float fi = float(i);
    float tt = t + fi*P*0.5;
    float n = floor(tt/P);
    float age = mod(tt, P);
    float h = hash(vec2(n, fi + 4.0));
    vec2 cen = vec2((hash(vec2(n, fi + 9.0)) - 0.5)*0.05, 0.05 + 0.03*h);
    vec2 d = p - cen;
    float R = 0.32 + 0.04*h + 0.02*uBass*play;
    vec3 cA = mix(gold, champ, step(0.5, h));
    vec3 cB = mix(silver, gold, step(0.5, fract(h*7.3)));
    float bright = (1.05 + 0.35*play)*(1.0 + 0.5*uBeat*play*exp(-age*0.8));
    col += shell(d, age, R, 72.0, n*1.7 + fi*13.0, cA, px, t, 1.0)*bright;
    col += 0.8*shell(d, age, R*0.45, 30.0, n*1.7 + fi*13.0 + 5.0, cB, px, t, 0.4)*bright;
  }

  // beat re-burst: a ring of short spark streaks that races outward as uBeat decays
  float b = uBeat*play;
  if (b > 0.01){
    float rb = 0.07 + 0.25*(1.0 - b);
    vec2 q = p - vec2(0.0, 0.05);
    float rq = length(q);
    float ang = atan(q.y, q.x + 1e-5);
    float cell = ang/6.28318*40.0;
    float fr = fract(cell) - 0.5;
    float perp = abs(fr)*6.28318/40.0*rq;
    float along = exp(-pow(max(rb - rq, 0.0)/0.05, 1.0))*smoothstep(rb + 0.01, rb - 0.005, rq);
    float sp = exp(-perp*perp/(0.0025*0.0025))*along;
    col += mix(vec3(1.0, 0.95, 0.85), gold, 0.4)*sp*b*(1.0 - 0.6*b)*2.2;
    col += gold*exp(-rq*rq/0.006)*b*0.22;
  }

  // falling glitter: twinkling specks drifting down through the burst
  vec2 g = p*vec2(46.0, 46.0) + vec2(0.0, t*1.1);
  vec2 gi = floor(g);
  vec2 gf = fract(g) - 0.5 - (vec2(hash(gi + 1.7), hash(gi + 8.3)) - 0.5)*0.6;
  float gh = hash(gi);
  float tw = 0.5 + 0.5*sin(t*(3.0 + gh*4.0) + gh*30.0);
  float speck = step(0.80, gh)*exp(-dot(gf, gf)*110.0)*tw*tw;
  col += champ*speck*(0.35 + 0.6*uHigh*play)*exp(-r*r*12.0);

  // soft warm bloom behind it all
  col += gold*exp(-r*r*16.0)*(0.09 + 0.08*uEnergy*play);

  col *= mask;
  col = 1.0 - exp(-col*1.3);
  float a = clamp(max(col.r, max(col.g, col.b))*0.35, 0.0, 0.6);
  gl_FragColor = vec4(col*uDim, a);
}
