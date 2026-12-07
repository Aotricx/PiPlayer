// Luther Rose — Martin Luther's seal as an embossed medallion: a black cross in a red heart,
// set in a white five-petalled rose on a sky-blue field, encircled by a gold ring.
// ("The heart of a Christian rests on roses when it stands beneath the cross.")
// Bevels are lit from SDF finite-difference normals.
// Music: a glint sweeps the gold ring on beats, the rose breathes with the bass, faint stars
// twinkle in the blue field with the highs.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

float PX;
const float RR = 0.365;          // gold ring centre radius
const float RW = 0.026;          // ring half width
float SC = 1.0;                  // rose breathing scale

float dot2(vec2 v){ return dot(v, v); }
float sdHeart(vec2 p){           // bottom tip at origin, height ~1
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0)/4.0;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5*max(p.x + p.y, 0.0))))*sign(p.x - p.y);
}
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

float sdPetals(vec2 p, out vec2 pc){
  float d = 1e5; pc = vec2(0.0);
  for (int i = 0; i < 5; i++){
    float a = 1.5708 + float(i)*1.256637;
    vec2 c = vec2(cos(a), sin(a))*0.165*SC;
    float di = length(p - c) - 0.125*SC;
    if (di < d){ d = di; pc = c; }
  }
  return min(d, length(p) - 0.20*SC);
}
float sdSepals(vec2 p){
  float d = 1e5;
  for (int i = 0; i < 5; i++){
    float a = 1.5708 + 0.628318 + float(i)*1.256637;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
    // leaf: lens shape from r=0.20 to r=0.315
    float u = clamp((q.x - 0.20*SC)/(0.115*SC), 0.0, 1.0);
    float w = 0.030*SC*sin(u*3.14159);
    float di = max(abs(q.y) - w, max(0.20*SC - q.x, q.x - 0.315*SC));
    d = min(d, di);
  }
  return d;
}
float sdHeartS(vec2 p){ return sdHeart((p - vec2(0.0, -0.118*SC))/(0.225*SC))*0.225*SC; }
float sdCrossS(vec2 p){
  vec2 q = (p - vec2(0.0, 0.010*SC))/SC;
  float v = sdBox(q - vec2(0.0, 0.0), vec2(0.016, 0.085));
  float h = sdBox(q - vec2(0.0, 0.025), vec2(0.058, 0.016));
  return min(v, h)*SC;
}
float sdRing(vec2 p){ return abs(length(p) - RR) - RW; }

