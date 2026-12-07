// Advent Wreath — an evergreen wreath with three purple candles, one rose candle and the
// white Christ candle in the centre. Lit candles follow the Advent week:
//   uSeason.x >= 0 over a long range (the "advent" preset): week = floor(days/7)+1
//   uSeason.x >= 0 over a short range (e.g. St Nicholas): week computed from uDate
//   uSeason.x < 0 (picked manually): all four. The Christ candle burns Dec 24 - Jan 6.
// Flames dance with the music (bass = height, mids = sway, beats = a soft swell).

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

const vec2  WC = vec2(0.0,-0.10);   // wreath centre
const float RX = 0.335;             // ring radii (tilted view)
const float RY = 0.118;
const float TR = 0.072;             // tube half thickness
const float TAU = 6.2831853;

float PX;                           // one pixel in p units
vec4 gF1,gF2,gF3,gF4,gF5;           // flame lights: xy = position, w = intensity

void over(inout vec4 acc, vec3 c, float a){ acc.rgb = c*a + acc.rgb*(1.-a); acc.a = a + acc.a*(1.-a); }

float lt(vec4 F, vec2 p, vec3 N){
  vec2 dv = F.xy - p; vec3 L = normalize(vec3(dv, 0.10));
  return F.w*(0.25 + 0.75*max(dot(N,L),0.))/(1. + dot(dv,dv)*26.);
}
float lightAll(vec2 p, vec3 N){ return 0.10 + 0.08*max(N.y + N.z, 0.0) + lt(gF1,p,N)+lt(gF2,p,N)+lt(gF3,p,N)+lt(gF4,p,N)+lt(gF5,p,N); }
vec2 lightDir(vec2 p){
  vec2 s = vec2(0.0);
  vec2 d;
  d=gF1.xy-p; s+=normalize(d)*gF1.w/(1.+dot(d,d)*26.);
  d=gF2.xy-p; s+=normalize(d)*gF2.w/(1.+dot(d,d)*26.);
  d=gF3.xy-p; s+=normalize(d)*gF3.w/(1.+dot(d,d)*26.);
  d=gF4.xy-p; s+=normalize(d)*gF4.w/(1.+dot(d,d)*26.);
  d=gF5.xy-p; s+=normalize(d)*gF5.w/(1.+dot(d,d)*26.);
  return s;
}

// --- evergreen -------------------------------------------------------------------------
float needles(vec2 st, float side, float seed){
  float a = side*0.95;
  float c = cos(a), s = sin(a);
  vec2 u = vec2(c*st.x - s*st.y, s*st.x + c*st.y);
  float n1 = vnoise(u*vec2(30.,190.) + seed);
  a = side*0.45; c = cos(a); s = sin(a);
  u = vec2(c*st.x - s*st.y, s*st.x + c*st.y);
  float n2 = vnoise(u*vec2(24.,150.) + seed + 17.3);
  return max(n1, n2*0.92);
}

