// harvest-field — golden-hour wheat fields, low sun, hay bales, pollen motes, wind ripples to the music.
#define PI 3.14159265

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float hash1(float x){ return fract(sin(x*127.1)*43758.5453); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a*noise(p); p = p*2.02 + vec2(3.1, 7.7); a *= 0.5; } return v + 0.03125; }

// one layer of foreground wheat stalks; returns coverage in .x, ear mask in .y, rim light in .z
vec3 wheat(vec2 q, float w, float seed, float yb, float hMin, float hMax, float wind, float side, float px){
  float id = floor(q.x/w);
  float cov = 0.0, ear = 0.0, rim = 0.0;
  for (int k = -1; k <= 1; k++){
    float ci = id + float(k);
    float r = hash1(ci*1.37 + seed);
    float bx = (ci + 0.2 + 0.6*hash1(ci*3.1 + seed))*w;
    float dens = smoothstep(0.30, 0.62, abs(bx)/side);           // keep the centre clear
    float top = yb + mix(hMin, hMax, r)*dens;
    if (dens < 0.02) continue;
    float s = clamp((q.y - yb)/(top - yb), 0.0, 1.2);
    float bend = wind*(0.6 + 0.8*hash1(ci + seed*2.0));
    float sx = bx + bend*s*s*0.05;
    // stalk
    float ds = abs(q.x - sx) - 0.0016*(1.3 - s);
    ds = max(ds, q.y - top);
    cov = max(cov, smoothstep(px, -px, ds));
    // ear: tilted ellipse of grains above the stalk top
    float ang = bend*0.9 + 0.15*(r - 0.5);
    vec2 e = q - vec2(bx + bend*0.05, top);
    float ca = cos(ang), sa = sin(ang);
    e = vec2(ca*e.x - sa*e.y, sa*e.x + ca*e.y);
    float len = 0.030 + 0.012*r;
    float along = clamp(e.y/len, 0.0, 1.0);
    float width = 0.0065*sqrt(max(sin(along*PI), 0.0))*(0.8 + 0.35*abs(sin(e.y*230.0)));
    float de = max(abs(e.x) - width, max(-e.y, e.y - len));
    float awn = max(abs(e.x - (e.y - len)*0.15*sign(e.x + 1e-4)) - 0.0005, max(len - e.y, e.y - len*1.6));
    float em = smoothstep(px, -px, de);
    cov = max(cov, max(em, 0.5*smoothstep(px, -px, awn)));
    ear = max(ear, em);
    rim = max(rim, em*smoothstep(-0.004, 0.0, -abs(e.x) + width - 0.0035) + 0.0);
  }
  return vec3(cov, ear, rim);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float hw = 0.5*uRes.x/m;
  float px = 1.2/m;
  float t = uTime;
  float pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, en = uEnergy*pl, hi = uHigh*pl;

  vec2 sun = vec2(-hw*0.55, -0.055);
  vec2 sd = q - sun;
  float sdist = length(sd*vec2(1.0, 1.15));

  // ---- sky
  float hy = clamp((q.y + 0.12)/0.62, 0.0, 1.0);
  vec3 sky = mix(vec3(1.0,0.62,0.30), vec3(0.85,0.42,0.38), smoothstep(0.0, 0.35, hy));
  sky = mix(sky, vec3(0.32,0.18,0.32), smoothstep(0.3, 1.0, hy));
  sky = mix(sky, vec3(0.14,0.10,0.24), smoothstep(0.75, 1.0, hy));
  float glowS = exp(-sdist*3.2);
  sky += vec3(1.0,0.62,0.28)*glowS*(0.55 + 0.12*bass);

  // god rays
  float ang = atan(sd.y, sd.x + 1e-5);
  float rays = noise(vec2(ang*9.0, t*0.04)) * noise(vec2(ang*23.0 - 4.0, t*0.03 + 3.0));
  sky += vec3(1.0,0.7,0.4)*rays*exp(-sdist*2.2)*0.16*smoothstep(-0.12, 0.0, q.y);
  // clouds
  vec2 cp = vec2(q.x*1.1 + t*0.006, q.y*4.0);
  float cn = fbm(cp + vec2(2.0, 0.0));
  float ca = smoothstep(0.48, 0.72, cn)*smoothstep(-0.02, 0.15, q.y)*smoothstep(0.55, 0.25, q.y);
  float under = smoothstep(0.72, 0.48, fbm(cp + vec2(2.0, 0.08)));   // bottom edges catch the sun
  vec3 ccol = mix(vec3(0.42,0.22,0.32), vec3(1.0,0.62,0.42), under*0.75 + glowS*0.4);
  sky = mix(sky, ccol, ca*0.75);
  // sun disc
  sky = mix(sky, vec3(3.2,2.5,1.6), smoothstep(0.030 + px, 0.030 - px, length(sd)));
  sky += vec3(1.0,0.80,0.50)*exp(-sdist*16.0)*(0.9 + 0.3*beat);
  mediump vec3 col = sky;

  // ---- far hills (hazy)
  float h1 = -0.085 + 0.028*sin(q.x*2.3 + 0.5) + 0.012*sin(q.x*5.7 + 1.0);
  vec3 h1c = mix(vec3(0.78,0.46,0.38), vec3(1.0,0.68,0.40), glowS*0.9);
  vec3 h1col = mix(h1c*0.72, mix(h1c, vec3(1.0,0.66,0.36), 0.35), smoothstep(h1 - 0.06, h1, q.y));
  h1col *= 0.92 + 0.12*noise(vec2(q.x*10.0, q.y*25.0));
  col = mix(col, h1col, smoothstep(h1 + px, h1 - px, q.y));
  // treeline on mid hills
  float h2 = -0.125 + 0.035*sin(q.x*1.6 - 1.0) + 0.012*sin(q.x*4.3);
  float trees = 0.016*smoothstep(0.35, 0.75, noise(vec2(q.x*3.0, 1.0)))*(0.6 + 0.4*noise(vec2(q.x*70.0, 2.0)));
  float h2t = h2 + trees;
  vec3 h2c = mix(vec3(0.36,0.22,0.22), vec3(0.75,0.45,0.28), glowS*0.7);
  col = mix(col, h2c*0.8, smoothstep(h2t + px, h2t - px, q.y));
  // mid golden field
  float h3 = h2 - 0.003 + 0.002*noise(vec2(q.x*60.0, 5.0));
  if (q.y < h3 + px){
    float depth = clamp((h3 - q.y)/0.12, 0.0, 1.0);
    vec3 fc = mix(vec3(1.0,0.64,0.28), vec3(0.88,0.50,0.17), depth);
    // furrow rows converging to the horizon
    float rowc = (q.x - sun.x*0.3)/(0.02 + (h3 - q.y)*1.5);
    float rows = 0.5 + 0.5*sin(rowc*60.0);
    fc *= 0.88 + 0.12*rows*(1.0 - depth*0.5);
    fc += vec3(1.0,0.6,0.3)*glowS*0.35;
    fc += vec3(1.0,0.8,0.5)*exp(-(h3 - q.y)*160.0)*0.25;
    col = mix(col, fc, smoothstep(h3 + px, h3 - px, q.y));
  }

  // hay bales on the mid field
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float bxp = (i == 0) ? hw*0.42 : ((i == 1) ? hw*0.70 : -hw*0.30);
    float byp = -0.145 - 0.012*fi + 0.035*sin(bxp*1.6 - 1.0) + 0.012*sin(bxp*4.3);
    float br = 0.020 - 0.003*fi;
    vec2 bp = q - vec2(bxp, byp + br*0.85);
    // long shadow away from the sun (to the right)
    vec2 shp = (q - vec2(bxp + br*2.6, byp + 0.002))/vec2(br*2.8, br*0.32);
    col *= 1.0 - 0.45*exp(-dot(shp,shp)*1.5)*step(q.y, byp + 0.006);
    float bd = length(bp*vec2(0.9, 1.0)) - br;
    if (bd < px){
      vec3 nb = normalize(vec3(bp/br, 0.6));
      float dl = max(dot(nb, normalize(vec3(-0.9, 0.15, 0.4))), 0.0);
      float rings = 0.5 + 0.5*sin(length(bp)/br*14.0 + noise(bp*300.0)*2.0);
      vec3 bc = mix(vec3(0.42,0.24,0.10), vec3(1.0,0.72,0.36), dl)*(0.85 + 0.15*rings);
      bc += vec3(1.0,0.75,0.45)*pow(1.0 - nb.z, 2.0)*dl*0.5;
      col = mix(col, bc, smoothstep(px, -px, bd));
    }
  }

  // ---- near wheat field
  float h4 = -0.19 + 0.022*sin(q.x*1.3 + 2.0) + 0.01*sin(q.x*3.9);
  float wave = sin(q.x*7.0 - t*0.9 + 1.5*noise(vec2(q.x*1.5, t*0.05))) * (0.4 + 0.6*en);
  h4 += 0.004*wave;
  if (q.y < h4 + px){
    float dz = clamp((h4 - q.y)/0.32, 0.0, 1.0);
    float tex = noise(vec2(q.x*(320.0 - dz*200.0), q.y*(140.0 - dz*90.0)));
    float tex2 = noise(vec2(q.x*40.0 + q.y*10.0, q.y*50.0 + t*0.2));
    // wind ripples sweeping across the grain (brighter tips where the wave passes)
    float rip = sin(q.x*9.0 + q.y*22.0 - t*1.1 + 2.0*noise(vec2(q.x*2.0, q.y*4.0 - t*0.1)));
    rip = smoothstep(0.2, 1.0, rip)*(0.25 + 0.55*en + 0.25*bass);
    vec3 wc = mix(vec3(1.05,0.66,0.26), vec3(0.58,0.30,0.10), dz);
    wc *= 0.78 + 0.30*tex + 0.12*tex2;
    wc += vec3(1.0,0.75,0.4)*rip*0.22*(1.0 - dz*0.6);
    wc += vec3(1.0,0.62,0.3)*exp(-length((q - sun)*vec2(0.7, 2.0))*2.5)*0.35;
    // top edge of the field catches the light
    wc += vec3(1.0,0.8,0.45)*exp(-(h4 - q.y)*90.0)*0.35;
    col = mix(col, wc, smoothstep(h4 + px, h4 - px, q.y));
  }

  // ---- foreground stalks on the sides (backlit)
  float wind = 0.5*sin(t*0.7 + q.x*2.0) + 0.3*sin(t*1.3 + q.x*5.0) + (0.6*en + 0.4*bass)*sin(t*1.9 + q.x*3.0);
  wind *= 0.35;
  vec3 wA = wheat(q, 0.018, 1.0, -0.52, 0.25, 0.42, wind, hw, px);
  vec3 wcol = mix(vec3(0.30,0.16,0.07), vec3(0.95,0.62,0.28), wA.y*0.8);
  wcol += vec3(1.0,0.78,0.42)*wA.z*0.6;
  col = mix(col, wcol, wA.x);
  vec3 wB = wheat(q + vec2(0.009, 0.0), 0.024, 7.0, -0.56, 0.22, 0.48, wind*1.2, hw, px*1.2);
  vec3 wcol2 = mix(vec3(0.16,0.08,0.04), vec3(0.72,0.44,0.18), wB.y*0.8);
  wcol2 += vec3(1.0,0.75,0.4)*wB.z*0.8;
  col = mix(col, wcol2, wB.x);

  // ---- pollen / dust motes in the sunlight
  vec2 mg = q*vec2(9.0, 9.0) + vec2(t*0.05, 0.0);
  vec2 mc = floor(mg);
  float mh = hash(mc + 11.0);
  if (mh > 0.62){
    vec2 mo = 0.5 + 0.32*vec2(sin(t*0.31 + mh*40.0), sin(t*0.23 + mh*17.0));
    float d = length(fract(mg) - mo);
    float tw = 0.6 + 0.4*sin(t*1.3 + mh*30.0);
    float lightS = 0.4 + 1.2*exp(-sdist*2.0);
    col += vec3(1.0,0.82,0.5)*(smoothstep(0.05, 0.0, d)*0.7 + exp(-d*22.0)*0.12)*tw*lightS*(0.7 + 0.8*hi)
           *smoothstep(-0.42, -0.25, q.y)*smoothstep(0.25, -0.05, q.y);
  }

  // ---- grade: warm, dark bottom, vignette, tone-map
  col *= mix(0.28, 1.0, smoothstep(-0.5, -0.30, q.y));
  vec2 vu = gl_FragCoord.xy/uRes - 0.5;
  col *= 1.0 - 0.6*dot(vu*vec2(1.0,1.15), vu*vec2(1.0,1.15));
  col = 1.0 - exp(-col*1.2);
  col = pow(col, vec3(0.97, 1.0, 1.06));
  gl_FragColor = vec4(col*uDim, 1.0);
}
