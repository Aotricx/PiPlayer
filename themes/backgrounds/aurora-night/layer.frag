// aurora-night — green and violet curtains of the northern lights over a starry sky,
// a pine-fringed shore and a still lake that mirrors them; the curtains ripple with the music.
// Budget: 3 aurora curtains (value noise, no fbm loops > 4 octaves), 1 fbm (4 octaves), 2 star layers.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float vnoise(vec2 p){ return ppNoise(p); }
float noise1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash11(i), hash11(i+1.0), f); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm4(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.03+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

vec3 stars(vec2 uv, float cells, float keep, float px, float t, float tw, float seed){
  vec2 g = uv*cells + seed;
  vec2 id = floor(g), f = fract(g) - 0.5;
  if (hash12(id + seed*1.37) > keep) return vec3(0.0);
  vec2 o = (hash22(id + seed) - 0.5)*0.6;
  vec2 d = f - o;
  float pxc = px*cells;
  float m = hash12(id*1.7 + 3.0);
  float r = pxc*(0.65 + 0.9*m*m*m);
  float b = exp(-dot(d,d)/(r*r)) * (0.10 + 1.4*pow(m, 5.0));
  b *= 1.0 - tw*(0.5 + 0.5*sin(t*(0.8 + 2.0*hash12(id + 4.4)) + hash12(id + 9.1)*6.2832));
  return mix(vec3(0.75,0.85,1.0), vec3(1.0,0.92,0.80), hash12(id + 21.0))*b;
}

// one aurora ribbon: a wavy hem with light streaming upward in fine vertical rays,
// fading in and out along its length
vec3 curtain(vec2 p, float base, float amp, float fr, float seed, float t, float energy, vec3 low, vec3 high){
  float x = p.x;
  float wave = amp*(noise1(x*fr + seed + t*0.05) - 0.5) + amp*0.4*(noise1(x*fr*2.7 + seed*1.3 - t*0.08) - 0.5);
  wave += 0.03*(noise1(x*9.0 + seed + t*0.15) - 0.5);
  float y0 = base + wave;
  float dy = p.y - y0;
  float fold = smoothstep(0.35, 0.80, noise1(x*fr*0.9 + seed*2.1 + t*0.04))*(0.35 + 0.65*smoothstep(0.2, 0.6, noise1(x*fr*2.3 + seed*5.0 - t*0.03)));
  float rays = vnoise(vec2(x*80.0 + seed*13.0 + wave*30.0, t*0.30));
  rays = 0.30 + 0.70*rays*rays;
  float folds = 0.45 + 0.55*noise1(x*fr*6.0 + seed*3.0 - t*0.12);
  float hem = smoothstep(-0.02, 0.0, dy);
  float dyp = max(dy, 0.0);
  float streaks = rays*rays*exp(-dyp*(4.5 - 1.5*energy))*0.75;          // tall faint rays
  float core = exp(-dyp*28.0)*(0.5 + 0.5*rays);                          // bright hem
  float inten = hem*(streaks + core)*folds*fold;
  inten += exp(min(dy, 0.0)*14.0)*(1.0 - hem)*0.22*fold*folds;          // glow spilling below the hem
  float h = clamp(dy*6.0, 0.0, 1.0);
  return mix(low, high, h) * inten;
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying, hi = uHigh*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.23);
  float yb = -0.5*uRes.y/m;
  float lake = yb + 0.24;                             // shoreline height

  // mirror the sky in the lake (with a gentle ripple)
  vec2 p = uv;
  float inLake = step(uv.y, lake);
  if (inLake > 0.5) {
    float dl = lake - uv.y;
    p.y = 2.0*lake - uv.y;
    p.x += 0.0015*sin(uv.y*300.0 + t*1.1)*smoothstep(0.0, 0.05, dl);
  }
  float sy = (p.y - yb)/(uRes.y/m);

  // ---- night sky ----
  mediump vec3 col = mix(vec3(0.020, 0.045, 0.065), vec3(0.004, 0.008, 0.022), smoothstep(0.2, 0.95, sy));
  float tw = 0.18 + 0.5*hi;
  col += stars(p, 110.0, 0.16, px, t, tw*0.5, 5.0)*0.6;
  col += stars(p, 40.0, 0.14, px, t, tw, 23.0)*0.9;

  // ---- aurora: three curtains, green at the hem, violet and crimson above ----
  float glow = 0.80 + 0.12*breathe + 0.45*en + 0.25*bass + 0.10*beat;
  float e = clamp(en*1.2 + 0.2*bass, 0.0, 1.0);
  vec3 green = vec3(0.15, 1.0, 0.55), teal = vec3(0.10, 0.75, 0.85), violet = vec3(0.55, 0.20, 0.95), crimson = vec3(0.85, 0.15, 0.45);
  vec3 a = vec3(0.0);
  a += curtain(p, 0.06 + 0.16*sin(p.x*1.7 + 0.9) + 0.10*p.x, 0.14, 1.3, 1.0, t, e, green, violet) * 1.1;
  a += curtain(p, 0.22 + 0.10*sin(p.x*1.4 + 2.8) - 0.06*p.x, 0.12, 1.7, 7.0, t*1.1, e, teal, crimson) * 0.85;
  // soft diffuse glow and slow large-scale variation
  float big = fbm4(vec2(p.x*0.9 - t*0.01, p.y*0.6 + t*0.004));
  a *= 0.55 + 0.9*big;
  // keep the area behind the centre object a touch quieter
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);
  a *= 0.75 + 0.25*smoothstep(0.05, 0.35, length(p - oc));
  col += a*glow*1.15;
  col += vec3(0.05, 0.25, 0.18)*big*0.10*glow*smoothstep(0.9, 0.3, sy);

  // ---- shore: low hills with a fringe of pines ----
  float x = p.x;
  float hill = lake + 0.02 + 0.07*noise1(x*1.2 + 3.0) + 0.02*noise1(x*4.0);
  float tcell = 0.034;
  float tid = floor(x/tcell);
  float tf = (fract(x/tcell) - 0.5 - 0.25*(hash11(tid + 5.0) - 0.5));
  float edgeK = smoothstep(0.15, 0.85, abs(x)/(0.5*uRes.x/m));
  float th = (0.035 + 0.075*hash11(tid*1.7))*mix(0.55, 1.45, edgeK)*step(mix(0.45, 0.15, edgeK), hash11(tid + 3.0));
  float yr = (p.y - hill)/max(th, 1e-3);
  float tier = 0.62 + 0.38*fract(yr*5.0 + hash11(tid));
  float halfw = 0.5*(1.0 - yr)*tier*0.95;
  float aa = px*1.5;
  float treeIn = (1.0 - smoothstep(halfw*tcell - aa, halfw*tcell + aa, abs(tf)*tcell))*step(0.0, yr)*step(yr, 1.0)*step(0.001, th);
  // a second, smaller row of pines for depth
  float tcell2 = 0.021;
  float tid2 = floor(x/tcell2 + 0.37);
  float tf2 = fract(x/tcell2 + 0.37) - 0.5;
  float th2 = (0.020 + 0.04*hash11(tid2*2.3 + 1.0))*mix(0.7, 1.2, edgeK)*step(0.3, hash11(tid2 + 11.0));
  float yr2 = (p.y - hill + 0.004)/max(th2, 1e-3);
  float halfw2 = 0.5*(1.0 - yr2)*(0.62 + 0.38*fract(yr2*4.0 + hash11(tid2)))*0.95;
  float tree2 = (1.0 - smoothstep(halfw2*tcell2 - aa, halfw2*tcell2 + aa, abs(tf2)*tcell2))*step(0.0, yr2)*step(yr2, 1.0)*step(0.001, th2);
  float isLand = max(max(1.0 - smoothstep(-aa, aa, p.y - hill), treeIn), tree2);
  col = mix(col, vec3(0.006, 0.012, 0.016) + a*0.02, isLand);

  // ---- the lake: darker, slightly blue, reflection fades toward the viewer ----
  if (inLake > 0.5) {
    float dl = lake - uv.y;
    col *= 0.55*exp(-dl*4.0);
    col += vec3(0.02, 0.05, 0.06)*exp(-dl*25.0)*0.3;
    col = mix(col, vec3(0.01, 0.02, 0.025), smoothstep(0.0, 0.002, dl)*smoothstep(0.003, 0.0, dl));   // shoreline
  }

  // ---- grade ----
  col = 1.0 - exp(-col*1.4);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.10), 0.0);
  float bottom = mix(0.40, 1.0, smoothstep(0.0, 0.20, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.6*dot(v, v)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.016;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
