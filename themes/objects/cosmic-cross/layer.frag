// Cosmic Cross — "the heavens declare the glory of God".
// A Latin cross condensed out of starlight and nebular gas: a white-gold filament core, a sheath of
// violet / blue / rose gas with dark dust lanes, a dense swarm of tiny stars along the beams, soft
// radiating light rays from the crossing and motes of light orbiting on a tilted halo ring.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz)*p3.zy); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*vnoise(p); p = ROT*p + 5.3; a *= 0.5; } return s/0.875; }
float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a*vnoise(p); p = ROT*p + 2.1; a *= 0.5; } return s/0.875; }

const float TOP = 0.285, BOT = -0.395, CY = 0.12, ARM = 0.205;
const float PI = 3.14159265;

float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0); return length(pa - ba*h); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
const float BW = 0.029;
float sdCrossBox(vec2 p){ return min(sdBox(p - vec2(0.0, 0.5*(TOP + BOT)), vec2(BW, 0.5*(TOP - BOT))), sdBox(p - vec2(0.0, CY), vec2(ARM, BW))) ; }
float skel(vec2 p){ return min(sdSeg(p, vec2(0.0, BOT), vec2(0.0, TOP)), sdSeg(p, vec2(-ARM, CY), vec2(ARM, CY))); }
float spec(float s){ return texture2D(uSpectrum, vec2(clamp(s, 0.0, 1.0), 0.5)).r; }

