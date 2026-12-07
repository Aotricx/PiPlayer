// cathedral-light — shafts of light through tall gothic lancet windows into a dim stone nave,
// dust motes drifting in the beams and catching the light on beats.
// Budget: 1 fbm (4 octaves) + value-noise streaks; 4 windows unrolled in a loop; 2 mote layers.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm4(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.03+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

// gothic lancet: half-width w, straight sides from y=0 to y=hs, equilateral pointed arch on top.
// returns signed-ish distance (negative inside), in uv units.
float lancet(vec2 p, float w, float hs){
  float side = max(abs(p.x) - w, -p.y);
  float body = max(side, p.y - hs);
  vec2 a = vec2(abs(p.x) + w, p.y - hs);           // circle centred at the opposite jamb
  float arch = max(length(a) - 2.0*w, hs - p.y);
  arch = max(arch, abs(p.x) - w);
  return min(body, arch);
}

// leaded tracery inside a window: two sub-lancets under a quatrefoil oculus; 0 on stone/lead, 1 on glass
float tracery(vec2 p, float w, float hs, float px){
  float lead = px*1.2 + w*0.035;
  float aa = px*1.5;
  // two sub-lancets of half-width w/2 centred at +-w/2
  vec2 sp = vec2(abs(p.x) - 0.5*w, p.y);
  float sub = lancet(sp, 0.5*w - lead, hs);
  float g = 1.0 - smoothstep(-aa, aa, sub);
  // quatrefoil oculus above the sub-lancets
  vec2 o = p - vec2(0.0, hs + 1.02*w);
  float ro = w*0.40;
  vec2 ao = abs(o);
  float lobe = min(length(ao - vec2(ro*0.45, 0.0)), length(ao - vec2(0.0, ro*0.45))) - ro*0.48;
  float quat = 1.0 - smoothstep(-aa, aa, lobe + lead*0.5);
  g = max(g, quat);
  // saddle bars across the lights
  float bars = abs(fract(p.y/(w*0.9)) - 0.5)*(w*0.9);
  g *= mix(1.0, smoothstep(lead*0.5, lead*0.5 + aa, bars), step(p.y, hs));
  // diamond quarries (very faint lead lattice)
  vec2 dq = vec2(p.x + p.y, p.x - p.y)/(w*0.32);
  vec2 fq = abs(fract(dq) - 0.5);
  g *= 0.82 + 0.18*smoothstep(0.0, 0.08, min(fq.x, fq.y));
  return g;
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying, hi = uHigh*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.29);
  float halfW = 0.5*uRes.x/m;
  float yb = -0.5*uRes.y/m;

  // ---- stone nave ----
  vec2 bp = uv*vec2(11.0, 20.0);
  bp.x += 0.5*step(1.0, mod(floor(bp.y), 2.0));
  vec2 bf = fract(bp), bi = floor(bp);
  float mortar = smoothstep(0.0, 0.06, bf.x)*smoothstep(1.0, 0.94, bf.x)*smoothstep(0.0, 0.09, bf.y)*smoothstep(1.0, 0.91, bf.y);
  float grime = fbm4(uv*3.0 + vec2(4.0, 1.0));
  float stone = (0.82 + 0.18*hash12(bi))*(0.78 + 0.22*mortar)*(0.55 + 0.65*grime);
  mediump vec3 col = vec3(0.034, 0.036, 0.046)*stone;
  // pilasters between the windows, catching a little light on their edges
  float pxl = abs(abs(uv.x) - 0.80) ;
  float pil = 1.0 - smoothstep(0.045, 0.045 + px*1.5, pxl);
  col = mix(col, vec3(0.030, 0.025, 0.022)*(0.8 + 0.4*grime) + vec3(0.06, 0.045, 0.03)*smoothstep(0.03, 0.045, pxl), pil);
  // darkness up in the vault and down at the floor
  col *= 0.55 + 0.65*smoothstep(yb, 0.1, uv.y);
  col *= 1.0 - 0.55*smoothstep(0.30, 0.55, uv.y);

  // ---- windows + light shafts ----
  vec3 lightC = vec3(1.0, 0.78, 0.45);
  float shafts = 0.0;
  vec3 winCol = vec3(0.0);
  float glow = 0.80 + 0.10*breathe + 0.35*en + 0.15*bass;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float sgn = (i == 0 || i == 2) ? -1.0 : 1.0;
    float outer = step(1.5, fi);                                   // 0 = inner pair, 1 = outer pair
    vec2 W = vec2(sgn*mix(0.56, 1.02, outer), mix(0.10, 0.06, outer));
    float w = mix(0.055, 0.050, outer), hs = 0.22;
    vec2 L = normalize(vec2(-sgn*0.55, -1.0));                    // light falls down and inward
    // window glass
    vec2 wp = uv - W;
    float d = lancet(wp, w, hs);
    float inside = 1.0 - smoothstep(-px, px, d);
    float tr = tracery(wp, w, hs, px);
    float shimmer = 0.85 + 0.15*vnoise(wp*60.0 + fi*7.0);
    vec3 glass = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.74, 0.42), smoothstep(-0.02, hs + 2.0*w, wp.y));
    vec2 pane = floor(wp/(w*vec2(0.5, 0.9)));
    float tint = hash12(pane + fi*5.0);
    glass *= mix(vec3(1.0), mix(vec3(1.0, 0.80, 0.62), vec3(0.85, 0.90, 1.0), step(0.5, tint)), 0.25);
    winCol += glass * inside * tr * shimmer * 2.2 * glow;
    winCol += vec3(0.20, 0.14, 0.09) * inside * (1.0 - tr);                              // lit stone tracery
    winCol += lightC * (exp(-max(d, 0.0)*40.0)*0.22 + exp(-max(d, 0.0)*9.0)*0.06) * glow * (1.0 - inside);
    // shaft: back-project the pixel along L to the window's mid height
    float dist = (W.y + 0.5*hs - uv.y) / -L.y;                      // distance along the beam
    float qx = uv.x - L.x/L.y*(uv.y - (W.y + 0.5*hs)) - W.x;
    float spread = 1.0 + 0.22*max(dist, 0.0);
    qx /= spread;
    float prof = smoothstep(w*1.25, w*0.45, abs(qx)) + 0.25*exp(-qx*qx/(w*w*5.0));
    prof *= 0.55 + 0.45*smoothstep(0.0, w*0.25, abs(qx));             // mullion shadow inside the beam
    float streak = 0.55 + 0.45*vnoise(vec2(qx*70.0 + fi*13.0, dist*1.2 - t*0.06));
    float fall = smoothstep(-0.10, 0.12, dist) * (exp(-max(dist, 0.0)*1.3) + 0.15*exp(-max(dist, 0.0)*0.4));
    shafts += prof * streak * fall * (1.0 - outer*0.25);
  }
  // distant apse: three tall lancets high above the centre, a soft beam falling straight down
  for (int j = 0; j < 3; j++) {
    float fj = float(j) - 1.0;
    vec2 A = vec2(fj*0.075, 0.27 - 0.025*abs(fj));
    float w = 0.022, hs = 0.10 + 0.03*(1.0 - abs(fj));
    vec2 ap = uv - A;
    float d = lancet(ap, w, hs);
    float inside = 1.0 - smoothstep(-px, px, d);
    float mull = smoothstep(px*1.2, px*2.6, abs(ap.x));
    float barsA = smoothstep(px*0.8, px*2.2, abs(fract(ap.y/(w*1.4)) - 0.5)*(w*1.4));
    winCol += vec3(1.0, 0.80, 0.52) * inside * mull * mix(1.0, barsA, step(ap.y, hs)) * 0.55 * glow;
    winCol += lightC * exp(-max(d, 0.0)*30.0) * 0.07 * glow * (1.0 - inside);
  }
  float cbeam = exp(-uv.x*uv.x/(0.05 + 0.10*max(0.27 - uv.y, 0.0))) * smoothstep(0.30, 0.20, uv.y) * exp(-max(0.27 - uv.y, 0.0)*1.6);
  shafts += cbeam * 0.45 * (0.6 + 0.4*vnoise(vec2(uv.x*40.0, uv.y*2.0 - t*0.05)));
  // air density variation in the beams
  float haze = 0.7 + 0.6*grime;
  vec3 beam = lightC * shafts * haze * 0.38 * glow;
  col += beam;
  col += winCol;

  // warm bounce near where the beams land, and a soft glow behind the centre object
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);
  col += vec3(0.55, 0.40, 0.25) * exp(-dot(uv - oc, uv - oc)*5.0) * 0.06 * (1.0 + 0.4*en);

  // ---- dust motes drifting in the beams ----
  vec3 motes = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float cells = mix(26.0, 15.0, fk);
    vec2 mp = uv*cells + vec2(t*0.05*(1.0 + fk), -t*(0.10 + 0.05*fk));
    mp += vec2(sin(t*0.3 + uv.y*4.0), cos(t*0.25 + uv.x*3.0))*0.3;
    vec2 id = floor(mp), f = fract(mp) - 0.5;
    vec2 o = (hash22(id + fk*31.0) - 0.5)*0.7;
    float r = length(f - o);
    float size = px*cells*mix(1.1, 1.8, fk);
    float on = step(0.55, hash12(id + 17.0 + fk));
    float tw = 0.5 + 0.5*sin(t*(1.5 + 2.0*hash12(id)) + hash12(id + 3.0)*6.28);
    motes += lightC * on * exp(-r*r/(size*size)) * (0.35 + 0.65*tw) * (0.5 + 1.2*beat + 0.5*hi);
  }
  col += motes * clamp(shafts*1.6, 0.0, 1.0) * 0.9;

  // ---- grade ----
  col = 1.0 - exp(-col*1.6);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col*vec3(0.92, 0.98, 1.12), col*vec3(1.06, 1.0, 0.90), smoothstep(0.05, 0.5, luma));   // cool shadows, warm light
  col = max(mix(vec3(luma), col, 1.15), 0.0);
  float bottom = mix(0.45, 1.0, smoothstep(0.0, 0.22, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.75*dot(v, v)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
