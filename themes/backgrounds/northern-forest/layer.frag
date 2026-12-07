// Northern Forest — receding spruce ridges, drifting mist, stars and a faint aurora.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash1(i), hash1(i+1.0), f); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s + 0.03125; }
// a ridge of spruces: returns signed distance-ish (negative inside the treeline)
float treeline(vec2 q, float base, float amp, float tw, float th, float seed){
  float ground = base + amp*(n1(q.x*1.6 + seed)*0.7 + n1(q.x*4.0 + seed*2.0)*0.3);
  float cx = floor(q.x/tw);
  float d = q.y - ground;
  for (int j = -1; j <= 1; j++) {
    float id = cx + float(j);
    float h = hash1(id*1.37 + seed);
    float x0 = (id + 0.5 + (h - 0.5)*0.6)*tw;
    float g0 = base + amp*(n1(x0*1.6 + seed)*0.7 + n1(x0*4.0 + seed*2.0)*0.3);
    float hv = hash1(id*2.1 + seed);
    float H = th*(0.35 + 0.9*hv*hv)*step(0.18, h);
    float y = (q.y - g0)/max(H, 1e-3);                      // 0 base .. 1 tip
    // spruce: narrow cone with ragged tiers
    float w = H*0.20*(1.0 - y)*(0.75 + 0.25*abs(sin(y*22.0 + h*6.0)));
    float td = H > 0.0 ? max(abs(q.x - x0) - w, max(-y, y - 1.0)*H) : 1.0;
    d = min(d, td);
  }
  return d;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  float aa = 1.5/m;
  // --- night sky: teal horizon to deep navy
  mediump vec3 col = mix(vec3(0.10,0.22,0.27), vec3(0.03,0.07,0.14), smoothstep(-0.2, 0.2, q.y));
  col = mix(col, vec3(0.01,0.015,0.05), smoothstep(0.15, 0.55, q.y));
  vec2 sg = q*95.0; float sh = hash(floor(sg));
  col += vec3(0.85,0.9,1.0)*step(0.987, sh)*smoothstep(0.14, 0.0, length(fract(sg) - 0.5))*smoothstep(-0.05, 0.3, q.y)*(0.6 + 0.4*sin(t*1.7 + sh*70.0));
  // --- aurora curtain (gentle, sways with mids)
  float ax = q.x*1.2 + 0.25*sin(q.x*1.7 + t*0.07);
  float curve = 0.30 + 0.06*sin(ax*2.0 + t*0.05) + 0.03*sin(ax*5.0 - t*0.08);
  float band = q.y - curve;
  float rays = fbm(vec2(ax*7.0, t*0.05));
  float aur = exp(-max(band, 0.0)*9.0)*smoothstep(-0.10, 0.0, band)*(0.4 + 0.8*rays);
  aur *= 0.45 + 0.35*sin(ax*1.3 + t*0.1) + 0.4*uMid*uPlaying;
  col += mix(vec3(0.15,0.95,0.55), vec3(0.55,0.35,0.95), smoothstep(0.0, 0.18, band))*max(aur, 0.0)*0.45;
  // --- ridges (far to near) with mist between them
  vec3 mistC = vec3(0.32,0.45,0.50);
  float d1 = treeline(q, -0.06, 0.06, 0.030, 0.06, 3.0);
  col = mix(col, mix(vec3(0.10,0.18,0.22), mistC, 0.45), smoothstep(aa, -aa, d1));
  float mist1 = fbm(vec2(q.x*2.0 + t*0.012, q.y*6.0)) ;
  col += mistC*exp(-abs(q.y + 0.09)/0.05)*mist1*0.55;
  float d2 = treeline(q, -0.16, 0.07, 0.040, 0.09, 11.0);
  col = mix(col, vec3(0.05,0.10,0.13), smoothstep(aa, -aa, d2));
  float mist2 = fbm(vec2(q.x*1.5 - t*0.018, q.y*5.0 + 4.0));
  col += mistC*exp(-abs(q.y + 0.19)/0.06)*mist2*0.50*(0.9 + 0.3*(0.30*uBass + 1.15*uBeat)*uPlaying);
  float d3 = treeline(q, -0.28, 0.07, 0.055, 0.14, 23.0);
  col = mix(col, vec3(0.02,0.045,0.06), smoothstep(aa, -aa, d3));
  col += mistC*exp(-abs(q.y + 0.31)/0.05)*0.10;
  float d4 = treeline(q, -0.42, 0.05, 0.08, 0.22, 37.0);
  // keep the nearest trees to the sides so the centre stays open
  float side = smoothstep(0.25, 0.55, abs(q.x));
  float d4s = mix(q.y - (-0.42 + 0.05*n1(q.x*1.6 + 37.0)), d4, side);
  col = mix(col, vec3(0.005,0.012,0.018), smoothstep(aa, -aa, d4s));
  // grade
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.5*dot(vq, vq);
  col = 1.0 - exp(-col*1.6);
  gl_FragColor = vec4(col*uDim, 1.0);
}
