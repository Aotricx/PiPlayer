// galaxy-spiral — a grand-design spiral galaxy, tilted, turning slowly around the centre object:
// blue star-forming arms, pink nebulae, dark dust lanes and a golden core; stars all around.
// Budget: 3 fbm calls (5 octaves), 3 star layers.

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
  vec3 c = mix(vec3(0.70,0.80,1.0), vec3(1.0,0.86,0.72), hash12(id + 21.0));
  return mix(c, vec3(1.0), 0.45)*b;
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying, hi = uHigh*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.31);
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);

  // ---- galactic plane coordinates: tilted ellipse around the centre object ----
  vec2 p = uv - oc;
  float tilt = -0.32;
  p = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt))*p;
  vec2 g = vec2(p.x, p.y/0.50) / 0.78;                // unit disc ~ galaxy radius
  float r = length(g);
  float spin = t*0.012;
  float th = atan(g.y, g.x + 1e-5) + spin;
  // logarithmic two-arm spiral
  float ph = th - 2.6*log(r + 0.04);
  float arm = pow(0.5 + 0.5*cos(2.0*ph), 3.0);
  float armW = pow(0.5 + 0.5*cos(2.0*ph), 1.2);
  float dustArm = pow(0.5 + 0.5*cos(2.0*(ph + 0.45)), 8.0);
  // rotate the noise with the galaxy so the clumps travel with the arms
  float cs = cos(spin), sn = sin(spin);
  vec2 gr = mat2(cs, sn, -sn, cs)*g;
  float n = fbm(gr*4.0 + vec2(3.0, 1.0));
  float n2 = fbm(gr*15.0 + vec2(n*1.5, 7.0));
  float disk = exp(-r*2.6);
  float edge = 1.0 - smoothstep(0.75, 1.15, r);

  float glow = 0.85 + 0.10*breathe + 0.35*en + 0.15*bass;
  mediump vec3 col = vec3(0.004, 0.006, 0.016);
  // diffuse disk light (old yellow stars) and the arms (young blue stars)
  col += vec3(0.95, 0.80, 0.62)*disk*0.35;
  col += vec3(0.32, 0.52, 1.00)*arm*(0.30 + 1.0*n)*exp(-r*1.4)*edge*0.60*glow;
  col += vec3(0.30, 0.40, 0.85)*armW*exp(-r*1.0)*edge*0.08;
  // pink star-forming regions strung along the arms
  float hii = smoothstep(0.66, 0.80, n2)*arm*edge*smoothstep(0.12, 0.3, r);
  float spec = texture2D(uSpectrum, vec2(clamp(r*0.8, 0.0, 1.0), 0.5)).r*uPlaying;
  col += vec3(1.0, 0.25, 0.50)*hii*(0.40 + 0.9*spec + 0.25*hi)*glow;
  // tiny bright young clusters
  col += vec3(0.75, 0.85, 1.0)*pow(n2, 7.0)*arm*edge*2.5*(1.0 + 0.6*hi);
  // dust lanes on the inner edge of each arm
  float dust = dustArm*smoothstep(0.35, 0.65, n)*smoothstep(0.08, 0.25, r)*edge;
  col *= 1.0 - 0.85*dust;
  // golden core and bulge
  float pulse = 1.0 + 0.10*breathe + 0.45*bass + 0.20*beat;
  col += vec3(1.0, 0.82, 0.55)*exp(-r*r*28.0)*0.45*pulse;
  col += vec3(1.0, 0.92, 0.80)*exp(-r*r*220.0)*0.35*pulse;
  col += vec3(0.85, 0.60, 0.45)*exp(-length(p)*4.0)*0.08;

  // ---- field stars (fewer where the disk is bright) ----
  float tw = 0.18 + 0.55*hi;
  vec3 s = stars(uv, 120.0, 0.10, px, t, tw*0.5, 2.0)*0.6;
  s += stars(uv, 55.0, 0.10, px, t, tw, 13.0)*0.85;
  s += stars(uv, 22.0, 0.10, px, t*1.2, tw, 29.0)*1.0;
  col += s*(1.0 - 0.7*smoothstep(0.0, 0.25, disk));

  // ---- grade ----
  col = 1.0 - exp(-col*1.5);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.15), 0.0);
  float bottom = mix(0.40, 1.0, smoothstep(0.0, 0.22, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.6*dot(v, v)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.016;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
