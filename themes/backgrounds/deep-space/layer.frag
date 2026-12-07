// deep-space — rich nebula clouds, parallax stars, a soft light behind the centre.
// Budget: 4 fbm calls (5 octaves), 3 star layers (1 cell each), 6 hero stars.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

// one parallax star layer: one star candidate per cell
vec3 stars(vec2 uv, float cells, float keep, float px, float t, float tw, float seed){
  vec2 g = uv*cells + seed;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash12(id + seed*1.37);
  if (h > keep) return vec3(0.0);
  vec2 o = (hash22(id + seed) - 0.5)*0.6;
  vec2 d = f - o;
  float pxc = px*cells;                         // one pixel in cell units
  float m = hash12(id*1.7 + 3.0);
  float r = pxc*(0.65 + 0.9*m*m*m);
  float b = exp(-dot(d,d)/(r*r)) * (0.08 + 1.6*pow(m, 6.0));
  float ph = hash12(id + 9.1)*6.2832, fr = 0.7 + 2.0*hash12(id + 4.4);
  b *= 1.0 - tw*(0.5 + 0.5*sin(t*fr + ph));
  float temp = hash12(id + 21.0);
  vec3 c = mix(vec3(0.65,0.78,1.0), vec3(1.0,0.86,0.70), temp);
  c = mix(c, vec3(1.0), 0.4);
  return c*b;
}

