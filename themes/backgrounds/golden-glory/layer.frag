// golden-glory — billowing golden clouds parting beneath a radiant light from above,
// rays of glory fanning down through the gaps; the light swells with the music.
// Budget: 4 fbm calls (5 octaves), simple angular ray sums.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.33);
  float top = 0.5*uRes.y/m;
  vec2 S = vec2(0.0, top + 0.10);                      // the source, just above the top edge
  vec2 d = uv - S;
  float r = length(d);
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);
  float rc = length(uv - oc);

  // ---- sky: white-gold at the source, amber, rose, deep umber below ----
  float k = clamp(r/1.25, 0.0, 1.0);
  vec3 sky = mix(vec3(1.0, 0.93, 0.74), vec3(1.0, 0.66, 0.24), smoothstep(0.0, 0.35, k));
  sky = mix(sky, vec3(0.85, 0.36, 0.22), smoothstep(0.30, 0.70, k));
  sky = mix(sky, vec3(0.26, 0.10, 0.18), smoothstep(0.62, 1.0, k));

  // ---- rays of glory ----
  float ang = atan(d.x, -d.y);                          // 0 = straight down
  float rays = 0.0;
  rays += 0.50 + 0.50*sin(ang*23.0 + 0.6*sin(t*0.11));
  rays *= 0.55 + 0.45*sin(ang*11.0 - t*0.05 + 1.3);
  rays += 0.35*pow(0.5 + 0.5*sin(ang*37.0 + t*0.07), 6.0);
  float rayFall = exp(-r*1.1) * smoothstep(1.6, 0.0, abs(ang));

  // ---- clouds (domain-warped, lit from the source) ----
  vec2 cp = uv*vec2(1.5, 2.3) + vec2(t*0.010, 0.0);
  vec2 w = vec2(fbm(cp*0.8 + vec2(1.7, 9.2) + t*0.006), fbm(cp*0.8 + vec2(8.3, 2.8) - t*0.005));
  float c = fbm(cp + 0.55*w);
  // light sample a little toward the source: brighter where the cloud thins toward the light
  vec2 toS = normalize(S - uv + 1e-4);
  float cl = fbm(cp + 0.55*w + toS*vec2(1.5, 2.3)*0.10);
  // cloud cover: an opening around the source and calm around the centre, banks to the sides and below
  float open = smoothstep(0.30, 0.75, r) ;
  float cover = c + 0.22*open - 0.18*exp(-rc*rc*6.0) + 0.10*smoothstep(0.0, -0.5, uv.y) - 0.10;
  float dens = smoothstep(0.46, 0.60, cover);
  float lit = clamp((c - cl)*5.0 + 0.55, 0.0, 1.0);
  float thick = smoothstep(0.5, 0.85, cover);
  float rim = smoothstep(0.44, 0.50, cover) * (1.0 - smoothstep(0.50, 0.60, cover));
  float nearS = exp(-r*1.6);
  vec3 cloudShadow = mix(vec3(0.62, 0.36, 0.40), vec3(0.20, 0.11, 0.17), smoothstep(0.3, 1.3, r));
  cloudShadow *= 1.0 - 0.35*thick;
  vec3 cloudLit = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.93, 0.78), nearS);
  vec3 cloudC = mix(cloudShadow, cloudLit, lit*(0.35 + 0.65*exp(-r*0.8)));
  cloudC += vec3(1.0, 0.82, 0.50) * rim * (0.5 + 0.9*nearS) * lit;   // silver-gold linings

  float glow = 0.85 + 0.10*breathe + 0.35*en + 0.20*bass + 0.10*beat;
  mediump vec3 col = sky * (0.55 + 0.45*glow);
  col = mix(col, cloudC * (0.75 + 0.35*glow), dens);
  // rays drawn through the gaps and faintly over the thinner cloud
  col += vec3(1.0, 0.85, 0.55) * rays * rayFall * (1.0 - 0.75*dens) * 0.45 * glow;
  // source bloom
  col += vec3(1.0, 0.95, 0.80) * exp(-r*r*7.0) * 0.55 * glow;
  col += vec3(1.0, 0.75, 0.40) * exp(-r*2.2) * 0.12 * glow;
  // soft glow behind the centre object
  col += vec3(1.0, 0.82, 0.55) * exp(-rc*rc*9.0) * 0.10 * (1.0 + 0.6*en);

  // ---- grade ----
  col = 1.0 - exp(-col*1.25);
  col = pow(max(col, 0.0), vec3(0.95, 1.0, 1.15));
  col = mix(col, col*col*(3.0 - 2.0*col), 0.45);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(luma), col, 1.25), 0.0);
  float bottom = mix(0.30, 1.0, smoothstep(0.0, 0.25, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.75*dot(v, v)*1.3;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