// one layer of small stars, denser where `dens` is high
vec3 stars(vec2 p, float scale, float dens, float seed, float tw){
  vec2 q = p*scale + seed;
  vec2 c = floor(q), f = fract(q);
  float h = hash12(c + seed*3.1);
  vec2 o = 0.2 + 0.6*hash22(c + seed);
  float r = length(f - o);
  float on = step(1.0 - dens, h);
  float tws = 0.65 + 0.35*sin(uTime*(1.3 + 2.0*h) + h*60.0) + tw*hash12(c + 9.0);
  float size = 0.035 + 0.05*h*h;
  float core = smoothstep(size, 0.0, r);
  float glow = exp(-r*r*900.0/(1.0 + 3.0*h));
  vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash12(c + 4.7));
  return tint*(core*1.6 + glow*0.5)*on*tws;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float bass = uBass*play, beat = uBeat*play, en = uEnergy*play, hi = uHigh*play, mid = uMid*play;
  float breathe = 0.5 + 0.5*sin(t*0.6);

  float edgeM = smoothstep(0.495, 0.39, max(abs(p.x), abs(p.y)));
  vec2 J = vec2(0.0, CY);                // the crossing
  vec2 q = p - J;
  float r = length(q);

  float ds = skel(p);
  // spectrum along the beams: crossing = lows, outward = highs
  float along = abs(p.x) > abs(p.y - CY) ? abs(p.x)/ARM : abs(p.y - CY)/(CY - BOT);
  float sp = spec(0.04 + 0.75*along);

  // ---------- body: a cross-shaped cloud of glowing gas ----------
  vec2 wq = p*3.2 + vec2(0.0, t*0.025);
  float w = fbm3(wq + vec2(t*0.03, 0.0));
  float n = fbm(p*vec2(8.0, 8.0) + 2.4*w + vec2(-t*0.02, t*0.035));
  float dB = sdCrossBox(p) + (n - 0.5)*0.022 + (w - 0.5)*0.012;   // ragged, wispy edge
  float body = smoothstep(0.016, -0.018, dB);
  float rim = exp(-abs(dB + 0.004)/0.010)*(0.4 + 0.8*n);
  float halo = exp(-max(dB, 0.0)/(0.030 + 0.012*en + 0.006*breathe));
  float far = exp(-max(dB, 0.0)/0.085)*smoothstep(0.42, 0.85, n)*0.6;   // outer tendrils
  vec3 cViolet = vec3(0.45, 0.2, 1.0), cBlue = vec3(0.16, 0.42, 1.0), cRose = vec3(1.0, 0.34, 0.66), cTeal = vec3(0.25, 0.9, 1.0);
  vec3 gcol = mix(cBlue, cViolet, smoothstep(0.3, 0.7, w));
  gcol = mix(gcol, cRose, smoothstep(0.5, 0.85, n)*0.65);
  gcol = mix(gcol, cTeal, smoothstep(0.55, 0.8, fbm3(p*5.0 - w*2.0))*0.5);
  float lum = 0.55 + 0.55*en + 0.45*sp + 0.15*breathe;
  mediump vec3 col = gcol*(body*(0.10 + 1.25*n*n) + rim*0.30 + halo*0.36 + far*0.55)*lum;
  col += mix(gcol, vec3(1.0), 0.5)*pow(n, 4.0)*body*1.6*lum;
  // dark dust lanes inside the cloud (absorb, add coverage)
  float dust = smoothstep(0.30, 0.12, n)*body*0.5;

  // ---------- starlight spine ----------
  float pulse = 0.75 + 0.25*breathe + 0.9*bass + 0.6*beat;
  float core = exp(-ds/(0.0028 + 0.0015*bass));
  float inner = exp(-ds/(0.020 + 0.008*en));
  vec3 gold = vec3(1.0, 0.86, 0.62), white = vec3(1.0, 0.97, 0.92);
  col += white*core*(0.18 + 0.22*pulse) + mix(gold, vec3(0.8, 0.82, 1.0), 0.45)*inner*(0.20 + 0.25*pulse + 0.3*sp);

  // ---------- star swarm filling the cross ----------
  float sd = clamp(body + 0.35*halo, 0.0, 1.0);
  col += stars(p, 110.0, 0.85*sd, 1.7, 0.6*hi)*(0.55 + 0.6*sd);
  col += stars(p, 210.0, 0.75*sd + 0.03, 7.3, 0.8*hi)*(0.45 + 0.4*sd);
  col += stars(p, 55.0, 0.30*halo + 0.04, 3.1, 0.4*hi)*0.9;

  // ---------- radiance at the crossing ----------
  float glory = exp(-r/(0.06 + 0.02*en))*(0.45 + 0.25*breathe + 0.5*bass + 0.4*beat);
  col += vec3(1.0, 0.92, 0.8)*glory*0.36;
  float ang = atan(q.y, q.x + 1e-5);
  float rayN = vnoise(vec2(ang*7.0, t*0.15)) * vnoise(vec2(ang*19.0 + 3.0, -t*0.11));
  float rays = pow(rayN, 2.5)*exp(-r/(0.13 + 0.06*en + 0.04*mid))*smoothstep(0.02, 0.08, r);
  col += vec3(0.9, 0.85, 1.0)*rays*(0.35 + 0.45*en);
  // long soft flares along the arms (keeps the cross readable from across the room)
  float fx = exp(-abs(q.y)/0.0035)*exp(-abs(q.x)/(0.22 + 0.06*bass));
  float fy = exp(-abs(q.x)/0.0035)*exp(-abs(q.y)/(0.24 + 0.06*bass));
  col += vec3(0.9, 0.9, 1.0)*(fx + fy)*(0.18 + 0.25*bass + 0.2*beat);
  // beat shock ring (subtle)
  float ringR = 0.06 + (1.0 - uBeat)*0.25;
  col += vec3(0.7, 0.75, 1.0)*exp(-pow((r - ringR)/0.012, 2.0))*beat*0.35*smoothstep(0.34, 0.15, r);

  // ---------- halo orbit with motes ----------
  float tilt = -0.18;
  vec2 oq = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt))*q;
  vec2 ax = vec2(0.33, 0.085);
  vec2 e = oq/ax;
  float el = length(e);
  float rd = (el - 1.0)*min(ax.x, ax.y);                   // approx distance to the ellipse
  float phi = atan(e.y, e.x + 1e-5);
  float front = smoothstep(-0.25, 0.25, -sin(phi));         // lower half of the ellipse passes in front
  float ringI = exp(-rd*rd/0.000012)*0.25 + exp(-rd*rd/0.0003)*0.08;
  vec3 orbit = vec3(0.75, 0.8, 1.0)*ringI*(0.6 + 0.4*en);
  mat2 RI = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt));
  for (int i = 0; i < 7; i++){
    float fi = float(i);
    float a0 = t*(0.22 + 0.025*fi) + fi*0.897 + 0.3*sin(fi*3.1);
    float da = mod(a0 - phi + PI, 2.0*PI) - PI;            // angle behind the mote along its path
    float mv = spec(0.1 + fi*0.12);
    float trail = exp(-max(da, 0.0)*(7.0 - 3.0*mv))*step(0.0, da)*exp(-rd*rd/0.000008);
    vec2 mp = RI*(ax*vec2(cos(a0), sin(a0)));
    float md = length(q - mp);
    float bright = 0.55 + 1.1*mv*play + 0.25*breathe;
    float head = exp(-md*md/0.00002)*1.6 + exp(-md*md/0.00025)*0.35;
    vec3 mc = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.62), fract(fi*0.37 + 0.2));
    float mfront = smoothstep(-0.25, 0.25, -sin(a0));
    orbit += mc*(trail*0.35 + head)*bright*mix(0.55, 1.0, mfront);
  }
  // the part of the orbit behind the cross is hidden by its light
  orbit *= mix(1.0 - 0.8*smoothstep(0.03, 0.0, ds), 1.0, front);
  col += orbit;

  col *= edgeM;
  col = 1.0 - exp(-col*1.1);
  float a = clamp(max(col.r, max(col.g, col.b))*0.35 + dust*0.35*edgeM, 0.0, 1.0);
  col *= 1.0 - dust*0.55;
  gl_FragColor = vec4(col*uDim, a);
}
