// heavens-declare — Psalm 19: "The heavens declare the glory of God".
// The Milky Way arcs over quiet hills and a small chapel at late twilight.
// Budget: 3 fbm calls (5 octaves), 3 star layers, cheap 1D hill noise.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float vnoise(vec2 p){ return ppNoise(p); }
float noise1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash11(i), hash11(i+1.0), f); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

vec3 stars(vec2 uv, float cells, float keep, float px, float t, float tw, float seed){
  vec2 g = uv*cells + seed;
  vec2 id = floor(g), f = fract(g) - 0.5;
  if (hash12(id + seed*1.37) > keep) return vec3(0.0);
  vec2 o = (hash22(id + seed) - 0.5)*0.6;
  vec2 d = f - o;
  float pxc = px*cells;
  float m = hash12(id*1.7 + 3.0);
  float r = pxc*(0.7 + 1.0*m*m);
  float b = exp(-dot(d,d)/(r*r)) * (0.12 + 1.4*m*m*m*m);
  float ph = hash12(id + 9.1)*6.2832, fr = 0.8 + 2.2*hash12(id + 4.4);
  b *= 1.0 - tw*(0.5 + 0.5*sin(t*fr + ph));
  vec3 c = mix(vec3(0.70,0.80,1.0), vec3(1.0,0.88,0.74), hash12(id + 21.0));
  return mix(c, vec3(1.0), 0.45)*b;
}

