// Holy Fire Cross — an aged wooden Latin cross wrapped in an electric red flame border.
// The wood is not consumed (burning bush): flames lick outward from the silhouette; their height
// follows the spectrum sampled along the outline (crown = lows, arms = mids, foot = highs),
// bass/beat drive turbulence and heat, highs drive crackling electric filaments.

// ---------- helpers ----------
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz)*p3.zy)*2.0 - 1.0; }
float vnoise(vec2 p){ return ppNoise(p); }
float gnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*f*(f*(f*6.0 - 15.0) + 10.0);
  return mix(mix(dot(hash22(i), f), dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y);
}
const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);
float fbmG(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*gnoise(p); p = ROT*p + 3.7; a *= 0.5; } return s + 0.03125; }   // ~[-0.5,0.5]
float fbmV(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*vnoise(p); p = ROT*p + 5.3; a *= 0.5; } return s + 0.03125; }   // ~[0,0.94]

// ---------- cross geometry (Latin cross, long lower arm) ----------
const float BW  = 0.043;   // half width of the beams
const float TOP = 0.205;   // top of the upright
const float BOT = -0.415;  // foot of the upright
const float CY  = 0.045;   // centre line of the crossbar
const float ARM = 0.198;   // half span of the crossbar
const float RR  = 0.006;   // corner rounding

float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdV(vec2 p){ return sdBox(p - vec2(0.0, 0.5*(TOP + BOT)), vec2(BW, 0.5*(TOP - BOT)) - RR) - RR; }
float sdH(vec2 p){ return sdBox(p - vec2(0.0, CY), vec2(ARM, BW*0.94) - RR) - RR; }
float sdCross(vec2 p){ return min(sdV(p), sdH(p)); }

float spec(float s){ return texture2D(uSpectrum, vec2(0.03 + 0.80*clamp(s, 0.0, 1.0), 0.5)).r; }

// fire colour ramp: deep crimson -> electric red -> orange -> white-yellow
vec3 fireRamp(float T){
  vec3 c = mix(vec3(0.20, 0.0, 0.03), vec3(1.0, 0.03, 0.07), smoothstep(0.0, 0.40, T));
  c = mix(c, vec3(1.0, 0.24, 0.08), smoothstep(0.50, 0.80, T));
  c = mix(c, vec3(1.0, 0.86, 0.70), smoothstep(0.84, 1.05, T));
  return c;
}

