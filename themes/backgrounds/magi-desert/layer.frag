// Magi Desert — the Wise Men's caravan crossing the dunes at dusk: an indigo sky fading to a
// rose and amber horizon, the star shining above with a long ray toward Bethlehem, three
// camels with their royal riders in silhouette on a dune crest.
// Music: the star glints with the highs, sand drifts off the crests on beats.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float vn1(float x){ return vnoise(vec2(x, 0.37)); }

float PXU;

float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0 - h); }
float sdEll(vec2 p, vec2 r){ float k = length(p/r); return (k - 1.0)*min(r.x, r.y); }
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb){
  vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0);
  return length(pa - ba*h) - mix(ra, rb, h);
}

// dune height profiles: sharp crests, soft troughs, a little noise
float dune(float x, float base, float amp, float f, float seed){
  float w = x*f + seed + 0.6*sin(x*f*0.37 + seed);
  float r = 1.0 - pow(abs(sin(w)), 1.25);
  float n = vn1(x*3.0 + seed*3.0);
  float am = 0.45 + 0.75*vn1(x*f*0.21 + seed*5.0);
  return base + amp*(0.55*r*am + 0.45*n);
}
// lit (1) / shadow (0) face: slope evaluated further along x the deeper we are below the crest,
// so face boundaries slant down from each crest like real dune ridges
float duneLit(vec2 uv, float d, float base, float amp, float f, float seed){
  float x = uv.x - (d - uv.y)*0.9;
  float sl = dune(x + 0.006, base, amp, f, seed) - dune(x - 0.006, base, amp, f, seed);
  return smoothstep(0.0015, -0.0015, sl);
}
float dune2(float x){ return dune(x, -0.225, 0.09, 6.5, 11.0); }

