// fireworks-night — firework shells over a quiet harbour skyline.
// Palette follows the date: Dec/Jan champagne + silver, Jun/Jul red/white/blue, else multicolour.
// 8 shell slots (3 idle, 5 more fade in while playing), one fbm for smoke, reflections in the water.

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a*vnoise(p); p = mat2(0.8, 0.6, -0.6, 0.8)*p*2.03 + 7.1; a *= 0.5; } return s/0.875; }

vec3 palette(float h, float m){
  if (m > 11.5 || m < 1.5){                       // New Year: champagne, silver, a little rose / teal
    if (h < 0.42) return vec3(1.00, 0.74, 0.38);
    if (h < 0.72) return vec3(0.80, 0.86, 1.00);
    if (h < 0.86) return vec3(1.00, 0.46, 0.58);
    return vec3(0.30, 0.92, 0.82);
  }
  if (m > 5.5 && m < 7.5){                        // June / July: red, white, blue
    if (h < 0.37) return vec3(1.00, 0.13, 0.14);
    if (h < 0.67) return vec3(1.00, 0.94, 0.88);
    return vec3(0.22, 0.40, 1.00);
  }
  vec3 c = 0.5 + 0.5*cos(6.28318*(h + vec3(0.0, 0.33, 0.67)));
  return normalize(c*c + 0.02)*1.2;
}

// One spherical shell of sparks. d = pixel - burst centre (height units), age in s since the burst.
// kind: 0 = peony (short trails), 1 = chrysanthemum (long trails), 2 = willow (long, drooping, glittering).
vec3 shell(vec2 d, float age, float R, float K, float seed, vec3 c, float px, float t, float kind){
  float k = 1.0 - exp(-age*2.6);
  float Rc = R*max(k, 0.03);
  float g = (0.020 + 0.018*kind)*age*age;          // gravity droop (heads droop most)
  float s0 = length(d)/Rc;
  vec2 q = d + vec2(0.0, g*min(s0*s0, 1.5));
  float rho = length(q);
  float ang = atan(q.y, q.x + 1e-5);
  float cell = ang/6.28318*K;
  float idx = floor(cell + 0.5);
  float hA = hash(vec2(idx, seed)), hB = hash(vec2(seed + 3.7, idx));
  float fr = cell - idx - (hA - 0.5)*0.5;
  float rHead = Rc*(0.70 + 0.30*hB);
  float perp = abs(fr)*6.28318/K*rho;
  float w = max(0.0012 + 0.0014*exp(-age*2.0), 0.9*px);
  float tl = (0.10 + 0.30*kind + 0.35*exp(-age*1.4))*rHead;
  float da = rho - rHead;
  float along = da > 0.0 ? exp(-da*da/(w*w*1.2)) : exp(da/(tl*0.5));
  float taper = mix(0.35, 1.0, along);
  float prof = exp(-perp*perp/(w*w*taper*taper));
  float spk = hash(vec2(floor(rho*520.0), idx + seed + floor(t*7.0)));   // brocade specks in the trail
  float trail = along*prof*(0.55 + 0.9*step(0.72, spk)*step(0.5, kind));
  float head = exp(-(da*da + perp*perp)/(w*w*2.0))*smoothstep(0.0, 0.18, age);
  float fade = exp(-age*(0.95 - 0.25*kind))*smoothstep(3.3, 2.0 + 0.4*kind, age);
  float tw = hash(vec2(idx + seed, floor(t*8.0)));             // late crackle glitter
  float glit = mix(1.0, 0.2 + 2.4*step(0.55, tw), smoothstep(0.8, 1.6, age));
  vec3 hot = mix(vec3(1.0, 0.94, 0.84), c, smoothstep(0.05, 0.8, age));
  vec3 tailc = mix(hot, c*c*1.2, smoothstep(0.6, 0.0, along));
  float halo = exp(-rho*rho/(Rc*Rc*0.5))*0.06;
  float core = exp(-rho*rho/(0.0003 + Rc*Rc*0.12))*exp(-age*8.0)*0.3;    // initial flash
  return (tailc*trail*0.8 + hot*head*1.5*glit + c*halo)*fade + vec3(1.0, 0.92, 0.8)*core;
}

