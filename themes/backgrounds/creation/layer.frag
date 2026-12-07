// creation — Genesis 1:2-3: darkness over the deep, and light breaking over the waters.
// A storm of dark cloud tears open above; a pillar of light falls onto a heaving dark sea.
// Budget: 3 fbm calls (5 octaves) + 1 fbm (4 octaves) for the water.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }
float fbm4(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying, hi = uHigh*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.27);
  float glow = 0.85 + 0.12*breathe + 0.35*en + 0.20*bass + 0.08*beat;

  float hz = -0.5*uRes.y/m + 0.30*uRes.y/m;          // horizon at 30% of the height
  vec2 L = vec2(0.0, 0.30);                           // where the light breaks through
  vec3 lightC = vec3(1.0, 0.84, 0.56);
  vec3 col;

  // ---- sky (also used, mirrored, for the water's reflection) ----
  vec2 sp = uv;
  if (uv.y < hz) sp.y = 2.0*hz - uv.y;                // reflect below the horizon
  vec2 dl = sp - L;
  float rl = length(dl);
  vec2 cp = sp*vec2(1.9, 2.6) + vec2(t*0.012, 0.0);
  float w = fbm(cp*0.7 + vec2(4.1, t*0.008));
  float c = fbm(cp + 0.8*vec2(w, -w) + vec2(0.0, -t*0.004));
  float cl = fbm(cp + 0.8*vec2(w, -w) + normalize(-dl + 1e-4)*0.10);
  // a ragged opening around the light
  float open = smoothstep(0.08, 0.34, length(dl*vec2(0.85, 1.5)) + (c - 0.5)*0.35);
  float cov = c*0.85 + 0.50*open - 0.18;
  float dens = smoothstep(0.32, 0.52, cov);
  float lit = clamp((c - cl)*7.0 + 0.45, 0.0, 1.0);
  vec3 sky = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.74, 0.40), smoothstep(0.0, 0.40, rl));
  sky = mix(sky, vec3(0.62, 0.66, 0.74), smoothstep(0.30, 0.8, rl));
  sky *= 1.25 - 0.6*smoothstep(0.0, 0.7, rl);
  vec3 cloudDark = mix(vec3(0.050, 0.068, 0.100), vec3(0.014, 0.020, 0.034), smoothstep(0.2, 0.6, cov));
  vec3 cloudLit = mix(vec3(0.32, 0.34, 0.40), vec3(1.0, 0.84, 0.58), exp(-rl*3.0));
  vec3 cloud = mix(cloudDark, cloudLit, clamp(lit*exp(-rl*2.6)*1.2, 0.0, 1.0));
  float rim = smoothstep(0.28, 0.34, cov)*(1.0 - smoothstep(0.34, 0.46, cov));
  cloud += lightC*rim*exp(-rl*2.8)*1.3;
  vec3 skyCol = mix(sky*glow, cloud*(0.8 + 0.3*glow), dens);
  // rays falling from the opening
  float ang = atan(dl.x, -dl.y + 1e-5);
  float r1 = 0.5 + 0.5*sin(ang*9.0 + 0.5*sin(t*0.09));
  float r2 = 0.5 + 0.5*sin(ang*15.0 - t*0.035 + 1.0);
  float r3 = 0.5 + 0.5*sin(ang*23.0 + 2.0 + t*0.02);
  float rays = 0.15 + 0.85*pow(r1*0.45 + r2*0.35 + r3*0.20, 2.2);
  float rayM = exp(-rl*0.9)*smoothstep(0.95, 0.1, abs(ang))*smoothstep(L.y - 0.02, L.y - 0.22, sp.y);
  skyCol += lightC*rays*rayM*(1.0 - 0.35*dens)*0.65*glow;
  skyCol += lightC*exp(-rl*rl*30.0)*0.45*glow;

  if (uv.y >= hz) {
    col = skyCol;
    // haze sitting on the horizon
    col += vec3(0.45, 0.40, 0.33)*exp(-(uv.y - hz)*22.0)*0.22*(0.3 + exp(-abs(uv.x - L.x)*2.5));
  } else {
    // ---- the deep: perspective waves ----
    float depth = hz - uv.y;                          // 0 at horizon
    float z = 0.06/(depth + 0.01);                    // distance
    vec2 wp = vec2(uv.x*z*6.0, z*3.0 + t*0.25);
    float wv = fbm4(wp + vec2(0.0, t*0.05));
    float wv2 = vnoise(wp*vec2(2.7, 3.3) - vec2(t*0.3, t*0.6));
    float slope = (wv - 0.5) + 0.35*(wv2 - 0.5);
    // reflection: distort the mirrored sky lookup by the waves (already computed with sp; fake by shading)
    float col0 = 1.0 - smoothstep(0.0, 0.12 + 0.6*depth, abs(uv.x - L.x + slope*0.08*(0.3 + depth*2.0)));
    float sparkle = vnoise(vec2(uv.x*70.0*(1.0 + z*0.3), uv.y*600.0) + vec2(t*0.7, t*1.1));
    float glitter = pow(clamp(wv2*wv*2.0, 0.0, 1.0), 5.0)*exp(-depth*7.0) + pow(sparkle, 6.0)*1.2*smoothstep(0.4, 0.6, wv)*exp(-depth*6.0);
    vec3 refl = skyCol*(0.30 + 0.35*smoothstep(0.3, 0.7, wv));
    vec3 sea = vec3(0.008, 0.020, 0.032) + vec3(0.015, 0.035, 0.050)*smoothstep(0.35, 0.75, wv);
    col = sea + refl*0.55;
    // the path of light on the water
    float path = col0*exp(-depth*2.0);
    col += lightC*path*(0.18 + 1.6*glitter*(1.0 + 0.8*hi + 0.6*beat))*glow*0.55;
    col *= 0.55 + 0.45*exp(-depth*1.5);
    col += vec3(0.45, 0.40, 0.33)*exp(-depth*60.0)*0.18*(0.3 + exp(-abs(uv.x - L.x)*2.5));
  }

  // ---- grade ----
  col = 1.0 - exp(-col*1.4);
  col = mix(col, col*col*(3.0 - 2.0*col), 0.35);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.30), 0.0);
  float bottom = mix(0.40, 1.0, smoothstep(0.0, 0.20, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.8*dot(v, v)*1.3;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
