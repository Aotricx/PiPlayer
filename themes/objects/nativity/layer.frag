// Nativity — the stable at Bethlehem under starlight: a timber and thatch shelter whose inside
// glows gold from the Child in the manger, Mary kneeling and Joseph with his staff in
// silhouette, rim-lit by that light; the star above sends its beam down onto the roof.
// Music: the Child's light breathes with the bass, the star glints with the highs and swells
// on beats.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

float PX;
const float GY = -0.285;             // ground line
const vec2  BABY = vec2(0.0, -0.215);

float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0 - h); }
float sdEll(vec2 p, vec2 r){ float k = length(p/r); return (k - 1.0)*min(r.x, r.y); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*h); }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }

// Mary (kneeling, facing right) and Joseph (standing, facing left, with staff)
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb){
  vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0);
  return length(pa - ba*h) - mix(ra, rb, h);
}
float sdFigures(vec2 p){
  // Mary: kneeling, bowed toward the manger, veil flowing down her back
  float lap   = sdEll(p - vec2(-0.112, -0.262), vec2(0.058, 0.026));
  float back  = sdCap(p, vec2(-0.128, -0.255), vec2(-0.092, -0.148), 0.034, 0.024);
  float head  = sdEll(rot(p - vec2(-0.078, -0.118), -0.5), vec2(0.018, 0.022));
  float veil  = sdCap(p, vec2(-0.090, -0.104), vec2(-0.160, -0.270), 0.020, 0.030);
  float arms  = sdCap(p, vec2(-0.092, -0.158), vec2(-0.054, -0.184), 0.012, 0.009);
  float mary = smin(lap, back, 0.020);
  mary = smin(mary, veil, 0.018);
  mary = smin(mary, head, 0.010);
  mary = smin(mary, arms, 0.008);
  mary = max(mary, GY - p.y);
  // Joseph: standing, head bowed, holding his staff
  float robe  = sdCap(p, vec2(0.150, GY + 0.004), vec2(0.136, -0.100), 0.046, 0.028);
  float hem   = sdEll(p - vec2(0.150, GY + 0.010), vec2(0.052, 0.016));
  float jhead = sdEll(rot(p - vec2(0.124, -0.064), 0.35), vec2(0.018, 0.022));
  float hood  = sdEll(rot(p - vec2(0.137, -0.070), 0.25), vec2(0.024, 0.032));
  float jarm  = sdCap(p, vec2(0.134, -0.110), vec2(0.176, -0.128), 0.012, 0.009);
  float jo = smin(robe, hem, 0.015);
  jo = smin(jo, smin(jhead, hood, 0.008), 0.012);
  jo = smin(jo, jarm, 0.008);
  float staff = sdSeg(p, vec2(0.184, GY), vec2(0.178, -0.022)) - 0.0042;
  float crook = abs(length(p - vec2(0.166, -0.022)) - 0.012) - 0.0042;
  crook = max(crook, -(p.y + 0.022));
  jo = min(jo, min(staff, crook));
  jo = max(jo, GY - p.y);
  return min(mary, jo);
}

// manger: trapezoid trough on crossed legs
float sdManger(vec2 p){
  vec2 q = p - vec2(0.0, -0.232);
  float w = 0.070 - 0.016*clamp((0.022 - q.y)/0.044, 0.0, 1.0);
  float box = max(abs(q.x) - w, abs(q.y) - 0.022);
  float l1 = sdSeg(p, vec2(-0.050, GY), vec2(0.035, -0.240)) - 0.006;
  float l2 = sdSeg(p, vec2(0.050, GY), vec2(-0.035, -0.240)) - 0.006;
  return min(box, min(l1, l2));
}

