// Royal Crown — Christ the King: a gold crown with crimson velvet cap, crossed arches lined
// with pearls, a jewelled band (sapphire, emerald, ruby), the orb and cross on top, set in
// a soft glory. Gold is bevelled and lit from SDF finite differences.
// Music: the glory breathes with the bass, jewels and pearls sparkle with the highs, a glint
// sweeps across the gold on beats.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

float PX;
const float BW = 0.255;                 // band half width
float yb(float x){ return -0.215 + 0.045*(x/BW)*(x/BW); }
float yt(float x){ return -0.115 + 0.045*(x/BW)*(x/BW); }

float sdEll(vec2 p, vec2 r){ float k = length(p/r); return (k - 1.0)*min(r.x, r.y); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// isosceles spike: base centre c, half width w, height h
float sdSpike(vec2 p, vec2 c, float w, float h){
  vec2 q = p - c; q.x = abs(q.x);
  float u = clamp(q.y/h, 0.0, 1.0);
  float hw = w*pow(1.0 - u, 1.6) + 0.004;           // concave gothic point
  return max(max(q.x - hw, -q.y), q.y - h);
}

// cross pattee centred at c
float sdCross(vec2 p, vec2 c, float s){
  vec2 q = abs(p - c);
  float a = sdBox(q, vec2(s*0.28, s)) ;
  float b = sdBox(q, vec2(s, s*0.28));
  float flare = max(q.x, q.y) - s;      // flare the ends slightly
  return max(min(a, b) - s*0.04*max(q.x, q.y)/s, flare);
}

// arches: two ellipse arcs seen from the front (left/right halves meet at the top)
const vec2 AC = vec2(0.0, -0.11);
const vec2 AR = vec2(0.215, 0.255);
float sdArches(vec2 p){
  vec2 q = p - AC;
  float e = abs(sdEll(q, AR)) - 0.016;
  e = max(e, -q.y + 0.005);
  // the middle arch seen edge-on: a vertical band
  float w = 0.017 - 0.006*clamp(q.y/AR.y, 0.0, 1.0);
  float mid = max(abs(p.x) - w, max(-q.y, q.y - AR.y));
  return min(e, mid);
}

float sdGold(vec2 p){
  float band = max(max(yb(p.x) - p.y, p.y - yt(p.x)), abs(p.x) - BW);
  float d = band;
  // five points rising from the band (perspective-narrowed at the sides)
  d = min(d, sdSpike(p, vec2(0.0, yt(0.0) - 0.01), 0.055, 0.125));
  d = min(d, sdSpike(p, vec2(-0.118, yt(-0.118) - 0.01), 0.046, 0.105));
  d = min(d, sdSpike(p, vec2(0.118, yt(0.118) - 0.01), 0.046, 0.105));
  d = min(d, sdSpike(p, vec2(-0.222, yt(-0.222) - 0.01), 0.030, 0.085));
  d = min(d, sdSpike(p, vec2(0.222, yt(0.222) - 0.01), 0.030, 0.085));
  d = min(d, sdArches(p));
  // orb (monde) and cross
  d = min(d, length(p - vec2(0.0, 0.177)) - 0.034);
  d = min(d, sdCross(p, vec2(0.0, 0.255), 0.036));
  return d;
}

float heightGold(vec2 p){
  float d = sdGold(p);
  float h = smoothstep(0.0, 0.011, -d);
  // engraved rims along the band edges
  float rimT = abs(p.y - yt(p.x) + 0.012), rimB = abs(p.y - yb(p.x) - 0.012);
  float inBand = step(yb(p.x), p.y)*step(p.y, yt(p.x))*step(abs(p.x), BW);
  h -= 0.35*inBand*(exp(-rimT*rimT/0.000012) + exp(-rimB*rimB/0.000012));
  return h;
}

vec3 shadeGold(vec2 p, vec3 n, float sweep){
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(-0.45, 0.65, 0.65));
  float diff = max(dot(n, L), 0.0);
  vec3 r = reflect(-V, n);
  // studio environment: bright sky band above, dark horizon, warm floor bounce
  float ry = r.y + 0.25*r.x + 0.18;
  vec3 env = mix(vec3(0.20,0.10,0.03), vec3(0.03,0.02,0.01), smoothstep(-0.6, 0.0, ry));
  env = mix(env, vec3(1.25,1.10,0.85), smoothstep(0.05, 0.45, ry));
  env += vec3(1.5,1.35,1.1)*exp(-sq((ry - 0.62)/0.08));
  vec3 gold = vec3(1.0, 0.72, 0.28);
  mediump vec3 col = gold*env*0.85 + gold*diff*0.25;
  float spec = pow(max(dot(reflect(-L, n), V), 0.0), 40.0);
  col += vec3(1.0,0.95,0.82)*spec*1.1;
  col += vec3(1.0,0.92,0.75)*sweep*0.6*(0.3 + 0.7*smoothstep(0.0, 0.5, ry));
  return col;
}

