// haunted-moon — harvest moon, haunted hilltop house, twisted tree, bats, violet fog.
#define PI 3.14159265

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return v + 0.03125; }
float fbm3(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }

float sdBox(vec2 p, vec2 b){ vec2 d = abs(p)-b; return length(max(d,0.0)) + min(max(d.x,d.y),0.0); }
float sdTri(vec2 p, float w, float h){ // base half-width w on y=0, apex at (0,h)
  return max(-p.y, (h*abs(p.x) + w*p.y - w*h)/length(vec2(h,w)));
}
float sdSegT(vec2 p, vec2 a, vec2 b, float ra, float rb){
  vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0);
  return length(pa-ba*h) - mix(ra, rb, h);
}

// haunted house, height ~1.15 units, origin at ground centre
float house(vec2 p){
  float d = sdBox(p-vec2(0.05,0.3), vec2(0.42,0.3));
  d = min(d, sdTri(p-vec2(0.05,0.58), 0.52, 0.34));
  d = min(d, sdBox(p-vec2(-0.38,0.45), vec2(0.13,0.45)));
  d = min(d, sdTri(p-vec2(-0.38,0.88), 0.18, 0.42));
  d = min(d, sdBox(p-vec2(0.32,0.78), vec2(0.04,0.13)));
  d = min(d, sdBox(p-vec2(0.05,0.03), vec2(0.6,0.03)));           // porch base
  d = min(d, sdSegT(p, vec2(-0.38,1.28), vec2(-0.36,1.38), 0.012, 0.006)); // spire tip
  return d;
}
// window light (0..1) inside the house
float windows(vec2 p, float t){
  float w = 0.0;
  float f1 = 0.75 + 0.25*noise(vec2(t*3.1, 1.0));
  float f2 = 0.70 + 0.30*noise(vec2(t*2.3, 7.0));
  float f3 = 0.60 + 0.40*noise(vec2(t*1.7, 13.0));
  w = max(w, f1*(1.0-step(0.0, sdBox(p-vec2(-0.08,0.36), vec2(0.07,0.09)))));
  w = max(w, f2*(1.0-step(0.0, sdBox(p-vec2( 0.24,0.36), vec2(0.07,0.09)))));
  vec2 tw = p-vec2(-0.38,0.66);
  float arch = min(sdBox(tw, vec2(0.05,0.06)), length(tw-vec2(0.0,0.06))-0.05);
  w = max(w, f3*(1.0-step(0.0, arch)));
  w = max(w, 0.8*f1*(1.0-step(0.0, length(p-vec2(0.05,0.68))-0.055)));
  // window bars
  float bars = step(abs(p.x+0.08), 0.008) + step(abs(p.y-0.36), 0.008)*step(abs(p.x+0.08),0.07)
             + step(abs(p.x-0.24), 0.008) + step(abs(p.y-0.36), 0.008)*step(abs(p.x-0.24),0.07);
  return w*(1.0-clamp(bars,0.0,1.0)*0.85);
}

