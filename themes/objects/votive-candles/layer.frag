// Votive Candles — three ivory pillar candles and two cut-glass votives in candlelight.
// Each flame listens to its own part of the spectrum; bass lifts the flames, mids add flicker,
// the shared glow breathes with the overall energy. Idle: calm, gently swaying flames.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz)*p3.zy)*2.0 - 1.0; }
float vnoise(vec2 p){ return ppNoise(p); }
float gnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0 - 2.0*f);
  return mix(mix(dot(hash22(i), f), dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y);
}
float spec(float x){ return texture2D(uSpectrum, vec2(x, 0.5)).r; }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdEllipse(vec2 p, vec2 ab){ float k0 = length(p/ab); float k1 = length(p/(ab*ab)); return k0*(k0 - 1.0)/max(k1, 1e-5); }
vec4 over(vec4 acc, vec4 src){ return src + acc*(1.0 - src.a); }

float PX;
float T;
// flame positions (base of flame) and intensities
vec2 F0, F1, F2, F3, F4;
float I0, I1, I2, I3, I4;

vec3 flameLight(vec3 P, vec3 n){
  vec3 s = vec3(0.0);
  vec3 L; float d2;
  L = vec3(F0 + vec2(0.0, 0.03), 0.0) - P; d2 = dot(L, L); s += I0*max(dot(n, normalize(L)), 0.0)/(1.0 + d2/0.012);
  L = vec3(F1 + vec2(0.0, 0.03), 0.0) - P; d2 = dot(L, L); s += I1*max(dot(n, normalize(L)), 0.0)/(1.0 + d2/0.012);
  L = vec3(F2 + vec2(0.0, 0.03), 0.0) - P; d2 = dot(L, L); s += I2*max(dot(n, normalize(L)), 0.0)/(1.0 + d2/0.012);
  L = vec3(F3 + vec2(0.0, 0.02), 0.08) - P; d2 = dot(L, L); s += I3*0.6*max(dot(n, normalize(L)), 0.0)/(1.0 + d2/0.008);
  L = vec3(F4 + vec2(0.0, 0.02), 0.08) - P; d2 = dot(L, L); s += I4*0.6*max(dot(n, normalize(L)), 0.0)/(1.0 + d2/0.008);
  return s*vec3(1.0, 0.62, 0.30);
}

// teardrop flame; returns premultiplied emission (rgb) and coverage in .a
vec4 flame(vec2 p, vec2 fp, float H, float seed, float wob){
  vec2 q = (p - fp)/H;
  if (q.y < -0.3 || q.y > 1.25 || abs(q.x) > 0.6) return vec4(0.0);
  float sway = (0.09*sin(T*1.3 + seed*5.0) + 0.05*sin(T*2.7 + seed*2.0))*(0.6 + wob);
  float n = gnoise(vec2(q.y*2.2 - T*4.5, seed*13.0 + T*0.7));
  q.x -= (sway + n*0.16*(0.35 + wob))*q.y*q.y;
  float y = q.y;
  float w = 0.23*sqrt(clamp((y + 0.13)/1.13, 0.0, 1.0))*pow(clamp(1.0 - y, 0.0, 1.0), 0.8);
  float r = abs(q.x)/max(w, 1e-3);
  float body = smoothstep(1.0, 0.45, r)*smoothstep(-0.15, -0.02, y)*smoothstep(1.0, 0.9, y);
  float core = smoothstep(0.8, 0.1, r)*smoothstep(0.02, 0.22, y)*smoothstep(0.85, 0.35, y);
  float blue = smoothstep(0.30, 0.02, y)*smoothstep(1.0, 0.5, r)*smoothstep(-0.15, 0.02, y);
  float darkz = smoothstep(0.55, 0.0, r)*smoothstep(0.28, 0.02, y);
  vec3 outer = mix(vec3(1.0, 0.66, 0.26), vec3(1.0, 0.36, 0.10), smoothstep(0.2, 1.0, y));
  vec3 e = outer*body*1.25*(1.0 - 0.55*darkz) + vec3(1.0, 0.96, 0.82)*core*1.6 + vec3(0.25, 0.38, 1.0)*blue*0.7;
  return vec4(e, body*0.5);
}