vec3 bevelN(float sd, vec2 g, float bev, float k){
  float slope = 1.0 - smoothstep(0.0, bev, -sd);
  return normalize(vec3(normalize(g + 1e-6)*slope*k, 1.0));
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.0/max(uScale, 1.0);
  float em = smoothstep(0.5, 0.42, max(abs(p.x), abs(p.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime, pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, high = uHigh*pl;
  SC = 1.0 + 0.025*bass + 0.006*sin(t*0.6);
  vec3 L = normalize(vec3(-0.45, 0.6, 0.66));
  float r = length(p);
  float e = 0.0015;

  vec3 rgb = vec3(0.0);
  float alpha = 0.0;

  // --- outer glow (fades well inside the square)
  float glow = exp(-sq(max(r - RR, 0.0)/0.035))*0.35 + exp(-max(r - RR, 0.0)/0.04)*0.15;
  glow *= (0.8 + 0.4*bass + 0.3*beat)*smoothstep(0.48, 0.40, r);

  // --- blue field (disc inside the ring), slightly domed
  float field = smoothstep(RR + PX, RR - PX, r);
  vec3 blue = mix(vec3(0.30, 0.60, 0.95), vec3(0.10, 0.30, 0.72), smoothstep(0.0, RR, length(p - vec2(-0.08, 0.10))));
  blue *= 0.85 + 0.15*vnoise(p*12.0 + t*0.05);
  // faint stars in the heavenly field
  vec2 g = p*30.0; vec2 c0 = floor(g); vec2 f = fract(g) - 0.5;
  float sh = h21(c0);
  vec2 so = vec2(h21(c0 + 2.1), h21(c0 + 5.7)) - 0.5;
  float st = smoothstep(0.10, 0.0, length(f - so*0.6))*step(0.88, sh)*(0.35 + 0.65*(0.5 + 0.5*sin(t*(1.0 + sh*3.0) + sh*40.0)))*(0.5 + 1.2*high);
  blue += vec3(0.85, 0.92, 1.0)*st*0.5;
  // inner shadow under the ring
  blue *= 1.0 - 0.45*exp(-(RR - RW - r)/0.02);
  rgb = mix(rgb, blue, field);
  alpha = max(alpha, field);

  // --- green sepals between the petals
  float dS = sdSepals(p);
  float sepal = smoothstep(PX, -PX, dS);
  if (sepal > 0.0){
    vec2 gS = vec2(sdSepals(p + vec2(e, 0.0)) - dS, sdSepals(p + vec2(0.0, e)) - dS);
    vec3 n = bevelN(dS, gS, 0.012, 1.4);
    vec3 green = vec3(0.10, 0.45, 0.15)*(0.35 + 0.85*max(dot(n, L), 0.0));
    rgb = mix(rgb, green, sepal);
  }

  // --- white rose: five petals, each overlapping the previous one (pinwheel order)
  vec3 rose = vec3(0.0); float roseA = 0.0;
  for (int k = 0; k < 6; k++){
    float i = float(k == 5 ? 0 : k);
    float a = 1.5708 + i*1.256637;
    vec2 c = vec2(cos(a), sin(a))*0.165*SC;
    float R = 0.125*SC;
    vec2 dv = (p - c)/R;
    float dd = length(p - c) - R;
    float cov = smoothstep(PX, -PX, dd);
    if (k == 5){
      // close the ring: petal 0 lies over petal 4 only on petal 4's side
      vec2 ax = vec2(cos(a), sin(a));
      cov *= smoothstep(-0.004, 0.004, dot(p, vec2(ax.y, -ax.x)));
    }
    // soft shadow cast onto the petals beneath
    rose *= 1.0 - 0.30*exp(-max(dd, 0.0)/0.010)*step(0.0, dd)*roseA;
    if (cov > 0.0){
      float l = length(dv);
      vec3 n = normalize(vec3(dv*0.55 + normalize(dv + 1e-5)*0.9*smoothstep(0.80, 1.0, l), 1.0));
      float diff = max(dot(n, L), 0.0);
      float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 20.0);
      vec3 w = vec3(0.98, 0.97, 0.94)*(0.70 + 0.38*diff) + vec3(1.0)*spec*0.15;
      // cupped petal: shadowed toward the rose centre, cool tint in the hollow
      float inward = dot(dv, -normalize(c + 1e-5));
      w *= 1.0 - 0.16*smoothstep(-0.2, 0.9, inward)*(1.0 - smoothstep(0.85, 1.0, l));
      w = mix(w, w*vec3(0.88, 0.91, 1.0), 0.5*smoothstep(0.2, 0.9, inward));
      // delicate veins
      rose = mix(rose, w, cov);
      roseA = max(roseA, cov);
    }
  }
  rgb = mix(rgb, rose, roseA);
  alpha = max(alpha, roseA);

  // --- red heart
  float dH = sdHeartS(p);
  float heart = smoothstep(PX, -PX, dH);
  if (heart > 0.0){
    vec2 gH = vec2(sdHeartS(p + vec2(e, 0.0)) - dH, sdHeartS(p + vec2(0.0, e)) - dH);
    vec3 n = bevelN(dH, gH, 0.030, 1.6);
    vec2 hc = (p - vec2(0.0, 0.0))/0.12;
    n = normalize(n + vec3(hc*0.25, 0.0));
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 50.0);
    vec3 red = vec3(0.70, 0.04, 0.06)*(0.30 + 0.85*diff) + vec3(1.0, 0.85, 0.85)*spec*0.8;
    red += vec3(0.6, 0.05, 0.05)*0.25*(0.5 + 0.5*bass);
    rgb = mix(rgb, red, heart);
  }

  // --- black cross
  float dC = sdCrossS(p);
  float cr = smoothstep(PX, -PX, dC);
  if (cr > 0.0){
    vec2 gC = vec2(sdCrossS(p + vec2(e, 0.0)) - dC, sdCrossS(p + vec2(0.0, e)) - dC);
    vec3 n = bevelN(dC, gC, 0.008, 1.6);
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 30.0);
    vec3 blk = vec3(0.025, 0.022, 0.028)*(0.6 + 0.8*diff) + vec3(0.7, 0.7, 0.75)*spec*0.35;
    rgb = mix(rgb, blk, cr);
  }

  // --- gold ring
  float dR = sdRing(p);
  float ring = smoothstep(PX, -PX, dR);
  if (ring > 0.0){
    vec2 rd = p/max(r, 1e-4);
    float u = (r - RR)/RW;                                 // -1 inner .. 1 outer
    vec3 n = normalize(vec3(rd*u*0.9, sqrt(max(1.0 - u*u*0.81, 0.0))));
    // engraved bead pattern around the ring
    float ang = atan(p.y, p.x);
    float bead = smoothstep(0.35, 0.0, abs(u))*(0.5 + 0.5*cos(ang*72.0));
    n = normalize(n + vec3(-rd.y, rd.x, 0.0)*0.25*sin(ang*72.0)*smoothstep(0.4, 0.0, abs(u)));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 rr = reflect(-V, n);
    float ry = rr.y + 0.25*rr.x + 0.18;
    vec3 env = mix(vec3(0.18, 0.09, 0.03), vec3(1.25, 1.10, 0.85), smoothstep(0.0, 0.5, ry));
    env += vec3(1.4, 1.3, 1.0)*exp(-sq((ry - 0.6)/0.09));
    vec3 gold = vec3(1.0, 0.72, 0.28)*env*0.85 + vec3(1.0, 0.72, 0.28)*max(dot(n, L), 0.0)*0.25;
    gold += vec3(1.0, 0.95, 0.8)*pow(max(dot(reflect(-L, n), V), 0.0), 40.0);
    // glint sweeping around the ring
    float sw = fract(t*0.07);
    float da = abs(mod(ang/6.28318 + 0.5 - sw + 0.5, 1.0) - 0.5);
    gold += vec3(1.0, 0.92, 0.75)*exp(-da*da/0.0006)*(0.35 + 0.9*beat);
    gold *= 0.92 + 0.08*bead;
    rgb = mix(rgb, gold, ring);
    alpha = max(alpha, ring);
  }

  rgb = clamp(rgb, 0.0, 1.0);
  rgb += (1.0 - exp(-vec3(1.0, 0.78, 0.40)*glow*1.3))*(1.0 - alpha);
  alpha = alpha + (1.0 - alpha)*clamp(glow*0.5, 0.0, 1.0);
  rgb *= em*uDim;
  gl_FragColor = vec4(rgb, alpha*em);
}
