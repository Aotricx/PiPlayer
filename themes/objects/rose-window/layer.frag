// Rose Window — a twelve-fold Gothic rose of backlit stained glass in dark stone tracery.
// Sectors light up from the spectrum (bottom = lows, top = highs, mirrored left/right),
// the central medallion with its golden cross glows on bass and beats. Idle: a slow sun drifts behind.

#define PI  3.14159265
#define TAU 6.28318531

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
// pointed vesica, axis along y: half-length b = sqrt(r*r-d*d), half-width r-d
float sdVesica(vec2 p, float r, float d){
  p = abs(p);
  float b = sqrt(max(r*r - d*d, 0.0));
  return ((p.y - b)*d > p.x*b) ? length(p - vec2(0.0, b)) : length(p - vec2(-d, 0.0)) - r;
}
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
// lancet: u tangential, v radial. straight sides from vb to x0, equilateral pointed arch above.
float sdLancet(float u, float v, float vb, float x0, float hw){
  float side = max(abs(u) - hw, vb - v);
  float arch = length(vec2(abs(u) + hw, v - x0)) - 2.0*hw;
  return v > x0 ? max(side, arch) : side;
}

const float R_GLASS = 0.392;
const float R_RING  = 0.436;

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float r = length(p);
  float ang = atan(p.y, p.x + 1e-7);

  // halo outside the stone ring
  if (r > R_RING + 0.002) {
    float h = exp(-(r - R_RING)/0.016)*(0.35 + 0.45*play*uEnergy + 0.25*play*uBeat);
    vec3 hc = mix(vec3(0.25, 0.35, 1.0), vec3(1.0, 0.35, 0.45), 0.5 + 0.5*sin(ang*2.0 + t*0.1));
    vec3 c = (1.0 - exp(-hc*h*0.6))*smoothstep(0.49, 0.44, r);
    gl_FragColor = vec4(c*uDim, 0.0);
    return;
  }

  // ---- sector frame: sector 0 points up, x = radial, y = tangential
  float sw = TAU/12.0;
  float sa = (ang - 0.5*PI)/sw + 0.5;
  float sid = mod(floor(sa), 12.0);
  float la = (fract(sa) - 0.5)*sw;
  vec2 q = r*vec2(cos(la), sin(la));
  float u = q.y, v = q.x, au = abs(u);
  float mir = min(sid, 12.0 - sid)/6.0;          // 0 top .. 1 bottom
  float odd = mod(sid, 2.0);

  // ---- audio light per sector
  float sp = texture2D(uSpectrum, vec2(0.04 + 0.86*(1.0 - mir), 0.5)).r;
  float sun = 0.5 + 0.5*cos(ang - 0.5*PI - 0.6 - 0.35*sin(t*0.05));
  float sweep = 0.5 + 0.5*sin(ang + t*0.18);
  float base = 0.74 + 0.16*sun + 0.12*sweep*(1.0 - play);
  float lightOuter = base + play*(0.15 + 0.85*sp);
  float lightInner = base + play*(0.15 + 0.55*uMid);
  float lightCore = base + play*(0.25 + 0.6*uBass + 0.5*uBeat);

  // ---- tracery (stone) SDF
  float dC1 = abs(r - 0.084) - 0.0060;
  float dC2 = abs(r - 0.214) - 0.0070;
  float petal = sdVesica(vec2(u, v - 0.149), 0.0820, 0.0510);   // half-length 0.064, half-width 0.031
  float dP = abs(petal) - 0.0045;
  float lanc = sdLancet(u, v, 0.232, 0.290, 0.038);
  float dL = abs(lanc) - 0.0050;
  vec2 rc = vec2(0.366*cos(sw*0.5), 0.366*sin(sw*0.5));
  float roun = length(vec2(v, au) - rc) - 0.0215;
  float dR = abs(roun) - 0.0045;
  float spokeD = abs(sw*0.5*r - au);                    // arc distance to the sector boundary ray
  float dS = max(spokeD - 0.0060, max(0.214 - r, -roun));
  float dOut = R_GLASS - r;
  float stone = min(min(min(dC1, dC2), min(dP, dL)), min(min(dR, dS), dOut));

  // ---- lead lines (thin, dark) and glass region colour
  vec3 cobalt = vec3(0.10, 0.28, 1.00), ruby = vec3(1.00, 0.08, 0.13), gold = vec3(1.00, 0.72, 0.20);
  vec3 emerald = vec3(0.10, 0.78, 0.40), violet = vec3(0.55, 0.20, 1.0), amber = vec3(1.0, 0.42, 0.08);
  vec3 g; float lead; float L; float pid;
  // medieval mosaic for the background fields: polar cells with jittered seams
  float mjit = 0.35*(vnoise(vec2(la*40.0, 1.3) + sid*5.0) - 0.5);
  float mr = r*46.0 + mjit;
  float mi = floor(mr);
  float mcells = 2.0 + floor(r*7.0);
  float ma = (la/sw + 0.5)*mcells + 0.3*(hash12(vec2(mi, sid)) - 0.5);
  float mj = floor(ma);
  float mlead = (0.5 - abs(fract(mr) - 0.5))/46.0;
  mlead = min(mlead, (0.5 - abs(fract(ma) - 0.5))*sw*r/mcells);
  float mh = hash12(vec2(mi*1.7 + sid*13.0, mj + 3.1));
  vec3 mosaic = mh < 0.74 ? cobalt*(0.62 + 0.40*hash12(vec2(mi, mj + sid*7.0))) :
                (mh < 0.90 ? ruby*0.75 : (mh < 0.96 ? gold*0.6 : emerald*0.6));
  if (r < 0.084) {
    // medallion: golden Latin cross with a gold-ray glory on cobalt, ruby rim
    float cr = min(sdBox(p - vec2(0.0, -0.006), vec2(0.0110, 0.054)), sdBox(p - vec2(0.0, 0.018), vec2(0.039, 0.0110)));
    float ring = abs(r - 0.071);
    float rays = (0.5 - abs(fract(ang*16.0/TAU) - 0.5))*r*TAU/16.0;
    lead = min(abs(cr), ring);
    if (cr > 0.0) lead = min(lead, max(rays, max(0.030 - r, r - 0.071)));
    float rayId = mod(floor(ang*16.0/TAU), 2.0);
    g = cr < 0.0 ? mix(vec3(1.0, 0.96, 0.80), gold, smoothstep(0.0, 0.05, length(p - vec2(0.0, 0.018)))) :
        (r > 0.071 ? ruby*0.85 : (r > 0.030 ? (rayId > 0.5 ? cobalt*1.1 : mix(cobalt, gold, 0.25)) : cobalt*1.2));
    L = lightCore*(cr < 0.0 ? 1.45 : 1.0);
    pid = cr < 0.0 ? 1.0 : (r > 0.071 ? 2.0 : 3.0 + rayId);
  } else if (r < 0.214) {
    float inner = petal + 0.0105;
    float jewel = length(vec2(u, v - 0.152)) - 0.0105;
    if (petal < 0.0) {
      lead = min(abs(inner), abs(jewel));
      lead = min(lead, inner < 0.0 && jewel > 0.0 ? au : 1.0);
      g = inner >= 0.0 ? gold : (jewel < 0.0 ? (odd > 0.5 ? emerald : gold*1.1) : (odd > 0.5 ? ruby : violet));
      pid = inner >= 0.0 ? 5.0 : (jewel < 0.0 ? 6.0 : 7.0);
    } else {
      lead = mlead; g = mosaic; pid = 8.0 + mh*20.0;
    }
    L = lightInner;
  } else {
    if (lanc < 0.0) {
      float border = lanc + 0.0090;
      float jewel = length(vec2(u, v - 0.290)) - 0.017;
      float cut1 = abs(v - 0.258);
      lead = min(abs(border), abs(jewel));
      if (border < 0.0 && jewel > 0.0) lead = min(lead, min(cut1, v > 0.258 ? au : 1.0));
      if (border >= 0.0) { g = (odd > 0.5 ? gold : ruby)*(0.85 + 0.3*hash12(vec2(floor(v*90.0), sid))); lead = min(lead, abs(fract(v*90.0) - 0.5)/90.0 + step(0.0, -border)); pid = 9.0; }
      else if (jewel < 0.0) { g = odd > 0.5 ? ruby : gold; pid = 10.0; }
      else if (v < 0.258) { g = odd > 0.5 ? emerald : cobalt*1.1; pid = 11.0; }
      else { g = odd > 0.5 ? violet : (u > 0.0 ? ruby : ruby*0.8); pid = 12.0 + step(0.0, u); }
    } else if (roun < 0.0) {
      vec2 rq = vec2(v, au) - rc;
      float rr = length(rq); float ra = atan(rq.y, rq.x + 1e-7);
      float qf = rr - 0.0125*(0.72 + 0.28*abs(cos(ra*2.0)));
      lead = abs(qf);
      g = qf < 0.0 ? gold : ruby*0.9;
      pid = qf < 0.0 ? 14.0 : 15.0;
    } else {
      lead = mlead; g = mosaic; pid = 16.0 + mh*20.0;
    }
    L = lightOuter;
  }
  L *= 1.0 + 0.35*exp(-r*r*30.0);

  // glass texture: streaks, seeds and a glow concentrated in each piece's centre
  float tex = vnoise(vec2(v*90.0, u*35.0) + sid*3.1 + pid*7.7)*0.6 + vnoise(p*260.0 + pid)*0.4;
  float pieceGlow = smoothstep(0.0, 0.018, min(lead, max(-stone, 0.0)));
  vec3 glass = g*L*(0.55 + 0.55*tex)*(0.45 + 0.75*pieceGlow);
  // subtle sparkle in the highs
  glass += g*0.6*play*uHigh*smoothstep(0.92, 1.0, vnoise(p*120.0 + t*0.7));
  glass = 1.0 - exp(-glass*1.6);
  float leadA = smoothstep(0.0021 + px*0.5, 0.0021 - px*0.5, lead);
  glass = mix(glass, vec3(0.025, 0.022, 0.03), leadA);

  // ---- tracery stone: dark, rim-lit by the neighbouring glass
  float sEdge = clamp(-stone/0.006, 0.0, 1.0);
  vec3 spill = mix(vec3(0.35, 0.40, 1.0), vec3(1.0, 0.45, 0.4), 0.5 + 0.5*sin(ang*3.0))*0.18*L;
  vec3 stoneC = vec3(0.075, 0.066, 0.064)*(0.7 + 0.3*vnoise(p*140.0)) + spill*(1.0 - sEdge)*(1.0 - sEdge);
  stoneC += vec3(0.05, 0.045, 0.04)*sEdge*(0.5 + 0.5*sin(ang + 2.0));
  float stoneA = smoothstep(px*0.5, -px*0.5, stone);
  mediump vec3 col = mix(glass, stoneC, stoneA);

  // ---- light haze: backlit glass blooms softly over the leads and tracery
  vec3 haze = mix(vec3(0.30, 0.42, 1.0), vec3(1.0, 0.55, 0.45), 0.5 + 0.5*sin(ang*2.0 + 1.0 + t*0.07));
  col += haze*(0.05 + 0.06*exp(-r*r*25.0))*L*(1.0 - smoothstep(R_GLASS - 0.02, R_GLASS + 0.01, r));

  // ---- outer moulded stone ring
  if (r > R_GLASS - 0.001) {
    float rin = R_GLASS;
    float x = clamp((r - rin)/(R_RING - rin), 0.0, 1.0);       // 0 inner .. 1 outer
    float prof = sin(x*PI);                                       // rounded moulding
    float groove = smoothstep(0.08, 0.0, abs(x - 0.42))*0.6;      // carved fillet
    vec2 nr = p/max(r, 1e-4);
    vec3 n = normalize(vec3(nr*cos(x*PI)*1.3, 0.6 + prof));
    vec3 Ld = normalize(vec3(-0.45, 0.6, 0.75));
    float dif = max(dot(n, Ld), 0.0);
    vec3 sand = vec3(0.50, 0.44, 0.37)*(0.75 + 0.25*vnoise(p*90.0) + 0.1*vnoise(p*400.0));
    vec3 rc2 = sand*(0.18 + 0.75*dif)*(1.0 - groove);
    rc2 += vec3(0.45, 0.45, 1.0)*0.25*exp(-x*8.0)*(0.6 + 0.6*play*uEnergy);   // glass light on the inner lip
    // dentil carving: 48 small blocks on the outer half
    float dent = step(0.62, x)*step(x, 0.9)*smoothstep(0.35, 0.5, abs(fract(ang*48.0/TAU) - 0.5));
    rc2 *= 1.0 - 0.45*dent;
    rc2 = 1.0 - exp(-rc2*1.4);
    float ringA = smoothstep(rin - px*0.5, rin + px*0.5, r);
    col = mix(col, rc2, ringA);
    col *= mix(1.0, 0.0, smoothstep(R_RING - px, R_RING, r));
  }
  float a = smoothstep(R_RING + px*0.5, R_RING - px*0.5, r);
  gl_FragColor = vec4(col*uDim, a);
}