// ---------- wood ----------
// uv.x runs along the grain, uv.y across (both in object units, uv.y in [-BW,BW]).
vec3 woodAlbedo(vec2 uv, vec4 k1, vec4 k2, float seed, out float crack){
  float wn = fbmV(vec2(uv.x*5.0, uv.y*22.0) + seed) - 0.47;
  // grain lines bend around two knots (k.xy = centre, k.z = size, k.w = side bias)
  vec2 d1 = uv - k1.xy, d2 = uv - k2.xy;
  float b1 = exp(-d1.x*d1.x/(k1.z*k1.z*9.0)) * d1.y/(abs(d1.y) + 0.004) * k1.z*0.9*exp(-abs(d1.y)/(k1.z*1.6));
  float b2 = exp(-d2.x*d2.x/(k2.z*k2.z*9.0)) * d2.y/(abs(d2.y) + 0.004) * k2.z*0.9*exp(-abs(d2.y)/(k2.z*1.6));
  float across = uv.y - b1 - b2;
  float rings = across*330.0 + wn*11.0 + sin(uv.x*9.0 + seed)*0.8;
  float g = 0.5 + 0.5*sin(rings);
  float late = smoothstep(0.35, 1.0, g)*(0.55 + 0.45*sin(rings*0.21 + 1.3));
  float fib = vnoise(vec2(uv.x*180.0, uv.y*1700.0) + seed*7.0);
  float fib2 = vnoise(vec2(uv.x*40.0, uv.y*900.0) + seed*3.0);
  vec3 light = vec3(0.46, 0.30, 0.18), dark = vec3(0.15, 0.08, 0.042);
  vec3 c = mix(light, dark, clamp(late*0.55 + (wn + 0.2)*0.6 + fib*0.28 + fib2*0.18 - 0.12, 0.0, 1.0));
  // weathering: silvery-grey patches and darker stains
  float wpatch = smoothstep(0.42, 0.75, fbmV(uv*vec2(9.0, 30.0) + seed*3.1 + 11.0));
  c = mix(c, vec3(dot(c, vec3(0.33)))*vec3(1.05, 0.98, 0.92)*1.1, wpatch*0.35);
  // knot cores
  float r1 = length(d1/vec2(k1.z, k1.z*0.75)), r2 = length(d2/vec2(k2.z, k2.z*0.75));
  float kc1 = smoothstep(0.62, 0.38, r1), kc2 = smoothstep(0.62, 0.38, r2);
  vec3 knotC = vec3(0.13, 0.06, 0.03)*(0.8 + 0.4*sin(min(r1, r2)*22.0));
  c = mix(c, knotC, max(kc1, kc2)*0.9);
  c *= 1.0 - 0.35*smoothstep(0.9, 0.55, min(r1, r2))*(1.0 - max(kc1, kc2));
  // checks / cracks along the grain
  float cw1 = uv.y - (k1.w*0.012 + 0.0035*sin(uv.x*41.0 + seed) + 0.003*sin(uv.x*97.0));
  float taper1 = smoothstep(-0.11, -0.03, uv.x - k2.x)*smoothstep(0.13, 0.02, uv.x - k2.x);
  float c1 = smoothstep(0.0024*taper1 + 0.0002, 0.0, abs(cw1))*taper1;
  float cw2 = uv.y - (-k2.w*0.024 + 0.002*sin(uv.x*63.0 + seed*2.0));
  float taper2 = smoothstep(0.0, 0.05, uv.x - k1.x + 0.03)*smoothstep(0.16, 0.06, uv.x - k1.x);
  float c2 = smoothstep(0.0018*taper2 + 0.0002, 0.0, abs(cw2))*taper2;
  crack = max(c1, c2*0.85);
  return c;
}

