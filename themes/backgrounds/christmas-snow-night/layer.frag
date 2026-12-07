// Christmas Snow Night — a moonlit winter night: snowy hills, a little chapel and cottages with
// warm windows, snow-laden pines framing the scene and soft snow falling in layers.
// Music: the snowfall swirls on beats and drifts faster with energy; windows glow with the bass.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s/0.875; }

float h11b(float x){ return fract(sin(x*127.1 + 3.7)*43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f); return mix(h11b(i), h11b(i + 1.0), f); }
float fbm1(float x){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a*n1(x); x = x*2.03 + 7.1; a *= 0.5; } return s/0.875; }

float PXU;   // one pixel in uv units

// pine: returns coverage; snow = snow-on-branches mask
float pine(vec2 p, vec2 base, float h, out float snow){
  vec2 q = p - base;
  float yn = q.y/h;
  snow = 0.0;
  if (yn < -0.08 || yn > 1.02) return 0.0;
  float tiers = 5.0;
  float tr = fract(yn*tiers);
  float w = h*0.34*(1.0 - yn)*(0.58 + 0.42*(1.0 - tr)) + h*0.012;
  w *= 0.92 + 0.16*vnoise(vec2(q.y*90.0/h, base.x*10.0));
  float trunk = step(abs(q.x), h*0.018)*step(yn, 0.02);
  float c = smoothstep(w + PXU, w - PXU, abs(q.x))*step(0.0, yn);
  // snow lies on the upper face of each tier
  float scal = 0.05*sin(q.x/h*120.0)*0.5 + 0.04*vnoise(vec2(q.x*80.0/h, yn*20.0));
  snow = c*smoothstep(0.30 + scal, 0.20 + scal, tr)*smoothstep(0.0, 0.03, tr + 0.02);
  return max(c, trunk);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/m;
  vec2 sc = gl_FragCoord.xy/uRes;
  float ax = 0.5*uRes.x/m;
  PXU = 1.0/m;
  float t = uTime;
  float pl = uPlaying;

  // --- sky
  mediump vec3 col = mix(vec3(0.050,0.080,0.170), vec3(0.008,0.014,0.050), smoothstep(-0.15, 0.5, uv.y));
  vec2 moonP = vec2(min(0.58, ax - 0.18), 0.33);
  float md = length(uv - moonP);
  col += vec3(0.55,0.65,0.95)*0.16*exp(-md*7.0) + vec3(0.6,0.7,1.0)*0.06*exp(-md*1.6);
  float moon = smoothstep(0.034, 0.031, md);
  float crater = md < 0.04 ? fbm((uv - moonP)*60.0) : 0.5;
  col = mix(col, vec3(0.92,0.94,1.0)*(0.85 + 0.15*crater), moon);
  // haze band low in the sky
  col += vec3(0.20,0.26,0.45)*0.10*exp(-sq((uv.y + 0.05)/0.12));
  // stars
  vec2 sg = uv*70.0; vec2 sc0 = floor(sg); vec2 sf = fract(sg) - 0.5;
  float sh = h21(sc0);
  vec2 so = vec2(h21(sc0 + 1.3), h21(sc0 + 7.9)) - 0.5;
  float star = smoothstep(0.08, 0.0, length(sf - so*0.7))*step(0.90, sh);
  float tw = 0.6 + 0.4*sin(t*(1.0 + sh*2.0) + sh*50.0);
  col += vec3(0.8,0.85,1.0)*star*tw*smoothstep(-0.05, 0.25, uv.y)*(1.0 - moon)*0.9;

  // --- far snowy hills with a line of tiny pines
  float hy1 = -0.08 + 0.05*fbm1(uv.x*1.6) + 0.02*sin(uv.x*2.0 + 1.0);
  float hill1 = smoothstep(hy1 + PXU, hy1 - PXU, uv.y);
  vec3 snowFar = vec3(0.28,0.34,0.52)*(0.75 + 0.25*smoothstep(hy1 - 0.08, hy1, uv.y));
  col = mix(col, snowFar, hill1);
  float tl = hy1 + 0.012 + 0.018*pow(abs(sin(uv.x*95.0 + 2.0*vnoise(vec2(uv.x*20.0, 2.0)))), 4.0)*step(0.4, vnoise(vec2(uv.x*7.0, 5.0)));
  float trees1 = smoothstep(tl + PXU, tl - PXU, uv.y)*(1.0 - hill1)*step(hy1 - 0.01, uv.y);
  col = mix(col, vec3(0.05,0.07,0.12), trees1*0.9);

  // --- mid hill with the chapel and cottages
  float hy2 = -0.20 + 0.06*fbm1(uv.x*1.1 + 4.0) - 0.03*uv.x*uv.x;
  float hill2 = smoothstep(hy2 + PXU, hy2 - PXU, uv.y);
  float lightSide = 0.75 + 0.25*smoothstep(hy2 - 0.10, hy2, uv.y);
  vec3 snowMid = vec3(0.36,0.42,0.62)*lightSide*(0.92 + 0.08*vnoise(uv*vec2(8.0, 20.0)));
  col = mix(col, snowMid, hill2);

  // chapel (left) — walls, snowy roof, steeple with a cross, warm windows
  float winGlow = 0.85 + 0.25*uBass*pl + 0.05*sin(t*0.7);
  vec3 warm = vec3(1.0, 0.62, 0.26);
  {
    float cx = -min(0.44, ax - 0.24);
    vec2 q = uv - vec2(cx, -0.17);
    float wall = step(abs(q.x), 0.075)*step(0.0, q.y)*step(q.y, 0.065);
    float roof = step(q.y, 0.065 + 0.075 - abs(q.x)*0.95)*step(0.055, q.y)*step(abs(q.x), 0.085);
    vec2 s = q - vec2(-0.045, 0.0);
    float tower = step(abs(s.x), 0.026)*step(0.0, s.y)*step(s.y, 0.15);
    float spire = step(s.y, 0.15 + 0.085 - abs(s.x)*3.2)*step(0.14, s.y);
    float crossV = step(abs(s.x), 0.0028)*step(0.232, s.y)*step(s.y, 0.27);
    float crossH = step(abs(s.x), 0.011)*step(abs(s.y - 0.255), 0.0028);
    float body = max(max(wall, tower), max(roof, spire));
    vec3 bcol = vec3(0.07,0.07,0.11);
    // snow on the roofs
    float rs = roof*smoothstep(0.065 + 0.060 - abs(q.x)*0.95, 0.065 + 0.075 - abs(q.x)*0.95, q.y);
    float ss = spire*smoothstep(0.15 + 0.06 - abs(s.x)*3.2, 0.15 + 0.085 - abs(s.x)*3.2, s.y);
    bcol = mix(bcol, vec3(0.62,0.68,0.85), max(rs, ss));
    col = mix(col, bcol, body);
    col = mix(col, vec3(0.06,0.06,0.09), max(crossV, crossH));
    // windows: arched, warm
    float wx = fract((q.x + 0.075)/0.03) - 0.5;
    float wi = floor((q.x + 0.075)/0.03);
    float win = step(abs(wx), 0.22)*step(0.018, q.y)*step(q.y, 0.045)*step(0.5, wi)*step(wi, 4.5);
    float tw = step(abs(s.x), 0.007)*step(0.085, s.y)*step(s.y, 0.115);
    col = mix(col, warm*1.1*winGlow, max(win, tw));
    col += warm*0.10*winGlow*exp(-sq(length((q - vec2(0.02, 0.03))/vec2(0.16, 0.09))));
    // light spilling on the snow below the windows
    col += warm*0.06*winGlow*exp(-sq(length((q - vec2(0.03, -0.02))/vec2(0.10, 0.03))))*hill2;
  }
  // cottages (right)
  for (int i = 0; i < 2; i++){
    float fi = float(i);
    vec2 q = uv - vec2(min(0.36, ax - 0.30) + fi*0.10, -0.185 + 0.012*fi);
    float s = 1.0 - 0.2*fi;
    q /= s;
    float wall = step(abs(q.x), 0.045)*step(0.0, q.y)*step(q.y, 0.045);
    float roofL = 0.045 + 0.04 - abs(q.x)*0.9;
    float roof = step(q.y, roofL)*step(0.040, q.y)*step(abs(q.x), 0.055);
    float rs = roof*smoothstep(roofL - 0.016, roofL - 0.004, q.y);
    float chim = step(abs(q.x - 0.025), 0.007)*step(0.05, q.y)*step(q.y, 0.088);
    float body = max(max(wall, roof), chim);
    vec3 bcol = mix(vec3(0.08,0.07,0.10), vec3(0.65,0.70,0.88), rs);
    col = mix(col, bcol, body);
    float win = step(abs(abs(q.x) - 0.022), 0.008)*step(abs(q.y - 0.025), 0.009);
    col = mix(col, warm*winGlow*(0.9 + 0.1*fi), win);
    col += warm*0.07*winGlow*exp(-sq(length(q - vec2(0.0, 0.02))/0.08));
    // chimney smoke drifting
    vec2 sp = q - vec2(0.025, 0.09);
    float smoke = (abs(sp.x) > 0.06 || sp.y < -0.01 || sp.y > 0.25) ? 0.0 : fbm(vec2(sp.x*20.0 - t*0.15, sp.y*12.0 - t*0.3))*smoothstep(0.0, 0.02, sp.y)*exp(-sp.y*14.0)
                * exp(-sq((sp.x - sp.y*0.4)/(0.008 + sp.y*0.25)));
    col += vec3(0.30,0.33,0.45)*smoke*0.35;
  }

  // --- foreground snowfield (bottom), soft moon-shadowed drifts
  float hy3 = -0.30 + 0.05*fbm1(uv.x*1.3 + 9.0) + 0.05*uv.x*uv.x;
  float ground = smoothstep(hy3 + PXU*1.5, hy3 - PXU*1.5, uv.y);
  vec3 snowNear = vec3(0.30,0.36,0.56)*(0.65 + 0.35*smoothstep(hy3 - 0.12, hy3, uv.y));
  snowNear += vec3(0.7,0.8,1.0)*0.25*pow(vnoise(uv*vec2(260.0, 400.0)), 18.0);    // sparkles
  col = mix(col, snowNear, ground);

  // --- big pines framing left and right
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float sgn = i < 2 ? -1.0 : 1.0;
    float k = i < 2 ? fi : fi - 2.0;
    float hx = h21(vec2(fi, 2.0));
    vec2 base = vec2(sgn*(ax - 0.04 - k*0.15 - 0.03*hx), -0.40 + 0.07*k + 0.02*hx);
    float h = 0.56 - 0.17*k + 0.05*hx;
    float snow;
    float c = pine(uv, base, h, snow);
    vec3 tc = vec3(0.012,0.030,0.035)*(0.8 + 0.4*k);
    // moonlight from the upper right on the snow
    vec3 sn = vec3(0.55,0.62,0.85)*(0.55 + 0.45*smoothstep(-0.02, 0.05, uv.x - base.x))*(0.75 + 0.25*k);
    tc = mix(tc, sn, snow*0.85);
    col = mix(col, tc, c);
  }

  // --- falling snow: three depths, swirling on beats
  float swirl = (0.25 + 0.75*pl)*(0.010 + 0.035*uBeat*pl + 0.015*uBass*pl);
  float drift = t*0.025 + 0.35*uEnergy*pl;   // constant speed; audio only nudges (bounded)
  if (uPlate < 0.5) for (int L = 0; L < 3; L++){
    float fl = float(L);
    float dens = L == 0 ? 6.0 : (L == 1 ? 12.0 : 22.0);   // cells per unit (near = big, sparse)
    float spd = 0.11 - fl*0.03;
    vec2 p = uv*dens;
    p.y += t*spd*dens;
    p.x += sin(uv.y*3.0 + t*0.6 + fl*2.0)*swirl*dens + drift*dens*(0.6 + fl*0.3);
    vec2 c0 = floor(p); vec2 f = fract(p) - 0.5;
    float hh = h21(c0 + fl*17.0);
    vec2 o = vec2(h21(c0 + 3.3 + fl), h21(c0 + 9.1 + fl)) - 0.5;
    o.x += 0.25*sin(t*(0.6 + hh) + hh*30.0);
    float r = L == 0 ? 0.075 : 0.085;
    float soft = L == 0 ? 0.15 : 0.35;
    float keep = L == 0 ? 0.80 : (L == 1 ? 0.55 : 0.40);
    float fk = smoothstep(r, r*soft, length(f - o*0.7))*step(keep, hh);
    col += vec3(0.85,0.90,1.0)*fk*(L == 0 ? 0.30 : (L == 1 ? 0.45 : 0.35));
  }

  // --- grading
  float vig = 1.0 - 0.45*pow(length(vec2(uv.x/(ax + 0.25), (uv.y - 0.05)*1.1)), 2.4);
  col *= max(vig, 0.0);
  col *= mix(0.40, 1.0, smoothstep(0.02, 0.20, sc.y));
  col = 1.0 - exp(-col*1.7);
  col += (h21(gl_FragCoord.xy + fract(t)*13.0) - 0.5)/255.0;
  gl_FragColor = vec4(col*uDim, 1.0);
}
