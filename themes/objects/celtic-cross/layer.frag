// Celtic Cross — a gold high cross with ring, flared arms and stepped base. Its faces carry
// over-under interlace (plaitwork) in gold ribbon on emerald enamel; light pulses run along the
// ribbons, ripples spread from the central boss on each beat, and every arm glows with its own
// part of the spectrum. Idle: a slow glint sweeps the gold.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float spec(float x){ return texture2D(uSpectrum, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }

const float CY = 0.085;     // centre of the ring / crossing
const float HW = 0.049;     // beam half width
const float RM = 0.176;     // ring mid radius
const float RT = 0.030;     // ring half thickness
const float RIM = 0.0105;   // raised border width
const float PI = 3.14159265;

float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b - a)/k, 0.0, 1.0); return mix(b, a, h) - k*h*(1.0 - h); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdTrapezoid(vec2 p, float r1, float r2, float he){
  vec2 k1 = vec2(r2, he), k2 = vec2(r2 - r1, 2.0*he);
  p.x = abs(p.x);
  vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
  vec2 cb = p - k1 + k2*clamp(dot(k1 - p, k2)/dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s*sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float sdBeams(vec2 p){
  vec2 q = p - vec2(0.0, CY);
  float fv = HW + 0.017*smoothstep(0.13, 0.245, q.y) + 0.012*smoothstep(-0.30, -0.44, q.y);
  float dv = sdBox(vec2(q.x, q.y + 0.099), vec2(fv - 0.004, 0.351 - 0.004)) - 0.004;
  float fh = HW + 0.017*smoothstep(0.13, 0.245, abs(q.x));
  float dh = sdBox(q, vec2(0.252 - 0.004, fh - 0.004)) - 0.004;
  return smin(dv, dh, 0.022);
}
float sdRing(vec2 p){ return abs(length(p - vec2(0.0, CY)) - RM) - RT; }
float sdBase(vec2 p){ return sdTrapezoid(p - vec2(0.0, -0.405), 0.118, 0.086, 0.040) - 0.003; }
float sdAll(vec2 p){ return min(min(sdBeams(p), sdRing(p)), sdBase(p)); }

// Interlace band: over-under plait across |u| <= 1 with rounded turn-backs at the borders
// (border crossings at u = +-1, v even), so it reads as true Celtic knotwork.
// returns (height, ribbon coverage, along-coordinate, family)
vec4 knotBand(vec2 uv, float aa){
  const float W = 0.36;            // ribbon half width (uv units)
  const float G = 0.10;            // gap where a ribbon passes under another
  float au = abs(uv.x);
  if (au > 0.5) {
    float v0 = 2.0*floor(uv.y*0.5 + 0.5);
    vec2 w = vec2(au, uv.y - v0);
    float dd = abs(length(w) - 0.7071);
    float h = 1.0 - (dd/W)*(dd/W);
    return vec4(h, smoothstep(W + aa, W - aa, dd), v0 + atan(w.y, w.x)*0.7, 2.0);
  }
  vec2 r = vec2(uv.x + uv.y, uv.x - uv.y)*0.5;
  vec2 f = (fract(r) - 0.5)*1.41421;
  vec2 c = floor(r);
  float aOver = step(mod(c.x + c.y, 2.0), 0.5);
  float dA = abs(f.x), dB = abs(f.y);
  float hA = 1.0 - (dA/W)*(dA/W), hB = 1.0 - (dB/W)*(dB/W);
  float mA = smoothstep(W + aa, W - aa, dA), mB = smoothstep(W + aa, W - aa, dB);
  vec4 o;
  if (aOver > 0.5) {
    float vis = smoothstep(W + G - aa, W + G + aa, dA);
    float hb = hB*mix(0.35, 1.0, smoothstep(W + G, W + G + 0.4, dA));
    float ha = hA*(1.0 + 0.2*(1.0 - smoothstep(0.0, 0.7, dB)));
    o = (mA > 0.5 || mB*vis < 0.5) ? vec4(ha, mA, r.y*1.41421, 0.0) : vec4(hb, mB*vis, r.x*1.41421, 1.0);
  } else {
    float vis = smoothstep(W + G - aa, W + G + aa, dB);
    float ha = hA*mix(0.35, 1.0, smoothstep(W + G, W + G + 0.4, dB));
    float hb = hB*(1.0 + 0.2*(1.0 - smoothstep(0.0, 0.7, dA)));
    o = (mB > 0.5 || mA*vis < 0.5) ? vec4(hb, mB, r.x*1.41421, 1.0) : vec4(ha, mA*vis, r.y*1.41421, 0.0);
  }
  return o;
}

// environment-lit gold
vec3 goldShade(vec3 n, float bright){
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float env = 0.10 + 0.95*smoothstep(-0.35, 0.95, R.y + 0.25*R.x);
  env += 0.9*pow(max(dot(R, normalize(vec3(-0.45, 0.6, 0.65))), 0.0), 24.0);
  env += 0.35*pow(max(dot(R, normalize(vec3(0.6, 0.2, 0.75))), 0.0), 8.0);
  vec3 base = vec3(1.0, 0.74, 0.32);
  return base*env*bright + vec3(1.0, 0.92, 0.75)*pow(max(dot(R, normalize(vec3(-0.45, 0.6, 0.65))), 0.0), 120.0)*0.8;
}

void main(){
  vec2 p0 = (gl_FragCoord.xy - uCenter)/uScale;
  const float ZOOM = 1.1;
  vec2 p = p0/ZOOM - vec2(0.0, 0.055);
  float px = 1.5/(uScale*ZOOM);
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float en = uEnergy*play, beat = uBeat*play, bass = uBass*play;
  float edge = smoothstep(0.495, 0.40, max(abs(p0.x), abs(p0.y)));
  vec2 c = vec2(0.0, CY);
  vec2 q = p - c;
  float dist = length(q);

  float dB = sdBeams(p), dR = sdRing(p), dBa = sdBase(p);
  float d = min(min(dB, dR), dBa);
  float A = clamp(0.5 - d/px, 0.0, 1.0);

  // ---- aura behind the cross (additive), plus a soft contact shadow for bright backdrops
  float aura = exp(-dist/0.15)*0.20 + exp(-max(d, 0.0)/0.04)*0.05;
  aura *= (0.75 + 0.12*sin(t*0.6) + play*(0.45*en + 0.35*beat));
  vec3 back = (vec3(1.0, 0.72, 0.30)*aura + vec3(0.10, 0.55, 0.30)*exp(-dist/0.22)*0.08*(1.0 + en))*edge;
  float shA = 0.35*smoothstep(0.03, -0.01, sdAll(p + vec2(-0.010, 0.014)))*(1.0 - A);

  mediump vec3 col = vec3(0.0);
  if (A > 0.0) {
    vec2 e = vec2(0.0015, 0.0);
    vec2 g = vec2(sdAll(p + e.xy) - sdAll(p - e.xy), sdAll(p + e.yx) - sdAll(p - e.yx));
    g /= max(length(g), 1e-5);
    float inner = -d;

    // glint sweep (idle shimmer) + spectrum by distance from centre
    float sweep = exp(-pow((p.x + p.y*0.6) - (mod(t*0.11, 2.4) - 1.2), 2.0)/0.004);
    float band = spec(0.04 + dist*1.9);
    float ripple = beat*exp(-pow(dist - (1.0 - beat)*0.42, 2.0)/0.0012);

    if (inner < RIM) {
      // raised, rounded border moulding
      float x = inner/RIM;
      float slope = cos(x*PI)*1.3;
      vec3 n = normalize(vec3(g*slope, 1.0));
      col = goldShade(n, 1.0);
      col *= 0.55 + 0.45*smoothstep(0.0, 0.25, x)*smoothstep(1.0, 0.8, x) + 0.25;
      col += vec3(1.0, 0.9, 0.7)*sweep*0.35;
      col += vec3(1.0, 0.82, 0.5)*(play*band*0.35 + ripple*0.8)*0.6;
    } else if (dBa < 0.0 && dBa < dB) {
      // base: plain hammered gold with two engraved steps
      vec3 n = normalize(vec3(g*0.15 + vec2(0.0, -0.05), 1.0));
      col = goldShade(n, 1.05);
      float grooveY = abs(p.y + 0.405) - 0.012;
      col *= 0.6 + 0.4*smoothstep(0.0, 0.003, abs(grooveY));
      col += vec3(1.0, 0.9, 0.7)*sweep*0.25;
    } else if (dist < 0.050) {
      // central boss: gold dome with a ring of beads
      vec3 n;
      if (dist < 0.036) {
        vec2 bq = q/0.036;
        n = normalize(vec3(bq*0.9, sqrt(max(1.0 - dot(bq, bq), 0.0)) + 0.1));
        col = goldShade(n, 1.15);
        // garnet heart of the boss, it glows with the bass
        float gem = smoothstep(0.016, 0.013, dist);
        vec3 gn = normalize(vec3(q/0.016*0.8, 1.0));
        vec3 garnet = vec3(0.55, 0.03, 0.06)*(0.5 + 0.8*max(dot(gn, normalize(vec3(-0.4, 0.6, 0.7))), 0.0));
        garnet += vec3(1.0, 0.3, 0.25)*pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), gn), normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 40.0);
        garnet += vec3(1.0, 0.15, 0.1)*(0.15 + 0.6*bass + 0.5*beat)*smoothstep(0.016, 0.0, dist);
        col = mix(col*smoothstep(0.016, 0.019, dist)*1.0 + col*0.4*(1.0 - smoothstep(0.016, 0.019, dist)), garnet, gem);
      } else {
        float ang = atan(q.y, q.x);
        float sector = (ang/(2.0*PI) + 0.5)*16.0;
        vec2 bp = vec2((fract(sector) - 0.5)*2.0*PI*0.043/16.0, dist - 0.043);
        float br = length(bp)/0.0052;
        if (br < 1.0) { n = normalize(vec3(normalize(bp + 1e-5)*br*1.2, sqrt(max(1.0 - br*br, 0.0)))); col = goldShade(vec3(n.x*cos(ang) - n.y*sin(ang), n.x*sin(ang) + n.y*cos(ang), n.z), 1.0); }
        else col = vec3(0.03, 0.08, 0.05);
      }
      col += vec3(1.0, 0.9, 0.7)*sweep*0.3;
    } else {
      // interlace field: plait in beam space or along the ring (polar)
      bool onRing = dR < dB - 0.002;
      vec2 uv; float P;
      float ang = atan(q.y, q.x);
      vec2 rdir = q/max(dist, 1e-5), tdir = vec2(-rdir.y, rdir.x);
      bool vert = abs(q.x) < abs(q.y);
      if (onRing) { P = 2.0*PI*RM/64.0; uv = vec2(dist - RM, ang*RM)/P; }
      else if (vert) { P = 0.0335; uv = q/P; }
      else { P = 0.0335; uv = q.yx/P; }
      float aa = px/P;
      vec4 pl = knotBand(uv, aa);
      float hx = knotBand(uv + vec2(0.05, 0.0), aa).x, hy = knotBand(uv + vec2(0.0, 0.05), aa).x;
      vec2 hg = vec2(hx - pl.x, hy - pl.x)/0.05;
      if (onRing) hg = hg.x*rdir + hg.y*tdir;
      else if (!vert) hg = hg.yx;
      vec3 nr = normalize(vec3(-hg*0.22, 1.0));
      vec3 ribbon = goldShade(nr, 0.95)*(0.55 + 0.45*clamp(pl.x, 0.0, 1.2));
      // emerald enamel in the recesses, shadowed beside the ribbons
      float en2 = vnoise(p*90.0);
      vec3 enamel = vec3(0.01, 0.20, 0.11)*(0.7 + 0.3*en2);
      enamel += vec3(0.10, 0.55, 0.32)*0.18*smoothstep(0.5, 1.0, vnoise(p*25.0 + 7.0));
      float ao = smoothstep(0.0, 0.35, 1.0 - pl.y);
      enamel *= 0.55 + 0.45*ao;
      enamel += vec3(0.2, 0.7, 0.45)*0.12*pow(max(1.0 - inner/0.06, 0.0), 2.0);
      col = mix(enamel, ribbon, pl.y);
      // shade near the border (recess wall)
      col *= mix(0.45, 1.0, smoothstep(RIM, RIM + 0.006, inner));
      // light running along the ribbons
      float flow = pow(0.5 + 0.5*sin(pl.z*0.9 - t*1.3 + pl.w*2.1), 6.0);
      float glow = (0.12 + 0.08*sin(t*0.5))*flow + play*(1.4*band + 0.4*en)*flow + ripple*1.6 + play*band*0.15;
      col += vec3(1.0, 0.88, 0.62)*glow*pl.y*clamp(pl.x, 0.3, 1.0);
      col += vec3(0.3, 1.0, 0.6)*ripple*0.25*(1.0 - pl.y);
      col += vec3(1.0, 0.9, 0.7)*sweep*0.22*pl.y;
    }
    col = 1.0 - exp(-col*1.3);
  }
  vec3 rgb = col*A + back*(1.0 - A);
  float a = A + shA;
  gl_FragColor = vec4(rgb*uDim, clamp(a, 0.0, 1.0));
}