// Shade one beam. d = beam SDF, gr = its gradient, uv = grain coords. Returns lit colour.
vec3 shadeBeam(vec2 p, float d, vec2 gr, vec2 uv, vec4 k1, vec4 k2, float seed, float heat, vec3 fireTint, float spot){
  float crack;
  vec3 alb = woodAlbedo(uv, k1, k2, seed, crack);
  // bevelled edge profile from the SDF
  float BEV = 0.0135;
  float e = clamp(-d/BEV, 0.0, 1.0);
  float slope = (1.0 - e)*(1.0 - e)*3.0;
  vec3 n = normalize(vec3(gr*slope, 1.0));
  vec3 L = normalize(vec3(-0.55, 0.6, 0.55));
  float dif = max(dot(n, L), 0.0);
  float amb = 0.16;
  // fire light from the surrounding flames: strongest at the rim and on outward bevels
  float rim = exp(d/0.018);
  float facing = clamp(dot(n.xy, gr)*1.6, 0.0, 1.0);
  vec3 fireL = fireTint*heat*(0.35*rim + 1.2*facing*(0.4 + 0.6*rim));
  mediump vec3 col = alb*(amb + 1.2*dif)*vec3(1.0, 0.92, 0.84)*spot + alb*fireL;
  // sheen on the bevel
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  col += vec3(1.0, 0.85, 0.7)*pow(max(dot(n, H), 0.0), 40.0)*0.10*(1.0 - e*0.6);
  // edge wear: slightly darker charred rim
  col *= mix(0.72, 1.0, smoothstep(0.0, 0.006, -d));
  // cracks: dark slits with ember glow inside
  col = mix(col, vec3(0.03, 0.012, 0.006), crack*0.92);
  col += vec3(1.0, 0.18, 0.04)*crack*heat*(0.55 + 0.45*sin(uv.x*40.0 + uTime*2.0))*0.9;
  return col;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float bass = uBass*play, beat = uBeat*play, en = uEnergy*play, hi = uHigh*play, mid = uMid*play;

  float dV = sdV(p), dH = sdH(p);
  float d = min(dV, dH);
  float heat = 0.35 + 0.65*play*(0.45 + 0.55*clamp(en*1.4 + 0.5*beat, 0.0, 1.0));
  float breathe = 0.5 + 0.25*sin(t*0.9) + 0.25*sin(t*2.3 + 1.0);

  // ---------------- fire ----------------
  vec3 fire = vec3(0.0);
  float edgeMask = smoothstep(0.495, 0.40, max(abs(p.x), abs(p.y)));
  if (d < 0.34 && d > -0.02) {          // fire only outside / at the rim of the wood
    // per-beam outward direction (avoids creases at the inner corners)
    vec2 e = vec2(0.004, 0.0);
    vec2 gV = vec2(sdV(p + e.xy) - sdV(p - e.xy), sdV(p + e.yx) - sdV(p - e.yx)); gV /= max(length(gV), 1e-4);
    vec2 gH = vec2(sdH(p + e.xy) - sdH(p - e.xy), sdH(p + e.yx) - sdH(p - e.yx)); gH /= max(length(gH), 1e-4);
    // spectrum along the outline
    float sv = (TOP - p.y)/(TOP - BOT);
    float sa = mix(0.26, 0.62, clamp((abs(p.x) - BW)/(ARM - BW), 0.0, 1.0));
    float wA = smoothstep(-0.02, 0.02, abs(p.x) - abs(p.y - CY));
    float sp = mix(spec(sv), spec(sa), wA*step(abs(p.y - CY), 0.25));
    // flame height
    float H = 0.029 + 0.009*breathe + play*(0.018 + 0.04*en + 0.075*sp + 0.03*beat + 0.015*bass);
    // flames rise: stretch above upward faces, squash below downward ones
    float stV = gV.y > 0.0 ? mix(1.0, 2.3, gV.y) : mix(1.0, 0.45, -gV.y);
    float stH = gH.y > 0.0 ? mix(1.0, 2.3, gH.y) : mix(1.0, 0.45, -gH.y);
    float dd = min(max(dV, 0.0)/stV, max(dH, 0.0)/stH);
    // turbulent tongues scrolling upward
    float turb = 0.7 + 0.9*bass + 0.4*beat;
    float w = fbmG(p*vec2(5.0, 3.5) + vec2(0.0, -t*0.8));
    vec2 fq = vec2(p.x*14.0 + w*2.4*turb, p.y*5.0 - t*2.4 + w*1.2);
    float n = fbmG(fq) + 0.5;                         // ~[0,1]
    float tongue = min(H*(0.18 + 2.1*n*n), 0.115);
    float I = clamp(1.0 - dd/tongue, 0.0, 1.0);
    I = I*I*(3.0 - 2.0*I);
    // white-hot sheath hugging the wood
    float core = exp(-max(d, 0.0)/(0.0028 + 0.004*en + 0.003*beat)) * smoothstep(-0.008, 0.0, d);
    core *= 0.35 + 0.95*n;
    float T = clamp(I*(0.42 + 0.55*n) + core*(0.45 + 0.4*play), 0.0, 1.2);
    vec3 E = fireRamp(T)*(I*1.6 + core*0.9)*(0.75 + 0.6*heat);
    // electric filaments: zero-crossings of a warped noise field, crackling with highs and beats
    float a = gnoise(vec2(p.x*17.0 + n*3.0, p.y*12.0 - t*4.2) + w*4.0);
    float fmask = smoothstep(0.05, 0.35, gnoise(p*4.0 + vec2(t*0.7, -t*1.3)) + 0.25*beat + 0.15*hi);
    float fil = (exp(-abs(a)*(110.0 - 30.0*hi)) + 0.25*exp(-abs(a)*18.0)) * smoothstep(tongue*1.25, tongue*0.15, dd) * smoothstep(-0.004, 0.008, d) * fmask;
    E += vec3(1.0, 0.38, 0.48)*fil*(0.2 + 1.2*hi + 1.4*beat + 0.4*mid)*(0.6 + n)*play + vec3(1.0,0.2,0.1)*fil*0.15;
    // soft crimson haze
    float haze = exp(-max(d, 0.0)/(0.040 - 0.010*play + 0.035*en + 0.015*beat));
    E += vec3(0.55, 0.015, 0.03)*haze*(0.40 - 0.08*play + 0.14*breathe + 0.30*en + 0.25*beat);
    // rising embers / sparks
    for (int k = 0; k < 2; k++){
      float fk = float(k);
      vec2 sq = p*vec2(26.0 + fk*9.0, 17.0 + fk*6.0) + vec2(fk*3.7, -t*(1.1 + 0.5*fk));
      vec2 cell = floor(sq); vec2 f = fract(sq) - 0.5;
      float r = hash12(cell + fk*17.0);
      vec2 off = (hash22(cell*1.37 + 4.1))*0.32;
      off.x += 0.12*sin(t*2.0 + r*30.0);
      float sp2 = smoothstep(0.10, 0.0, length(f - off));
      float life = step(0.80 - 0.18*play*en, r) * exp(-max(d, 0.0)/(0.05 + 0.05*play)) * smoothstep(0.0, 0.01, d);
      E += vec3(1.0, 0.45, 0.12)*sp2*life*(0.8 + 1.4*play)*(0.6 + 0.4*sin(t*7.0 + r*40.0));
    }
    E *= edgeMask*smoothstep(-0.016, 0.0, d);
    fire = 1.0 - exp(-E*1.15);
  }

  // ---------------- wood ----------------
  vec3 woodCol = vec3(0.0);
  float aV = clamp(0.5 - dV/px, 0.0, 1.0);
  float aH = clamp(0.5 - dH/px, 0.0, 1.0);
  float woodA = max(aV, aH);
  if (woodA > 0.0) {
    vec2 e = vec2(0.0015, 0.0);
    vec3 fireTint = mix(vec3(1.0, 0.16, 0.05), vec3(1.0, 0.45, 0.15), heat*0.5) * (0.85 + 0.15*sin(t*11.0 + p.y*30.0));
    float flick = 0.94 + 0.06*sin(t*7.3) + 0.08*beat;
    vec3 cV = vec3(0.0), cH = vec3(0.0);
    if (aV > 0.0 && aH < 1.0) {           // upright hidden behind the crossbar: skip
      vec2 gV = vec2(sdV(p + e.xy) - sdV(p - e.xy), sdV(p + e.yx) - sdV(p - e.yx)); gV /= max(length(gV), 1e-4);
      // shadow cast by the crossbar onto the upright
      float sh = smoothstep(-0.004, 0.016, sdH(p + vec2(-0.011, 0.013)));
      float spot = mix(0.42, 1.0, sh) * mix(0.78, 1.0, smoothstep(BOT, CY, p.y));
      cV = shadeBeam(p, dV, gV, vec2(p.y, p.x), vec4(-0.17, 0.014, 0.017, 1.0), vec4(0.13, -0.017, 0.012, -1.0), 1.3, heat*flick, fireTint, spot);
    }
    if (aH > 0.0) {
      vec2 gH = vec2(sdH(p + e.xy) - sdH(p - e.xy), sdH(p + e.yx) - sdH(p - e.yx)); gH /= max(length(gH), 1e-4);
      cH = shadeBeam(p, dH, gH, vec2(p.x, p.y - CY), vec4(-0.115, -0.012, 0.013, -1.0), vec4(0.125, 0.016, 0.015, 1.0), 7.9, heat*flick, fireTint, 1.0);
    }
    woodCol = mix(cV, cH, aH);
    woodCol = 1.0 - exp(-woodCol*1.35);
  }

  vec3 rgb = woodCol*woodA + fire*(1.0 - 0.8*woodA);
  float fa = clamp(max(fire.r, max(fire.g, fire.b))*0.6, 0.0, 1.0);
  float a = woodA + fa*(1.0 - woodA);
  gl_FragColor = vec4(rgb*uDim, a);
}
