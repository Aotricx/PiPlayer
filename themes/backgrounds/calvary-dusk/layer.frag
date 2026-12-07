// calvary-dusk — three crosses on a hill, small and low to the right, against a dramatic
// crimson dusk: the sun just gone behind Golgotha, rays fanning up through streaked cloud.
// Budget: 3 fbm calls (5 octaves) + 1D hill noise + 3 box crosses.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float vnoise(vec2 p){ return ppNoise(p); }
float noise1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash11(i), hash11(i+1.0), f); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.02+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float crossSD(vec2 p, float h, float w){
  float v = box(p - vec2(0.0, 0.5*h), vec2(w, 0.5*h));
  float bar = box(p - vec2(0.0, 0.70*h), vec2(0.30*h, w*0.9));
  return min(v, bar);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying;
  float breathe = 0.5 + 0.5*sin(t*0.25);
  float glow = 0.85 + 0.12*breathe + 0.30*en + 0.25*bass + 0.08*beat;
  float halfW = 0.5*uRes.x/m;
  float yb = -0.5*uRes.y/m;
  float h = uv.y - yb;                                  // height above the bottom edge
  float hor = 0.17;                                     // distant horizon height

  float hx = max(0.47, 0.70*halfW);                     // Golgotha: to the right, clear of the centre
  vec2 sun = vec2(hx - 0.02, yb + hor + 0.02);
  vec2 ds = uv - sun;
  float rs = length(ds*vec2(0.75, 1.0));

  // ---- sky gradient: ember at the horizon, crimson, violet, deep indigo ----
  float sy = h - hor;
  vec3 sky = mix(vec3(1.0, 0.52, 0.18), vec3(0.78, 0.14, 0.12), smoothstep(0.0, 0.16, sy));
  sky = mix(sky, vec3(0.34, 0.08, 0.22), smoothstep(0.12, 0.42, sy));
  sky = mix(sky, vec3(0.06, 0.04, 0.14), smoothstep(0.38, 0.95, sy));
  sky += vec3(1.0, 0.60, 0.25) * exp(-rs*3.2) * 0.55 * glow;              // afterglow round the sun
  sky += vec3(1.0, 0.85, 0.55) * exp(-rs*rs*120.0) * 0.8 * glow;

  // ---- streaked dusk clouds, lit from below ----
  vec2 cp = vec2(uv.x*1.1 + t*0.008, h*5.2);
  float w = fbm(cp*vec2(0.6, 0.5) + vec2(2.0, t*0.005));
  float c = fbm(cp*vec2(1.0, 0.9) + vec2(w*1.5, w*0.4));
  float cl = fbm(cp*vec2(1.0, 0.9) + vec2(w*1.5, w*0.4) + vec2(0.0, -0.35));    // sample below = toward the sun
  float band = smoothstep(0.04, 0.16, sy)*(1.0 - smoothstep(0.65, 1.0, sy));
  float dens = smoothstep(0.46, 0.66, c)*band;
  float under = clamp((c - cl)*4.0 + 0.5, 0.0, 1.0);                     // undersides catch the light
  float sunNear = exp(-rs*1.6);
  vec3 cloudShadow = mix(vec3(0.20, 0.05, 0.10), vec3(0.05, 0.03, 0.09), smoothstep(0.1, 0.7, sy));
  vec3 cloudLit = mix(vec3(1.0, 0.40, 0.16), vec3(1.0, 0.75, 0.40), sunNear);
  vec3 cloud = mix(cloudShadow, cloudLit*(0.45 + 0.75*sunNear)*glow, under*(0.35 + 0.65*exp(-sy*2.5)));
  mediump vec3 col = mix(sky, cloud, dens*0.92);

  // first stars in the deep blue overhead
  vec2 sg = uv*70.0;
  vec2 sid = floor(sg), sf = fract(sg) - 0.5;
  float sh = hash12(sid);
  vec2 so = vec2(hash12(sid + 3.1), hash12(sid + 7.7)) - 0.5;
  float sb = step(0.86, sh)*exp(-dot(sf - so*0.6, sf - so*0.6)/(px*px*4900.0*1.2));
  sb *= 0.5 + 0.5*sin(t*(1.0 + 2.0*sh) + sh*40.0);
  col += vec3(0.85, 0.85, 1.0)*sb*smoothstep(0.40, 0.80, sy)*(1.0 - dens)*0.6;

  // ---- crepuscular rays fanning up from behind the hill ----
  float ang = atan(ds.x, ds.y + 1e-5);
  float r1 = 0.5 + 0.5*sin(ang*11.0 + 0.4*sin(t*0.08));
  float r2 = 0.5 + 0.5*sin(ang*19.0 - t*0.03 + 1.7);
  float rays = pow(0.55*r1 + 0.45*r2, 2.5);
  col += vec3(1.0, 0.55, 0.25) * rays * exp(-length(ds)*1.4) * smoothstep(1.4, 0.2, abs(ang)) * (1.0 - 0.5*dens) * 0.30 * glow;

  // ---- land: far ridge, Golgotha, near foreground ----
  float aa = px*1.5;
  float far = hor + 0.012*noise1(uv.x*5.0 + 3.0) + 0.006*noise1(uv.x*17.0);
  vec3 farC = mix(vec3(0.20, 0.06, 0.08), vec3(0.34, 0.12, 0.10), exp(-abs(uv.x - sun.x)*2.0));
  col = mix(col, farC, 1.0 - smoothstep(-aa, aa, h - far));
  // Golgotha: a rounded hill under the crosses
  float gx = (uv.x - hx)/0.30;
  float gol = hor - 0.04 + 0.115*exp(-gx*gx*1.6) + 0.006*noise1(uv.x*28.0);
  float nearL = 0.06 + 0.05*noise1(uv.x*1.6 + 7.0) + 0.012*noise1(uv.x*9.0);
  float land = max(gol, nearL);
  vec3 landC = vec3(0.028, 0.012, 0.022);
  col = mix(col, landC + vec3(0.25, 0.08, 0.04)*exp(-(land - h)*60.0)*0.25, 1.0 - smoothstep(-aa, aa, h - land));

  // ---- three crosses on the crest ----
  float top = hor - 0.04 + 0.115;
  vec2 cpos = vec2(uv.x - hx, h - (top - 0.006));
  float d = crossSD(cpos, 0.105, 0.0042);
  d = min(d, crossSD(cpos - vec2(-0.085, -0.016), 0.080, 0.0034));
  d = min(d, crossSD(cpos - vec2( 0.085, -0.016), 0.080, 0.0034));
  float crosses = 1.0 - smoothstep(-px*0.75, px*0.75, d);
  // the light wraps the silhouettes with a thin warm rim
  col += vec3(1.0, 0.55, 0.25) * exp(-max(d, 0.0)/(px*2.5)) * (1.0 - crosses) * 0.25 * glow * step(top - 0.02, h);
  col = mix(col, landC, crosses);

  // ---- grade ----
  col = 1.0 - exp(-col*1.35);
  col = mix(col, col*col*(3.0 - 2.0*col), 0.25);
  float bottom = mix(0.45, 1.0, smoothstep(0.0, 0.20, st.y));
  col *= bottom;
  vec2 v = st - 0.5;
  col *= 1.0 - 0.7*dot(v, v)*1.3;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
