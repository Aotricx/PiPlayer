// Open Bible — an open book with curved cream pages set in two columns (abstract text lines,
// red-letter verses and an illuminated initial), gilded page edges, a burgundy leather cover and a
// satin ribbon. Rays of light rise from the pages; each ray answers its own part of the spectrum,
// the glow over the gutter breathes with the bass, motes of light drift upward.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }
vec4 over(vec4 acc, vec4 src){ return src + acc*(1.0 - src.a); }

const float W = 0.365;    // half width of the page spread
const float Y0 = 0.035;   // height of the outer top corners
const float PH = 0.275;   // page height
const float PI = 3.14159265;

float gcurve(float x){ float a = clamp(abs(x)/W, 0.0, 1.0); return 0.062*pow(1.0 - a + 1e-4, 0.55) - 0.047*exp(-a*a/0.010); }
float topY(float x){ return Y0 + gcurve(x); }
float botY(float x){ return Y0 - PH + gcurve(x)*0.80; }
float thick(float x){ return 0.014 + 0.012*clamp(abs(x)/W, 0.0, 1.0); }

// abstract text: returns (ink, red, initial-cap mask)
vec3 textInk(float u, float v, float side, float px){
  float ink = 0.0, red = 0.0, cap = 0.0;
  // running head
  if (abs(v - 0.935) < 0.008 && abs(u - 0.5) < 0.09) {
    float s = (u - 0.41)*80.0; float c = floor(s);
    ink = step(0.18, hash12(vec2(c, side + 50.0)))*smoothstep(0.45, 0.3, abs(fract(s) - 0.5) - 0.05)*0.7;
  }
  if (v < 0.09 || v > 0.895 || u < 0.085 || u > 0.915 || abs(u - 0.5) < 0.022) return vec3(ink, red, cap);
  float col = step(0.5, u);
  float c0 = mix(0.085, 0.522, col), c1 = mix(0.478, 0.915, col);
  const float LS = 0.805/26.0;
  float lv = (v - 0.09)/LS;
  float line = floor(lv);
  float fl = fract(lv);
  float id = line + col*40.0 + side*100.0;
  // illuminated initial on the left page, first column, top three lines
  float capU0 = 0.095, capU1 = 0.175;
  bool capArea = side < 0.5 && col < 0.5 && line > 22.5;
  if (capArea && u < capU1 + 0.012) {
    if (u > capU0 && u < capU1 && lv > 23.1) cap = 1.0;
    return vec3(ink, red, cap);
  }
  // paragraph breaks: an occasional short line, then an indent
  float hl = hash12(vec2(id, 3.0));
  float endU = hl < 0.16 ? mix(c0 + 0.08, c1, hash12(vec2(id, 9.0))) : c1;
  float startU = hash12(vec2(id + 1.0, 3.0)) < 0.16 ? c0 + 0.03 : c0;
  if (u < startU || u > endU) return vec3(ink, red, cap);
  float s = (u - c0)*95.0 + hl*7.0;
  float word = hash12(vec2(floor(s), id));
  float gap = step(word, 0.20);
  // verse numbers: tiny raised marks now and then
  float lineInk = smoothstep(0.33, 0.42, fl)*smoothstep(0.69, 0.60, fl);
  float tex = 0.6 + 0.4*vnoise(vec2(s*3.5, id*7.0));
  ink = max(ink, lineInk*(1.0 - gap)*tex);
  // red-letter verses
  if (side > 0.5 && col > 0.5 && line > 9.5 && line < 16.5) red = 1.0;
  if (side < 0.5 && col > 0.5 && line > 2.5 && line < 5.5) red = 1.0;
  return vec3(ink, red, cap);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float en = uEnergy*play, beat = uBeat*play, bass = uBass*play;
  float edge = smoothstep(0.495, 0.40, max(abs(p.x), abs(p.y)));
  float x = p.x, ax = abs(x);
  float tY = topY(x), bY = botY(x), th = thick(x);

  vec4 acc = vec4(0.0);
  // contact shadow (helps on bright backdrops)
  vec2 sq = (p - vec2(0.0, bY - th - 0.03))/vec2(W + 0.05, 0.035);
  acc.a = 0.35*exp(-dot(sq, sq)*1.5)*edge;

  // ---------- cover (burgundy leather) ----------
  {
    float cb = bY - th - 0.012;
    float d = max(max(cb - p.y, p.y - (tY - 0.02)), ax - (W + 0.020));
    float a = clamp(0.5 - d/px, 0.0, 1.0);
    if (a > 0.0) {
      float grain = vnoise(p*260.0)*0.10 + vnoise(p*60.0)*0.08;
      vec3 c = vec3(0.30, 0.035, 0.045)*(0.75 + grain);
      // rounded edge highlight and gold tooling line
      float inner = -d;
      c *= 0.65 + 0.35*smoothstep(0.0, 0.006, inner);
      c += vec3(0.45, 0.12, 0.1)*smoothstep(0.004, 0.0, abs(inner - 0.002))*0.6;
      float tool = smoothstep(0.0012, 0.0, abs(inner - 0.0072));
      c = mix(c, vec3(0.95, 0.72, 0.35), tool*0.8);
      acc = over(acc, vec4(c*a, a));
    }
  }
  // ---------- page block (gilded edges) ----------
  {
    float d = max(max((bY - th) - p.y, p.y - (tY - 0.008)), ax - (W + 0.0075));
    float a = clamp(0.5 - d/px, 0.0, 1.0);
    if (a > 0.0) {
      float k = (p.y - (bY - th))/th;                       // 0..1 through the block (bottom part)
      float lines = 0.5 + 0.5*sin(k*th*1100.0 + vnoise(vec2(x*40.0, k*3.0))*2.0);
      float side = smoothstep(W - 0.002, W + 0.002, ax);
      float vlines = 0.5 + 0.5*sin((ax - W)*1100.0);
      float l = mix(lines, vlines, side);
      vec3 gilt = vec3(0.95, 0.70, 0.30)*(0.55 + 0.35*l);
      // light from the open pages above
      gilt *= 0.65 + 0.5*smoothstep(0.0, 1.0, k);
      gilt += vec3(1.0, 0.9, 0.6)*pow(max(1.0 - abs(x)/W, 0.0), 2.0)*0.15;
      acc = over(acc, vec4(gilt*a, a));
    }
  }
  // ---------- pages ----------
  float dP = max(max(bY - p.y, p.y - tY), ax - W);
  float aP = clamp(0.5 - dP/px, 0.0, 1.0);
  if (aP > 0.0) {
    float u = ax/W;
    float v = clamp((p.y - bY)/(tY - bY), 0.0, 1.0);
    float side = step(0.0, x);
    // page shading: gutter shadow, bulge highlight, curling outer edge
    float slope = (gcurve(x + 0.003) - gcurve(x - 0.003))/0.006*sign(x + 1e-5);
    float sh = 0.86 + 0.18*clamp(slope*4.0, -1.0, 1.0)*0.5;
    sh *= 1.0 - 0.55*exp(-u/0.035) - 0.15*exp(-u/0.12);
    sh *= 0.92 + 0.08*v;
    sh *= 1.0 - 0.12*smoothstep(0.85, 1.0, u);
    vec3 paper = vec3(0.98, 0.94, 0.84)*(0.96 + 0.05*vnoise(p*420.0));
    // aged tone toward the edges
    paper = mix(paper, vec3(0.90, 0.80, 0.62), smoothstep(0.80, 1.0, u)*0.35 + smoothstep(0.12, 0.0, v)*0.2 + smoothstep(0.9, 1.0, v)*0.2);
    // text
    float uu = pow(u, 1.06);
    uu = side > 0.5 ? uu : 1.0 - uu;
    vec3 tx = textInk(uu, v, side, px);
    vec3 inkC = mix(vec3(0.17, 0.14, 0.12), vec3(0.62, 0.07, 0.06), tx.y);
    vec3 c = mix(paper, inkC, tx.x*0.58);
    // illuminated initial: crimson field, gold frame, gold swirl
    if (tx.z > 0.0) {
      float cu = (uu - 0.135)/0.04, cv = (v - 0.865)/0.04;
      float fr = max(abs(cu), abs(cv));
      vec3 ic = vec3(0.55, 0.05, 0.07);
      float sw = abs(length(vec2(cu, cv) - vec2(0.15, 0.1)) - 0.45);
      ic = mix(ic, vec3(0.95, 0.75, 0.35), smoothstep(0.12, 0.05, sw)*step(-0.2, cu));
      ic = mix(ic, vec3(0.95, 0.75, 0.35), smoothstep(0.8, 0.86, fr));
      ic = mix(ic, vec3(0.20, 0.35, 0.55), smoothstep(0.08, 0.0, abs(cv + cu*0.2 + 0.35))*smoothstep(0.7, 0.4, abs(cu))*0.0);
      c = mix(c, ic, smoothstep(1.0, 0.9, fr));
    }
    c *= sh;
    // spine crease
    c *= 1.0 - 0.6*smoothstep(0.006, 0.0, ax);
    // light falling on the pages from the glory above, glowing with the music
    float lift = (0.10 + 0.05*sin(t*0.5) + play*(0.18*bass + 0.12*beat))*exp(-u/0.4)*(0.5 + 0.5*v);
    c += vec3(1.0, 0.82, 0.5)*lift;
    acc = over(acc, vec4(c*aP, aP));
  }
  // ---------- satin ribbon ----------
  {
    float yTop = botY(0.0) + 0.04, yEnd = -0.395;
    float sway = 0.006*sin(t*0.7) + 0.004*bass;
    float cx = 0.014 + 0.016*sin((p.y - yTop)*7.0 + 0.4) * smoothstep(yTop, yTop - 0.08, p.y) + sway*smoothstep(yTop - 0.05, yEnd, p.y);
    float hw = 0.0105;
    float dx = p.x - cx;
    float d = max(abs(dx) - hw, max(p.y - yTop, yEnd - p.y));
    // forked (swallow-tail) end
    float notch = (yEnd + 0.022 - p.y)*0.55 - abs(dx);
    d = max(d, notch);
    float a = clamp(0.5 - d/px, 0.0, 1.0);
    if (a > 0.0) {
      float dslope = 0.016*7.0*cos((p.y - yTop)*7.0 + 0.4);
      float w = dx/hw;
      float sheen = pow(max(1.0 - abs(w - 0.4*dslope*2.0), 0.0), 3.0);
      vec3 rc = vec3(0.45, 0.03, 0.06)*(0.6 + 0.4*(1.0 - w*w));
      rc += vec3(1.0, 0.35, 0.35)*sheen*0.35*(0.6 + 0.4*sin(p.y*30.0 + 1.0));
      rc *= 0.85 + 0.15*sin(w*PI*6.0)*0.3;
      // ribbon tucked into the gutter fades into it
      rc *= mix(0.55, 1.0, smoothstep(bY + 0.02, bY - 0.01, p.y));
      acc = over(acc, vec4(rc*a, a));
    }
  }

  // ---------- rays of light rising from the pages ----------
  vec2 O = vec2(0.0, Y0 - 0.03);
  vec2 rq = p - O;
  float r = length(rq);
  float th2 = atan(rq.x, rq.y + 1e-4);
  float above = smoothstep(-0.01, 0.05, p.y - tY);
  float fan = smoothstep(1.45, 0.55, abs(th2));
  float n1 = vnoise(vec2(th2*13.0, t*0.10));
  float n2 = vnoise(vec2(th2*29.0 + 5.0, -t*0.16));
  float rays = n1*n1*n1*0.9 + n2*n2*n2*n2*0.7;
  float sp = spec(0.03 + 0.85*clamp(abs(th2)/1.3, 0.0, 1.0));
  float fall = exp(-r/(0.15 + 0.05*en + 0.03*beat))*smoothstep(0.48, 0.30, r);
  float rayI = rays*fan*fall*above*(0.65 + 0.2*sin(t*0.37) + play*(1.1*sp + 0.35*beat));
  vec3 light = mix(vec3(1.0, 0.78, 0.42), vec3(1.0, 0.96, 0.85), clamp(rays, 0.0, 1.0))*rayI*1.2;
  // glow above the gutter
  vec2 gq = (p - vec2(0.0, topY(0.0) + 0.035))*vec2(0.55, 1.0);
  light += vec3(1.0, 0.86, 0.55)*(exp(-length(gq)/0.05)*0.35 + exp(-length(gq)/0.11)*0.14)*(0.8 + 0.15*sin(t*0.6) + play*(0.5*bass + 0.3*beat))*above;
  // drifting motes
  {
    vec2 mq = p*vec2(20.0, 14.0) + vec2(0.0, -t*0.35);
    vec2 cell = floor(mq); vec2 f = fract(mq) - 0.5;
    float h = hash12(cell);
    vec2 off = vec2(hash12(cell + 7.1), hash12(cell + 3.3)) - 0.5;
    off.x += 0.15*sin(t*0.8 + h*20.0);
    float m = smoothstep(0.09, 0.0, length(f - off*0.7))*step(0.72, h);
    light += vec3(1.0, 0.85, 0.5)*m*fan*above*exp(-r/0.25)*(0.6 + 0.4*sin(t*2.0 + h*30.0))*(0.8 + 0.6*play*en);
  }
  light *= edge*smoothstep(0.50, 0.30, length((p - vec2(0.0, 0.0))*vec2(0.85, 1.0)));

  light = 1.0 - exp(-light*1.2);
  vec3 rgb = acc.rgb + light*(1.0 - acc.a*0.5);
  rgb = min(rgb, vec3(1.0));
  gl_FragColor = vec4(rgb*uDim, clamp(acc.a, 0.0, 1.0));
}