vec4 pillar(vec2 p, float cx, float by, float ty, float r, float seed, vec2 fp, float Iown){
  float ry = r*0.24;
  vec2 q = p - vec2(cx, 0.0);
  float dBody = sdBox(q - vec2(0.0, 0.5*(by + ty)), vec2(r, 0.5*(ty - by)));
  float dTop = sdEllipse(q - vec2(0.0, ty), vec2(r, ry));
  float dBot = sdEllipse(q - vec2(0.0, by), vec2(r, ry));
  float d = min(dTop, max(min(dBody, dBot), -(q.y - by) - ry*1.01 + 0.0) );
  d = min(dTop, min(dBody, dBot));
  float a = clamp(0.5 - d/PX, 0.0, 1.0);
  if (a <= 0.0) return vec4(0.0);
  vec3 wax = vec3(0.93, 0.85, 0.71);
  vec3 col;
  float u = clamp(q.x/r, -1.0, 1.0);
  float nz = sqrt(max(1.0 - u*u, 0.0));
  if (dTop < 0.0) {
    // top face: raised rim + molten pool lit by the flame
    vec2 tq = (q - vec2(0.0, ty))/vec2(r, ry);
    float rr = length(tq);
    float pool = smoothstep(0.80, 0.74, length((q - vec2(0.0, ty - ry*0.06))/vec2(r*0.98, ry*0.92)));
    vec3 rim = wax*vec3(1.0, 0.90, 0.76)*(0.45 + 0.65*Iown)*mix(1.0, 0.7, smoothstep(0.85, 1.0, rr));
    rim += vec3(1.0, 0.55, 0.2)*0.25*Iown*smoothstep(0.7, 1.0, rr)*step(tq.y, 0.0);
    // inner wall of the far rim catches light
    rim += vec3(1.0, 0.7, 0.4)*0.35*Iown*smoothstep(0.6, 0.9, rr)*step(0.0, tq.y);
    vec3 molten = vec3(1.0, 0.66, 0.30)*(0.7 + 0.9*Iown)*(1.0 - 0.35*rr*rr);
    // reflection of the flame in the pool
    molten += vec3(1.0, 0.9, 0.7)*exp(-dot(tq*vec2(3.0, 1.6), tq*vec2(3.0, 1.6))*2.0)*0.7*Iown;
    col = mix(rim, molten, pool);
    // wick
    float wk = sdBox(q - vec2(0.0, ty + 0.004), vec2(0.0018, 0.010));
    float wkA = clamp(0.5 - wk/PX, 0.0, 1.0);
    col = mix(col, mix(vec3(0.05, 0.03, 0.02), vec3(1.0, 0.4, 0.1), smoothstep(-0.004, 0.012, q.y - ty)), wkA);
  } else {
    vec3 P = vec3(p, r*nz*0.6);
    vec3 n = vec3(u, 0.0, nz);
    float h = ty - q.y;                                      // depth below the top rim
    // wax surface variation + drips
    float streak = vnoise(vec2(u*9.0 + seed, q.y*14.0))*0.08 + vnoise(vec2(u*40.0, q.y*3.0 + seed))*0.05;
    float drip = 0.0;
    for (int k = 0; k < 3; k++){
      float fk = float(k);
      float dx = (hash12(vec2(seed, fk)) - 0.5)*1.5;
      float len = 0.03 + 0.09*hash12(vec2(fk, seed + 3.0));
      float wid = 0.10 + 0.06*hash12(vec2(seed + fk, 7.0));
      float du = (u - dx)/wid;
      float tip = ty - ry*nz - len;
      float dd = max(abs(du) - 1.0 + 0.6*smoothstep(tip + 0.03, tip, q.y), tip - q.y) ;
      float m = smoothstep(0.05, -0.15, dd)*step(q.y, ty);
      drip = max(drip, m);
      n.x += du*0.25*m*(1.0 - abs(du));
    }
    n = normalize(n);
    vec3 fl = flameLight(P + vec3(cx, 0.0, 0.0) - vec3(cx, 0.0, 0.0), n);
    float fall = 1.0/(1.0 + h*h/0.020);
    float amb = 0.07 + 0.30*fall*(0.4 + 0.6*nz);
    col = wax*(1.0 - streak)*(amb*vec3(1.0, 0.82, 0.62) + fl*0.55);
    // translucent wax glowing near the flame
    float sss = exp(-h/0.03)*(0.65 + 0.35*nz) + 0.45*exp(-h/0.10)*nz;
    col += vec3(1.0, 0.48, 0.16)*sss*Iown*1.05;
    col += vec3(1.0, 0.75, 0.45)*drip*0.10*fall*Iown;
    // soft fresnel darkening at the silhouette, glowing rim right at the top
    col *= mix(1.0, 0.45, pow(abs(u), 5.0));
    // bottom ellipse shadow
    col *= mix(0.6, 1.0, smoothstep(by - ry, by + 0.03, q.y));
  }
  return vec4(col*a, a);
}

