// Underwater Caustics — turquoise shallows, caustic network on rippled sand.
#define TAU 6.28318530718
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float caustic(vec2 uv, float time){
  vec2 p = mod(uv*TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 5; n++) {
    float t = time*(1.0 - (3.5/float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    float sx = sin(i.x + t), cy = cos(i.y + t);
    sx = abs(sx) < 1e-3 ? 1e-3 : sx;  cy = abs(cy) < 1e-3 ? 1e-3 : cy;
    c += 1.0/length(vec2(p.x*inten/sx, p.y*inten/cy));
  }
  c /= 5.0;
  c = 1.17 - pow(max(c, 0.0), 1.4);
  return pow(abs(c), 8.0);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  // sand with ripples
  float rip = sin(q.x*38.0 + q.y*12.0 + noise(q*4.0)*6.0)*0.5 + 0.5;
  float grain = noise(q*220.0);
  vec3 sand = mix(vec3(0.78,0.70,0.52), vec3(0.92,0.86,0.68), rip*0.6 + grain*0.15);
  // seen through water: turquoise absorption, deeper at the top of the frame
  float depth = 0.30 + 0.30*smoothstep(-0.5, 0.5, q.y) + 0.12*noise(q*1.5 + 3.0);
  vec3 water = vec3(0.02,0.45,0.55);
  mediump vec3 col = mix(sand*vec3(0.45,0.75,0.75), water, depth*0.8)*0.8;
  // two caustic layers (slightly offset = chromatic shimmer)
  float time = t*0.45 + 23.0;
  vec2 cq = q*1.1 + vec2(t*0.004, 0.0);
  float c1 = caustic(cq, time);
  float c2 = caustic(cq*1.6 + 0.3, time*1.2 + 4.0);
  float cs = c1*0.75 + c2*0.35;
  float boost = 0.65 + 0.55*uBass*uPlaying + 0.25*uBeat*uPlaying;
  col += vec3(0.80,1.0,0.95)*cs*boost*(1.0 - depth*0.4)*1.2;
  // drifting shadow of the surface waves
  float sh = noise(q*2.5 + vec2(t*0.05, t*0.03));
  col *= 0.85 + 0.25*sh;
  // small pebbles / shells
  vec2 g = q*14.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash(id);
  float pb = smoothstep(0.10, 0.07, length((f - (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5)*0.5)*vec2(1.0, 1.4)))*step(0.86, h);
  col = mix(col, col*vec3(0.75,0.8,0.85), pb*0.6);
  // sun glints on the surface (with the highs)
  vec2 sg = q*40.0 + vec2(t*0.3, 0.0);
  float gl = step(0.985, hash(floor(sg) + floor(t*3.0)*0.37))*smoothstep(0.3, 0.0, length(fract(sg) - 0.5));
  col += vec3(1.0)*gl*(0.25 + 0.6*uHigh*uPlaying)*smoothstep(-0.2, 0.3, q.y);
  // light shafts from the upper left
  float ray = pow(noise(vec2((q.x + q.y*0.5)*5.0, t*0.08)), 3.0);
  col += vec3(0.5,0.9,0.9)*ray*0.10;
  // calm centre, dark bottom, vignette
  vec2 oc = (gl_FragCoord.xy - vec2(0.5, 0.575)*uRes)/m;
  col *= 1.0 - 0.18*exp(-dot(oc, oc)/0.08);
  col = mix(col, col*vec3(0.2,0.35,0.45), smoothstep(0.24, 0.0, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.7*dot(vq, vq);
  col = mix(vec3(dot(col, vec3(0.333))), col, 1.3);
  col = 1.0 - exp(-max(col, 0.0)*1.6);
  gl_FragColor = vec4(col*uDim, 1.0);
}
