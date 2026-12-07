// Crown of Thorns — three thorny vines braided into a ring, seen from slightly above and turning
// very slowly. Each vine is ray-free 2.5D: the ring is parameterised in 3D, projected, and every
// pixel searches a small window of the projected braid; strands are depth-sorted. A warm glory
// behind the crown rim-lights the wood; it swells with the bass and its rays follow the spectrum.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }

const float TAU = 6.2831853;
const float R  = 0.305;     // ring radius
const float SB = 0.50;      // sin(elevation)
const float CB = 0.8660;    // cos(elevation)
const float A  = 0.024;     // braid radius
const float TR = 0.0172;    // vine radius
const float K  = 5.0;       // twists per turn
const float NT = 32.0;      // thorns per vine
const float DP = 0.055;     // search step (radians)

float SPIN;
float PX;
float GLOW;
vec2 GC;                    // glory centre relative to the crown centre

vec3 vine3(float phi, float i){
  float pr = phi - SPIN;
  float ang = K*pr + i*TAU/3.0;
  float a = A*(1.0 + 0.18*sin(pr*7.0 + i*2.3));
  float rho = a*cos(ang), zeta = a*sin(ang) + 0.004*sin(pr*3.0 + i);
  return vec3((R + rho)*cos(phi), zeta, (R + rho)*sin(phi));
}
vec3 proj(vec3 v){ return vec3(v.x, v.y*CB + v.z*SB, v.y*SB - v.z*CB); }