// cabochon jewel: returns colour and coverage
vec4 jewel(vec2 p, vec2 c, vec2 r, vec3 base, float sparkle){
  vec2 q = (p - c)/r;
  float l2 = dot(q, q);
  float a = smoothstep(1.0, 1.0 - 2.0*PX/min(r.x, r.y), sqrt(l2));
  if (a <= 0.0) return vec4(0.0);
  vec3 n = normalize(vec3(q*0.9, sqrt(max(1.0 - l2, 0.0)) + 0.2));
  vec3 L = normalize(vec3(-0.45, 0.65, 0.65));
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 60.0);
  float inner = exp(-dot(q - vec2(0.25, -0.35), q - vec2(0.25, -0.35))*2.5);  // light through the stone
  mediump vec3 col = base*(0.25 + 0.9*inner) + base*base*0.6*n.z;
  col += vec3(1.0)*spec*(1.2 + sparkle);
  // facet star glint
  float g = exp(-l2*25.0)*sparkle;
  col += vec3(1.0)*g;
  return vec4(col, a);
}

void main(){
  vec2 p0 = (gl_FragCoord.xy - uCenter)/uScale;
  float em = smoothstep(0.5, 0.41, max(abs(p0.x), abs(p0.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  const float ZOOM = 1.18;                 // crown drawn a little larger than its design units
  vec2 p = p0/ZOOM + vec2(0.0, 0.01);
  PX = 1.0/max(uScale*ZOOM, 1.0);
  float t = uTime, pl = uPlaying;
  float bass = uBass*pl, high = uHigh*pl, beat = uBeat*pl;

  vec3 rgb = vec3(0.0);
  float alpha = 0.0;

  // --- glory behind the crown
  vec2 gq = p - vec2(0.0, 0.02);
  float gr = length(gq);
  float ga = atan(gq.y, gq.x + 1e-6);
  float rays = pow(vnoise(vec2(ga*10.0 + t*0.04, 1.0)), 2.5)*0.6 + pow(vnoise(vec2(ga*23.0 - t*0.03, 5.0)), 4.0)*0.5;
  float glory = (exp(-gr*gr/0.06)*0.45 + rays*exp(-gr*5.5)*0.55)*(0.85 + 0.35*bass + 0.05*sin(t*0.5));
  vec3 glow = vec3(1.0, 0.72, 0.32)*glory;

  // --- crimson velvet cap inside the arches
  vec2 vq = p - AC;
  float cap = smoothstep(PX, -PX, sdEll(vq, AR - vec2(0.008)))*step(yt(p.x) - 0.02, p.y);
  float fold = 0.75 + 0.25*sin(atan(vq.x, vq.y + 0.2001)*14.0);
  vec3 velvet = vec3(0.32, 0.02, 0.06)*(0.35 + 0.65*smoothstep(-0.1, 0.25, vq.y))*fold;
  velvet += vec3(0.6, 0.1, 0.15)*0.25*pow(max(1.0 - abs(vq.x)/AR.x, 0.0), 3.0)*smoothstep(0.0, 0.2, vq.y);
  rgb = mix(rgb, velvet, cap);
  alpha = max(alpha, cap);

  // --- gold body
  float dG = sdGold(p);
  float cov = smoothstep(PX, -PX, dG);
  if (cov > 0.0){
    float e = 0.002;
    float h0 = heightGold(p);
    float hx = heightGold(p + vec2(e, 0.0)), hy = heightGold(p + vec2(0.0, e));
    vec3 n = normalize(vec3(-(hx - h0)/e*0.016, -(hy - h0)/e*0.016, 1.0));
    // band curvature: it is a cylinder
    float inBand = step(yb(p.x) - 0.002, p.y)*step(p.y, yt(p.x) + 0.002);
    n = normalize(n + vec3(p.x/BW*0.9, 0.0, 0.0)*inBand);
    float sw = exp(-sq((p.x + p.y*0.5) - (fract(t*0.08) * 1.6 - 0.8))/0.004)*(0.25 + 0.75*beat);
    vec3 g = shadeGold(p, n, sw);
    rgb = mix(rgb, g, cov);
    alpha = max(alpha, cov);
  }

  // --- jewels on the band and on the points
  float sp = 0.4*high + 0.15*(0.5 + 0.5*sin(t*1.3));
  float ym = 0.5*(yb(0.0) + yt(0.0));
  vec4 j;
  j = jewel(p, vec2(0.0, ym + 0.002), vec2(0.030, 0.026), vec3(0.85, 0.04, 0.08), sp); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(-0.105, 0.5*(yb(-0.105) + yt(-0.105))), vec2(0.020, 0.022), vec3(0.04, 0.55, 0.25), sp*0.8); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(0.105, 0.5*(yb(0.105) + yt(0.105))), vec2(0.020, 0.022), vec3(0.04, 0.55, 0.25), sp*0.8); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(-0.198, 0.5*(yb(-0.198) + yt(-0.198))), vec2(0.012, 0.020), vec3(0.06, 0.18, 0.85), sp*0.6); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(0.198, 0.5*(yb(0.198) + yt(0.198))), vec2(0.012, 0.020), vec3(0.06, 0.18, 0.85), sp*0.6); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(0.0, yt(0.0) + 0.030), vec2(0.013, 0.016), vec3(0.06, 0.18, 0.85), sp); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(-0.118, yt(-0.118) + 0.022), vec2(0.010, 0.013), vec3(0.85, 0.04, 0.08), sp); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(0.118, yt(0.118) + 0.022), vec2(0.010, 0.013), vec3(0.85, 0.04, 0.08), sp); rgb = mix(rgb, j.rgb, j.a);
  j = jewel(p, vec2(0.0, 0.255), vec2(0.010, 0.010), vec3(0.85, 0.04, 0.08), sp); rgb = mix(rgb, j.rgb, j.a);

  // --- pearls: on the spike tips and along the arches
  vec3 Lp = normalize(vec3(-0.45, 0.65, 0.65));
  float pearl = 0.0; vec3 pn = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < 5; i++){
    float fi = float(i) - 2.0;
    float x = sign(fi)*(abs(fi) > 1.5 ? 0.222 : (abs(fi) > 0.5 ? 0.118 : 0.0));
    float hgt = abs(fi) < 0.5 ? 0.125 : (abs(fi) < 1.5 ? 0.105 : 0.085);
    vec2 c = vec2(x, yt(x) - 0.01 + hgt + 0.004);
    float r = abs(fi) < 1.5 ? 0.012 : 0.009;
    vec2 q = (p - c)/r;
    float l = length(q);
    float a = smoothstep(1.0, 1.0 - 2.0*PX/r, l);
    if (a > pearl){ pearl = a; pn = vec3(q, sqrt(max(1.0 - l*l, 0.0))); }
  }
  // along the arches (angle-indexed)
  {
    vec2 q = (p - AC)/AR;
    float ang = atan(q.y, q.x + 1e-6);
    float k = floor(ang/0.157 + 0.5);
    float a0 = k*0.157;
    if (a0 > 0.10 && a0 < 3.04){
      vec2 c = AC + AR*vec2(cos(a0), sin(a0));
      float r = 0.0085;
      vec2 qq = (p - c)/r;
      float l = length(qq);
      float a = smoothstep(1.0, 1.0 - 2.0*PX/r, l);
      if (a > pearl){ pearl = a; pn = vec3(qq, sqrt(max(1.0 - l*l, 0.0))); }
    }
  }
  // along the band's lower rim
  {
    float k = floor(p.x/0.024 + 0.5);
    float x = k*0.024;
    if (abs(x) < BW - 0.01){
      vec2 c = vec2(x, yb(x) + 0.010);
      float r = 0.0062;
      vec2 qq = (p - c)/r;
      float l = length(qq);
      float a = smoothstep(1.0, 1.0 - 2.0*PX/r, l);
      if (a > pearl){ pearl = a; pn = vec3(qq, sqrt(max(1.0 - l*l, 0.0))); }
    }
  }
  if (pearl > 0.0){
    float d = max(dot(pn, Lp), 0.0);
    float s = pow(max(dot(reflect(-Lp, pn), vec3(0.0, 0.0, 1.0)), 0.0), 40.0);
    vec3 pc = vec3(0.98, 0.95, 0.90)*(0.50 + 0.60*d) + vec3(0.9, 0.8, 0.85)*0.15*(1.0 - pn.z) + vec3(1.0)*s*(0.8 + sp);
    rgb = mix(rgb, pc, pearl);
    alpha = max(alpha, pearl);
  }

  // --- sparkles on the highs (short four-point glints at a few gem positions)
  float spark = 0.0;
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    vec2 c = i == 0 ? vec2(-0.008, ym + 0.012) : (i == 1 ? vec2(0.0, 0.262) : (i == 2 ? vec2(-0.112, yt(-0.118) + 0.030) : vec2(0.192, ym + 0.040)));
    float ph = fract(t*0.35 + fi*0.27);
    float amp = pow(sin(ph*3.14159), 4.0)*(0.25 + 1.2*high);
    vec2 q = abs(p - c);
    spark += amp*(exp(-q.x/0.0018)*exp(-q.y/0.025) + exp(-q.y/0.0018)*exp(-q.x/0.025) + exp(-dot(q, q)/0.00004));
  }
  vec3 emit = glow*(1.0 - alpha) + vec3(1.0, 0.95, 0.85)*spark;
  rgb += emit;
  alpha = alpha + (1.0 - alpha)*clamp(dot(glow, vec3(0.3))*0.7, 0.0, 1.0);
  rgb = 1.0 - exp(-rgb*1.3);
  rgb *= em*uDim;
  gl_FragColor = vec4(rgb, alpha*em);
}
