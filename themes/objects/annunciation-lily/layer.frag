// Annunciation Lily — the Madonna lily of the Annunciation: a tall stem with an open
// six-petalled bloom facing us, two trumpet blossoms and buds, slender leaves, all touched by
// a diagonal shaft of golden light from above ("Hail, full of grace").
// Petals are lit with SDF-gradient normals. Music: the light shaft breathes with the energy,
// the bloom glows with the bass, motes in the beam glint with the highs.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

float PX;
vec3 LDIR;
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h); }

void over(inout vec4 acc, vec3 c, float a){ acc.rgb = c*a + acc.rgb*(1.0 - a); acc.a = a + acc.a*(1.0 - a); }

float stemX(float y){ return 0.012*sin((y + 0.42)*4.0) - 0.004; }

// pointed lance shape along +x from origin: length l, half width w
float sdLance(vec2 q, float l, float w){
  float u = clamp(q.x/l, 0.0, 1.0);
  float hw = w*pow(max(sin(3.14159*pow(u, 0.75)), 0.0), 0.9);
  return max(abs(q.y) - hw, max(-q.x, q.x - l));
}

// one tepal of the open bloom: returns colour (rgb) and coverage (a)
vec4 tepal(vec2 p, float ang, float l, float w){
  vec2 q = rot(p, -ang);
  float u0 = clamp(q.x/l, 0.0, 1.0);
  q.y -= 0.10*l*u0*u0*u0;                                  // tip sweeps slightly sideways
  float u = u0;
  float hw = w*pow(max(sin(3.14159*pow(u, 0.62)), 0.0), 0.75) + 1e-4;
  float d = max(abs(q.y) - hw, max(-q.x, q.x - l));
  float a = smoothstep(PX, -PX, d);
  if (a <= 0.0) return vec4(0.0);
  float v = clamp(q.y/hw, -1.0, 1.0);
  // surface rises out of the throat, then the tip curls back; midrib trough
  vec3 nl = vec3(-0.85*cos(3.14159*u*0.95), -0.9*v, 1.0);
  vec3 n = normalize(vec3(rot(nl.xy, ang), nl.z));
  float diff = max(dot(n, LDIR), 0.0);
  float spec = pow(max(dot(reflect(-LDIR, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);
  vec3 c = vec3(0.98, 0.97, 0.93)*(0.68 + 0.38*diff) + vec3(1.0, 0.98, 0.92)*spec*0.18;
  c = mix(vec3(0.72, 0.84, 0.48)*(0.6 + 0.4*diff), c, smoothstep(0.04, 0.32, u));   // green throat
  c *= 1.0 - 0.14*exp(-v*v*30.0)*smoothstep(0.08, 0.3, u)*(1.0 - u);               // midrib groove
  c *= 0.97 + 0.03*cos(v*12.0);                                                     // fine ribs
  // a thin cool outline so overlapping tepals read
  c *= 1.0 - 0.22*smoothstep(-2.5*PX, 0.0, d);
  return vec4(c, a);
}

// trumpet blossom seen from the side, from base b along direction ang
vec4 trumpet(vec2 p, vec2 b, float ang, float s){
  vec2 q = rot(p - b, -ang)/s;
  float L = 0.12;
  float u = q.x/L;
  float w = 0.007 + 0.030*pow(clamp(u, 0.0, 1.0), 1.8);
  float body = max(abs(q.y) - w, max(-q.x, q.x - L));
  // recurved tepal tips flaring at the mouth (three visible lobes)
  float lobes = 1e5;
  for (int i = 0; i < 3; i++){
    float fi = float(i) - 1.0;
    vec2 tq = q - vec2(L - 0.004, fi*0.030);
    vec2 tr = rot(tq, -fi*0.75);
    tr.y -= fi*0.25*tr.x*tr.x/0.05;
    lobes = min(lobes, sdLance(tr + vec2(0.006, 0.0), 0.050, 0.019));
  }
  float d = min(body, lobes);
  float a = smoothstep(PX/s, -PX/s, d);
  if (a <= 0.0) return vec4(0.0);
  float v = clamp(q.y/max(w, 0.008), -1.0, 1.0);
  vec3 n = normalize(vec3(rot(vec2(0.0, v*0.8), ang), sqrt(max(1.0 - v*v*0.64, 0.0))));
  float diff = max(dot(n, LDIR), 0.0);
  vec3 c = vec3(0.96, 0.95, 0.90)*(0.50 + 0.55*diff);
  c = mix(vec3(0.62, 0.78, 0.40)*(0.55 + 0.45*diff), c, smoothstep(0.05, 0.55, u));
  // dark throat at the mouth
  c *= 1.0 - 0.30*exp(-sq((q.x - L)/0.008))*smoothstep(0.6, 0.0, abs(v));
  // ribs along the trumpet
  c *= 0.94 + 0.06*cos(v*9.0);
  return vec4(c, a);
}

vec4 bud(vec2 p, vec2 b, float ang, float l, float w){
  vec2 q = rot(p - b, -ang);
  float u = clamp(q.x/l, 0.0, 1.0);
  float hw = w*pow(max(sin(3.14159*pow(u, 0.55)), 0.0), 0.8);
  float d = max(abs(q.y) - hw, max(-q.x, q.x - l));
  float a = smoothstep(PX, -PX, d);
  if (a <= 0.0) return vec4(0.0);
  float v = q.y/(hw + 1e-4);
  vec3 n = normalize(vec3(rot(vec2(0.0, v*0.8), ang), sqrt(max(1.0 - v*v*0.64, 0.0))));
  float diff = max(dot(n, LDIR), 0.0);
  vec3 c = mix(vec3(0.55, 0.72, 0.35), vec3(0.92, 0.93, 0.85), smoothstep(0.2, 0.9, u))*(0.45 + 0.6*diff);
  c *= 0.93 + 0.07*cos(v*7.0);
  return vec4(c, a);
}

vec4 leaf(vec2 p, vec2 b, float ang, float l, float w){
  vec2 q = rot(p - b, -ang);
  q.y -= 0.12*q.x*q.x/l;                                   // gentle arc
  float d = sdLance(q, l, w);
  float a = smoothstep(PX, -PX, d);
  if (a <= 0.0) return vec4(0.0);
  float u = clamp(q.x/l, 0.0, 1.0);
  float v = q.y/(w*pow(max(sin(3.14159*pow(u, 0.75)), 0.0), 0.9) + 1e-4);
  vec3 n = normalize(vec3(rot(vec2(0.0, v*0.7), ang), 1.0));
  float diff = max(dot(n, LDIR), 0.0);
  vec3 c = vec3(0.12, 0.38, 0.14)*(0.40 + 0.75*diff);
  c *= 1.0 - 0.25*exp(-v*v*30.0);                         // midvein
  return vec4(c, a);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.0/max(uScale, 1.0);
  float em = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime, pl = uPlaying;
  float bass = (0.30*uBass + 1.15*uBeat)*pl, high = uHigh*pl;
  LDIR = normalize(vec3(-0.55, 0.60, 0.58));
  float sway = 0.010*sin(t*0.45) + 0.006*uMid*pl*sin(t*1.7);

  // --- shaft of light from the upper left
  vec2 bo = vec2(-0.42, 0.46);
  vec2 bd = normalize(vec2(0.62, -0.78));
  vec2 rel = p - bo;
  float along = dot(rel, bd);
  float across = abs(rel.x*bd.y - rel.y*bd.x);
  float bw = 0.05 + 0.16*max(along, 0.0);
  float beam = smoothstep(bw, bw*0.1, across)*smoothstep(0.0, 0.12, along)*smoothstep(0.95, 0.40, along);
  float streak = 0.75 + 0.25*vnoise(vec2(across*40.0, along*2.0 - t*0.06));
  vec3 emit = vec3(1.0, 0.86, 0.55)*beam*streak*(0.16 + 0.10*uEnergy*pl);
  // motes in the light
  vec2 mg = p*38.0 + vec2(t*0.10, -t*0.18); vec2 mc = floor(mg); vec2 mf = fract(mg) - 0.5;
  float mh = h21(mc);
  vec2 mo = vec2(h21(mc + 4.2), h21(mc + 8.8)) - 0.5;
  float mote = smoothstep(0.12, 0.0, length(mf - mo*0.6))*step(0.85, mh);
  emit += vec3(1.0, 0.92, 0.70)*mote*beam*(0.35 + 0.35*sin(t*1.2 + mh*30.0) + 0.8*high);

  vec4 acc = vec4(0.0);
  // --- stem with leaves
  vec2 sp = p - vec2(sway*(p.y + 0.42)*2.0, 0.0);
  float sx = stemX(sp.y);
  float stemD = abs(sp.x - sx) - 0.0065*(1.0 - 0.3*smoothstep(-0.4, 0.1, sp.y));
  float stem = smoothstep(PX, -PX, stemD)*step(sp.y, 0.10)*smoothstep(-0.41, -0.33, sp.y);
  float sv = clamp((sp.x - sx)/0.0065, -1.0, 1.0);
  vec3 stemC = vec3(0.16, 0.42, 0.16)*(0.45 + 0.6*max(dot(normalize(vec3(sv, 0.0, sqrt(max(1.0 - sv*sv, 0.0)))), LDIR), 0.0));
  over(acc, stemC, stem);
  vec4 c;
  float fadeLow = smoothstep(-0.41, -0.30, sp.y);
  c = leaf(sp, vec2(stemX(-0.30), -0.30), 2.45, 0.17, 0.020); over(acc, c.rgb, c.a*fadeLow);
  c = leaf(sp, vec2(stemX(-0.24), -0.24), 0.65, 0.16, 0.019); over(acc, c.rgb, c.a);
  c = leaf(sp, vec2(stemX(-0.15), -0.15), 2.55, 0.13, 0.016); over(acc, c.rgb, c.a);
  c = leaf(sp, vec2(stemX(-0.08), -0.08), 0.55, 0.12, 0.015); over(acc, c.rgb, c.a);
  // pedicels
  float ped = min(sdSeg(sp, vec2(stemX(0.00), 0.00), vec2(-0.085, 0.045)), sdSeg(sp, vec2(stemX(-0.04), -0.04), vec2(0.090, -0.010)));
  ped = min(ped, min(sdSeg(sp, vec2(stemX(0.08), 0.08), vec2(0.075, 0.250)), sdSeg(sp, vec2(stemX(0.08), 0.08), vec2(-0.070, 0.255))));
  over(acc, vec3(0.18, 0.42, 0.18)*0.8, smoothstep(0.0035 + PX, 0.0035, ped));
  // buds
  c = bud(sp, vec2(0.075, 0.250), 1.25, 0.085, 0.017); over(acc, c.rgb, c.a);
  c = bud(sp, vec2(-0.070, 0.255), 1.95, 0.070, 0.014); over(acc, c.rgb, c.a);
  // trumpet blossoms
  c = trumpet(sp, vec2(-0.085, 0.045), 2.75, 1.0); over(acc, c.rgb, c.a);
  c = trumpet(sp, vec2(0.090, -0.010), 0.30, 0.92); over(acc, c.rgb, c.a);

  // --- the open bloom facing us
  vec2 bc = vec2(stemX(0.12) + 0.004, 0.120) + vec2(sway*1.1, 0.0);
  vec2 q = p - bc;
  float bloom = 1.0 + 0.03*bass;
  q /= bloom;
  // outer whorl then inner whorl
  for (int i = 0; i < 3; i++){
    float a = 1.5708 + 0.5236 + float(i)*2.0944;
    c = tepal(q, a, 0.150, 0.050); over(acc, c.rgb, c.a);
  }
  for (int i = 0; i < 3; i++){
    float a = 1.0472 + float(i)*2.0944;
    c = tepal(q, a, 0.138, 0.056); over(acc, c.rgb, c.a);
  }
  // throat glow and stamens
  float th = exp(-dot(q, q)/0.0012);
  acc.rgb += vec3(0.55, 0.65, 0.25)*0.20*th*acc.a;
  float fil = 1e5; float anth = 0.0;
  for (int i = 0; i < 6; i++){
    float a = 0.35 + float(i)*1.0472 + 0.15*sin(float(i)*3.1);
    vec2 tip = vec2(cos(a), sin(a))*(0.078 + 0.010*sin(float(i)*1.7));
    fil = min(fil, sdSeg(q, vec2(0.0), tip));
    vec2 aq = rot(q - tip, -a);
    anth = max(anth, smoothstep(PX, -PX, length(aq*vec2(1.0, 2.6)) - 0.0105));
  }
  over(acc, vec3(0.75, 0.82, 0.55), smoothstep(0.0022 + PX, 0.0022, fil));
  vec3 anthC = vec3(0.85, 0.42, 0.08)*(0.8 + 0.4*bass);
  over(acc, anthC, anth);
  float pist = smoothstep(PX, -PX, sdSeg(q, vec2(0.0), vec2(0.012, 0.090)) - 0.0028);
  over(acc, vec3(0.70, 0.80, 0.45), pist);
  over(acc, vec3(0.55, 0.65, 0.30), smoothstep(PX, -PX, length(q - vec2(0.012, 0.092)) - 0.0060));

  // --- glow around the bloom (behind/over softly) and light on the petals from the beam
  float r = length(p - bc);
  vec3 halo = vec3(1.0, 0.90, 0.65)*(exp(-r*r/0.030)*0.22 + exp(-r/0.15)*0.06)*(0.85 + 0.3*bass);
  acc.rgb += acc.rgb*beam*0.25;
  vec3 rgb = clamp(acc.rgb, 0.0, 1.0);
  vec3 glowC = 1.0 - exp(-(emit + halo)*1.3);
  rgb += glowC*(1.0 - acc.a);
  float alpha = acc.a + (1.0 - acc.a)*clamp(dot(emit + halo, vec3(0.33))*0.6, 0.0, 1.0);
  rgb *= em*uDim;
  gl_FragColor = vec4(rgb, alpha*em);
}
