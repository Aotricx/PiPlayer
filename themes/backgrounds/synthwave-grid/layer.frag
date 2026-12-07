// Synthwave Grid — striped retro sun, neon mountains, scrolling perspective grid.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float n1(float x){ return ppNoise(vec2(x, 5.7)); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  float px = 1.0/m;
  float hy = -0.12;                                  // horizon
  float y = q.y - hy;
  vec3 col;
  if (y > 0.0) {
    // --- sky
    col = mix(vec3(0.95,0.25,0.45), vec3(0.45,0.08,0.45), smoothstep(0.0, 0.18, y));
    col = mix(col, vec3(0.10,0.03,0.22), smoothstep(0.12, 0.45, y));
    col = mix(col, vec3(0.02,0.01,0.07), smoothstep(0.40, 0.75, y));
    // stars
    vec2 sg = q*80.0; float sh = hash(floor(sg));
    col += vec3(0.9,0.8,1.0)*step(0.988, sh)*smoothstep(0.15, 0.0, length(fract(sg) - 0.5))*smoothstep(0.15, 0.4, y)*(0.6 + 0.4*sin(t*1.5 + sh*50.0));
    // --- sun with stripes
    vec2 sc = vec2(0.0, 0.17);
    float R = 0.26;
    float sd = length(q - vec2(sc.x, hy + sc.y));
    float sy = (q.y - hy - sc.y)/R;                   // -1 bottom .. 1 top
    vec3 sunC = mix(vec3(1.0,0.15,0.55), vec3(1.0,0.85,0.25), smoothstep(-0.9, 0.7, sy));
    float stripes = 1.0;
    if (sy < 0.25) {
      float k = fract((sy + t*0.05)*7.0);
      float w = mix(0.02, 0.45, smoothstep(0.25, -1.0, sy));
      stripes = smoothstep(w - 0.03, w + 0.03, k);
    }
    float disc = smoothstep(R + px*1.5, R - px*1.5, sd)*stripes;
    col += vec3(1.0,0.3,0.5)*exp(-max(sd - R, 0.0)/0.10)*(0.35 + 0.25*uBass*uPlaying);
    col = mix(col, sunC*(1.1 + 0.15*uBeat*uPlaying), disc);
    // --- mountains: dark silhouettes with neon ridge lines
    float ax = abs(q.x);
    float mh = (n1(q.x*6.0 + 3.0)*0.6 + n1(q.x*14.0)*0.3 + n1(q.x*31.0)*0.1);
    mh = mh*0.20*smoothstep(0.10, 0.55, ax) + 0.005;
    float md = y - mh;
    float mtn = smoothstep(px, -px, md);
    vec3 mc = vec3(0.06,0.02,0.12);
    // wireframe: contour lines inside the mountains
    float cl = abs(fract(y*55.0) - 0.5);
    mc += vec3(0.9,0.2,0.9)*smoothstep(0.08, 0.0, cl)*0.25*(mh/0.2);
    col = mix(col, mc, mtn);
    col += vec3(1.0,0.35,0.9)*exp(-abs(md)/0.0025)*0.9*smoothstep(0.02, 0.0, abs(md))*step(0.01, mh);
  } else {
    // --- floor grid in perspective
    float z = 0.30/(-y + 0.0015);                     // distance
    float speed = 1.6;
    float gx = q.x*z;
    float gz = z + t*speed;
    float fw = z*z/0.30*px;                           // footprint of one pixel in grid units (z)
    float fwx = z*px*1.2 + fw*abs(q.x)*0.5;
    float lx = abs(fract(gx*1.0) - 0.5);
    float lz = abs(fract(gz*0.5) - 0.5);
    float wx = 0.02 + fwx*1.2, wz = 0.02 + fw*0.6;
    float lineX = smoothstep(wx, 0.0, lx)*min(1.0, 0.06/wx);
    float lineZ = smoothstep(wz, 0.0, lz)*min(1.0, 0.06/wz);
    float grid = max(lineX, lineZ);
    float fade = exp(-z*0.05);
    vec3 gc = mix(vec3(1.0,0.2,0.8), vec3(0.3,0.6,1.0), smoothstep(0.0, 0.25, -y));
    // beat pulse travels from the horizon toward the viewer
    float pulse = uBeat*uPlaying*exp(-abs(fract(gz*0.125 - t*0.0) - 0.5)*0.0);
    col = vec3(0.03,0.0,0.06)*(1.0 + 3.0*exp(y*0.0)*smoothstep(-0.06, 0.0, y));
    col += gc*grid*fade*(0.9 + 0.6*uBass*uPlaying + 0.4*pulse);
    col += gc*exp(-lz*lz/(wz*wz*8.0))*0.0;
    // floor glow near the horizon and reflection of the sun
    col += vec3(1.0,0.25,0.6)*exp(y/0.03)*0.5;
    col += vec3(1.0,0.4,0.5)*exp(-abs(q.x)/0.2)*exp(y/0.08)*0.25;
  }
  // horizon line
  col += vec3(1.0,0.5,0.9)*exp(-abs(y)/0.003)*0.8;
  // spectrum equalizer glow along the horizon (subtle)
  float lv = texture2D(uSpectrum, vec2(clamp(abs(q.x)/(0.5*uRes.x/m), 0.0, 1.0)*0.9 + 0.03, 0.5)).r;
  col += vec3(1.0,0.3,0.8)*exp(-max(y, 0.0)/(0.01 + 0.05*lv))*step(0.0, y)*lv*uPlaying*0.35;
  // grade: scanlines (very soft), vignette, dark bottom
  col *= 0.96 + 0.04*sin(gl_FragCoord.y*3.14159);
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.55*dot(vq, vq);
  col = 1.0 - exp(-col*1.4);
  gl_FragColor = vec4(col*uDim, 1.0);
}
