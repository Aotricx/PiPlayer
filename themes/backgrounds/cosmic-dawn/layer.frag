// cosmic-dawn — sunrise seen from orbit: a dark world curves along the bottom, its thin
// atmosphere ignites from a star breaking over the limb; nebula and stars fill the sky.
// "Let there be light." Budget: 2 fbm calls (5 octaves), 3 star layers.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

vec3 stars(vec2 uv, float cells, float keep, float px, float t, float tw, float seed){
  vec2 g = uv*cells + seed;
  vec2 id = floor(g), f = fract(g) - 0.5;
  if (hash12(id + seed*1.37) > keep) return vec3(0.0);
  vec2 o = (hash22(id + seed) - 0.5)*0.6;
  vec2 d = f - o;
  float pxc = px*cells;
  float m = hash12(id*1.7 + 3.0);
  float r = pxc*(0.65 + 0.9*m*m*m);
  float b = exp(-dot(d,d)/(r*r)) * (0.08 + 1.5*pow(m, 6.0));
  b *= 1.0 - tw*(0.5 + 0.5*sin(t*(0.8 + 2.0*hash12(id + 4.4)) + hash12(id + 9.1)*6.2832));
  return mix(vec3(0.70,0.80,1.0), vec3(1.0,0.86,0.72), hash12(id + 21.0))*b;
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying, hi = uHigh*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.29);
  float glow = 0.85 + 0.12*breathe + 0.35*en + 0.25*bass + 0.10*beat;
  float yb = -0.5*uRes.y/m;
  float halfW = 0.5*uRes.x/m;

  // ---- the planet: a huge circle whose limb arcs gently across the lower part ----
  float R = 3.2;
  vec2 P = vec2(-0.25, yb + 0.20 - R);                 // centre far below; limb peaks left of centre
  vec2 dp = uv - P;
  float rp = length(dp);
  float alt = rp - R;                                   // height above the limb
  vec2 nrm = dp / rp;
  // the star rising over the limb, right of centre
  float sx = min(0.42, 0.62*halfW);
  vec2 sunDir = normalize(vec2(sx, yb + 0.20) - P);
  vec2 S = P + sunDir*(R + 0.004);
  vec2 ds = uv - S;
  float rs = length(ds);
  float along = dot(nrm, vec2(sunDir.y, -sunDir.x));    // angular distance along the limb from the sun
  float near = exp(-abs(along)*7.0);
  float nearW = exp(-abs(along)*2.2);

  // ---- space: deep blue-violet with a faint nebula and stars ----
  mediump vec3 col = vec3(0.006, 0.008, 0.022);
  vec2 np = uv*1.3 + vec2(t*0.003, 0.0);
  float n = fbm(np + vec2(1.0, 4.0));
  float n2 = fbm(np*2.1 + n*1.3 + vec2(7.0, 2.0));
  float neb = smoothstep(0.45, 0.85, n*0.7 + n2*0.5)*smoothstep(-0.1, 0.35, alt);
  col += mix(vec3(0.30, 0.10, 0.55), vec3(0.05, 0.40, 0.60), n2)*neb*0.55*(0.85 + 0.25*glow);
  col += vec3(0.04, 0.08, 0.20)*exp(-max(alt, 0.0)*4.0)*0.6;
  col += vec3(0.55, 0.25, 0.55)*pow(neb, 3.0)*0.25;
  float tw = 0.18 + 0.55*hi;
  vec3 s = stars(uv, 120.0, 0.14, px, t, tw*0.5, 4.0)*0.6;
  s += stars(uv, 55.0, 0.12, px, t, tw, 17.0)*0.85;
  s += stars(uv, 22.0, 0.12, px, t*1.2, tw, 33.0)*1.0;
  col += s*smoothstep(0.0, 0.05, alt)*(1.0 - 0.8*exp(-rs*3.0));

  // ---- atmosphere: a thin glowing shell, blue far from the sun, gold-white near it ----
  float shell = exp(-max(alt, 0.0)/0.012)*smoothstep(-0.004, 0.0, alt);
  float haze = exp(-max(alt, 0.0)/0.06)*smoothstep(-0.01, 0.0, alt);
  vec3 atmoFar = vec3(0.10, 0.35, 0.95);
  vec3 atmoNear = vec3(1.0, 0.62, 0.25);
  vec3 atmo = mix(atmoFar, atmoNear, near);
  col += atmo*shell*(0.25 + 1.6*nearW)*glow;
  col += mix(vec3(0.15, 0.30, 0.80), vec3(1.0, 0.55, 0.25), near)*haze*(0.06 + 0.5*nearW)*glow;
  col += vec3(1.0, 0.50, 0.22)*exp(-max(alt, 0.0)/0.16)*smoothstep(-0.01, 0.0, alt)*exp(-abs(along)*4.0)*0.18*glow;

  // ---- the star itself: bright core, bloom and long horizontal flare along the limb ----
  float core = exp(-rs*rs*6000.0);
  float bloom = exp(-rs*12.0);
  float flare = exp(-abs(ds.y)/0.0035)*exp(-abs(ds.x)/0.20) + 0.4*exp(-abs(ds.y)/0.012)*exp(-abs(ds.x)/0.08);
  float an = atan(ds.y, ds.x + 1e-5);
  float rays = 0.70 + 0.18*sin(an*12.0 + t*0.05) + 0.12*sin(an*19.0 - t*0.03);
  float pulse = 1.0 + 0.10*breathe + 0.5*bass + 0.25*beat;
  vec3 sunC = vec3(1.0, 0.92, 0.78);
  float aboveLimb = smoothstep(-0.006, 0.006, alt);
  col += sunC*core*2.0*pulse;
  col += vec3(1.0, 0.75, 0.45)*bloom*0.35*pulse*rays*(0.4 + 0.6*aboveLimb);
  col += vec3(1.0, 0.80, 0.55)*flare*0.55*pulse;
  col += vec3(1.0, 0.70, 0.40)*exp(-rs*3.5)*0.10*pulse*aboveLimb;

  // ---- night side of the planet, with the dawn terminator glow and city-like specks ----
  if (alt < 0.0) {
    float depth = -alt;
    vec3 ground = vec3(0.010, 0.012, 0.020);
    // dawn light creeping over the surface near the sun
    ground += vec3(0.30, 0.16, 0.08)*exp(-depth/0.03)*nearW*0.6*glow;
    ground += vec3(0.05, 0.08, 0.16)*exp(-depth/0.015)*(1.0 - near)*0.5;
    // cloud texture on the lit rim
    float cl = fbm(vec2(along*30.0, depth*60.0) + vec2(t*0.01, 0.0));
    ground += vec3(0.35, 0.25, 0.18)*smoothstep(0.5, 0.8, cl)*exp(-depth/0.025)*nearW*0.5;
    col = mix(col, ground, smoothstep(0.0, 0.004, depth));
  }

  // ---- grade ----
  col = 1.0 - exp(-col*1.4);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.12), 0.0);
  float bottom = mix(0.40, 1.0, smoothstep(0.0, 0.20, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.6*dot(v, v)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.016;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