vec4 votive(vec2 p, float cx, float by, float hgt, float r, vec3 glass, float seed, vec2 fp, float I){
  vec2 q = p - vec2(cx, by);
  float yy = clamp(q.y/hgt, 0.0, 1.0);
  float w = r*(0.82 + 0.18*yy);
  float ry = r*0.26;
  float dSide = max(abs(q.x) - w, abs(q.y - 0.5*hgt) - 0.5*hgt);
  float dTop = sdEllipse(q - vec2(0.0, hgt), vec2(r, ry));
  float dBot = sdEllipse(q, vec2(r*0.82, ry*0.82));
  float d = min(dSide, min(dTop, dBot));
  float a = clamp(0.5 - d/PX, 0.0, 1.0);
  if (a <= 0.0) return vec4(0.0);
  float u = clamp(q.x/w, -1.0, 1.0);
  float ang = asin(u);
  vec3 col;
  float alpha;
  float inner = exp(-length((p - fp - vec2(0.0, 0.012))*vec2(1.0, 1.3))/0.040);
  if (dTop < 0.0 && q.y > hgt - ry*0.2) {
    // opening: looking into the lit cup
    vec2 tq = (q - vec2(0.0, hgt))/vec2(r, ry);
    float rr = length(tq);
    float lip = smoothstep(0.78, 0.95, rr);
    col = mix(vec3(1.0, 0.72, 0.42)*(0.5 + 0.8*I)*(1.0 - 0.4*rr), glass*(0.9 + 0.8*I) + 0.25, lip);
    alpha = 0.95;
  } else {
    // faceted (diamond-cut) glass
    vec2 g = vec2(ang*2.6 + seed, q.y/hgt*3.2);
    vec2 gf = abs(fract(vec2(g.x + g.y, g.x - g.y)) - 0.5);
    float facet = smoothstep(0.42, 0.5, max(gf.x, gf.y));
    float cellShade = 0.85 + 0.3*hash12(floor(vec2(g.x + g.y, g.x - g.y)) + seed);
    float thick = 1.0 + 1.2*pow(abs(u), 3.0);
    vec3 trans = pow(glass, vec3(thick));
    float glow = (0.28 + 1.35*inner)*I;
    col = trans*glow*cellShade*(0.85 + 0.35*(1.0 - abs(u)));
    col += mix(glass, vec3(1.0, 0.9, 0.8), 0.6)*facet*(0.12 + 0.35*inner*I);
    // specular streak
    col += vec3(1.0, 0.92, 0.85)*smoothstep(0.08, 0.0, abs(u + 0.55))*0.22*(0.4 + 0.6*yy);
    col += vec3(1.0, 0.85, 0.7)*smoothstep(0.05, 0.0, abs(u - 0.7))*0.08;
    // base darker (thick glass bottom)
    col *= mix(0.55, 1.0, smoothstep(0.0, 0.18, yy));
    alpha = 0.9;
  }
  return vec4(col*a, alpha*a);
}

