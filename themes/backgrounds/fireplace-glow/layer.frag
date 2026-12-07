// Fireplace Glow — soft flames, flickering brick wall and rising embers.
float sq(float x){ return x*x; }
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s + 0.03125; }
vec3 fireRamp(float x){
  x = clamp(x, 0.0, 1.5);
  vec3 c = mix(vec3(0.0), vec3(0.55,0.06,0.01), smoothstep(0.0, 0.25, x));
  c = mix(c, vec3(1.0,0.38,0.05), smoothstep(0.2, 0.55, x));
  c = mix(c, vec3(1.0,0.75,0.25), smoothstep(0.5, 0.9, x));
  return mix(c, vec3(1.0,0.95,0.8), smoothstep(0.9, 1.4, x));
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  float W = 0.5*uRes.x/m;
  // flicker: a few incommensurate wobbles (never faster than ~4 Hz)
  float flick = 0.80 + 0.10*sin(t*3.1) + 0.06*sin(t*5.3 + 1.0) + 0.05*noise(vec2(t*2.2, 0.0));
  float heat = flick + 0.30*uBass*uPlaying + 0.12*uBeat*uPlaying;
  float baseY = -0.38;                               // top of the hearth
  float y = q.y - baseY;

  // --- brick wall, lit from below
  vec2 b = vec2(q.x*7.0, q.y*14.0);
  float row = floor(b.y);
  b.x += mod(row, 2.0)*0.5;
  vec2 bf = fract(b);
  float mortar = smoothstep(0.0, 0.06, bf.x)*smoothstep(1.0, 0.94, bf.x)*smoothstep(0.0, 0.1, bf.y)*smoothstep(1.0, 0.9, bf.y);
  float bn = hash(floor(b) + 3.0);
  vec3 brick = mix(vec3(0.30,0.11,0.06), vec3(0.42,0.18,0.10), bn)*(0.75 + 0.25*noise(q*60.0));
  brick = mix(vec3(0.10,0.06,0.05), brick, mortar);
  float light = exp(-max(y, 0.0)*3.2)*heat;
  mediump vec3 col = brick*light*0.65 + vec3(0.02,0.01,0.01);
  col += vec3(0.9,0.35,0.08)*exp(-length(vec2(q.x*0.6, y))*2.5)*0.35*heat;
  // --- firebox opening (dark arch) behind the flames
  float arch = max(abs(q.x) - 0.55, y - 0.30 - 0.10*sqrt(max(1.0 - sq(q.x/0.55), 0.0)));
  float open = smoothstep(0.01, -0.01, arch);
  col = mix(col, vec3(0.03,0.01,0.005) + vec3(0.25,0.06,0.01)*exp(-max(y,0.0)*5.0)*heat, open);
  // --- flames (soft, slightly out of focus)
  if (y > -0.06 && y < 0.55) {
    vec2 fq = vec2(q.x*3.0, y*2.2 - t*1.5);
    float n = fbm(fq*1.5);
    float n2 = noise(vec2(q.x*10.0, y*5.0 - t*2.4));
    float prof = exp(-sq(q.x/0.40))*0.85 + 0.15*smoothstep(0.5, 0.2, abs(q.x));
    float tongues = 0.6 + 0.4*sin(q.x*23.0 + 2.0*n + t*0.9)*sin(q.x*9.0 - t*0.6);
    float hgt = (0.20 + 0.10*heat)*prof*(0.40 + 1.1*n)*tongues + 0.02;       // local flame height
    float yy = y + (n2 - 0.5)*0.05;
    float fl = smoothstep(hgt, hgt*0.15, yy)*smoothstep(-0.05, 0.01, y);
    float inten = fl*(0.55 + 0.6*n)*(0.85 + 0.3*heat);
    vec3 fc = fireRamp(inten*1.15);
    fc += vec3(0.6,0.15,0.02)*exp(-max(yy - hgt, 0.0)/0.06)*prof*0.25*heat;   // soft glow above tongues
    col += fc*open;
  }
  // --- logs + glowing coals
  float logs = smoothstep(0.012, -0.012, abs(y + 0.02 - 0.02*sin(q.x*7.0)) - 0.035)*step(abs(q.x), 0.48);
  vec3 lc = vec3(0.07,0.03,0.02) + vec3(1.0,0.3,0.05)*pow(noise(q*vec2(26.0, 70.0) + vec2(0.0, t*0.3)), 3.0)*0.9*heat;
  col = mix(col, lc, logs);
  // --- hearth / mantel base (dark, quiet for the text row)
  float hearth = smoothstep(0.004, -0.004, y + 0.06);
  vec3 hc = mix(vec3(0.05,0.03,0.025), vec3(0.18,0.08,0.04)*heat, smoothstep(-0.25, -0.06, y));
  col = mix(col, hc, hearth);
  // --- embers drifting up (more and brighter on beats)
  for (int L = 0; L < 2; L++) {
    float fl = float(L);
    float sc = 9.0 + fl*7.0;
    vec2 g = q*sc;
    g.y -= t*(0.6 + 0.3*fl);
    g.x += sin(g.y*0.9 + t*0.7 + fl*2.0)*0.4;
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id + fl*5.0);
    vec2 c = (vec2(hash(id + 1.1), hash(id + 2.3)) - 0.5)*0.6;
    float d = length(f - c);
    float life = smoothstep(0.75, -0.05, y)*smoothstep(-0.06, 0.05, y)*0.9 + smoothstep(0.9, 0.0, y)*0.25;
    float on = step(0.80 - 0.12*uBeat*uPlaying - 0.08*uBass*uPlaying, h);
    float tw = 0.6 + 0.4*sin(t*3.0 + h*40.0);
    float e = (exp(-d/0.03)*0.9 + exp(-d/0.12)*0.12)*on*life*tw;
    col += vec3(1.0,0.5,0.12)*e*(0.8 + 0.4*fl);
  }
  // warm grade, vignette, dark bottom
  col *= mix(0.30, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.7*dot(vq, vq);
  col = 1.0 - exp(-col*1.6);
  gl_FragColor = vec4(col*uDim, 1.0);
}