// bright star with diffraction spikes
vec3 spikeStar(vec2 uv, vec2 pos, float s, vec3 tint, float px){
  vec2 d = uv - pos;
  float r2 = dot(d,d);
  float core = exp(-r2/(px*px*2.2)) + 0.3*exp(-r2/(s*s*0.00012));
  float halo = exp(-sqrt(r2)/(s*0.012))*0.30;
  vec2 a = abs(d);
  float w = px*0.9;
  float sp = exp(-a.y/w)*exp(-a.x/(s*0.035)) + exp(-a.x/w)*exp(-a.y/(s*0.035));
  float sp2 = (exp(-abs(d.x-d.y)*0.7071/w)*exp(-(a.x+a.y)*0.7071/(s*0.014)) +
               exp(-abs(d.x+d.y)*0.7071/w)*exp(-abs(d.x-d.y)*0.7071/(s*0.014)));
  return tint*(core*1.6 + halo + sp*0.9 + sp2*0.25);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);          // where the object sits
  vec2 dc = uv - oc;
  float rc = length(dc);

  float bass = uBass*uPlaying, en = uEnergy*uPlaying, hi = uHigh*uPlaying, beat = uBeat*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.37);

  // ---- nebula (4 fbm calls) ----
  vec2 drift = vec2(t*0.0045, t*0.0016);
  vec2 p = uv*1.45 + drift + vec2(2.3, 7.9);
  vec2 q = vec2(fbm(p + vec2(0.0, t*0.006)), fbm(p*1.1 + vec2(5.2, 1.3) - vec2(t*0.005, 0.0)));
  float n = fbm(p*1.6 + 2.6*q + vec2(t*0.008, -t*0.004));
  float dust = fbm(p*3.1 + 1.4*q + vec2(11.7, 4.2));

  // large-scale structure: a sweeping diagonal band of cloud, thinner around the centre
  float band = dot(uv - vec2(0.0, 0.03), normalize(vec2(-0.45, 1.0)));
  float bandMask = exp(-band*band*4.0);
  float dens = smoothstep(0.42, 0.95, n + 0.16*(dust - 0.5) + 0.30*bandMask - 0.16 + 0.22*(q.x-0.5));
  float lane = smoothstep(0.50, 0.74, dust);
  dens *= 1.0 - 0.85*lane*smoothstep(0.1, 0.6, dens + 0.15);                // dark dust lanes
  float calm = mix(0.6, 1.0, smoothstep(0.05, 0.40, rc));
  dens *= calm;
  float fil = 1.0 - abs(2.0*dust - 1.0); fil = fil*fil*fil*fil;             // bright filaments on cloud edges
  fil *= smoothstep(0.05, 0.35, dens) * (1.0 - smoothstep(0.6, 0.95, dens));

  vec3 indigo  = vec3(0.07, 0.04, 0.24);
  vec3 magenta = vec3(0.72, 0.06, 0.46);
  vec3 teal    = vec3(0.04, 0.50, 0.60);
  vec3 gold    = vec3(1.00, 0.68, 0.30);
  float hueT = smoothstep(0.30, 0.70, q.y + 0.18*uv.x);
  float lit = exp(-rc*rc*6.0);                                     // light source illuminating nearby gas
  // Hubble-ish grade: teal outskirts, magenta bodies, gold cores
  vec3 neb = mix(teal, magenta, smoothstep(0.15, 0.65, dens*0.9 + (0.5-hueT)*0.7));
  neb = mix(neb, gold, clamp(smoothstep(0.6, 1.0, dens)*0.55 + lit*0.5*smoothstep(0.05, 0.6, dens), 0.0, 1.0));
  neb = mix(neb, vec3(1.0, 0.92, 0.85), smoothstep(0.85, 1.0, dens)*0.35);

  float glow = 0.80 + 0.10*breathe + 0.45*en + 0.30*bass + 0.12*beat;
  mediump vec3 col = neb * pow(dens, 1.5) * 0.80 * glow;
  col += mix(vec3(0.95, 0.55, 0.85), vec3(0.45, 0.95, 1.0), hueT) * fil * 0.22 * glow;
  // faint diffuse gas everywhere so it never reads as flat black
  col += indigo * (0.10 + 0.45*n*n) * (0.6 + 0.4*bandMask);
  col += mix(magenta, teal, hueT) * 0.035 * smoothstep(0.4, 0.8, n) * (1.0 - lane);

  // ---- stars (parallax) ----
  float tw = 0.18 + 0.55*hi;
  float starMask = (1.0 - 0.85*smoothstep(0.35, 0.9, dens)) * mix(0.35, 1.0, smoothstep(0.05, 0.30, rc));
  vec3 s = stars(uv + drift*0.4, 110.0, 0.06 + 0.40*bandMask, px, t, tw*0.6, 1.0)*0.55;
  s += stars(uv + drift*0.9, 55.0, 0.08 + 0.28*bandMask, px, t, tw, 17.0)*0.85;
  s += stars(uv + drift*1.6, 24.0, 0.14, px, t*1.2, tw, 41.0)*0.9;
  col += s * starMask;

  // hero stars with diffraction spikes, each breathing with a band of the spectrum
  float asp = uRes.x/m*0.5;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 h = hash22(vec2(fi*7.3 + 1.0, fi*3.1 + 5.0));
    vec2 pos = vec2((h.x*2.0 - 1.0)*asp*0.88, mix(-0.28, 0.46, h.y));
    pos.x = sign(pos.x + 0.001)*mix(0.36, asp*0.92, abs(pos.x)/(asp*0.88));  // keep away from centre
    pos += drift*1.6;
    float spec = texture2D(uSpectrum, vec2(0.08 + fi*0.15, 0.5)).r * uPlaying;
    float tws = 0.85 + 0.15*sin(t*(0.9 + fi*0.37) + fi*2.0);
    float sz = (0.55 + 0.6*hash12(h*31.0)) * (tws + 0.55*spec);
    vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.7), hash12(h*13.0));
    col += spikeStar(uv, pos, sz, tint, px) * 0.55 * (0.8 + 0.6*spec);
  }

  // ---- light source behind the centre ----
  float pulse = 1.0 + 0.12*breathe + 0.45*bass + 0.30*beat;
  float ang = atan(dc.y, dc.x + 1e-5);
  float rays = 0.55 + (0.25*sin(ang*7.0 + sin(ang*3.0 + t*0.07)*1.6) + 0.20*sin(ang*13.0 - t*0.05))*smoothstep(0.04, 0.22, rc);
  col += vec3(1.0, 0.95, 0.88) * exp(-rc*rc*260.0) * 0.45 * pulse;
  col += vec3(1.0, 0.84, 0.62) * exp(-rc*rc*70.0) * (0.20 + 0.06*rays) * pulse;
  col += vec3(0.80, 0.42, 0.85) * exp(-rc*rc*12.0) * (0.06 + 0.05*rays) * pulse;
  col += vec3(0.30, 0.45, 1.00) * exp(-rc*rc*2.5) * 0.03 * pulse;
  // soft cruciform streaks of light (longer vertically)
  vec2 ad = abs(dc);
  float streak = exp(-ad.y/0.0035)*exp(-ad.x/0.12) + exp(-ad.x/0.0035)*exp(-ad.y/0.16);
  streak += 0.5*(exp(-ad.y/0.012)*exp(-ad.x/0.12) + exp(-ad.x/0.012)*exp(-ad.y/0.16));
  streak *= 1.0 - smoothstep(0.12, 0.38, rc);
  col += vec3(1.0, 0.88, 0.70) * streak * 0.10 * pulse;

  // ---- grade ----
  col = 1.0 - exp(-col*1.35);
  col = pow(max(col, 0.0), vec3(0.95, 1.0, 0.98));
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.18), 0.0);
  float bottom = mix(0.38, 1.0, smoothstep(0.0, 0.22, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.55*dot(v, v)*1.6;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