void main(){
  float H = min(uRes.x, uRes.y);
  float px = 1.0/H;
  vec2 u = (gl_FragCoord.xy - vec2(0.5*uRes.x, 0.0))/H;   // x centred, y 0..1
  float asp = uRes.x/H;
  float t = uTime;
  float m = uDate.y;
  float hz = 0.150;                                       // water line
  float y = u.y;
  bool water = y < hz;

  // --- sky ---
  float ys = max(y, hz);
  mediump vec3 col = mix(vec3(0.040, 0.036, 0.070), vec3(0.004, 0.006, 0.020), smoothstep(hz, 0.95, ys));
  col += vec3(0.11, 0.055, 0.035)*exp(-(ys - hz)*16.0);         // city glow on the horizon

  // stars (fade near the horizon haze)
  vec2 sg = u*95.0; vec2 si = floor(sg);
  float sh = hash(si);
  vec2 so = fract(sg) - 0.5 - (vec2(hash(si + 1.3), hash(si + 2.7)) - 0.5)*0.6;
  float star = step(0.935, sh)*exp(-dot(so, so)*110.0)*(0.55 + 0.45*sin(t*(0.7 + sh*2.5) + sh*40.0));
  col += vec3(0.75, 0.8, 1.0)*star*0.55*smoothstep(0.3, 0.6, y);

  // --- fireworks (water pixels sample the mirrored, rippled sky) ---
  vec2 pp = u;
  if (water){
    float dw = hz - y;
    pp.y = hz + dw*3.6;
    pp.x += 0.006*sin(y*420.0 + t*1.7) + 0.004*sin(y*170.0 - t*1.1 + u.x*20.0);
  }
  vec3 fw = vec3(0.0);
  vec3 light = vec3(0.0);
  float boost = 1.0 + 0.35*uEnergy*uPlaying;
  if (uPlate < 0.5) for (int i = 0; i < 8; i++){
    float fi = float(i);
    float idle = fi < 2.5 ? 1.0 : 0.0;
    float gate = mix(uPlaying, 1.0, idle);
    if (gate < 0.01) continue;
    float P = idle > 0.5 ? 6.2 + 1.9*fi : 4.0 + 0.5*mod(fi - 3.0, 3.0);   // playing slots: whole beats at 120 bpm
    float tt = t + mix(1.5*(fi - 2.0) + step(5.5, fi)*0.75, fi*2.31 + 0.6, idle);
    float n = floor(tt/P);
    float loc = fract(tt/P)*P;
    float h1 = hash(vec2(n, fi*7.13 + 1.0)), h2 = hash(vec2(fi*3.1 + 5.0, n)), h3 = hash(vec2(n + 9.4, fi)), h4 = hash(vec2(fi, n + 17.2));
    float central = step(0.84, h1);
    float side = fract(h1*13.7) < 0.5 ? -1.0 : 1.0;
    float x = mix(side*mix(0.43, asp*0.5 - 0.09, h2), (h2 - 0.5)*0.34, central);
    float yb = mix(0.50 + 0.34*h3, 0.82 + 0.08*h3, central);
    float R = mix(0.12, 0.23, h4)*mix(1.0, 0.75, central);
    float bright = gate*mix(1.0, 0.45, central)*boost;
    float launch = mix(1.0, 0.85 + 0.3*h3, idle);
    float age = loc - launch;
    vec3 c1 = palette(h2*0.71 + h4*0.29, m);
    vec3 c2 = palette(fract(h3*3.3 + h1), m);
    vec2 cen = vec2(x, yb);
    if (age < 0.0){
      // rising rocket: bright head + short sparkling tail
      float a = loc/launch;
      float yr = mix(hz + 0.01, yb, 1.0 - (1.0 - a)*(1.0 - a));
      vec2 rd = pp - vec2(x + 0.004*sin(a*9.0 + fi), yr);
      float tail = 0.05*(1.0 - a) + 0.015;
      float along = clamp(-rd.y/tail, 0.0, 1.0);
      float pd = length(vec2(rd.x, rd.y + along*tail));
      float sp = hash(vec2(floor(rd.y*700.0), floor(t*10.0)));
      float tr = exp(-pd*pd/(px*px*1.2))*(1.0 - along)*(1.0 - along)*(0.4 + 0.6*sp);
      float hd = exp(-dot(rd, rd)/(px*px*3.0));
      fw += vec3(1.0, 0.75, 0.45)*(tr*0.6 + hd*1.2)*bright*smoothstep(0.0, 0.15, a);
    } else if (age < 3.4){
      vec2 d = pp - cen;
      float beat = 1.0 + 0.9*uBeat*exp(-age*1.2)*uPlaying;
      float gd = 0.04*age*age;                         // gate follows the drooping sparks
      vec2 dg = d + vec2(0.0, gd*0.6);
      float rr = R*1.3 + gd*0.8;
      if (dot(dg, dg) < rr*rr){
        float kind = floor(h4*2.99);
        vec3 s = shell(d, age, R, 58.0, n + fi*11.0, c1, px, t, kind);
        s += 0.75*shell(d, age, R*0.5, 26.0, n + fi*11.0 + 5.0, c2, px, t, 0.0);
        fw += s*bright*beat;
      }
      float fl = exp(-age*1.1)*smoothstep(3.4, 2.0, age);
      light += mix(c1, vec3(1.0, 0.9, 0.8), 0.3)*fl*bright*beat*exp(-dot(d, d)/(R*R*1.1));
    }
  }

  // smoke haze lit by the shells
  float smoke = fbm(pp*vec2(2.4, 3.2) + vec2(t*0.012, -t*0.006));
  smoke = smoothstep(0.35, 0.85, smoke)*smoothstep(hz, 0.45, pp.y);
  vec3 sky = fw + light*(0.03 + 0.11*smoke) + vec3(0.025, 0.022, 0.035)*smoke*0.35;

  if (water){
    float dw = (hz - y)/hz;
    col = vec3(0.006, 0.008, 0.018) + col*0.25;
    col += sky*0.28*(1.0 - 0.75*dw)*(0.8 + 0.2*sin(y*900.0 + t*2.0));
    col += vec3(0.08, 0.05, 0.03)*exp(-(hz - y)*40.0)*0.35;   // glow line on the water
  } else {
    col += sky;
    // skyline: far (hazy) and near (dark) silhouettes with a few warm windows
    float xf = u.x*40.0 + 13.0;
    float cf = floor(xf);
    float hf = hz + 0.008 + 0.035*pow(hash(vec2(cf, 2.0)), 2.0) + 0.04*step(0.94, hash(vec2(cf, 5.0)));
    float farB = smoothstep(hf + px, hf - px, y);
    vec3 farC = vec3(0.030, 0.028, 0.050) + light*0.05;
    col = mix(col, farC, farB*0.85);
    float xn = u.x*19.0 + 3.0;
    float cn = floor(xn), fx = fract(xn);
    float hn0 = hash(vec2(cn, 9.0)), tall = step(0.88, hash(vec2(cn, 1.0)));
    float hn = hz + 0.005 + 0.030*hn0*hn0 + 0.05*tall*(1.0 - 0.5*hn0);
    hn += 0.012*step(0.5, hash(vec2(cn, 6.0)))*step(0.28, fx)*step(fx, 0.72);       // stepped crown
    hn *= step(0.10, hash(vec2(cn, 4.0)));                                            // occasional gaps
    float nearB = smoothstep(hn + px, hn - px, y);
    float ant = tall*smoothstep(1.3*px, 0.3*px, abs(fx - 0.5)/19.0)*step(y, hn + 0.03)*step(hn - 0.01, y);
    nearB = max(nearB, ant);
    vec2 bl = vec2((fx - 0.5)/19.0, y - hn - 0.03);
    float beacon = tall*exp(-dot(bl, bl)/(px*px*4.0))*(0.5 + 0.5*sin(t*2.2 + cn));       // slow red aviation light
    vec2 wg = vec2(fract(xn*6.0), fract((y - hz)*H/6.5));
    vec2 wi = vec2(floor(xn*6.0), floor((y - hz)*H/6.5));
    float win = step(0.25, wg.x)*step(wg.x, 0.75)*step(0.3, wg.y)*step(wg.y, 0.8)*step(0.86, hash(wi + cn));
    win *= step(y, hn - 0.004)*smoothstep(0.0, 0.3, fx)*smoothstep(1.0, 0.7, fx);
    float rim = smoothstep(hn - 0.004, hn, y)*nearB;
    vec3 nearC = vec3(0.007, 0.008, 0.016) + light*(0.02 + 0.12*rim) + vec3(0.32, 0.20, 0.08)*win*0.45;
    col = mix(col, nearC, nearB);
    col += vec3(1.0, 0.12, 0.08)*beacon*0.8;
  }

  // grade, vignette, tone-map, keep the bottom text area dark
  vec2 vq = (gl_FragCoord.xy/uRes - 0.5)*vec2(1.0, 1.1);
  col *= 1.0 - 0.45*dot(vq, vq);
  col = 1.0 - exp(-col*1.35);
  col = pow(col, vec3(0.97, 1.0, 1.04));
  col *= mix(0.55, 1.0, smoothstep(0.0, 0.15, gl_FragCoord.y/uRes.y));
  gl_FragColor = vec4(col*uDim, 1.0);
}