float tree(vec2 p, float sway){
  p.x += 0.025*sin(p.y*11.0) + sway*p.y*p.y;
  float d = sdSegT(p, vec2(0.0,-0.05), vec2(0.04,0.45), 0.075, 0.035);
  d = min(d, sdSegT(p, vec2(0.04,0.45), vec2(-0.16,0.70), 0.034, 0.016));
  d = min(d, sdSegT(p, vec2(-0.16,0.70), vec2(-0.36,0.76), 0.016, 0.006));
  d = min(d, sdSegT(p, vec2(-0.36,0.76), vec2(-0.47,0.70), 0.006, 0.003));
  d = min(d, sdSegT(p, vec2(-0.16,0.70), vec2(-0.12,0.95), 0.014, 0.004));
  d = min(d, sdSegT(p, vec2(0.04,0.45), vec2(0.22,0.68), 0.030, 0.014));
  d = min(d, sdSegT(p, vec2(0.22,0.68), vec2(0.42,0.72), 0.014, 0.005));
  d = min(d, sdSegT(p, vec2(0.42,0.72), vec2(0.52,0.84), 0.005, 0.002));
  d = min(d, sdSegT(p, vec2(0.22,0.68), vec2(0.26,0.92), 0.012, 0.003));
  d = min(d, sdSegT(p, vec2(0.08,0.56), vec2(0.34,0.50), 0.014, 0.004));
  d = min(d, sdSegT(p, vec2(-0.05,0.58), vec2(-0.30,0.52), 0.012, 0.003));
  d = min(d, sdSegT(p, vec2(0.0,0.02), vec2(-0.14,-0.05), 0.04, 0.01));
  d = min(d, sdSegT(p, vec2(0.02,0.02), vec2(0.16,-0.05), 0.04, 0.01));
  return d;
}

