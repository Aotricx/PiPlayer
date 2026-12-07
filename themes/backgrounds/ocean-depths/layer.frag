// Ocean Depths — god rays from the surface, drifting marine snow, bioluminescent sparks.
float sq(float x){ return x*x; }
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s + 0.03125; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  float topY = 0.5*uRes.y/m;
  float depth = topY - q.y;                          // 0 at the surface
  // --- water column
  vec3 shallow = vec3(0.06,0.42,0.58), mid = vec3(0.02,0.16,0.32), deep = vec3(0.004,0.03,0.08);
  mediump vec3 col = mix(shallow, mid, smoothstep(0.0, 0.45, depth));
  col = mix(col, deep, smoothstep(0.40, 1.0, depth));
  // surface shimmer
  float sw = fbm(vec2(q.x*3.0 + t*0.05, t*0.12));
  float surf = smoothstep(0.10, 0.0, depth)*(0.4 + 0.6*sw);
  col += vec3(0.5,0.85,1.0)*surf*0.45;
  col += vec3(0.7,0.95,1.0)*smoothstep(0.06, 0.0, depth)*sq(noise(vec2(q.x*9.0 + 0.3*sin(t*0.3), t*0.5)))*0.35;
  // --- god rays (slanted, slowly swaying, fade with depth)
  float sx = q.x + depth*0.35;
  float rays = 0.0;
  rays += pow(noise(vec2(sx*6.0, t*0.10)), 3.0)*1.0;
  rays += pow(noise(vec2(sx*13.0 + 5.0, t*0.16)), 4.0)*0.8;
  rays += sq(noise(vec2(sx*2.5 + 9.0, t*0.07)))*0.4;
  float rf = exp(-depth*1.9)*smoothstep(0.0, 0.08, depth);
  col += vec3(0.45,0.80,0.95)*rays*rf*(0.55 + 0.25*uEnergy*uPlaying);
  // suspended haze
  float haze = fbm(q*2.2 + vec2(t*0.01, -t*0.006));
  col += vec3(0.10,0.30,0.40)*haze*0.18*exp(-depth*1.2);
  // --- marine snow (two depths), drifting slowly down
  for (int L = 0; L < 2; L++) {
    float fl = float(L);
    float sc = 22.0 + fl*20.0;
    vec2 g = q*sc + vec2(sin(t*0.1 + fl)*0.8, t*(0.25 + 0.15*fl));
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id + fl*9.0);
    vec2 c = (vec2(hash(id + 1.3), hash(id + 2.7)) - 0.5)*0.7;
    float d = length(f - c);
    float sn = smoothstep(0.12 + 0.08*(1.0 - fl), 0.0, d)*step(0.6, h);
    col += vec3(0.55,0.75,0.85)*sn*(0.18 + 0.12*fl)*(0.4 + 0.6*exp(-depth*0.8));
  }
  // --- bioluminescent sparks in the depths (pulse with the spectrum)
  vec2 bg = q*7.0 + vec2(t*0.03, sin(t*0.07)*0.3);
  vec2 bid = floor(bg); vec2 bf = fract(bg) - 0.5;
  float bh = hash(bid + 3.0);
  vec2 bc = (vec2(hash(bid + 5.1), hash(bid + 6.3)) - 0.5)*0.6;
  bc += 0.06*vec2(sin(t*0.5 + bh*20.0), cos(t*0.4 + bh*13.0));
  float bd = length(bf - bc);
  float lv = texture2D(uSpectrum, vec2(0.05 + bh*0.85, 0.5)).r;
  float pulse = mix(0.4 + 0.4*sin(t*(0.6 + bh) + bh*30.0), 0.2 + 1.6*lv, uPlaying);
  float spark = (exp(-bd/0.025)*0.9 + exp(-bd/0.12)*0.15)*step(0.72, bh)*smoothstep(0.25, 0.6, depth)*pulse;
  vec3 sc = mix(vec3(0.2,0.9,1.0), vec3(0.4,0.5,1.0), hash(bid + 8.0));
  col += sc*spark*0.6;
  // gentle bass swell of the whole light field
  col *= 0.95 + 0.10*(0.30*uBass + 1.15*uBeat)*uPlaying;
  // calm centre, dark bottom, vignette
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.6*dot(vq, vq);
  col = 1.0 - exp(-col*1.5);
  gl_FragColor = vec4(col*uDim, 1.0);
}