// wreath colour (straight alpha) and depth (+1 back .. -1 front)
vec4 wreath(vec2 p, out float depth){
  vec2 q = (p - WC)/vec2(RX,RY);
  float lq = length(q) + 1e-5;
  vec2 cs = q/lq;
  depth = cs.y;
  vec2 g = q/vec2(RX,RY);
  float d = (lq - 1.)*lq/max(length(g), 1e-4);            // signed screen distance to the centre line
  float rag = 0.78 + 0.20*vnoise(cs*3.7 + 3.1) + 0.12*vnoise(cs*13. + 1.7) + 0.14*vnoise(cs*41. + 5.3);
  float tr = TR*rag;
  // needle texture, two seam-free blends around the ring
  float side = clamp(d/(0.12*TR), -1., 1.);
  float th1 = atan(cs.y, cs.x), th2 = atan(-cs.y, -cs.x);
  float w = smoothstep(-0.3, 0.3, cs.x);
  float H = mix(needles(vec2(th2*RX, d), side, 41.), needles(vec2(th1*RX, d), side, 3.), w);
  // ragged needle-tip silhouette
  float edge = tr*(0.86 + 0.30*H);
  float a = smoothstep(edge, edge - 1.6*PX, abs(d));
  if (a <= 0.0) return vec4(0.0);
  float v = clamp(d/edge, -1., 1.);
  vec2 nr = normalize(g);
  vec3 N = normalize(vec3(nr*v*0.9, sqrt(max(1. - v*v, 0.)) + 0.15));
  // needle depth: gaps are dark, tips catch the light
  float ao = mix(0.35, 1.0, smoothstep(0.25, 0.85, H));
  vec3 alb = mix(vec3(0.025,0.085,0.045), vec3(0.090,0.230,0.100), H);
  alb = mix(alb, vec3(0.03,0.09,0.09), 0.5*vnoise(cs*6. + 9.));   // blue-spruce patches
  float L = lightAll(p, N);
  mediump vec3 col = alb*(vec3(1.0,0.66,0.34)*L*3.6) * ao;
  col += alb*vec3(0.35,0.45,0.70)*(0.22 + 0.30*max(N.y,0.0))*ao;                // cool night ambient
  col += vec3(1.0,0.72,0.38)*pow(smoothstep(0.55, 1.0, H), 3.)*L*0.45*(0.4 + 0.6*N.z); // waxy needle tips
  col *= 1.0 - 0.35*smoothstep(0.6, 1.0, abs(v));                   // tube self-shadow at the rim

  // holly berries: clusters around the ring
  float th = th1;
  float kc = floor(th/(TAU/14.) + 0.5);
  for (int j = -1; j <= 1; j++){
    float k = kc + float(j);
    float km = mod(k, 14.);
    float hb = h21(vec2(km, 3.7));
    if (hb < 0.30) continue;
    float tc = k*(TAU/14.) + (hb - 0.6)*0.25;
    vec2 cpos = WC + vec2(RX*cos(tc), RY*sin(tc)) + vec2(0.0, -0.012 + 0.03*(h21(vec2(km,8.1)) - 0.5));
    for (int b = 0; b < 3; b++){
      float fb = float(b);
      vec2 o = vec2(h21(vec2(km, fb+1.3)) - 0.5, h21(vec2(km, fb+5.9)) - 0.5)*vec2(0.040, 0.022);
      float rb = 0.0098*(0.85 + 0.3*h21(vec2(km, fb+9.2)));
      vec2 dp = (p - cpos - o)/rb;
      float l2 = dot(dp,dp);
      float ab = smoothstep(1.0, 1.0 - 1.8*PX/rb, sqrt(l2));
      if (ab > 0.0){
        vec3 n = vec3(dp, sqrt(max(1. - l2, 0.)));
        float Lb = lightAll(p, n);
        vec2 ld = lightDir(p);
        vec3 hl = normalize(vec3(ld*1.5, 1.0));
        float spec = pow(max(dot(n, hl), 0.), 40.)*min(length(ld)*3.0, 1.2);
        vec3 bc = vec3(0.45,0.02,0.03)*(0.15 + Lb*2.2) + vec3(1.0,0.85,0.7)*spec*1.4;
        bc *= 0.75 + 0.25*n.z;
        col = mix(col, bc, ab);
        a = max(a, ab);
      }
    }
  }
  return vec4(col, a);
}

// --- candles ---------------------------------------------------------------------------
// straight-alpha candle at base b (bottom centre), half width w, height h
vec4 candle(vec2 p, vec2 b, float w, float h, vec3 wax, float lit, float id){
  vec2 q = p - b;
  float ry = w*0.32;
  float yt = q.y - h;
  float body = max(abs(q.x) - w, -q.y);
  float capE = (length(vec2(q.x/w, yt/ry)) - 1.0)*ry;      // top ellipse (approx distance)
  float inBody = smoothstep(PX, -PX, max(body, yt));
  float inCap  = smoothstep(PX, -PX, capE);
  float a = max(inBody, inCap);
  if (a <= 0.0) return vec4(0.0);
  float u = clamp(q.x/w, -1., 1.);
  float nz = sqrt(max(1. - u*u, 0.));
  vec3 N = normalize(vec3(u, 0.10, nz));
  float L = lightAll(p, N);
  float key = max(dot(N, normalize(vec3(-0.45, 0.35, 0.82))), 0.0);
  // wax drips below the rim of lit/burnt candles
  float drip = 0.045*pow(vnoise(vec2(u*2.6 + id*7.1, id)), 3.0)*lit;
  float nearTop = smoothstep(-drip - 0.004, -drip + 0.002, yt);
  float sss = lit*exp(min(yt, 0.0)/0.050);                // light glowing through the wax
  mediump vec3 col = wax*(0.05 + 0.16*key + vec3(1.0,0.70,0.45)*L*1.5)*(0.35 + 0.65*nz);
  col += (wax*0.8 + vec3(0.25,0.12,0.04))*sss*(0.55 + 0.75*nz);
  col += vec3(1.0,0.88,0.75)*0.10*exp(-sq((u + 0.42)/0.14))*(0.3 + L*2.5 + sss); // sheen
  col = mix(col, col*1.25 + wax*0.06*(1.0 + lit), nearTop*0.7);
  // top surface: melted pool
  if (inCap > 0.0 && yt > -ry*nz*1.2){
    float rr = length(vec2(q.x/w, yt/ry));
    vec3 pool = wax*(0.25 + 0.9*lit*(1.0 - 0.5*rr)) + vec3(1.0,0.75,0.45)*lit*0.25*(1.0 - rr);
    pool += wax*L*0.8;
    float rim = smoothstep(0.75, 0.98, rr)*step(0.0, -yt);
    pool = mix(pool, col*1.25 + wax*0.1, rim);
    col = mix(col, pool, inCap*smoothstep(-0.3*ry, 0.2*ry, yt + ry*0.6));
  }
  // wick
  float wk = smoothstep(0.0018 + PX, 0.0018, abs(q.x))*step(yt, 0.016*w/0.02)*step(-ry*0.3, yt);
  vec3 wcol = mix(vec3(0.02), vec3(1.0,0.35,0.08)*lit*1.5, smoothstep(0.006, 0.015, yt));
  col = mix(col, wcol, wk);
  return vec4(col, max(a, wk));
}

