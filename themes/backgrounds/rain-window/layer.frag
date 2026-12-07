// Rain Window — bokeh city lights seen through glass with sliding, refracting raindrops.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float noise(vec2 p){ return ppNoise(p); }
vec3 lightCol(float h){
  if (h < 0.35) return vec3(1.0,0.62,0.25);   // sodium amber
  if (h < 0.55) return vec3(1.0,0.85,0.6);    // warm white
  if (h < 0.70) return vec3(1.0,0.25,0.22);   // tail lights
  if (h < 0.85) return vec3(0.35,0.6,1.0);    // cool LED
  return vec3(0.9,0.4,1.0);                   // neon
}
// the out-of-focus city behind the glass
vec3 city(vec2 q, float t, float sharp){
  mediump vec3 col = mix(vec3(0.03,0.035,0.07), vec3(0.10,0.07,0.12), smoothstep(0.4, -0.3, q.y));
  col += vec3(0.25,0.12,0.08)*exp(-abs(q.y + 0.12)/0.25)*0.5;      // city glow on low clouds
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 3.5 + fl*2.8;
    vec2 g = q*sc + vec2(fl*3.1 + t*0.004*(fl + 1.0), fl*1.7);
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id + fl*17.0);
    vec2 c = (vec2(hash(id + 1.9), hash(id + 3.7)) - 0.5)*0.28;
    float rr = (0.17 + 0.14*hash(id + 5.5))*mix(1.0, 0.55, sharp);
    float d = length(f - c);
    float edge = mix(0.05, 0.015, sharp);
    float disc = smoothstep(rr, rr - edge, d);
    disc *= 0.75 + 0.35*smoothstep(rr - 0.08, rr - 0.01, d);          // bright bokeh rim
    float yy = (id.y + 0.5)/sc;
    float on = step(0.45, h)*smoothstep(0.45, -0.05, yy)*smoothstep(-0.50, -0.25, yy);
    float k = hash(id + 9.1);
    float lv = texture2D(uSpectrum, vec2(0.04 + k*0.85, 0.5)).r;
    float br = (0.20 + 0.08*sin(t*(0.3 + k) + k*40.0))*(1.0 + 1.3*lv*uPlaying)*(1.0 - 0.2*fl);
    col += lightCol(k)*disc*on*br;
  }
  return col;
}
// sliding drops with trails; returns (normal.xy, mask)
vec3 slide(vec2 p, float t, float cw, float seed){
  float cx = floor(p.x/cw);
  float h = hash1(cx*1.31 + seed);
  float x0 = (cx + 0.5)*cw + (h - 0.5)*cw*0.4;
  float ph = t*(0.12 + 0.10*h) + h*13.0;
  float slip = floor(ph) + smoothstep(0.0, 0.35, fract(ph));          // stick, then slide
  float yd = 0.65 - mod(slip*0.32 + h*1.3, 1.5);
  float wig = 0.006*sin(p.y*23.0 + h*9.0) + 0.009*sin(p.y*7.0 + h*4.0);
  vec2 dp = vec2(p.x - x0 - wig, p.y - yd);
  float r = cw*(0.16 + 0.08*h);
  float d = length(dp*vec2(1.0, 0.85 + 0.25*smoothstep(0.0, -r, dp.y)));
  float m = smoothstep(r, r*0.75, d);
  vec2 n = dp/r*m;
  // trail of tiny drops above
  float tr = smoothstep(0.0, r*1.5, dp.y)*smoothstep(0.45, 0.0, dp.y);
  float k = 34.0/cw*0.09;
  float ty = fract(p.y*k) - 0.5;
  float tid = floor(p.y*k);
  vec2 tq = vec2(dp.x*k/0.9 + (hash1(tid + cx)-0.5)*0.4, ty);
  float td = length(tq);
  float tm = smoothstep(0.24, 0.14, td)*tr*step(0.35, hash1(tid*1.7 + cx*3.1 + seed));
  n += tq*tm*0.6;
  m = max(m, tm);
  // the wet path the drop leaves (clearer glass)
  float path = smoothstep(r*1.2, r*0.5, abs(dp.x))*tr;
  return vec3(n, m + path*0.001);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  // --- static condensation drops
  vec2 g = q*20.0;
  vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash(id);
  vec2 c = (vec2(hash(id + 1.3), hash(id + 2.1)) - 0.5)*0.6;
  float life = fract(t*0.05 + h);
  float r0 = (0.12 + 0.18*hash(id + 4.4))*smoothstep(0.0, 0.15, life)*smoothstep(1.0, 0.8, life);
  vec2 sd = f - c;
  float sm = smoothstep(r0, r0*0.7, length(sd))*step(0.62, h);
  vec2 n = sd/max(r0, 1e-3)*sm;
  float mask = sm;
  // --- sliding drops, two sizes
  vec3 s1 = slide(q, t, 0.11, 1.0);
  vec3 s2 = slide(q + vec2(0.04, 0.0), t*0.8, 0.17, 7.0);
  n += s1.xy + s2.xy;  mask = max(mask, max(s1.z, s2.z));
  // --- refract the city through the drops (lenses flip and sharpen the scene)
  vec2 rq = q - n*0.30;
  mediump vec3 col = city(rq, t, clamp(mask, 0.0, 1.0));
  // drop shading: dark rim + small specular glint
  float ln = length(n);
  col = col*(1.0 + 0.25*mask) + vec3(0.03,0.035,0.05)*mask;
  col *= 1.0 - 0.18*smoothstep(0.75, 1.0, ln)*mask;
  float lit = dot(normalize(n + 1e-5), normalize(vec2(-0.6, 0.7)));
  col += vec3(0.9,0.95,1.0)*smoothstep(0.75, 0.98, lit)*smoothstep(0.45, 0.9, ln)*mask*(0.22 + 0.25*uBeat*uPlaying);
  col *= 1.0 - 0.25*smoothstep(0.3, -0.9, lit)*smoothstep(0.5, 1.0, ln)*mask;
  // fogged glass sheen
  col += vec3(0.05,0.06,0.09)*noise(q*3.0 + t*0.02)*(1.0 - mask);
  // dark bottom, vignette, calm centre
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.2, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.6*dot(vq, vq);
  col = 1.0 - exp(-col*1.5);
  gl_FragColor = vec4(col*uDim, 1.0);
}
