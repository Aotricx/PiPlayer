// Ichthys — the sign of the fish: two crossing arcs drawn as a luminous gold tube, the body filled
// with deep water and moving caustic light, bubbles of light rising through it. Bass warms the gold,
// mids brighten the caustics, highs release more bubbles, beats send soft ripples outward.

#define PI  3.14159265
#define TAU 6.28318531

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz)*p3.zy); }

// fish geometry: arcs of radius R centred at (CX, -H) (upper arc) and mirrored (lower arc)
const float R  = 0.370;
const float H  = 0.242;
const float CX = -0.050;
const float W  = 0.0150;    // tube half width

// nearest-point vector to the upper arc (x = distance, yz = q - nearest)
vec3 arcUpper(vec2 q){
  vec2 C = vec2(CX, -H);
  float wr = sqrt(R*R - H*H);
  float th = atan(H, wr);                 // angle of the tail crossing seen from C
  float a0 = th - 0.40;                   // tail extension past the crossing
  float a1 = PI - th;                     // nose
  float am = 0.5*(a0 + a1), hspan = 0.5*(a1 - a0);
  vec2 v = q - C;
  float cs = cos(am), sn = sin(am);
  vec2 vr = vec2(v.x*cs + v.y*sn, -v.x*sn + v.y*cs);
  float a = atan(vr.y, vr.x + 1e-7);
  vec2 nearest;
  if (abs(a) <= hspan) nearest = C + R*v/max(length(v), 1e-5);
  else {
    vec2 e0 = C + R*vec2(cos(a0), sin(a0)), e1 = C + R*vec2(cos(a1), sin(a1));
    nearest = length(q - e0) < length(q - e1) ? e0 : e1;
  }
  vec2 dv = q - nearest;
  return vec3(length(dv), dv);
}