// hill height at x (in uv units)
float hill(float x, float base, float amp, float fr, float seed){
  return base + amp*(0.55*noise1(x*fr + seed) + 0.30*noise1(x*fr*2.3 + seed*1.7) + 0.15*noise1(x*fr*5.1 + seed*0.3));
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float yb = -0.5*uRes.y/m;                       // bottom edge in uv
  float h = uv.y - yb;                            // height above the bottom edge
  float hi = uHigh*uPlaying, en = uEnergy*uPlaying, bass = (0.30*uBass + 1.15*uBeat)*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.31);

  // ---- twilight sky ----
  float sy = clamp(h / (uRes.y/m), 0.0, 1.0);    // 0 bottom .. 1 top
  vec3 sky = mix(vec3(0.05, 0.11, 0.20), vec3(0.008, 0.014, 0.05), smoothstep(0.15, 0.9, sy));
  sky += vec3(0.60, 0.26, 0.07) * exp(-max(sy - 0.25, 0.0)*7.5) * (0.25 + 0.75*smoothstep(0.9, -0.9, uv.x));
  sky += vec3(0.04, 0.10, 0.14) * exp(-max(sy - 0.2, 0.0)*4.0) * 0.7;

  // ---- Milky Way arc (circle centred below the screen) ----
  vec2 C = vec2(0.12, -1.05);
  float R = 1.42;
  vec2 dv = uv - C;
  float dr = length(dv) - R;                     // signed distance across the band
  float along = atan(dv.x, dv.y);                // angle along the arc
  vec2 bp = vec2(along*4.2, dr*6.0);
  float drift = t*0.004;
  float n  = fbm(bp*1.3 + vec2(drift, 0.0));
  float n2 = fbm(bp*3.2 + vec2(n*1.8, drift*2.0) + 7.3);
  float width = 0.13 + 0.05*(n - 0.5);
  float band = exp(-dr*dr/(width*width));
  float ca = (along + 0.66)*1.7;
  float coreW = exp(-ca*ca);                 // brighter galactic core low on the left
  float clumps = smoothstep(0.35, 0.85, n*0.6 + n2*0.6);
  float glowB = band*(0.20 + 1.1*clumps)*(0.55 + 1.1*coreW);
  float rift = smoothstep(0.42, 0.70, n2)*exp(-((dr + 0.012 + 0.05*(n - 0.5))/(width*0.30))*((dr + 0.012 + 0.05*(n - 0.5))/(width*0.30)));
  glowB *= 1.0 - 0.85*rift;
  vec3 mwCol = mix(vec3(0.62, 0.70, 1.0), vec3(1.0, 0.74, 0.48), clamp(coreW*0.9 + 0.25*(n2 - 0.5), 0.0, 1.0));
  float mwPulse = 0.85 + 0.08*breathe + 0.35*en + 0.15*bass;
  mediump vec3 col = sky + mwCol*glowB*0.38*mwPulse;
  col += vec3(0.30, 0.32, 0.65)*exp(-dr*dr/(width*width*6.0))*0.06;   // faint glow around the band
  col += vec3(1.0, 0.82, 0.62)*pow(clumps*band, 3.0)*0.30*mwPulse*(0.4 + coreW);

  // ---- stars: dense inside the band, sparse elsewhere ----
  float tw = 0.20 + 0.55*hi;
  vec3 s = stars(uv, 150.0, 0.03 + 0.80*band*(0.4 + 0.6*clumps), px, t, tw*0.5, 3.0)*0.55;
  s += stars(uv, 70.0, 0.05 + 0.30*band, px, t, tw, 19.0)*0.8;
  s += stars(uv, 26.0, 0.16, px, t*1.2, tw, 37.0)*1.15;
  float skyFade = smoothstep(0.12, 0.38, sy);
  col += s * skyFade * (1.0 - 0.6*rift);

  // ---- hills: far, mid, near (silhouettes with atmospheric haze) ----
  float x = uv.x;
  float hf = hill(x, 0.205, 0.10, 2.2, 11.0);
  float hm = hill(x, 0.135, 0.11, 1.6, 37.0);
  float hn = hill(x, 0.040, 0.13, 1.1, 73.0) + 0.05*smoothstep(0.2, 0.8, x);
  float aa = px*1.5;
  vec3 farC = vec3(0.085, 0.070, 0.13);
  vec3 midC = vec3(0.035, 0.035, 0.08);
  vec3 nearC = vec3(0.010, 0.010, 0.022);
  col = mix(col, farC + vec3(0.10,0.05,0.05)*exp(-(h-hf+0.02)*25.0)*0.4, 1.0 - smoothstep(-aa, aa, h - hf));
  col = mix(col, midC, 1.0 - smoothstep(-aa, aa, h - hm));
  // small chapel with a cross on the near ridge, right of centre
  float cx = 0.36*uRes.x/m + 0.0;
  float ground = hill(cx, 0.040, 0.13, 1.1, 73.0) + 0.05*smoothstep(0.2, 0.8, cx);
  vec2 cp = vec2(x - cx, h - ground);
  float bw = 0.030, bh = 0.030;
  float body = step(abs(cp.x), bw) * step(cp.y, bh) * step(-0.01, cp.y);
  float roof = step(cp.y, bh + 0.022 - abs(cp.x)*0.75) * step(bh - 0.001, cp.y) * step(abs(cp.x), bw + 0.006);
  float tower = step(abs(cp.x + 0.018), 0.008) * step(cp.y, bh + 0.045);
  float crossV = step(abs(cp.x + 0.018), 0.0018) * step(bh + 0.045, cp.y) * step(cp.y, bh + 0.068);
  float crossH = step(abs(cp.x + 0.018), 0.008) * step(abs(cp.y - (bh + 0.060)), 0.0018);
  float chapel = max(max(body, roof), max(tower, max(crossV, crossH)));
  float nearMask = max(1.0 - smoothstep(-aa, aa, h - hn), chapel);
  col = mix(col, nearC, nearMask);
  // warm lit window
  float win = step(abs(cp.x - 0.010), 0.0045) * step(abs(cp.y - 0.014), 0.008);
  col += vec3(1.0, 0.66, 0.30) * win * (0.85 + 0.15*sin(t*1.3)) * 0.9;
  col += vec3(1.0, 0.55, 0.25) * exp(-dot(cp - vec2(0.01, 0.014), cp - vec2(0.01, 0.014))*1800.0) * 0.10;

  // ---- grade ----
  col = 1.0 - exp(-col*1.5);
  col = pow(max(col, 0.0), vec3(0.97, 0.98, 0.94));
  vec2 v = st - 0.5;
  col *= 1.0 - 0.6*dot(v, v)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.016;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