float sdStable(vec2 p, out float roofMask){
  // roof: A-frame thatch slab
  float apex = 0.145;
  vec2 q = vec2(abs(p.x), p.y);
  vec2 a = vec2(0.0, apex), b = vec2(0.36, -0.020);
  float roofLine = sdSeg(q, a, b);
  float roof = roofLine - 0.024 - 0.006*vnoise(vec2(q.x*90.0, 1.0));
  roofMask = smoothstep(PX, -PX, roof);
  // posts
  float post = max(abs(q.x - 0.272) - 0.011, max(GY - p.y, p.y - 0.02));
  // cross beam under the roof
  float beam = max(abs(p.y + 0.002) - 0.008, q.x - 0.30);
  return min(roof, min(post, beam));
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.0/max(uScale, 1.0);
  float em = smoothstep(0.5, 0.41, max(abs(p.x), abs(p.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime, pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, high = uHigh*pl;
  float glowI = 1.0 + 0.30*bass + 0.08*sin(t*0.6);

  vec3 gold = vec3(1.0, 0.68, 0.32);
  vec3 rgb = vec3(0.0);
  float alpha = 0.0;

  // --- interior back wall (opaque): boards lit by the Child
  float roofUnder = 0.145 - 0.0 - abs(p.x)*(0.165/0.36) - 0.022;
  float inside = step(abs(p.x), 0.272)*step(GY, p.y)*step(p.y, roofUnder);
  float insideS = smoothstep(0.272 + PX, 0.272 - PX, abs(p.x))*smoothstep(GY - PX, GY + PX, p.y)*smoothstep(roofUnder + PX, roofUnder - PX, p.y);
  vec2 bd = p - BABY;
  float wallLight = exp(-dot(bd*vec2(0.9, 1.1), bd*vec2(0.9, 1.1))/0.010)*1.15 + exp(-length(bd)*6.5)*0.30;
  float boards = 0.82 + 0.18*smoothstep(0.0, 0.08, abs(fract(p.x*28.0) - 0.5) - 0.02);
  float grain = 0.9 + 0.1*vnoise(vec2(p.x*30.0, p.y*300.0));
  vec3 wall = vec3(0.060,0.034,0.018)*boards*grain + gold*wallLight*0.75*glowI*boards;
  // straw on the floor
  float straw = smoothstep(GY + 0.035, GY, p.y)*(0.6 + 0.4*vnoise(vec2(p.x*140.0, p.y*40.0)));
  wall += gold*straw*0.25*exp(-abs(p.x)*5.0)*glowI;
  rgb = mix(rgb, wall, insideS);
  alpha = max(alpha, insideS);

  // --- figures and manger: silhouettes with warm rim light from the Child (SDF gradient)
  float dF = min(sdFigures(p), sdManger(p));
  float e = 0.0015;
  vec2 grad = vec2(min(sdFigures(p + vec2(e, 0.0)), sdManger(p + vec2(e, 0.0))) - dF,
                   min(sdFigures(p + vec2(0.0, e)), sdManger(p + vec2(0.0, e))) - dF);
  vec2 nrm = normalize(grad + 1e-6);
  float fig = smoothstep(PX, -PX, dF);
  vec2 toB = normalize(BABY - p + vec2(0.0, 0.03));
  float facing = max(dot(-nrm, -toB), 0.0);
  float rimW = smoothstep(-0.0045, 0.0, dF);
  float rim = rimW*pow(facing, 1.2)*exp(-length(bd)*4.5)*2.2*glowI;
  float fill = sq(facing)*exp(-length(bd)*9.0)*0.10*glowI;
  vec3 figCol = vec3(0.018,0.012,0.014) + gold*(rim + fill);
  rgb = mix(rgb, figCol, fig);
  alpha = max(alpha, fig);

  // --- the Child: a small swaddled form in the manger, radiant
  vec2 cq = p - vec2(0.0, -0.206);
  float child = smoothstep(PX, -PX, sdEll(cq, vec2(0.034, 0.012)));
  float childHead = smoothstep(PX, -PX, length(cq - vec2(-0.030, 0.004)) - 0.010);
  float ch = max(child, childHead);
  rgb = mix(rgb, vec3(1.0, 0.93, 0.80)*(1.1 + 0.2*bass), ch);
  alpha = max(alpha, ch);
  float cr = length(cq);
  vec3 childGlow = vec3(1.0, 0.80, 0.50)*(exp(-cr*cr/0.0012)*0.9 + exp(-cr*cr/0.008)*0.35)*glowI;
  // soft rays from the Child
  float ca = atan(cq.y, cq.x + 1e-6);
  childGlow += gold*0.18*pow(vnoise(vec2(ca*7.0 + t*0.08, 2.0)), 3.0)*exp(-cr*9.0)*glowI;

  // --- stable timber + thatch, with starlight on the roof ridge
  float roofMask;
  float dS = sdStable(p, roofMask);
  float st = smoothstep(PX, -PX, dS);
  vec2 rq = vec2(abs(p.x), p.y);
  float thatch = 0.55 + 0.45*vnoise(vec2((rq.x*0.42 + rq.y)*220.0, (rq.x - rq.y*0.42)*18.0))*(0.7 + 0.3*vnoise(vec2(rq.x*40.0, rq.y*40.0)));
  vec3 woodCol = vec3(0.075,0.050,0.032)*thatch;
  // underside of the roof and the posts catch the warm light
  float under = exp(-length(bd)*3.5)*0.35*glowI;
  woodCol += gold*under*smoothstep(0.03, -0.03, p.y - roofUnder - 0.01)*0.5;
  // starlight from above on the top surface of the roof
  float topEdge = exp(-max(sdSeg(rq, vec2(0.0, 0.145), vec2(0.36, -0.02)) - 0.012, 0.0)*0.0)*0.0;
  float rimTop = roofMask*smoothstep(0.016, 0.026, dot(rq - vec2(0.0, 0.145), normalize(vec2(0.165, 0.36))));
  woodCol += vec3(0.55,0.65,1.0)*0.22*rimTop*(0.7 + 0.3*thatch)*(1.0 + topEdge);
  // beam light from the star on the ridge
  woodCol += vec3(1.0,0.92,0.75)*0.35*exp(-abs(p.x)*22.0)*rimTop;
  rgb = mix(rgb, woodCol, st);
  alpha = max(alpha, st);

  // ground beyond the stable: dark earth fading out sideways
  float ground = smoothstep(GY + PX, GY - PX, p.y)*smoothstep(GY - 0.045, GY - 0.005, p.y);
  float gfade = smoothstep(0.40, 0.12, abs(p.x))*(0.85 + 0.15*vnoise(vec2(p.x*60.0, 3.0)));
  vec3 gcol = vec3(0.03,0.022,0.020) + gold*0.25*exp(-abs(p.x)*7.0)*glowI*smoothstep(GY - 0.04, GY, p.y);
  rgb = mix(rgb, gcol, ground*gfade);
  alpha = max(alpha, ground*gfade);
  // soft shadow-plinth under the ground so it doesn't end in a hard line
  float under2 = smoothstep(GY - 0.01, GY - 0.10, p.y)*0.0;

  // --- emissive: the Child's glow, spill out of the stable, the star and its beam
  vec3 emit = childGlow;
  float spill = exp(-sq(length((p - vec2(0.0, -0.20))/vec2(0.42, 0.22))))*0.10*glowI;
  emit += gold*spill*(1.0 - insideS);
  vec2 sp = vec2(0.0, 0.335);
  vec2 sq2 = p - sp;
  float sr = length(sq2);
  float grow = 1.0 + 0.2*bass + 0.25*beat;
  float rays = 0.0;
  rays += exp(-abs(sq2.x)/(0.006*max(1.0 - abs(sq2.y)/(0.10*grow), 0.0) + 1e-4))*smoothstep(0.10*grow, 0.0, abs(sq2.y));
  rays += exp(-abs(sq2.y)/(0.006*max(1.0 - abs(sq2.x)/(0.12*grow), 0.0) + 1e-4))*smoothstep(0.12*grow, 0.0, abs(sq2.x));
  vec2 dq = rot(sq2, 0.785398);
  rays += 0.5*exp(-abs(dq.x)/(0.004*max(1.0 - abs(dq.y)/(0.06*grow), 0.0) + 1e-4))*smoothstep(0.06*grow, 0.0, abs(dq.y));
  rays += 0.5*exp(-abs(dq.y)/(0.004*max(1.0 - abs(dq.x)/(0.06*grow), 0.0) + 1e-4))*smoothstep(0.06*grow, 0.0, abs(dq.x));
  float core = exp(-sr*sr/0.0005)*(1.3 + 0.6*beat) + exp(-sr*sr/0.006)*0.35 + exp(-sr/0.07)*0.10;
  float tw = 0.85 + 0.15*sin(t*1.3) + 0.4*high;
  vec3 starCol = vec3(1.0,0.95,0.85)*core*tw + vec3(1.0,0.85,0.60)*rays*0.9*tw;
  // the beam: from the star down to the roof ridge, faint and wide
  float bw = 0.010 + 0.07*clamp((sp.y - p.y)/0.30, 0.0, 1.0);
  float beam = exp(-sq(p.x/bw))*smoothstep(sp.y, sp.y - 0.04, p.y)*smoothstep(0.08, 0.16, p.y)*0.18;
  vec3 beamCol = vec3(0.85,0.85,1.0)*beam*(0.9 + 0.3*uEnergy*pl);
  emit += starCol + beamCol*(1.0 - st);
  // a few faint stars in the sky behind the stable
  vec2 g = p*26.0; vec2 c0 = floor(g); vec2 f = fract(g) - 0.5;
  float sh = h21(c0);
  vec2 so = vec2(h21(c0 + 3.3), h21(c0 + 8.1)) - 0.5;
  float small = smoothstep(0.07, 0.0, length(f - so*0.7))*step(0.90, sh)*step(0.02, p.y)*(1.0 - st)*(1.0 - insideS);
  emit += vec3(0.75,0.82,1.0)*small*(0.25 + 0.20*sin(t*(1.0 + sh*2.0) + sh*40.0))*smoothstep(0.40, 0.25, max(abs(p.x), abs(p.y)));

  rgb += emit;
  alpha = alpha + (1.0 - alpha)*clamp(dot(emit, vec3(0.33))*0.6, 0.0, 1.0);
  rgb = 1.0 - exp(-rgb*1.25);
  rgb *= em*uDim;
  gl_FragColor = vec4(rgb, alpha*em);
}
