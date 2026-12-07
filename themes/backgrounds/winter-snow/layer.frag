// Winter Snow — blue-hour snowy hills, pines, moon and three layers of falling snow.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash1(i), hash1(i+1.0), f); }
float ridge(float x, float s){ return n1(x*s)*0.6 + n1(x*s*2.3 + 7.0)*0.3 + n1(x*s*5.1 + 3.0)*0.1; }
// pine silhouette: stacked triangles. q relative to tree base, h height
float pine(vec2 q, float h){
  float w = 0.32*h;
  float y = q.y/h;
  if (y < 0.0 || y > 1.0) return 1.0;
  float tier = fract(y*4.0);
  float wid = w*(1.0 - y)*(0.55 + 0.45*(1.0 - tier));
  float trunk = (y < 0.08 && abs(q.x) < 0.012*h*3.0) ? -1.0 : 1.0;
  return min(abs(q.x) - wid, trunk);
}
float snowLayer(vec2 uv, float sc, float spd, float sz, float t, float seed){
  vec2 g = uv*sc;
  g.y += t*spd;
  g.x += sin(g.y*0.35 + seed)*0.6 + t*spd*0.25;
  vec2 id = floor(g), f = fract(g);
  float h = hash(id + seed);
  if (h > 0.55) return 0.0;
  vec2 c = vec2(0.25 + 0.5*hash(id + seed + 3.1), 0.25 + 0.5*hash(id + seed + 5.7));
  c.x += 0.12*sin(t*1.3 + h*30.0);
  float d = length(f - c);
  return smoothstep(sz, sz*0.25, d) * (0.5 + 0.5*hash(id + 9.0));
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;        // aspect-correct, centred
  float t = uTime;
  // --- sky
  vec3 top = vec3(0.015,0.03,0.085), mid = vec3(0.07,0.12,0.27), hor = vec3(0.42,0.38,0.58);
  float sy = uv.y;
  mediump vec3 col = mix(hor, mid, smoothstep(0.28, 0.62, sy));
  col = mix(col, top, smoothstep(0.55, 1.0, sy));
  // stars
  vec2 sg = gl_FragCoord.xy/m*90.0;
  float st = hash(floor(sg));
  float sd = length(fract(sg) - 0.5);
  col += vec3(0.8,0.85,1.0)*step(0.985, st)*smoothstep(0.12, 0.0, sd)*smoothstep(0.5, 0.85, sy)*(0.6 + 0.4*sin(t*2.0 + st*60.0));
  // moon
  vec2 mp = vec2(0.30*uRes.x/m, 0.34);
  float md = length(q - mp);
  col += vec3(0.75,0.82,1.0)*exp(-md/0.12)*0.25 + vec3(0.6,0.7,1.0)*exp(-md/0.35)*0.10;
  float moon = smoothstep(0.042, 0.038, md);
  float crater = 0.06*sin(q.x*120.0)*sin(q.y*110.0);
  col = mix(col, vec3(0.92,0.95,1.0)*(0.95 + crater), moon);

  // --- hills (far to near) with pines; snow lit cool by the moon
  float x = q.x;
  vec3 hz = mix(hor, mid, 0.3);
  // far ridge
  float h1 = -0.08 + 0.10*ridge(x + 3.0, 2.2);
  float h2 = -0.18 + 0.09*ridge(x + 11.0, 3.0);
  float h3 = -0.30 + 0.07*ridge(x + 23.0, 3.6);
  float aa = 1.5/m;
  // far hill
  float f1 = smoothstep(aa, -aa, q.y - h1);
  vec3 c1 = mix(vec3(0.38,0.42,0.62), hz, 0.45);
  col = mix(col, c1, f1);
  // mid hill + pines
  float f2 = smoothstep(aa, -aa, q.y - h2);
  vec3 c2 = vec3(0.24,0.29,0.48) + vec3(0.2,0.22,0.3)*smoothstep(-0.05, 0.0, q.y - h2);
  col = mix(col, c2, f2);
  // pine rows sitting on the mid and near ridges
  float tree = 1.0;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float cw = 0.045 - 0.012*fk;
    float cx = floor(x/cw);
    for (int j = -1; j <= 1; j++) {
      float id = cx + float(j);
      float hh = hash1(id*1.7 + fk*31.0);
      float side = smoothstep(0.12, 0.42, abs((id + 0.5)*cw));     // keep the centre open
      if (hh < 0.35 + 0.5*side) {
        float bx = (id + 0.3 + 0.4*hash1(id + 5.0 + fk))*cw;
        float by = (k == 0 ? -0.18 + 0.09*ridge(bx + 11.0, 3.0) : -0.30 + 0.07*ridge(bx + 23.0, 3.6)) - 0.01;
        float th = (0.05 + 0.07*hash1(id*3.3 + fk))*(0.6 + 0.6*side)*(k == 0 ? 0.8 : 1.15);
        float pd = pine(q - vec2(bx, by), th);
        if (k == 0) { float pm = smoothstep(aa, -aa, pd); col = mix(col, vec3(0.10,0.13,0.25), pm*f2*0.0 + pm); }
        else tree = min(tree, pd);
      }
    }
  }
  // near hill (deep blue snow), then near pines over it
  float f3 = smoothstep(aa, -aa, q.y - h3);
  vec3 c3 = mix(vec3(0.05,0.07,0.15), vec3(0.20,0.25,0.42), smoothstep(-0.12, 0.0, q.y - h3));
  col = mix(col, c3, f3);
  float tm = smoothstep(aa, -aa, tree);
  col = mix(col, vec3(0.02,0.03,0.07), tm);
  // snow-capped tips catch moonlight
  col += vec3(0.25,0.3,0.45)*tm*smoothstep(-0.006, 0.0, tree)*0.0;

  // mist band between ridges
  col += vec3(0.45,0.5,0.7)*exp(-abs(q.y + 0.17)/0.04)*0.06*(0.7 + 0.3*sin(q.x*3.0 + t*0.05));

  // --- falling snow (three depths)
  float wind = t*0.06;
  float s1 = snowLayer(q + vec2(wind, 0.0), 26.0, 0.9, 0.10, t, 1.0);
  float s2 = snowLayer(q + vec2(wind*1.5, 0.0), 14.0, 0.75, 0.12, t, 7.0);
  float s3 = snowLayer(q + vec2(wind*2.2, 0.0), 6.5, 0.55, 0.16, t, 13.0);
  float sparkle = 1.0 + 1.2*uHigh*uPlaying;
  if (uPlate < 0.5) col += vec3(0.85,0.9,1.0)*(s1*0.35 + s2*0.55*sparkle + s3*0.45);

  // calm the centre a touch, dark bottom for the text row, vignette
  vec2 oc = (gl_FragCoord.xy - vec2(0.5, 0.575)*uRes)/m;
  col *= 1.0 - 0.15*exp(-dot(oc, oc)/0.08);
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.45*dot(vq, vq);
  col += vec3(0.4,0.5,0.8)*0.03*(0.30*uBass + 1.15*uBeat)*uPlaying*smoothstep(0.2, 0.5, uv.y);
  col = 1.0 - exp(-col*1.25);
  gl_FragColor = vec4(col*uDim, 1.0);
}