// tileable water caustic (after joltz0r), guarded against division by zero
float caustic(vec2 uv, float t){
  vec2 p = uv*TAU*0.9 + 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tn = t*(1.0 - (3.5/float(n + 1)));
    i = p + vec2(cos(tn - i.x) + sin(tn + i.y), sin(tn - i.y) + cos(tn + i.x));
    float sx = sin(i.x + tn), sy = cos(i.y + tn);
    sx = sign(sx)*max(abs(sx), 1e-3); sy = sign(sy)*max(abs(sy), 1e-3);
    c += 1.0/max(length(vec2(p.x/(sx/inten), p.y/(sy/inten))), 1e-4);
  }
  c /= 4.0;
  c = 1.17 - pow(max(c, 0.0), 1.4);
  return pow(abs(c), 8.0);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float play = clamp(uPlaying, 0.0, 1.0);
  float bass = uBass*play, beat = uBeat*play, en = uEnergy*play, mid = uMid*play, hi = uHigh*play;

  // gentle swim: slow bob and sway
  vec2 q = p - vec2(0.0, 0.004*sin(t*0.5));
  q.y += 0.006*sin(q.x*9.0 - t*1.2)*smoothstep(-0.1, 0.3, q.x);

  vec3 A = arcUpper(q);
  vec3 B = arcUpper(vec2(q.x, -q.y)); B.z = -B.z;
  vec3 N = A.x < B.x ? A : B;
  float d = N.x - W;

  // body interior (lens between the two circles)
  float body = max(length(q - vec2(CX, -H)) - R, length(q - vec2(CX, H)) - R);
  float bodyA = smoothstep(px*0.5, -px*0.5, body);

  mediump vec3 col = vec3(0.0); float a = 0.0;

  // ---------- water inside the fish ----------
  if (body < 0.01) {
    float depth = clamp((q.y + 0.13)/0.26, 0.0, 1.0);
    vec3 water = mix(vec3(0.0, 0.05, 0.10), vec3(0.0, 0.22, 0.32), depth);
    float c1 = caustic(q*2.6, t*0.35);
    float c2 = caustic(q*3.4 + vec2(3.7, 1.3), t*0.27 + 10.0);
    float cs = clamp(c1*0.8 + c2*0.45, 0.0, 1.5);
    cs = cs*cs*1.3;
    water += vec3(0.30, 0.85, 1.0)*cs*(1.1 + 0.8*depth + 1.2*mid);
    // shafts of light from above
    float shaft = 0.5 + 0.5*sin(q.x*22.0 + q.y*8.0 + sin(t*0.3)*2.0);
    water += vec3(0.15, 0.40, 0.45)*shaft*shaft*depth*0.35;
    // rising bubbles of light
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 bq = q*vec2(16.0 + fk*8.0) + vec2(fk*5.3, -t*(0.35 + 0.15*fk));
      vec2 cell = floor(bq); vec2 f = fract(bq) - 0.5;
      float hr = hash12(cell + fk*31.0);
      vec2 off = (hash22(cell + 9.0) - 0.5)*0.5;
      off.x += 0.12*sin(t*1.3 + hr*20.0);
      float br = 0.08 + 0.10*hash12(cell + 4.0);
      float bl = length(f - off);
      float bub = smoothstep(br, br*0.7, bl)*smoothstep(0.0, br, bl)*0.6 + smoothstep(br*0.35, 0.0, length(f - off - vec2(-0.35, 0.4)*br));
      water += vec3(0.75, 0.95, 1.0)*bub*step(0.80 - 0.25*hi, hr)*(0.35 + 0.5*hi);
    }
    // inner shading near the rim (glass thickness) + a curved glass sheen along the top
    water *= 0.65 + 0.35*smoothstep(0.0, -0.05, body);
    float sheen = length(q - vec2(CX - 0.02, -H - 0.035)) - (R - 0.030);
    water += vec3(0.7, 0.9, 1.0)*0.18*smoothstep(0.018, 0.0, abs(sheen))*smoothstep(-0.25, 0.05, q.x)*smoothstep(0.22, 0.0, q.x);
    col = water; a = bodyA*0.92;
    col *= a;
  }

  // ---------- ripples spreading outward on beats ----------
  float rr = length(q - vec2(0.0, 0.0));
  float rip = 0.5 + 0.5*sin(rr*55.0 - t*3.2);
  rip = pow(rip, 4.0)*exp(-rr*4.0)*smoothstep(0.47, 0.32, rr)*smoothstep(0.18, 0.26, rr)*(0.03 + 0.20*beat + 0.08*bass)*(1.0 - bodyA);
  vec3 glow = vec3(0.25, 0.80, 0.90)*rip;
  // ambient water glow around the fish
  glow += vec3(0.05, 0.35, 0.45)*exp(-max(body, 0.0)/0.045)*(0.25 + 0.3*en)*(1.0 - bodyA);
  // a few free bubbles rising outside
  {
    vec2 bq = p*12.0 + vec2(0.0, -t*0.45);
    vec2 cell = floor(bq); vec2 f = fract(bq) - 0.5;
    float hr = hash12(cell + 77.0);
    vec2 off = (hash22(cell + 21.0) - 0.5)*0.5;
    float br = 0.05 + 0.05*hash12(cell + 5.0);
    float bub = smoothstep(0.035, 0.0, abs(length(f - off) - br))*0.6 + smoothstep(br*0.6, 0.0, length(f - off - vec2(-0.3, 0.3)*br));
    glow += vec3(0.6, 0.9, 1.0)*bub*step(0.90 - 0.12*hi, hr)*smoothstep(0.42, 0.20, length(p))*(0.25 + 0.4*hi)*(1.0 - bodyA);
  }

  // ---------- gold tube outline ----------
  float ta = smoothstep(px*0.5, -px*0.5, d);
  float tubeGlow = exp(-max(d, 0.0)/(0.016 + 0.012*bass))*(0.35 + 0.15*sin(t*0.7) + 0.55*bass + 0.35*beat);
  glow += vec3(1.0, 0.70, 0.30)*tubeGlow*(1.0 - ta);
  if (d < px) {
    vec2 nxy = N.yz/W;
    float l2 = dot(nxy, nxy);
    vec3 n = normalize(vec3(nxy, sqrt(max(1.0 - l2, 0.0)) + 0.05));
    vec3 Rv = vec3(2.0*n.z*n.x, 2.0*n.z*n.y, 2.0*n.z*n.z - 1.0);
    float sky = smoothstep(-0.5, 0.9, Rv.y);
    vec3 env = mix(vec3(0.30, 0.16, 0.05), vec3(1.35, 1.10, 0.82), sky);
    env += vec3(1.5, 1.3, 1.0)*pow(max(dot(normalize(Rv), normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 24.0);
    // travelling glint along the tube
    float glint = exp(-pow((q.x - (fract(t/7.0)*0.9 - 0.45))/0.03, 2.0));
    vec3 gold = vec3(1.0, 0.74, 0.36)*env*(0.95 + 0.25*bass) + vec3(1.0, 0.85, 0.6)*glint*(0.5 + hi);
    col = mix(col, gold, ta);
    a = max(a, ta);
  }

  glow *= smoothstep(0.49, 0.42, max(abs(p.x), abs(p.y)));
  vec3 rgb = col + glow*(1.0 - a);
  rgb = 1.0 - exp(-rgb*1.2);
  float alpha = a + (1.0 - a)*clamp(max(glow.r, max(glow.g, glow.b))*0.3, 0.0, 1.0);
  gl_FragColor = vec4(rgb*uDim, alpha);
}