// emissive flame: returns premultiplied rgb in .rgb and coverage in .a
vec4 flame(vec2 p, vec2 fb, float s, float amp, float sway, float id){
  float t = uTime;
  float hgt = 0.052*s*amp;
  float wid = 0.0125*s*(0.92 + 0.12*amp);
  vec2 q = p - fb;
  float y = q.y/hgt;
  if (y < -0.2 || y > 1.2 || abs(q.x) > 0.06) return vec4(0.0);
  float sw = (vnoise(vec2(t*1.3 + id*13.1, id)) - 0.5)*0.9 + sin(t*1.9 + id*2.0)*sway;
  float x = (q.x - sw*wid*1.7*y*y)/wid;
  float prof = y < 0.28 ? sqrt(max(0., 1. - sq((0.28 - y)/0.32)))
                        : pow(max(0., 1. - (y - 0.28)/0.72), 0.75);
  float dens = clamp(1. - abs(x)/max(prof, 1e-3), 0., 1.)*step(-0.04, y);
  float outer = smoothstep(0.0, 0.40, dens);
  float core = smoothstep(0.30, 0.85, dens)*smoothstep(0.95, 0.35, y);
  float blue = smoothstep(0.0, 0.5, dens)*smoothstep(0.26, 0.02, y)*(1. - core);
  float dark = exp(-x*x*6.0 - sq((y - 0.10)/0.10));          // dark cone above the wick
  mediump vec3 col = vec3(1.0,0.42,0.10)*outer*1.1 + vec3(1.0,0.86,0.55)*core*2.2*(1. - 0.55*dark)
           + vec3(0.25,0.40,1.0)*blue*0.55;
  return vec4(col, clamp(outer*0.55 + core*0.4, 0., 1.));
}

