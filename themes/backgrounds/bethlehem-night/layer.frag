// Bethlehem Night — "O little town of Bethlehem, how still we see thee lie": a deep starry
// sky with a faint Milky Way and a soft light from above, the hills of Judea, the little town
// of flat roofs and domes with a few warm windows, and shepherds keeping watch by a small fire.
// Music: the fire and the windows breathe with the bass, stars twinkle with the highs.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float h11(float x){ return h21(vec2(x, 7.31)); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s/0.875; }

float h11b(float x){ return fract(sin(x*127.1 + 3.7)*43758.5453); }
float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f); return mix(h11b(i), h11b(i + 1.0), f); }
float fbm1(float x){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a*n1(x); x = x*2.03 + 7.1; a *= 0.5; } return s/0.875; }

float PXU;

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/m;
  vec2 sc = gl_FragCoord.xy/uRes;
  float ax = 0.5*uRes.x/m;
  PXU = 1.0/m;
  float t = uTime;
  float pl = uPlaying;

  // --- sky: indigo to deep blue, a glow from above where the star rises
  mediump vec3 col = mix(vec3(0.075,0.090,0.200), vec3(0.012,0.016,0.055), smoothstep(-0.12, 0.48, uv.y));
  col += vec3(0.28,0.30,0.48)*0.12*exp(-sq((uv.y + 0.06)/0.12));
  float gd = length((uv - vec2(0.0, 0.20))*vec2(0.8, 1.0));
  col += vec3(0.65,0.58,0.45)*0.14*exp(-gd*4.0) + vec3(0.30,0.35,0.60)*0.08*exp(-gd*1.6);
  // Milky Way: a soft diagonal band with dust lanes
  vec2 mw = vec2(uv.x*0.80 + uv.y*0.60, -uv.x*0.60 + uv.y*0.80);
  float band = exp(-sq((mw.y - 0.20)/0.13));
  float dust = fbm(mw*vec2(3.0, 9.0) + 2.0);
  float lanes = smoothstep(0.45, 0.75, fbm(mw*vec2(6.0, 16.0) + 9.0));
  col += vec3(0.40,0.42,0.60)*band*(0.06 + 0.10*dust)*(1.0 - 0.6*lanes);
  // stars: two layers, more in the band
  for (int L = 0; L < 2; L++){
    float fl = float(L);
    float dens = L == 0 ? 55.0 : 120.0;
    vec2 sg = uv*dens + fl*13.0; vec2 c0 = floor(sg); vec2 f = fract(sg) - 0.5;
    float sh = h21(c0);
    vec2 so = vec2(h21(c0 + 1.3), h21(c0 + 7.9)) - 0.5;
    float thr = L == 0 ? 0.93 - 0.05*band : 0.80 - 0.15*band;
    float sz = L == 0 ? 0.10 : 0.12;
    float s = smoothstep(sz, 0.0, length(f - so*0.7))*step(thr, sh);
    float tws = 0.65 + 0.35*sin(t*(0.8 + 2.0*sh) + sh*60.0) + 0.4*uHigh*pl*step(0.97, sh);
    vec3 sc1 = mix(vec3(0.75,0.82,1.0), vec3(1.0,0.90,0.75), h21(c0 + 4.4));
    col += sc1*s*tws*(L == 0 ? 1.0 : 0.45);
  }

  // --- far hills of Judea (two layers, blue rim)
  float hy1 = -0.09 + 0.13*fbm1(uv.x*1.5 + 1.0);
  float hill1 = smoothstep(hy1 + PXU, hy1 - PXU, uv.y);
  col = mix(col, vec3(0.055,0.062,0.125) + vec3(0.10,0.12,0.25)*0.35*exp(-max(hy1 - uv.y, 0.0)*40.0), hill1);
  float hy2 = -0.12 + 0.06*fbm1(uv.x*1.8 + 5.0) + 0.04*smoothstep(0.1, -0.6, uv.x);
  float hill2 = smoothstep(hy2 + PXU, hy2 - PXU, uv.y);
  col = mix(col, vec3(0.022,0.028,0.060) + vec3(0.10,0.12,0.25)*0.18*exp(-max(hy2 - uv.y, 0.0)*50.0), hill2);

  // --- the little town on the hill (left of centre), two rows of houses
  float winL = 0.0;
  float bodyAll = 0.0;
  for (int R = 0; R < 2; R++){
    float fr = float(R);
    float cw = R == 0 ? 0.030 : 0.042;
    float xs = uv.x + 0.012*fr;
    float ci = floor(xs/cw);
    float fx = fract(xs/cw);
    float hh = h11(ci + fr*31.0);
    float cxm = (ci + 0.5)*cw - 0.012*fr;
    // town extent with a soft hill profile, highest around x = -0.35
    float span = smoothstep(-ax - 0.1, -0.55, cxm)*smoothstep(0.20, -0.05, cxm);
    float gy = hy2 - 0.005 + 0.06*exp(-sq((cxm + 0.35)/0.30)) - fr*0.035;
    float hgt = (0.018 + 0.030*hh)*span*(R == 0 ? 0.9 : 1.15);
    float present = step(0.15, span)*step(0.12, h11(ci*1.7 + fr));
    float inX = step(0.06, fx)*step(fx, 0.94 + 0.06*step(0.5, hh));
    float roof = gy + hgt;
    float house = present*inX*step(uv.y, roof)*step(gy - 0.05, uv.y);
    // a few domes and a tower
    float dome = 0.0;
    if (h11(ci + 77.0 + fr) > 0.80){
      vec2 dq = vec2((fx - 0.5)*cw, uv.y - roof);
      dome = present*smoothstep(cw*0.38 + PXU, cw*0.38 - PXU, length(dq*vec2(1.0, 0.85)))*step(0.0, dq.y);
    }
    float body = max(house, dome);
    // windows: small warm squares, some lit
    float wx = fract(fx*3.0), wy = fract((uv.y - gy)/0.012);
    float wcell = floor(fx*3.0) + floor((uv.y - gy)/0.012)*3.0;
    float lit = step(0.80, h21(vec2(ci + fr*50.0, wcell)));
    float win = house*lit*step(0.35, wx)*step(wx, 0.70)*step(0.30, wy)*step(wy, 0.75)*step(gy + 0.006, uv.y)*step(uv.y, roof - 0.006);
    vec3 hc = R == 0 ? vec3(0.030,0.032,0.060) : vec3(0.016,0.016,0.035);
    // moonless sky light on the roofs' top edge
    hc += vec3(0.10,0.12,0.22)*0.35*exp(-max(roof - uv.y, 0.0)*300.0)*house;
    col = mix(col, hc, body);
    winL += win;
    bodyAll = max(bodyAll, body);
  }
  float wb = 0.85 + 0.25*(0.30*uBass + 1.15*uBeat)*pl;
  col = mix(col, vec3(1.0,0.66,0.30)*1.1*wb, clamp(winL, 0.0, 1.0));
  // warm haze over the town
  col += vec3(1.0,0.60,0.25)*0.035*wb*exp(-sq(length((uv - vec2(-0.33, hy2 + 0.04))/vec2(0.35, 0.08))));

  // --- olive trees on the slope
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    vec2 tp = vec2(-0.05 + fi*0.21 + 0.05*h11(fi), -0.20 + 0.02*h11(fi + 3.0));
    if (tp.x > ax - 0.1) continue;
    vec2 q = uv - tp;
    if (abs(q.x) > 0.06 || q.y < -0.01 || q.y > 0.09) continue;
    float crown = vnoise(q*55.0 + fi*5.0)*0.6 + vnoise(q*120.0 + fi*3.0)*0.4;
    float cr = min(length((q - vec2(-0.016, 0.040))*vec2(1.0, 1.5)) - 0.020,
                   min(length((q - vec2(0.014, 0.046))*vec2(1.0, 1.5)) - 0.022,
                       length((q - vec2(0.0, 0.058))*vec2(1.0, 1.4)) - 0.018)) - 0.010*(crown - 0.5);
    float trunk = step(abs(q.x + 0.004*sin(q.y*150.0)), 0.0035 + 0.003*smoothstep(0.02, 0.0, q.y))*step(0.0, q.y)*step(q.y, 0.04);
    float tc = max(smoothstep(PXU, -PXU, cr), trunk);
    vec3 oc = vec3(0.014,0.020,0.034) + vec3(0.10,0.12,0.22)*0.20*smoothstep(0.004, -0.004, cr)*smoothstep(0.03, 0.07, q.y);
    col = mix(col, oc, tc);
  }

  // --- foreground field, shepherds' hill on the right with a small fire
  float hy3 = -0.24 + 0.05*fbm1(uv.x*1.4 + 11.0) + 0.10*smoothstep(0.0, 0.9, uv.x);
  float field = smoothstep(hy3 + PXU, hy3 - PXU, uv.y);
  vec3 fcol = vec3(0.012,0.014,0.028) + vec3(0.06,0.07,0.14)*0.25*exp(-max(hy3 - uv.y, 0.0)*30.0);
  col = mix(col, fcol, field);
  // fire + shepherds
  vec2 fp = vec2(min(0.55, ax - 0.25), 0.0);
  fp.y = -0.24 + 0.05*fbm1(fp.x*1.4 + 11.0) + 0.10*smoothstep(0.0, 0.9, fp.x) - 0.012;
  float fb = 0.85 + 0.15*vnoise(vec2(t*3.0, 1.0)) + 0.35*(0.30*uBass + 1.15*uBeat)*pl;
  vec2 fq = uv - fp;
  // glow on the ground
  col += vec3(1.0,0.50,0.18)*0.20*fb*exp(-sq(length(fq/vec2(0.20, 0.07))));
  // shepherds: robed figures with staffs, sitting/standing around the fire
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float sx = i == 0 ? -0.07 : (i == 1 ? 0.065 : 0.11);
    float hgt = i == 2 ? 0.075 : 0.055;
    vec2 q = fq - vec2(sx, 0.0);
    // robe: a soft cone, head: circle
    float robe = step(0.0, q.y)*step(q.y, hgt)*step(abs(q.x), 0.016*(1.0 - q.y/hgt*0.55) + 0.004);
    float head = smoothstep(0.0085 + PXU, 0.0085 - PXU, length(q - vec2(0.0, hgt + 0.006)));
    float staff = i == 2 ? step(abs(q.x - 0.022), 0.0016)*step(0.0, q.y)*step(q.y, hgt + 0.035) : 0.0;
    float crook = i == 2 ? step(abs(length(q - vec2(0.030, hgt + 0.035)) - 0.008), 0.0016)*step(hgt + 0.035, q.y) : 0.0;
    float fig = max(max(robe, head), max(staff, crook));
    vec3 figc = vec3(0.008,0.008,0.014) + vec3(1.0,0.45,0.15)*0.10*fb*exp(-abs(q.x + sx)*25.0)*smoothstep(0.08, 0.0, q.y);
    col = mix(col, figc, fig);
  }
  // sheep: small soft lumps on the field
  for (int i = 0; i < 5; i++){
    float fi = float(i);
    vec2 sp = fp + vec2(-0.20 + fi*0.07 + 0.03*h11(fi + 9.0), -0.035 - 0.03*h11(fi + 2.0));
    vec2 q = uv - sp;
    float body = smoothstep(0.004, 0.0, length(q*vec2(1.0, 1.6)) - 0.012);
    float hd = smoothstep(0.004, 0.0, length(q - vec2(0.014*(h11(fi) > 0.5 ? 1.0 : -1.0), 0.004)) - 0.005);
    float sh = max(body, hd);
    col = mix(col, vec3(0.10,0.10,0.13)*(0.8 + 0.4*vnoise(q*900.0)) + vec3(1.0,0.5,0.2)*0.12*fb*exp(-length(uv - fp)*8.0), sh);
  }
  // the fire itself
  float fy = fq.y/0.030;
  float fx = fq.x/(0.010*(1.0 - clamp(fy, 0.0, 1.0)) + 0.002);
  float fl = smoothstep(1.0, 0.3, abs(fx + 0.4*sin(t*3.0 + fy*4.0)*fy))*smoothstep(-0.1, 0.1, fy)*smoothstep(1.0, 0.4, fy)
           *(0.7 + 0.3*vnoise(vec2(fq.x*300.0, fq.y*120.0 - t*4.0)));
  col += mix(vec3(1.0,0.35,0.08), vec3(1.0,0.85,0.45), smoothstep(0.6, 0.0, fy))*fl*1.6*fb;
  // sparks drifting up
  for (int i = 0; i < 6; i++){
    float fi = float(i);
    float ph = fract(t*0.25 + h11(fi*3.1));
    vec2 sp = fp + vec2(0.02*sin(ph*6.0 + fi*2.0), 0.02 + ph*0.16);
    col += vec3(1.0,0.6,0.25)*exp(-dot(uv - sp, uv - sp)/0.0000035)*(1.0 - ph)*fb*0.8;
  }

  // --- grading: vignette, darker bottom, tone-map, dither
  float vig = 1.0 - 0.50*pow(length(vec2(uv.x/(ax + 0.25), (uv.y - 0.05)*1.1)), 2.4);
  col *= max(vig, 0.0);
  col *= mix(0.45, 1.0, smoothstep(0.02, 0.20, sc.y));
  col = 1.0 - exp(-col*1.8);
  col += (h21(gl_FragCoord.xy + fract(t)*13.0) - 0.5)/255.0;
  gl_FragColor = vec4(col*uDim, 1.0);
}
