// City Night — layered skyline with lit windows, beacons and spectrum crown lights.
float sq(float x){ return x*x; }
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float noise(vec2 p){ return ppNoise(p); }
// one skyline layer. returns (mask, window light, crown light) ; col out = window colour
vec4 skyline(vec2 q, float bw, float base, float hmax, float seed, float t, out vec3 wc){
  float id = floor(q.x/bw);
  float h1 = hash1(id*1.37 + seed);
  float center = 1.0 - 0.55*exp(-sq((id + 0.5)*bw/0.45));   // lower in the middle
  float H = base + hmax*(0.25 + 0.75*h1*h1)*center;
  float lx = fract(q.x/bw);
  float inset = 0.06 + 0.10*hash1(id + seed + 2.0);
  float bx = smoothstep(inset - 0.01, inset + 0.01, lx)*smoothstep(1.0 - inset + 0.01, 1.0 - inset - 0.01, lx);
  // stepped crown on some buildings
  float stepped = step(0.6, hash1(id + seed + 4.0));
  float crownH = H + stepped*0.03*smoothstep(0.35, 0.3, abs(lx - 0.5));
  float mask = bx*step(q.y, crownH);
  // windows
  vec2 wg = vec2((lx - inset)/(1.0 - 2.0*inset)*6.0, (q.y - base)/0.018);
  vec2 wid = floor(wg);
  vec2 wf = fract(wg);
  float win = step(0.25, wf.x)*step(wf.x, 0.75)*step(0.3, wf.y)*step(wf.y, 0.8);
  float slot = floor(t/7.0 + hash(wid + id));
  float on = step(0.58, hash(wid + vec2(id*3.1, seed) + slot*0.013));
  float k = hash(wid + id + 7.7);
  wc = k < 0.7 ? vec3(1.0,0.72,0.38) : (k < 0.9 ? vec3(0.75,0.85,1.0) : vec3(1.0,0.5,0.6));
  float wl = win*on*step(q.y, H - 0.01)*mask;
  // spectrum crown strip at the top of each building
  float strip = smoothstep(0.004, 0.0, abs(q.y - (H - 0.005)))*bx;
  return vec4(mask, wl, strip, H);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  // --- blue-hour sky with city glow
  mediump vec3 col = mix(vec3(0.55,0.30,0.32), vec3(0.12,0.12,0.30), smoothstep(-0.25, 0.10, q.y));
  col = mix(col, vec3(0.02,0.03,0.09), smoothstep(0.05, 0.55, q.y));
  vec2 sg = q*85.0; float sh = hash(floor(sg));
  col += vec3(0.85,0.9,1.0)*step(0.990, sh)*smoothstep(0.15, 0.0, length(fract(sg) - 0.5))*smoothstep(0.05, 0.35, q.y)*0.8;
  // thin moon
  vec2 mp = vec2(-0.32*uRes.x/m, 0.33);
  float md = length(q - mp);
  float moon = smoothstep(0.035, 0.032, md)*smoothstep(0.030, 0.034, length(q - mp - vec2(0.012, 0.006)));
  col += vec3(1.0,0.95,0.85)*moon + vec3(0.6,0.65,0.9)*exp(-md/0.1)*0.08;
  // drifting low cloud lit from below
  float cl = noise(vec2(q.x*2.0 + t*0.01, q.y*6.0));
  col += vec3(0.45,0.25,0.30)*smoothstep(0.5, 0.9, cl)*smoothstep(0.25, -0.05, q.y)*0.25;
  // --- far skyline (hazy)
  vec3 wc;
  vec4 s1 = skyline(q, 0.045, -0.30, 0.30, 11.0, t, wc);
  col = mix(col, vec3(0.10,0.10,0.20), s1.x*0.85);
  col += wc*s1.y*0.25;
  // --- mid skyline
  vec4 s2 = skyline(q + vec2(0.3, 0.0), 0.07, -0.34, 0.33, 23.0, t, wc);
  col = mix(col, vec3(0.04,0.045,0.09), s2.x);
  col += wc*s2.y*0.75;
  float id2 = floor((q.x + 0.3)/0.07);
  float lv = texture2D(uSpectrum, vec2(fract(id2*0.137)*0.85 + 0.05, 0.5)).r;
  vec3 crownC = 0.5 + 0.5*cos(6.2831*(fract(id2*0.29) + vec3(0.0, 0.33, 0.67)));
  col += crownC*s2.z*(0.15 + 1.2*lv*uPlaying);
  // rooftop beacons (blink ~0.5 Hz)
  float bid = floor((q.x + 0.3)/0.07);
  vec2 bp = vec2((bid + 0.5)*0.07 - 0.3, s2.w + 0.012);
  float bl = step(0.55, hash1(bid*3.3 + 1.0))*step(0.5, fract(t*0.5 + hash1(bid)));
  col += vec3(1.0,0.15,0.1)*exp(-length(q - bp)/0.004)*bl*1.2;
  col += vec3(0.2,0.2,0.25)*smoothstep(0.0025, 0.0, abs(q.x - bp.x))*step(s2.w, q.y)*step(q.y, bp.y)*step(0.55, hash1(bid*3.3 + 1.0));
  // --- near skyline (silhouettes, few windows)
  vec4 s3 = skyline(q + vec2(0.7, 0.0), 0.11, -0.42, 0.22, 37.0, t, wc);
  col = mix(col, vec3(0.012,0.012,0.025), s3.x);
  col += wc*s3.y*0.55;
  // street haze glow
  col += vec3(1.0,0.55,0.3)*exp(-abs(q.y + 0.40)/0.06)*0.10*(1.0 + 0.5*(0.30*uBass + 1.15*uBeat)*uPlaying);
  // grade
  col *= mix(0.30, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.5*dot(vq, vq);
  col = 1.0 - exp(-col*1.5);
  gl_FragColor = vec4(col*uDim, 1.0);
}
