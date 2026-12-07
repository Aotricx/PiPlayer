// harvest-wreath — ring of overlapping autumn leaves (maple / oak / beech SDFs), wheat ears, gourds, berries.
// Top leaf is lit with finite-difference normals of its height field; leaves rustle with the music.
#define PI 3.14159265
#define TAU 6.2831853

const float R0 = 0.285;     // ring radius

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ return ppNoise(p); }
// world -> leaf-local coords (leaf axis = +y along direction 'ax')
vec2 toLocal(vec2 w, float ax){ vec2 d = vec2(cos(ax), sin(ax)); return vec2(dot(w, vec2(d.y, -d.x)), dot(w, d)); }

// leaf SDF in local coords (stem at origin, tip at +y = L); type 0 beech, 1 oak, 2 maple
float leafSD(vec2 l, float L, float type){
  float yn = l.y/L;
  if (type < 0.5){
    float w = 0.30*L*pow(max(sin(PI*clamp(yn,0.0,1.0)), 0.0), 0.75);
    return max(abs(l.x) - w, max(-l.y, l.y - L))*0.8;
  } else if (type < 1.5){
    float s = clamp(yn, 0.0, 1.0);
    float w = 0.32*L*pow(max(sin(PI*s), 0.0), 0.6)*(0.70 + 0.30*abs(cos(s*PI*3.5)));
    return max(abs(l.x) - w, max(-l.y, l.y - L))*0.7;
  }
  vec2 v = l - vec2(0.0, 0.42*L);
  float a = atan(v.x, v.y + 1e-5);
  float r = 0.52*L*(0.62 + 0.38*pow(abs(cos(a*2.5)), 1.3) + 0.06*abs(sin(a*15.0)));
  r *= 1.0 - 0.35*smoothstep(2.3, PI, abs(a));          // notch at the stem
  return (length(v) - r)*0.55;
}
// height field of a leaf: bevelled dome + midrib crease + veins
float leafH(vec2 l, float L, float type){
  float d = leafSD(l, L, type);
  float h = smoothstep(0.0, 0.018, -d)*0.012;
  h += 0.006*sin(PI*clamp(l.y/L, 0.0, 1.0));
  h -= 0.0035*exp(-l.x*l.x/0.000012)*step(0.0, l.y);
  if (type > 1.5){
    vec2 v = l - vec2(0.0, 0.42*L);
    float a = atan(v.x, v.y + 1e-5);
    h -= 0.0025*exp(-pow(fract(a*2.5/PI + 0.5) - 0.5, 2.0)*120.0)*smoothstep(0.0, 0.01, -d);
  } else {
    h -= 0.0018*exp(-pow(fract(l.y/L*7.0 - abs(l.x)/L*6.0) - 0.5, 2.0)*40.0)*smoothstep(0.0, 0.01, -d);
  }
  return h;
}
vec3 leafColor(float h){
  vec3 c = vec3(0.70,0.20,0.04);             // rust
  if (h > 0.22) c = vec3(0.95,0.44,0.06);    // amber
  if (h > 0.45) c = vec3(1.00,0.60,0.08);    // gold
  if (h > 0.66) c = vec3(0.55,0.08,0.07);    // burgundy
  if (h > 0.84) c = vec3(0.50,0.26,0.08);    // russet brown
  return c;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, en = uEnergy*pl, hi = uHigh*pl;
  float r = length(p);

  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // ---- soft drop shadow (hangs slightly off a wall-less sky: keep subtle)
  float sr = length(p - vec2(0.012, -0.018));
  float sh = exp(-pow((sr - R0)/0.075, 2.0))*0.35*smoothstep(0.46, 0.38, sr);
  a = sh;

  // ---- golden glow behind the ring, swells on the beat
  float gl = exp(-pow((r - R0)/0.085, 2.0))*(0.18 + 0.25*beat + 0.12*bass) + exp(-r*r*12.0)*0.05*(1.0 + beat);
  gl *= smoothstep(0.47, 0.36, r);
  col += vec3(1.0,0.62,0.22)*gl;

  if (r > 0.12 && r < 0.46){
    // angle with the seam at the bottom (hidden under the gourds)
    float ang = mod(atan(p.y, p.x + 1e-5) + 0.5*PI, TAU);
    // ---- twisted grapevine base ring (fills the gaps between leaves)
    float angv = atan(p.y, p.x + 1e-5);
    vec3 vcol = vec3(0.0); float vcov = 0.0;
    for (int i = 0; i < 3; i++){
      float fi = float(i);
      float off = 0.028*sin(angv*9.0 + fi*2.094) ;
      float dv = abs(r - (R0 + off)) - 0.011;
      float c = smoothstep(px, -px, dv);
      float across = clamp((r - R0 - off)/0.011, -1.0, 1.0);
      float z = sqrt(max(1.0 - across*across, 0.0));
      float diff = max(dot(normalize(vec3(across*normalize(p), z)), normalize(vec3(-0.5,0.6,0.65))), 0.0);
      vec3 bc = mix(vec3(0.16,0.09,0.04), vec3(0.50,0.32,0.16), diff)*(0.85 + 0.3*noise(vec2(angv*60.0, fi)));
      // strands pass over/under each other
      float over = 0.5 + 0.5*cos(angv*9.0 + fi*2.094);
      vcol = mix(vcol*(1.0 - 0.5*c*over), bc, c*step(vcov*0.5, over + 0.3));
      vcov = max(vcov, c);
    }
    col = mix(col, vcol, vcov);
    a = mix(a, 1.0, vcov);

    // top-leaf record for lighting
    vec2 tBase = vec2(0.0); float tRot = 0.0, tL = 0.1, tType = 0.0, tHit = 0.0, tId = 0.0;
    vec3 alb = vcol; float cov = 0.0;

    for (int j = 0; j < 3; j++){
      float fj = float(j);
      float N = 17.0 - 2.0*fj;
      float stp = TAU/N;
      float idx0 = floor(ang/stp - 0.33*fj);
      for (int k = -2; k <= 1; k++){
        float idx = mod(idx0 + float(k), N);
        float hsh = hash(vec2(idx, fj*7.1 + 3.0));
        float hs2 = hash(vec2(idx*1.7, fj + 11.0));
        float th = (idx + 0.33*fj + 0.3*hsh)*stp - 0.5*PI;
        float rr = R0 + (fj - 1.0)*0.022 + (hs2 - 0.5)*0.05;
        vec2 base = rr*vec2(cos(th), sin(th));
        // rustle: small angular sway driven by the music
        float sway = 0.05*sin(t*1.3 + idx*2.1 + fj)*(0.25 + 0.75*en) + 0.06*beat*sin(idx*3.7 + fj);
        float tilt = (mod(idx + fj, 2.0) < 0.5 ? 0.45 : -0.35) + 0.4*(hsh - 0.5);
        float rotA = th + 0.5*PI + tilt + sway;   // leaf axis along the tangent (CCW), tilted out/in
        vec2 l = toLocal(p - base, rotA);
        float L = 0.13 + 0.04*hs2 - 0.012*fj;
        float type = floor(hash(vec2(idx, fj + 5.0))*2.999);
        float d = leafSD(l, L, type);
        // stem
        float st = max(abs(l.x) - 0.0022, max(l.y - 0.01, -l.y - 0.022));
        d = min(d, st);
        // contact shadow from this leaf on what is under it
        float occ = (1.0 - smoothstep(0.0, 0.022, d))*0.45;
        alb *= 1.0 - occ*cov;
        float c = smoothstep(px, -px, d);
        if (c > 0.0){
          float ch = hash(vec2(idx*3.3, fj + 1.0));
          if (type > 1.5) ch *= 0.64;                                   // maples: rust / amber / gold only
          vec3 lc = leafColor(ch);
          float yn = clamp(l.y/L, 0.0, 1.0);
          lc = mix(lc*1.15 + vec3(0.06,0.05,0.0), lc*0.8, yn);      // lighter at the base
          lc *= 0.85 + 0.3*noise(l*180.0 + idx);
          lc = mix(lc, vec3(0.30,0.20,0.08), step(0.0, -l.y)*0.6); // stem
          alb = mix(alb, lc, c);
          cov = max(cov, c);
          if (c > 0.5){ tBase = base; tRot = rotA; tL = L; tType = type; tHit = 1.0; tId = idx + fj*20.0; }
        }
      }
    }

    // ---- lighting of the top leaf: finite-difference normal of its height field
    if (cov > 0.0){
      vec3 n = vec3(0.0, 0.0, 1.0);
      if (tHit > 0.5){
        float e = 0.0018;
        vec2 ex = vec2(e, 0.0), ey = vec2(0.0, e);
        float hx = leafH(toLocal(p + ex - tBase, tRot), tL, tType) - leafH(toLocal(p - ex - tBase, tRot), tL, tType);
        float hy = leafH(toLocal(p + ey - tBase, tRot), tL, tType) - leafH(toLocal(p - ey - tBase, tRot), tL, tType);
        n = normalize(vec3(-hx/(2.0*e), -hy/(2.0*e), 1.0));
      }
      vec3 Ld = normalize(vec3(-0.5, 0.6, 0.65));
      float diff = max(dot(n, Ld), 0.0);
      vec3 hv = normalize(Ld + vec3(0.0, 0.0, 1.0));
      float spec = pow(max(dot(n, hv), 0.0), 40.0);
      // shimmer: a soft highlight that travels round the ring with the music
      float sweep = 0.5 + 0.5*cos(atan(p.y, p.x + 1e-5) - t*0.4);
      vec3 lit = alb*(0.22 + 0.95*diff) + vec3(1.0,0.85,0.6)*spec*(0.18 + 0.25*hi*sweep);
      lit += alb*vec3(1.0,0.6,0.25)*pow(1.0 - n.z, 1.5)*0.6*(0.6 + 0.4*sweep);   // warm rim
      lit *= 1.0 + 0.15*beat*sweep;
      col = mix(col, lit, cov);
      a = mix(a, 1.0, cov);
    }

    // ---- wheat ears poking out (4 bundles)
    for (int i = 0; i < 4; i++){
      float fi = float(i);
      float th = (0.9 + fi*1.57)*1.0;
      for (int e = 0; e < 2; e++){
        float fe = float(e);
        float th2 = th + (fe - 0.5)*0.22 + 0.02*sin(t*1.1 + fi + fe)*(0.4 + en);
        vec2 dir = vec2(cos(th2), sin(th2));
        vec2 tan2 = vec2(-dir.y, dir.x);
        vec2 w = p - dir*(R0 + 0.05);
        vec2 l = vec2(dot(w, tan2), dot(w, dir));
        float len = 0.075;
        float yn = clamp(l.y/len, 0.0, 1.0);
        float width = 0.012*sqrt(max(sin(yn*PI), 0.0))*(0.75 + 0.3*abs(sin(l.y*260.0)));
        float de = max(abs(l.x) - width, max(-l.y, l.y - len));
        float awn = max(abs(l.x - (l.y - len*0.5)*0.12*sign(l.x + 1e-4)) - 0.0008, max(len*0.7 - l.y, l.y - len*1.35));
        float stalk = max(abs(l.x) - 0.0016, max(l.y, -l.y - 0.05));
        float dd = min(min(de, stalk), awn);
        float c = smoothstep(px, -px, dd);
        if (c > 0.0){
          float sideL = clamp(-l.x/(width + 1e-3), -1.0, 1.0);
          vec3 wc = mix(vec3(0.55,0.36,0.12), vec3(1.0,0.80,0.42), 0.5 + 0.5*sideL*0.8);
          wc *= 0.8 + 0.25*abs(sin(l.y*260.0));
          col = mix(col, wc*(0.95 + 0.2*beat), c);
          a = mix(a, 1.0, c);
        }
      }
    }

    // ---- little gourds (bottom cluster + two accents)
    for (int i = 0; i < 3; i++){
      float fi = float(i);
      vec2 gc = (i == 0) ? vec2(-0.035, -R0 - 0.005) : ((i == 1) ? vec2(0.045, -R0 + 0.012) : vec2(-R0*0.72, R0*0.70));
      float gr = (i == 0) ? 0.052 : ((i == 1) ? 0.042 : 0.038);
      vec2 g = (p - gc)/vec2(gr, gr*0.82);
      float gd = (length(g) - 1.0 + 0.06*(0.5 + 0.5*cos(atan(g.x, 1.0 - abs(g.y)*0.6)*6.0)))*gr*0.82;
      float c = smoothstep(px, -px, gd);
      // contact shadow
      col *= 1.0 - 0.4*(1.0 - smoothstep(0.0, 0.02, gd))*(1.0 - c);
      if (c > 0.0){
        float z = sqrt(max(1.0 - dot(g, g), 0.0));
        float rib = 0.5 + 0.5*cos(asin(clamp(g.x/sqrt(max(1.0 - g.y*g.y, 1e-3)), -1.0, 1.0))*8.0);
        vec3 n = normalize(vec3(g*0.9, z + 0.2));
        float diff = max(dot(n, normalize(vec3(-0.5, 0.6, 0.65))), 0.0);
        vec3 gcol = (i == 1) ? mix(vec3(0.12,0.22,0.08), vec3(0.85,0.50,0.10), smoothstep(-0.2,-0.9,g.y)) : ((i == 0) ? vec3(0.95,0.42,0.06) : vec3(0.85,0.55,0.12));
        gcol *= 0.75 + 0.25*rib;
        vec3 lit = gcol*(0.2 + 0.9*diff) + vec3(1.0,0.9,0.7)*pow(max(dot(n, normalize(vec3(-0.3,0.4,1.0))), 0.0), 30.0)*0.3;
        // tiny stem
        vec2 sp = p - gc - vec2(0.0, gr*0.78);
        float sd = max(abs(sp.x + sp.y*0.3) - 0.005, abs(sp.y) - 0.012);
        lit = mix(lit, vec3(0.32,0.28,0.10), smoothstep(px, -px, sd));
        col = mix(col, lit, c);
        a = mix(a, 1.0, c);
      }
    }

    // ---- berry clusters (glossy red), on top
    for (int i = 0; i < 6; i++){
      float fi = float(i);
      float th = fi*TAU/6.0 + 0.35;
      for (int b = 0; b < 3; b++){
        float fb = float(b);
        vec2 bc = (R0 + 0.035*cos(fb*2.1 + fi))*vec2(cos(th + 0.06*(fb - 1.0)), sin(th + 0.06*(fb - 1.0)));
        bc += 0.012*vec2(cos(fb*2.1), sin(fb*2.1));
        float br = 0.0115 + 0.002*fb;
        vec2 bp = (p - bc)/br;
        float bd = (length(bp) - 1.0)*br;
        float c = smoothstep(px, -px, bd);
        col *= 1.0 - 0.35*(1.0 - smoothstep(0.0, 0.012, bd))*(1.0 - c);
        if (c > 0.0){
          vec3 n = normalize(vec3(bp, sqrt(max(1.0 - dot(bp,bp), 0.0)) + 0.05));
          float diff = max(dot(n, normalize(vec3(-0.5,0.6,0.65))), 0.0);
          float spec = pow(max(dot(n, normalize(vec3(-0.25,0.3,1.0))), 0.0), 60.0);
          vec3 lit = vec3(0.62,0.04,0.05)*(0.25 + 0.9*diff) + vec3(1.0,0.9,0.85)*spec*0.9;
          lit *= 1.0 + 0.25*beat;
          col = mix(col, lit, c);
          a = mix(a, 1.0, c);
        }
      }
    }
  }

  // fade everything (incl. glow) well before the square edge
  float edge = smoothstep(0.5, 0.44, max(abs(p.x), abs(p.y)));
  col *= edge; a *= edge;
  // luminance tone-map keeps the autumn hues saturated
  float lum = dot(col, vec3(0.30, 0.59, 0.11));
  col *= (1.0 - exp(-lum*1.35))/max(lum, 1e-4);
  col = min(col, vec3(1.0));
  gl_FragColor = vec4(col*uDim, a);
}