// one braided vine (with its thorns): premultiplied colour, depth in w of `dep`
vec4 vineLayer(vec2 q, float phi0, float i, out float dep){
  float best = 1e3, bphi = phi0, bdep = -1.0;
  vec2 boff = vec2(0.0), btan = vec2(1.0, 0.0);
  vec3 prev = proj(vine3(phi0 - 3.0*DP, i));
  for (int j = 1; j < 7; j++){
    float ph = phi0 + (float(j) - 3.0)*DP;
    vec3 cur = proj(vine3(ph, i));
    vec2 ba = cur.xy - prev.xy, pa = q - prev.xy;
    float h = clamp(dot(pa, ba)/max(dot(ba, ba), 1e-9), 0.0, 1.0);
    vec2 off = pa - ba*h;
    float d = length(off);
    if (d < best){ best = d; boff = off; bphi = ph - DP*(1.0 - h); bdep = mix(prev.z, cur.z, h); btan = ba; }
    prev = cur;
  }
  float tr = TR*(1.0 + 0.22*bdep/R);
  float av = smoothstep(tr + PX, tr - PX, best);
  float df = clamp(0.5 + 0.5*bdep/(R + A), 0.0, 1.0);       // 0 = far side, 1 = near side
  vec2 rdir = normalize(q - GC + 1e-5);
  vec3 L = normalize(vec3(-0.5, 0.65, 0.55));

  // ---- vine body
  vec3 vc = vec3(0.0);
  if (av > 0.0) {
    vec2 nxy = boff/tr;
    vec3 n = normalize(vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0)) + 0.05));
    float s = length(nxy)*sign(btan.x*boff.y - btan.y*boff.x);
    float bark = vnoise(vec2((bphi - SPIN)*R*38.0, s*3.2 + i*5.0))*0.7 + vnoise(vec2((bphi - SPIN)*R*160.0, s*9.0 + i*3.0))*0.3;
    float knot = smoothstep(0.75, 0.95, vnoise(vec2((bphi - SPIN)*R*30.0, i*9.0)));
    vec3 alb = mix(vec3(0.16, 0.10, 0.06), vec3(0.46, 0.36, 0.25), bark);
    alb = mix(alb, vec3(0.10, 0.06, 0.04), knot*0.6);
    float dif = max(dot(n, L), 0.0);
    vc = alb*(0.10 + 0.95*dif)*vec3(1.0, 0.92, 0.82);
    vc += vec3(1.0, 0.9, 0.75)*pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0)*0.10;
    vc *= mix(0.30, 1.0, df);
    // rim light from the glory behind
    float rim = pow(1.0 - n.z, 2.2)*clamp(0.35 + 0.8*dot(normalize(n.xy + 1e-5), rdir), 0.0, 1.2);
    vc += vec3(1.0, 0.70, 0.32)*rim*GLOW*mix(1.2, 0.7, df);
  }
  // ---- thorns
  float at = 0.0; vec3 tc = vec3(0.0); float tover = 0.0;
  float idx0 = floor((phi0 - SPIN)/TAU*NT);
  for (int k = -1; k <= 1; k++){
    float nn = idx0 + float(k);
    float n = mod(nn, NT);
    float h1 = hash12(vec2(n, i*7.0 + 1.0)), h2 = hash12(vec2(n + 31.0, i*3.0 + 5.0)), h3 = hash12(vec2(n + 17.0, i + 11.0));
    float pt = (nn + 0.15 + 0.7*h1)/NT*TAU + SPIN;
    vec3 b3 = vine3(pt, i);
    float th = h2*TAU;
    vec3 radial = vec3(cos(pt), 0.0, sin(pt)), tang = vec3(-sin(pt), 0.0, cos(pt));
    vec3 dir = normalize(cos(th)*radial + sin(th)*vec3(0.0, 1.0, 0.0) + (h3 - 0.5)*0.9*tang);
    float len = TR*0.8 + 0.032 + 0.034*h3;
    vec3 a2 = proj(b3), t2 = proj(b3 + dir*len);
    vec2 ba = t2.xy - a2.xy, pa = q - a2.xy;
    float hh = clamp(dot(pa, ba)/max(dot(ba, ba), 1e-9), 0.0, 1.0);
    float w = mix(0.0062, 0.0004, pow(hh, 0.8));
    float d = length(pa - ba*hh) - w;
    float c = smoothstep(PX, -PX, d);
    c *= smoothstep(0.08, 0.22, hh);                         // emerge from inside the vine
    if (c > at) {
      at = c;
      float side = clamp((ba.x*pa.y - ba.y*pa.x)/max(length(ba), 1e-6)/max(w, 1e-4), -1.0, 1.0);
      vec3 base = mix(vec3(0.20, 0.13, 0.08), vec3(0.72, 0.62, 0.46), hh*hh);
      float lit = 0.25 + 0.75*clamp(0.5 + 0.5*side*sign(L.x*ba.y - L.y*ba.x + 1e-5), 0.0, 1.0);
      tc = base*lit*mix(0.35, 1.0, clamp(0.5 + 0.5*a2.z/(R + A), 0.0, 1.0));
      tc += vec3(1.0, 0.72, 0.35)*GLOW*(0.25 + 0.75*hh)*0.55*clamp(0.3 + dot(normalize(ba + 1e-5), rdir), 0.0, 1.0);
      tover = step(0.0, t2.z - a2.z);
    }
  }
  // thorns pointing at the viewer sit over the vine; others tuck behind it
  float aT = at*(tover > 0.5 ? 1.0 : (1.0 - av));
  mediump vec3 col = mix(vc*av, tc, aT);
  float alpha = max(av, at);
  dep = bdep;
  return vec4(col, alpha);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float en = uEnergy*play, beat = uBeat*play, bass = uBass*play;
  float edge = smoothstep(0.495, 0.40, max(abs(p.x), abs(p.y)));
  SPIN = t*0.045;
  GLOW = 0.75 + 0.12*sin(t*0.5) + play*(0.45*bass + 0.35*beat + 0.2*en);

  vec2 C = vec2(0.0, -0.04);
  vec2 q = p - C;
  GC = vec2(0.0, 0.05);

  // ---------- glory behind the crown ----------
  vec2 gq = q - GC;
  float rg = length(gq);
  float th = atan(gq.x, gq.y + 1e-5);            // 0 = up, seam straight down (behind the crown)
  float n1 = vnoise(vec2(th*9.0, t*0.08)), n2 = vnoise(vec2(th*23.0 + 3.0, -t*0.12));
  float rays = n1*n1*n1*0.8 + n2*n2*n2*n2*0.6;
  float sp = spec(0.03 + 0.85*abs(th)/3.1416);
  float rayI = rays*exp(-rg/(0.16 + 0.05*en))*(0.55 + play*(1.0*sp + 0.3*beat))*smoothstep(0.02, 0.10, rg);
  vec3 glory = vec3(1.0, 0.80, 0.48)*(exp(-rg/0.075)*0.55 + exp(-rg/0.20)*0.25)*GLOW;
  glory += mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.95, 0.85), rays)*rayI;
  float halo = exp(-pow((rg - 0.366)/0.0035, 2.0))*0.22 + exp(-pow((rg - 0.366)/0.02, 2.0))*0.05;
  glory += vec3(1.0, 0.82, 0.5)*halo*(0.6 + 0.2*sin(t*0.4) + play*(0.6*beat + 0.3*en));
  glory *= smoothstep(0.48, 0.30, rg)*edge;
  glory = 1.0 - exp(-glory*1.2);

  // ---------- the crown ----------
  vec4 crown = vec4(0.0);
  // only pixels near the projected ring need the braid search
  float phi0 = atan(q.y/SB, q.x);
  if (length(q - vec2(R*cos(phi0), R*SB*sin(phi0))) < 0.11) {
    float d0, d1, d2;
    vec4 l0 = vineLayer(q, phi0, 0.0, d0);
    vec4 l1 = vineLayer(q, phi0, 1.0, d1);
    vec4 l2 = vineLayer(q, phi0, 2.0, d2);
    // sort far -> near and composite
    vec4 tmp; float tf;
    if (d0 > d1){ tmp = l0; l0 = l1; l1 = tmp; tf = d0; d0 = d1; d1 = tf; }
    if (d1 > d2){ tmp = l1; l1 = l2; l2 = tmp; tf = d1; d1 = d2; d2 = tf; }
    if (d0 > d1){ tmp = l0; l0 = l1; l1 = tmp; tf = d0; d0 = d1; d1 = tf; }
    crown = l0;
    crown = l1 + crown*(1.0 - l1.a);
    crown = l2 + crown*(1.0 - l2.a);
    crown.rgb = 1.0 - exp(-crown.rgb*1.25);
  }

  vec3 rgb = crown.rgb + glory*(1.0 - crown.a);
  gl_FragColor = vec4(rgb*uDim, crown.a);
}