// a camel with rider, facing right, local coords (feet at y=0), phase for the walk
float sdCamel(vec2 q, float ph, float crown){
  float body = sdEll(q - vec2(0.0, 0.050), vec2(0.044, 0.019));
  float hump = sdEll(q - vec2(-0.004, 0.066), vec2(0.022, 0.016));
  float neck = sdCap(q, vec2(0.034, 0.052), vec2(0.056, 0.040), 0.009, 0.006);
  float neck2 = sdCap(q, vec2(0.056, 0.040), vec2(0.066, 0.074), 0.006, 0.006);
  float head = sdEll(q - vec2(0.074, 0.074), vec2(0.013, 0.0065));
  float d = smin(body, hump, 0.012);
  d = smin(d, neck, 0.008);
  d = smin(d, neck2, 0.006);
  d = smin(d, head, 0.005);
  // legs (two pairs, swinging)
  float s1 = 0.010*sin(ph), s2 = 0.010*sin(ph + 3.14159);
  d = min(d, sdCap(q, vec2(-0.030, 0.042), vec2(-0.032 + s1, 0.0), 0.0045, 0.0028));
  d = min(d, sdCap(q, vec2(-0.022, 0.042), vec2(-0.020 + s2, 0.0), 0.0045, 0.0028));
  d = min(d, sdCap(q, vec2(0.024, 0.042), vec2(0.026 + s2, 0.0), 0.0045, 0.0028));
  d = min(d, sdCap(q, vec2(0.032, 0.042), vec2(0.036 + s1, 0.0), 0.0045, 0.0028));
  // tail
  d = min(d, sdCap(q, vec2(-0.043, 0.052), vec2(-0.050, 0.034), 0.002, 0.0015));
  // saddle blanket / packs
  d = min(d, sdEll(q - vec2(-0.016, 0.060), vec2(0.018, 0.010)));
  // rider: robed torso, head, crown, cloak flowing back
  float torso = sdCap(q, vec2(0.002, 0.075), vec2(0.006, 0.104), 0.010, 0.0075);
  float rh = length(q - vec2(0.008, 0.113)) - 0.0065;
  float cloak = sdCap(q, vec2(0.000, 0.100), vec2(-0.020, 0.064), 0.006, 0.012);
  float r = smin(torso, rh, 0.004);
  r = smin(r, cloak, 0.006);
  // crown: three little points
  vec2 cq = q - vec2(0.008, 0.121);
  float cr = max(abs(cq.x) - 0.007, abs(cq.y) - 0.0035);
  float pts = max(abs(abs(cq.x) - 0.0055) - 0.0018, abs(cq.y - 0.004) - 0.0035);
  pts = min(pts, max(abs(cq.x) - 0.0018, abs(cq.y - 0.005) - 0.0045));
  r = min(r, mix(1.0, min(cr, pts), crown));
  return min(d, r);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/m;
  vec2 sc = gl_FragCoord.xy/uRes;
  float ax = 0.5*uRes.x/m;
  PXU = 1.0/m;
  float t = uTime, pl = uPlaying;

  // --- dusk sky
  float hz = -0.10;
  float sy = uv.y - hz;
  vec3 top = vec3(0.020,0.025,0.085), mid = vec3(0.12,0.08,0.22), low = vec3(0.55,0.24,0.22), glow = vec3(0.95,0.55,0.30);
  mediump vec3 col = mix(mid, top, smoothstep(0.08, 0.55, sy));
  col = mix(low, col, smoothstep(0.0, 0.16, sy));
  col += glow*0.35*exp(-sy*14.0)*exp(-sq((uv.x + 0.35)/0.9))*step(0.0, sy);
  // thin high clouds catching the last light
  float cl = vnoise(vec2(uv.x*3.0 + t*0.004, uv.y*22.0))*vnoise(vec2(uv.x*7.0 - t*0.006, uv.y*40.0 + 3.0));
  col += vec3(0.70,0.35,0.35)*0.20*smoothstep(0.25, 0.6, cl)*exp(-sq((sy - 0.12)/0.06));
  // stars appear higher up
  vec2 sg = uv*65.0; vec2 c0 = floor(sg); vec2 f = fract(sg) - 0.5;
  float sh = h21(c0);
  vec2 so = vec2(h21(c0 + 1.3), h21(c0 + 7.9)) - 0.5;
  float star = smoothstep(0.09, 0.0, length(f - so*0.7))*step(0.91, sh);
  col += vec3(0.85,0.88,1.0)*star*(0.6 + 0.4*sin(t*(0.7 + sh*2.0) + sh*50.0))*smoothstep(0.12, 0.40, sy);

  // --- the star with a long ray down toward Bethlehem
  vec2 sp = vec2(0.0, 0.155);
  vec2 sq2 = uv - sp;
  float sr = length(sq2);
  float high = uHigh*pl;
  float tw = 0.9 + 0.1*sin(t*1.1) + 0.35*high;
  float rays = exp(-abs(sq2.x)/(0.004*max(1.0 - abs(sq2.y)/0.10, 0.0) + 1e-4))*smoothstep(0.10, 0.0, abs(sq2.y))*step(0.0, sq2.y)
             + exp(-abs(sq2.y)/(0.004*max(1.0 - abs(sq2.x)/0.11, 0.0) + 1e-4))*smoothstep(0.11, 0.0, abs(sq2.x))
             + 0.9*exp(-abs(sq2.x)/(0.005*max(1.0 + sq2.y/0.42, 0.0) + 1e-4))*smoothstep(-0.42, 0.0, sq2.y)*step(sq2.y, 0.0);
  col += vec3(1.0,0.92,0.75)*(exp(-sr*sr/0.00025)*1.6 + exp(-sr*sr/0.004)*0.30 + exp(-sr/0.10)*0.08)*tw;
  col += vec3(1.0,0.88,0.65)*rays*0.55*tw;

  // --- far dunes
  float d1 = dune(uv.x, -0.135, 0.045, 12.0, 3.0);
  float m1 = smoothstep(d1 + PXU, d1 - PXU, uv.y);
  vec3 dc1 = mix(vec3(0.13,0.065,0.13), vec3(0.30,0.14,0.16), duneLit(uv, d1, -0.135, 0.045, 12.0, 3.0));
  dc1 *= 0.7 + 0.3*exp(-(d1 - uv.y)*25.0);
  col = mix(col, dc1, m1);
  // haze between dune layers
  col = mix(col, low*0.6, 0.25*m1*exp(-(d1 - uv.y)*20.0));

  // --- middle dune with the caravan
  float d2 = dune2(uv.x);
  float m2 = smoothstep(d2 + PXU, d2 - PXU, uv.y);
  float lit2 = duneLit(uv, d2, -0.225, 0.09, 6.5, 11.0);
  vec3 dc2 = mix(vec3(0.07,0.04,0.09), vec3(0.24,0.11,0.11), lit2);
  dc2 *= 0.65 + 0.35*exp(-max(d2 - uv.y, 0.0)*18.0);
  dc2 *= 0.92 + 0.08*vnoise(vec2(uv.x*60.0 + uv.y*100.0, uv.y*300.0));     // wind ripples
  col = mix(col, dc2, m2);
  // sand drifting off the crest on beats
  float drift = smoothstep(0.012, 0.0, abs(uv.y - d2 - 0.006 - 0.01*vnoise(vec2(uv.x*30.0 - t*0.8, t*0.3))))
              * vnoise(vec2(uv.x*40.0 - t*1.5, 2.0))*(0.15 + 0.6*uBeat*pl + 0.3*uBass*pl);
  col += vec3(0.85,0.55,0.40)*drift*0.06*(1.0 - m2*0.5)*smoothstep(-0.20, -0.15, d2);

  // --- the caravan: three camels with the Magi, walking toward the star
  float camel = 1e5;
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float cx = -0.66 + fi*0.15 + 0.03*sin(t*0.02);
    cx = max(cx, -ax + 0.08 + fi*0.15);
    float gy = dune2(cx);
    float s = 1.0 - 0.08*fi;
    vec2 q = (uv - vec2(cx, gy - 0.004))/s;
    float ph = t*1.6 + fi*1.9;
    q.y -= 0.002*abs(sin(ph));
    float dc = sdCamel(q, ph, 1.0)*s;
    camel = min(camel, dc);
  }
  float cm = smoothstep(PXU, -PXU, camel);
  // rim of dusk light on the silhouettes
  vec3 cc = vec3(0.02,0.012,0.025) + vec3(0.9,0.45,0.30)*0.12*smoothstep(-0.003, 0.0, camel);
  col = mix(col, cc, cm);

  // --- near dune (dark foreground for the text row)
  float d3 = dune(uv.x, -0.38, 0.10, 3.2, 27.0);
  float m3 = smoothstep(d3 + PXU, d3 - PXU, uv.y);
  float lit3 = duneLit(uv, d3, -0.38, 0.10, 3.2, 27.0);
  vec3 dc3 = mix(vec3(0.030,0.018,0.040), vec3(0.11,0.05,0.06), lit3);
  dc3 *= 0.55 + 0.45*exp(-max(d3 - uv.y, 0.0)*12.0);
  col = mix(col, dc3, m3);
  col += vec3(0.9,0.5,0.35)*0.05*exp(-abs(uv.y - d3)*400.0)*lit3;

  // --- grading
  float vig = 1.0 - 0.45*pow(length(vec2(uv.x/(ax + 0.25), (uv.y - 0.05)*1.1)), 2.4);
  col *= max(vig, 0.0);
  col *= mix(0.50, 1.0, smoothstep(0.02, 0.20, sc.y));
  col = 1.0 - exp(-col*1.6);
  col += (h21(gl_FragCoord.xy + fract(t)*13.0) - 0.5)/255.0;
  gl_FragColor = vec4(col*uDim, 1.0);
}