float bat(vec2 p, float flap){
  p.x = abs(p.x);
  float body = length(p*vec2(1.9,1.0)) - 0.17;
  float ears = sdSegT(p, vec2(0.05,0.10), vec2(0.08,0.25), 0.03, 0.005);
  float x = p.x;
  float top = 0.04 + 0.12*x + flap*0.55*x*x;
  float bot = top - 0.38*(1.0-0.6*x) + 0.13*abs(sin(x*7.85));
  float wing = max(max(p.y-top, bot-p.y), max(x-1.0, 0.04-x));
  return min(min(body, ears), wing*0.7);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float hw = 0.5*uRes.x/m;
  float px = 1.5/m;
  float t = uTime;
  float pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, en = uEnergy*pl;

  // ---- sky
  float hy = clamp(q.y+0.5, 0.0, 1.0);
  mediump vec3 col = mix(vec3(0.16,0.08,0.20), vec3(0.02,0.015,0.055), smoothstep(0.1, 0.95, hy));
  col += vec3(0.04,0.07,0.06)*exp(-pow((q.y+0.22)/0.12, 2.0));

  // stars
  vec2 sg = q*70.0; vec2 sc = floor(sg); float sh = hash(sc);
  if (sh > 0.86){
    vec2 so = vec2(hash(sc+3.1), hash(sc+7.7))*0.8+0.1;
    float sd = length(fract(sg)-so);
    float tw = 0.6+0.4*sin(t*(1.0+2.0*hash(sc+1.3)) + sh*40.0);
    col += vec3(0.8,0.8,1.0)*smoothstep(0.09, 0.0, sd)*tw*smoothstep(-0.1,0.3,q.y)*(sh-0.86)*6.0;
  }

  // ---- moon
  vec2 mc = vec2(hw*0.56, 0.235);
  float mr = 0.155;
  vec2 mq = q - mc;
  float md = length(mq);
  float halo = exp(-max(md-mr,0.0)*7.0);
  col += vec3(1.0,0.55,0.22)*(0.28 + 0.10*beat + 0.08*bass)*halo;
  col += vec3(1.0,0.75,0.45)*0.18*exp(-max(md-mr,0.0)*28.0);
  float disc = smoothstep(mr+px, mr-px, md);
  vec3 moon = vec3(0.0);
  if (md < mr + 0.01){
    vec2 mu = mq/mr;
    float z = sqrt(max(1.0-dot(mu,mu), 0.0));
    float f = fbm(mu*2.6 + vec2(4.0,1.0));
    float maria = smoothstep(0.42, 0.68, f);
    float cr = noise(mu*11.0)*0.6 + noise(mu*23.0)*0.4;
    vec3 base = mix(vec3(1.25,0.86,0.48), vec3(0.95,0.52,0.24), maria*0.8);
    base *= 0.9 + 0.2*cr;
    for (int i = 0; i < 5; i++){
      float fi = float(i);
      vec2 cc = vec2(hash(vec2(fi,2.0)), hash(vec2(fi,5.0)))*1.3 - 0.65;
      float rr = 0.05 + 0.08*hash(vec2(fi,9.0));
      vec2 dv = (mu-cc)/rr; float cd = length(dv);
      float inside = smoothstep(1.0, 0.75, cd);
      float lip = smoothstep(0.7,1.0,cd)*smoothstep(1.3,1.0,cd)*clamp(0.5-0.5*dot(normalize(dv+1e-4), vec2(0.7,0.7)),0.0,1.0);
      base *= 1.0 - 0.12*inside*(0.6+0.4*clamp(dv.x+dv.y,-1.0,1.0)) + 0.10*lip;
    }
    float limb = 0.6 + 0.4*pow(z, 0.5);
    moon = base*limb*(1.0 + 0.05*beat);
    moon += vec3(0.3,0.12,0.0)*(1.0-z)*0.6;
  }
  col = mix(col, moon, disc);

  // ---- clouds (lit by the moon)
  float cy = q.y - 0.2;
  float cband = exp(-cy*cy/0.05);
  vec2 cp = vec2(q.x*1.3 - t*0.016, q.y*6.0 + 0.4*sin(q.x*1.7 + 1.0));
  float cn = fbm(cp + vec2(0.0, t*0.004));
  float ca = smoothstep(0.42, 0.68, cn)*cband*0.85;
  float lit = exp(-max(md-mr,0.0)*5.0);
  vec3 cOff = mix(vec3(0.12,0.08,0.17), vec3(0.85,0.46,0.26), lit*0.85)*(0.75+0.5*smoothstep(0.5,0.8,cn));
  vec3 cOn = vec3(0.42,0.22,0.16)*(1.1-0.5*smoothstep(0.5,0.8,cn));
  vec3 ccol = mix(cOff, cOn, disc);
  float lining = smoothstep(0.42,0.5,cn)*(1.0-smoothstep(0.5,0.6,cn));
  ccol += vec3(1.0,0.72,0.45)*lining*lit*0.6;
  col = mix(col, ccol, ca*(0.7 - 0.1*disc));
  // moonlit sky wash
  col += vec3(0.22,0.10,0.10)*exp(-md*2.2)*0.35;
  // ---- far hills
  float far = -0.22 + 0.035*sin(q.x*3.1+1.0) + 0.02*sin(q.x*7.3);
  float farA = smoothstep(far+px, far-px, q.y);
  col = mix(col, vec3(0.045,0.03,0.07) + vec3(0.06,0.04,0.03)*exp(-abs(q.y-far)*60.0), farA);

  // ---- near hills: left (house) and right (tree)
  float hxL = -hw + 0.27;
  float hxR = hw - 0.24;
  float ground = -0.30 + 0.17*exp(-pow((q.x-hxL)/0.24, 2.0)) + 0.11*exp(-pow((q.x-hxR)/0.26, 2.0))
               + 0.008*sin(q.x*23.0);
  float gA = smoothstep(ground+px, ground-px, q.y);
  vec3 sil = vec3(0.016,0.011,0.028);
  float rim = exp(-max(ground-q.y,0.0)*220.0)*(0.4+0.6*exp(-abs(q.x-mc.x)*1.5));
  col = mix(col, sil + vec3(0.5,0.26,0.12)*rim*0.5, gA);

  // house on the left hilltop
  float hs = 0.15;
  float topL = -0.30 + 0.17 - 0.006;
  vec2 hp = (q - vec2(hxL+0.01, topL))/hs;
  float hd = house(hp)*hs;
  float hA = smoothstep(px, -px, hd);
  vec3 hcol = sil;
  float win = windows(hp, t);
  hcol += vec3(1.0,0.58,0.16)*win*(1.3 + 0.5*bass);
  col = mix(col, hcol, hA);
  // window glow spill
  float wg = exp(-length(hp-vec2(0.05,0.45))*2.2);
  col += vec3(1.0,0.45,0.1)*0.09*wg*(1.0-hA)*(0.8+0.4*noise(vec2(t*2.0,3.0)));

  // twisted tree on the right
  float ts = 0.42;
  vec2 tp = (q - vec2(hxR+0.02, -0.30+0.11-0.01))/ts;
  float sway = 0.03*sin(t*0.7) + 0.015*bass*sin(t*3.0);
  float td = tree(tp, sway)*ts;
  col = mix(col, sil, smoothstep(px, -px, td));
  // small tree beside house
  vec2 tp2 = (q - vec2(hxL+0.2, -0.30+0.17*exp(-pow(0.2/0.24,2.0))))/0.16;
  tp2.x = -tp2.x;
  col = mix(col, sil, smoothstep(px, -px, tree(tp2, -sway)*0.16));

  // gravestones (friendly, rounded) on the right slope
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float gx = hxR - 0.3 + fi*0.085;
    float gy = -0.30 + 0.11*exp(-pow((gx-hxR)/0.26, 2.0)) - 0.005;
    vec2 gp = q - vec2(gx, gy);
    float gh = 0.03 + 0.01*fi;
    float g = min(sdBox(gp-vec2(0.0,gh*0.5), vec2(0.014,gh*0.5)), length(gp-vec2(0.0,gh))-0.014);
    if (i == 1) g = min(sdBox(gp-vec2(0.0,0.025), vec2(0.004,0.03)), sdBox(gp-vec2(0.0,0.038), vec2(0.016,0.004)));
    col = mix(col, sil*1.2, smoothstep(px, -px, g));
  }

  // ---- bats
  for (int i = 0; i < 5; i++){
    float fi = float(i);
    float sp = 0.05 + 0.025*hash(vec2(fi,1.0));
    float ph = t*sp + fi*1.37;
    vec2 bc = vec2(sin(ph*2.0)*hw*0.9, 0.18 + 0.15*sin(ph*3.1+fi) + 0.04*sin(t*0.9+fi));
    if (i == 0) bc = mc + vec2(sin(t*0.11)*0.2, 0.03*sin(t*0.37));
    float bs = 0.022 + 0.01*hash(vec2(fi,4.0));
    float fl = sin(t*(7.0+fi*0.8) + fi*2.0)*(0.8 + 0.6*en) + 0.3*beat;
    vec2 bp = (q - bc)/bs;
    bp.x *= sign(cos(ph*2.0)+0.0001);
    float bd = bat(bp, fl)*bs;
    col = mix(col, vec3(0.01,0.006,0.015), smoothstep(px, -px, bd));
  }

  // ---- fog
  float fy = q.y + 0.27;
  float fogBand = exp(-fy*fy/0.02);
  float fn = fbm3(vec2(q.x*1.8 - t*0.035, q.y*5.0 + t*0.01));
  float fn2 = noise(vec2(q.x*3.0 + t*0.05, q.y*7.0));
  float fog = fogBand*smoothstep(0.25, 0.75, fn*0.85+fn2*0.35)*(0.75 + 0.45*bass + 0.15*beat);
  vec3 fogCol = mix(vec3(0.34,0.18,0.52), vec3(0.16,0.42,0.30), smoothstep(0.35,0.7,fn2));
  col += fogCol*fog*0.6;
  // ---- grade: dark bottom, vignette, tone-map
  col *= mix(0.35, 1.0, smoothstep(-0.5, -0.32, q.y));
  vec2 vu = gl_FragCoord.xy/uRes - 0.5;
  col *= 1.0 - 0.55*dot(vu*vec2(1.0,1.2), vu*vec2(1.0,1.2));
  col = 1.0 - exp(-col*1.25);
  col = pow(col, vec3(0.95,1.0,1.04));
  gl_FragColor = vec4(col*uDim, 1.0);
}