void main(){
  vec2 p0 = (gl_FragCoord.xy - uCenter)/uScale;
  const float ZOOM = 1.12;
  vec2 p = p0/ZOOM - vec2(0.0, 0.055);
  PX = 1.5/(uScale*ZOOM);
  T = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float en = uEnergy*play, beat = uBeat*play, bass = uBass*play, mid = uMid*play;
  float edge = smoothstep(0.495, 0.40, max(abs(p0.x), abs(p0.y)));

  // candle layout (x, bottom, top, radius)
  const float C0x = -0.005, C0b = -0.36, C0t = 0.035, C0r = 0.082;   // centre, tallest
  const float C1x = -0.200, C1b = -0.33, C1t = -0.085, C1r = 0.072;  // left
  const float C2x = 0.195, C2b = -0.34, C2t = -0.165, C2r = 0.070;   // right, shortest
  const float V3x = -0.098, V3b = -0.425, V3h = 0.10, V3r = 0.056;   // ruby votive
  const float V4x = 0.112, V4b = -0.43, V4h = 0.095, V4r = 0.054;    // amber votive

  // per-flame audio (different bands) and flame bases
  float s0 = spec(0.06), s1 = spec(0.30), s2 = spec(0.52), s3 = spec(0.72), s4 = spec(0.88);
  float slow = 0.5 + 0.5*sin(T*0.7);
  I0 = 0.85 + 0.10*slow + play*(0.25*s0 + 0.15*beat);
  I1 = 0.80 + 0.10*sin(T*0.9 + 1.0) + play*(0.30*s1);
  I2 = 0.80 + 0.10*sin(T*0.8 + 2.0) + play*(0.30*s2);
  I3 = 0.85 + play*0.30*s3;
  I4 = 0.85 + play*0.30*s4;
  F0 = vec2(C0x, C0t + 0.010);
  F1 = vec2(C1x, C1t + 0.009);
  F2 = vec2(C2x, C2t + 0.009);
  F3 = vec2(V3x, V3b + 0.052);
  F4 = vec2(V4x, V4b + 0.050);
  float H0 = 0.085*(1.0 + play*(0.10 + 0.45*s0 + 0.18*beat));
  float H1 = 0.072*(1.0 + play*(0.10 + 0.45*s1));
  float H2 = 0.070*(1.0 + play*(0.10 + 0.45*s2));
  float H3 = 0.050*(1.0 + play*(0.05 + 0.35*s3));
  float H4 = 0.048*(1.0 + play*(0.05 + 0.35*s4));
  float wob = 0.15 + play*(0.5*mid + 0.4*uHigh*play);

  // ---- back light: warm bloom behind the cluster + light pool on the surface
  vec4 acc = vec4(0.0);
  float glowAmt = 0.75 + 0.15*slow + play*(0.35*en + 0.15*beat);
  vec2 gq = (p - vec2(0.0, -0.06))*vec2(1.0, 1.25);
  vec3 bloom = vec3(1.0, 0.55, 0.22)*(exp(-length(gq)/0.11)*0.22 + exp(-dot(gq, gq)/0.06)*0.10)*glowAmt;
  vec2 pq = (p - vec2(0.0, -0.405))/vec2(0.36, 0.045);
  bloom += vec3(1.0, 0.60, 0.28)*exp(-dot(pq, pq)*1.6)*0.22*glowAmt;
  vec2 vq3 = (p - vec2(V3x, V3b - 0.005))/vec2(0.10, 0.022), vq4 = (p - vec2(V4x, V4b - 0.005))/vec2(0.10, 0.022);
  bloom += vec3(1.0, 0.12, 0.08)*exp(-dot(vq3, vq3))*0.30*I3 + vec3(1.0, 0.50, 0.12)*exp(-dot(vq4, vq4))*0.28*I4;
  acc.rgb += bloom*edge;
  acc.a += 0.0;

  // ---- candles back to front
  acc = over(acc, pillar(p, C2x, C2b, C2t, C2r, 2.0, F2, I2));
  acc = over(acc, pillar(p, C1x, C1b, C1t, C1r, 1.0, F1, I1));
  acc = over(acc, pillar(p, C0x, C0b, C0t, C0r, 0.0, F0, I0));
  // tea-light flames sit inside the glass: draw them first, tinted by the glass after
  vec4 v3 = votive(p, V3x, V3b, V3h, V3r, vec3(0.95, 0.10, 0.12), 3.0, F3, I3);
  vec4 v4 = votive(p, V4x, V4b, V4h, V4r, vec3(1.0, 0.52, 0.10), 4.0, F4, I4);
  acc = over(acc, v3);
  acc = over(acc, v4);

  // ---- flames (additive light) and their halos
  vec4 f0 = flame(p, F0, H0, 0.0, wob);
  vec4 f1 = flame(p, F1, H1, 1.7, wob);
  vec4 f2 = flame(p, F2, H2, 3.1, wob);
  vec4 f3 = flame(p, F3, H3, 4.3, wob);
  vec4 f4 = flame(p, F4, H4, 5.9, wob);
  // votive flames are seen through the cup below its rim
  float in3 = step(p.y, V3b + V3h)*v3.a, in4 = step(p.y, V4b + V4h)*v4.a;
  f3.rgb *= mix(vec3(1.0), vec3(0.45, 0.10, 0.08), in3); f3.a *= 1.0 - in3;
  f4.rgb *= mix(vec3(1.0), vec3(0.50, 0.30, 0.10), in4); f4.a *= 1.0 - in4;
  vec3 fl = f0.rgb*I0 + f1.rgb*I1 + f2.rgb*I2 + f3.rgb*I3 + f4.rgb*I4;
  float fa = max(max(f0.a, f1.a), max(f2.a, max(f3.a, f4.a)));
  vec3 halo = vec3(0.0);
  vec2 hq;
  hq = (p - F0 - vec2(0.0, H0*0.4))*vec2(1.0, 0.75); halo += I0*(exp(-length(hq)/0.022)*0.45 + exp(-length(hq)/0.07)*0.12);
  hq = (p - F1 - vec2(0.0, H1*0.4))*vec2(1.0, 0.75); halo += I1*(exp(-length(hq)/0.020)*0.40 + exp(-length(hq)/0.06)*0.10);
  hq = (p - F2 - vec2(0.0, H2*0.4))*vec2(1.0, 0.75); halo += I2*(exp(-length(hq)/0.020)*0.40 + exp(-length(hq)/0.06)*0.10);
  hq = (p - F3 - vec2(0.0, H3*0.5))*vec2(1.0, 0.8);  halo += I3*exp(-length(hq)/0.05)*0.10;
  hq = (p - F4 - vec2(0.0, H4*0.5))*vec2(1.0, 0.8);  halo += I4*exp(-length(hq)/0.05)*0.10;
  vec3 light = (fl + vec3(1.0, 0.62, 0.28)*halo*(0.85 + 0.3*en))*edge;

  vec3 rgb = acc.rgb*(1.0 - fa) + light;
  float alpha = clamp(acc.a + fa*0.6*(1.0 - acc.a), 0.0, 1.0);
  rgb = 1.0 - exp(-rgb*1.25);
  gl_FragColor = vec4(rgb*uDim, alpha);
}
