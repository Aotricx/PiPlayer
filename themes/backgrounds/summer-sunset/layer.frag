// Summer Sunset — gradient sky, lit clouds, sun on the horizon, glittering sea, palms.
float sq(float x){ return x*x; }
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s + 0.03125; }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
// one drooping frond: 3 segments, leaf width tapers, serrated edge = leaflets
float frond(vec2 q, vec2 o, float ang, float len){
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 p0 = o;
  vec2 p1 = p0 + dir*len*0.36 + vec2(0.0, 0.05*len);
  vec2 p2 = p1 + dir*len*0.34 + vec2(0.0, -0.10*len);
  vec2 p3 = p2 + dir*len*0.26*vec2(1.0, 0.4) + vec2(0.0, -0.22*len);
  float d = 1e3;
  for (int i = 0; i < 3; i++) {
    vec2 a = i == 0 ? p0 : (i == 1 ? p1 : p2);
    vec2 b = i == 0 ? p1 : (i == 1 ? p2 : p3);
    vec2 pa = q - a, ba = b - a;
    float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0);
    float u = (float(i) + h)/3.0;
    float w = 0.10*len*pow(sin(3.14159*clamp(u*0.92 + 0.04, 0.0, 1.0)), 0.8);
    w *= 0.35 + 0.65*abs(sin(u*46.0));
    d = min(d, length(pa - ba*h) - w);
  }
  return d;
}
// palm: curved trunk + drooping fronds. q relative to trunk base, s = scale, lean = +-1
float palm(vec2 q, float s, float lean){
  q /= s;
  q.x *= lean;
  float d = 1e3;
  vec2 a = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 1.0;
    vec2 b = vec2(0.012*fi*fi + 0.03*fi, 0.25*fi);
    float rings = 0.004*abs(sin(length(q - a)*80.0));
    d = min(d, sdSeg(q, a, b) - (0.036 - 0.005*fi) - rings);
    a = b;
  }
  vec2 crown = a;
  float sw = 0.04*sin(uTime*0.6) + 0.03*uBass*uPlaying;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float ang = -0.35 + fi*0.55 + sw*(1.0 + 0.3*fi);
    if (i == 7) ang = 1.35;
    float len = 0.42 - 0.06*abs(fi - 3.5)/3.5 + 0.04*sin(fi*7.0);
    d = min(d, frond(q, crown, ang, len));
  }
  d = min(d, length(q - crown) - 0.035);
  return d*s;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  float HZ = 0.30;                                   // horizon height (uv)
  float hy = (HZ - 0.5)*uRes.y/m;                    // horizon in q space
  vec2 sunP = vec2(0.0, hy + 0.035);
  float sunR = 0.085*(1.0 + 0.02*uBass*uPlaying);
  vec3 col;
  float aa = 1.5/m;

  // --- sky
  float sy = q.y - hy;
  vec3 c0 = vec3(1.00,0.78,0.38), c1 = vec3(1.00,0.45,0.22), c2 = vec3(0.78,0.24,0.42), c3 = vec3(0.30,0.14,0.42), c4 = vec3(0.06,0.06,0.20);
  vec3 sky = mix(c0, c1, smoothstep(0.0, 0.08, sy));
  sky = mix(sky, c2, smoothstep(0.06, 0.24, sy));
  sky = mix(sky, c3, smoothstep(0.20, 0.45, sy));
  sky = mix(sky, c4, smoothstep(0.40, 0.75, sy));
  float sd = length(q - sunP);
  sky += vec3(1.0,0.6,0.3)*exp(-sd/0.25)*(0.35 + 0.15*uEnergy*uPlaying);
  sky += vec3(1.0,0.85,0.6)*exp(-sd/0.08)*0.4;
  // stratus clouds lit from below
  vec2 cq = vec2(q.x*1.3 + t*0.006, sy*6.0);
  float cl = fbm(cq*2.0 + vec2(0.0, 3.0));
  float band = smoothstep(0.08, 0.16, sy)*smoothstep(0.42, 0.22, sy);
  float cloud = smoothstep(0.48, 0.75, cl)*band;
  vec3 cloudC = mix(vec3(1.0,0.55,0.35), vec3(0.55,0.2,0.4), smoothstep(0.1, 0.35, sy));
  cloudC += vec3(1.0,0.7,0.4)*exp(-sd/0.3)*0.5;
  sky = mix(sky, cloudC*(0.8 + 0.4*cl), cloud*0.85);
  // a few high wisps
  float wisp = smoothstep(0.55, 0.8, fbm(vec2(q.x*0.8 - t*0.004, sy*10.0 + 5.0)))*smoothstep(0.35, 0.5, sy)*smoothstep(0.9, 0.6, sy);
  sky += vec3(0.9,0.4,0.55)*wisp*0.25;
  // sun disc with soft limb
  float sun = smoothstep(sunR + aa, sunR - aa, sd);
  vec3 sunC = mix(vec3(1.0,0.98,0.85), vec3(1.0,0.75,0.35), smoothstep(0.0, sunR, sd));
  sky = mix(sky, sunC*1.4, sun);
  col = sky;

  // --- sea
  if (sy < 0.0) {
    float depth = -sy;
    vec3 sea = mix(vec3(0.55,0.25,0.30), vec3(0.08,0.05,0.14), smoothstep(0.0, 0.25, depth));
    // reflected sky glow
    sea += vec3(1.0,0.5,0.25)*exp(-depth/0.05)*0.35;
    // waves: perspective-stretched noise lines
    float persp = 1.0/(depth + 0.03);
    vec2 wq = vec2(q.x*persp*0.6, persp*1.2 + t*0.35);
    float w = noise(wq*vec2(2.0, 6.0)) * 0.6 + noise(wq*vec2(5.0, 14.0) + 3.0)*0.4;
    // glitter path under the sun
    float pathW = 0.05 + depth*0.9;
    float path = exp(-sq(q.x/pathW));
    float glit = smoothstep(0.62 - 0.12*uHigh*uPlaying, 0.9, w)*path;
    vec3 gc = vec3(1.0,0.75,0.4);
    sea += gc*glit*(0.9 + 1.2*uBass*uPlaying + 0.5*uBeat*uPlaying);
    sea += gc*path*0.18*exp(-depth/0.15);
    sea *= 0.85 + 0.15*w;
    // sun reflection disc (squashed) near the horizon
    vec2 rq = q - vec2(0.0, hy - 0.02);
    sea += vec3(1.0,0.8,0.5)*exp(-length(rq*vec2(1.0, 3.0))/0.05)*0.6;
    float hl = smoothstep(aa*2.0, 0.0, abs(sy));
    col = mix(sea, col, hl*0.3);
  }
  // horizon haze line
  col += vec3(1.0,0.7,0.45)*exp(-abs(sy)/0.006)*0.25;

  // --- palm silhouettes on both sides
  float ar = uRes.x/m*0.5;
  float pl = palm(q - vec2(-ar + 0.06, -0.52), 0.55, 1.0);
  float pr = palm(q - vec2(ar - 0.08, -0.54), 0.40, -1.0);
  float pd = min(pl, pr);
  float ps = smoothstep(aa, -aa, pd);
  col = mix(col, vec3(0.03,0.015,0.04), ps);
  col += vec3(1.0,0.5,0.3)*exp(-abs(pd)/0.004)*(1.0 - ps)*0.12;   // rim light

  // grade: dark bottom for the text row, vignette, gentle centre
  col *= mix(0.40, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.5*dot(vq, vq);
  col = 1.0 - exp(-col*1.3);
  col = pow(col, vec3(1.05, 1.0, 0.95));
  gl_FragColor = vec4(col*uDim, 1.0);
}