float adventWeekFromDate(){
  float day = uDate.z, mon = uDate.y, wd = uDate.w;
  float dom = mon > 11.5 ? day : (mon > 10.5 ? day - 30.0 : -99.0);   // day relative to Dec 1
  if (dom < -90.0) return 4.0;
  float w25 = mod(wd + (25.0 - dom), 7.0);
  float a1 = 25.0 - (w25 < 0.5 ? 7.0 : w25) - 21.0;
  return floor((dom - a1)/7.0) + 1.0;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.0/max(uScale, 1.0);
  float em = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime;

  // --- which candles burn
  float weeks = 4.0;
  if (uSeason.x >= 0.0) weeks = uSeason.y > 7.5 ? floor(uSeason.x/7.0) + 1.0 : adventWeekFromDate();
  weeks = clamp(weeks, 1.0, 4.0);
  float christmas = ((uDate.y > 11.5 && uDate.z > 23.5) || (uDate.y < 1.5 && uDate.z < 6.5)) ? 1.0 : 0.0;
  float l1 = 1.0, l2 = step(1.5, weeks), l3 = step(2.5, weeks), l4 = step(3.5, weeks), l5 = christmas;

  // --- music
  float pl = uPlaying;
  float s1 = texture2D(uSpectrum, vec2(0.05, 0.5)).r, s2 = texture2D(uSpectrum, vec2(0.18, 0.5)).r;
  float s3 = texture2D(uSpectrum, vec2(0.33, 0.5)).r, s4 = texture2D(uSpectrum, vec2(0.50, 0.5)).r;
  float s5 = texture2D(uSpectrum, vec2(0.12, 0.5)).r;
  float base = 1.0 + 0.06*sin(t*1.7) + 0.05*(vnoise(vec2(t*2.2, 0.5)) - 0.5);
  float beat = uBeat*0.18*pl;
  float a1 = base + pl*(0.40*s1 + 0.25*uBass) + beat;
  float a2 = base + pl*(0.40*s2 + 0.25*uBass) + beat + 0.03*sin(t*2.3 + 1.0);
  float a3 = base + pl*(0.40*s3 + 0.25*uBass) + beat + 0.03*sin(t*2.1 + 2.0);
  float a4 = base + pl*(0.40*s4 + 0.25*uBass) + beat + 0.03*sin(t*1.9 + 3.0);
  float a5 = base + pl*(0.40*s5 + 0.25*uBass) + beat;
  float sway = 0.12 + 0.55*uMid*pl;

  // --- candle layout around the ring (angle -> screen); 1,2,4 purple, 3 rose
  //   1: 210 deg (left, front side)  2: 120 deg (back)  3: 30 deg (right, back side)  4: 300 deg (front)
  vec2 d1 = vec2(-0.8660,-0.5000), d2 = vec2(-0.5000, 0.8660), d3 = vec2(0.8660, 0.5000), d4 = vec2(0.5000,-0.8660);
  float k1 = 1.0 + 0.07*0.5, k2 = 1.0 - 0.07*0.866, k3 = 1.0 - 0.07*0.5, k4 = 1.0 + 0.07*0.866;
  vec2 b1 = WC + vec2(RX,RY)*d1 + vec2(0.0, 0.008);
  vec2 b2 = WC + vec2(RX,RY)*d2 + vec2(0.0, 0.008);
  vec2 b3 = WC + vec2(RX,RY)*d3 + vec2(0.0, 0.008);
  vec2 b4 = WC + vec2(RX,RY)*d4 + vec2(0.0, 0.008);
  vec2 b5 = WC + vec2(0.0, -0.010);
  float H0 = 0.20;
  float h1 = H0*k1*(1.0 - 0.09*max(weeks - 1.0, 0.0));
  float h2 = H0*k2*(1.0 - 0.09*max(weeks - 2.0, 0.0));
  float h3 = H0*k3*(1.0 - 0.09*max(weeks - 3.0, 0.0));
  float h4 = H0*k4;
  float h5 = 0.265;
  float w1 = 0.021*k1, w2 = 0.021*k2, w3 = 0.021*k3, w4 = 0.021*k4, w5 = 0.026;
  vec2 f1 = b1 + vec2(0.0, h1 + 0.010*k1), f2 = b2 + vec2(0.0, h2 + 0.010*k2);
  vec2 f3 = b3 + vec2(0.0, h3 + 0.010*k3), f4 = b4 + vec2(0.0, h4 + 0.010*k4);
  vec2 f5 = b5 + vec2(0.0, h5 + 0.012);
  gF1 = vec4(f1 + vec2(0.0, 0.025), 0.0, l1*(0.75 + 0.35*a1));
  gF2 = vec4(f2 + vec2(0.0, 0.025), 0.0, l2*(0.75 + 0.35*a2));
  gF3 = vec4(f3 + vec2(0.0, 0.025), 0.0, l3*(0.75 + 0.35*a3));
  gF4 = vec4(f4 + vec2(0.0, 0.025), 0.0, l4*(0.75 + 0.35*a4));
  gF5 = vec4(f5 + vec2(0.0, 0.030), 0.0, l5*(0.85 + 0.35*a5));

  vec3 purple = vec3(0.24,0.08,0.46), rose = vec3(0.90,0.42,0.62), white = vec3(0.95,0.91,0.84);

  vec4 acc = vec4(0.0);
  // soft contact shadow beneath the wreath
  float sh = length((p - WC - vec2(0.0,-0.035))/vec2(RX + 0.07, RY + 0.06));
  over(acc, vec3(0.0), 0.55*smoothstep(1.12, 0.55, sh));

  float dep;
  vec4 W = wreath(p, dep);
  over(acc, W.rgb, W.a);

  // candles back to front, each hidden where greenery is in front of it (or around its foot)
  vec4 c; float oc;
  c = candle(p, b2, w2, h2, purple, l2, 2.0);
  oc = W.a*max(step(dep, d2.y - 0.15), smoothstep(b2.y + 0.026, b2.y + 0.010, p.y));
  over(acc, c.rgb, c.a*(1.0 - oc));
  c = candle(p, b3, w3, h3, rose, l3, 3.0);
  oc = W.a*max(step(dep, d3.y - 0.15), smoothstep(b3.y + 0.026, b3.y + 0.010, p.y));
  over(acc, c.rgb, c.a*(1.0 - oc));
  // Christ candle on a small brass dish
  vec2 dq = (p - b5 - vec2(0.0, 0.002))/vec2(0.050, 0.016);
  float dl = length(dq);
  float dish = smoothstep(1.0, 1.0 - 2.0*PX/0.016, dl)*(1.0 - W.a*step(dep, -0.1));
  vec3 brass = vec3(0.55,0.38,0.14)*(0.20 + 1.6*lightAll(p, normalize(vec3(dq*0.6, 1.0))))*(0.7 + 0.5*smoothstep(0.6, 0.95, dl));
  over(acc, brass, dish);
  c = candle(p, b5, w5, h5, white, l5, 5.0);
  over(acc, c.rgb, c.a*(1.0 - W.a*step(dep, -0.1)));
  c = candle(p, b1, w1, h1, purple, l1, 1.0);
  oc = W.a*max(step(dep, d1.y - 0.15), smoothstep(b1.y + 0.026, b1.y + 0.010, p.y)*step(abs(p.x - b1.x), 0.06));
  over(acc, c.rgb, c.a*(1.0 - oc));
  c = candle(p, b4, w4, h4, purple, l4, 4.0);
  oc = W.a*smoothstep(b4.y + 0.026, b4.y + 0.010, p.y);
  over(acc, c.rgb, c.a*(1.0 - oc));

  // flames + halo (emissive)
  vec3 emit = vec3(0.0); float ea = 0.0;
  vec4 fl;
  fl = flame(p, f1, k1, a1, sway, 1.0)*l1; emit += fl.rgb; ea = max(ea, fl.a);
  fl = flame(p, f2, k2, a2, sway, 2.0)*l2; emit += fl.rgb; ea = max(ea, fl.a);
  fl = flame(p, f3, k3, a3, sway, 3.0)*l3; emit += fl.rgb; ea = max(ea, fl.a);
  fl = flame(p, f4, k4, a4, sway, 4.0)*l4; emit += fl.rgb; ea = max(ea, fl.a);
  fl = flame(p, f5, 1.1, a5, sway, 5.0)*l5; emit += fl.rgb; ea = max(ea, fl.a);
  float hs = 0.0;
  vec2 dd;
  dd = p - gF1.xy; hs += gF1.w*(0.30*exp(-dot(dd,dd)/0.0020) + 0.10*exp(-dot(dd,dd)/0.016));
  dd = p - gF2.xy; hs += gF2.w*(0.30*exp(-dot(dd,dd)/0.0020) + 0.10*exp(-dot(dd,dd)/0.016));
  dd = p - gF3.xy; hs += gF3.w*(0.30*exp(-dot(dd,dd)/0.0020) + 0.10*exp(-dot(dd,dd)/0.016));
  dd = p - gF4.xy; hs += gF4.w*(0.30*exp(-dot(dd,dd)/0.0020) + 0.10*exp(-dot(dd,dd)/0.016));
  dd = p - gF5.xy; hs += gF5.w*(0.30*exp(-dot(dd,dd)/0.0020) + 0.10*exp(-dot(dd,dd)/0.016));
  vec3 halo = hs*vec3(1.0,0.62,0.28)*(0.85 + 0.25*uBeat*pl);
  vec3 rgb = acc.rgb + emit + halo;
  float alpha = acc.a + (1.0 - acc.a)*clamp(ea*0.6 + dot(halo, vec3(0.3))*0.5, 0.0, 1.0);

  rgb = 1.0 - exp(-rgb*1.15);
  rgb *= em*uDim;
  alpha *= em;
  gl_FragColor = vec4(rgb, alpha);
}
