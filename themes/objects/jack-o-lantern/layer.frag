// jack-o-lantern — ribbed pumpkin (height-field SDF, finite-difference normals), carved friendly face,
// candle light inside that flickers and swells with bass / beat.
#define PI 3.14159265

const vec2 C = vec2(0.0, -0.055);   // pumpkin centre
const vec2 R = vec2(0.300, 0.235);  // pumpkin radii

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ return ppNoise(p); }
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p)-b; return length(max(d,0.0)) + min(max(d.x,d.y),0.0); }
float sdTri(vec2 p, float w, float h){ return max(-p.y, (h*abs(p.x) + w*p.y - w*h)/length(vec2(h,w))); }
float sdSegT(vec2 p, vec2 a, vec2 b, float ra, float rb){
  vec2 pa = p-a, ba = b-a; float h = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0);
  return length(pa-ba*h) - mix(ra, rb, h);
}

// longitude of the rib under p (front view of a squashed sphere)
float ribPhase(vec2 u){
  float sy = sqrt(max(1.0 - u.y*u.y, 1e-3));
  float phi = asin(clamp(u.x/sy, -1.0, 1.0));
  return 0.5 + 0.5*cos(phi*10.472);
}
// normalised radius of the lobed, socketed pumpkin outline (1 = silhouette)
float shapeR(vec2 u){
  float bump = 0.025*(ribPhase(u*vec2(0.98, 0.8)) - 0.5)*smoothstep(0.2, 0.8, abs(u.y))*smoothstep(1.0, 0.75, abs(u.y));  // lobes ripple top & bottom
  float dip  = 0.10*exp(-u.x*u.x*14.0)*smoothstep(0.0, 0.6, u.y);              // stem socket
  float dip2 = 0.05*exp(-u.x*u.x*10.0)*smoothstep(0.0,-0.6, u.y);
  return length(u) + dip + dip2 - bump;
}
float pumpkinSD(vec2 p){ return (shapeR((p - C)/R) - 1.0)*R.y; }
// height field
float H(vec2 p){
  vec2 u = (p - C)/R;
  float r = shapeR(u);
  float z = sqrt(max(1.0 - r*r, 0.0));
  float l = ribPhase(u);
  return z*(0.88 + 0.12*sqrt(l));
}
// carved face (SDF, <0 = hole)
float face(vec2 p){
  vec2 f = p - C - vec2(0.0, 0.0);
  vec2 e = vec2(abs(f.x), f.y);
  // eyes: triangles, slightly tilted inward for a friendly look
  vec2 ep = e - vec2(0.105, 0.040);
  float ca = cos(0.18), sa = sin(0.18);
  ep = vec2(ca*ep.x - sa*ep.y, sa*ep.x + ca*ep.y);
  float eyes = sdTri(ep, 0.052, 0.078) - 0.006;
  // nose
  float nose = sdTri(f - vec2(0.0, -0.025), 0.028, 0.042) - 0.004;
  // grin: crescent
  float m1 = length(f - vec2(0.0, 0.015)) - 0.165;
  float m2 = length(f - vec2(0.0, 0.105)) - 0.205;
  float mouth = max(max(m1, -m2), abs(f.x) - 0.185);
  // teeth (flesh left in the mouth)
  float teeth = sdBox(f - vec2(-0.055, -0.100), vec2(0.016, 0.020)) - 0.007;
  teeth = min(teeth, sdBox(f - vec2(0.07, -0.098), vec2(0.016, 0.022)) - 0.007);
  teeth = min(teeth, sdBox(f - vec2(0.005, -0.150), vec2(0.018, 0.020)) - 0.007);
  mouth = max(mouth, -teeth);
  return min(min(eyes, nose), mouth);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.5/uScale;
  float t = uTime;
  float pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, en = uEnergy*pl;

  // candle intensity: slow organic flicker (< 4 Hz), swells with the music
  float flick = 0.85 + 0.10*noise(vec2(t*3.3, 1.0)) + 0.05*noise(vec2(t*7.0, 4.0));
  float I = flick*(0.9 + 0.45*bass + 0.35*beat + 0.15*en);

  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // ---- soft contact shadow + warm ground spill
  vec2 sp = (p - vec2(0.0, C.y - R.y + 0.005))/vec2(0.36, 0.05);
  float shadow = exp(-dot(sp,sp)*1.6);
  a = 0.55*shadow;
  vec2 gp = (p - vec2(0.0, C.y - R.y - 0.01))/vec2(0.42, 0.07);
  col += vec3(1.0,0.45,0.1)*0.10*exp(-dot(gp,gp)*1.5)*I;

  // ---- pumpkin body
  float d = pumpkinSD(p);
  float body = smoothstep(px, -px, d);
  if (d < 0.02){
    vec2 u = (p - C)/R;
    float e = 0.0025;
    float hx = (H(p+vec2(e,0.0)) - H(p-vec2(e,0.0)))/(2.0*e);
    float hy = (H(p+vec2(0.0,e)) - H(p-vec2(0.0,e)))/(2.0*e);
    vec3 n = normalize(vec3(-hx*R.y, -hy*R.y, 1.0));
    float l = ribPhase(u);
    vec3 L = normalize(vec3(-0.55, 0.65, 0.6));
    float diff = max(dot(n, L), 0.0);
    float wrap = max(dot(n, L)*0.5 + 0.5, 0.0);
    vec3 hv = normalize(L + vec3(0.0,0.0,1.0));
    float spec = pow(max(dot(n, hv), 0.0), 28.0);
    float rim = pow(clamp(1.0 - n.z, 0.0, 1.0), 2.5);

    float sy = sqrt(max(1.0 - u.y*u.y, 1e-3));
    float phi = asin(clamp(u.x/sy, -1.0, 1.0));
    float striae = noise(vec2(phi*40.0, u.y*2.5));
    vec3 base = mix(vec3(1.0,0.36,0.035), vec3(1.0,0.48,0.07), striae*0.5)*1.1;
    base = mix(vec3(0.55,0.16,0.02), base, smoothstep(0.0, 0.28, l));      // grooves darker
    base *= 0.92 + 0.08*noise(p*60.0);

    vec3 c = base*(0.14 + 0.85*diff + 0.30*wrap*wrap + 0.18*n.z*n.z);
    c += vec3(1.0,0.85,0.6)*spec*0.35;
    c += vec3(0.40,0.28,0.70)*rim*(0.30*smoothstep(-0.02,-0.006,d) + 0.12)*smoothstep(0.0,-0.004,d);                 // cool moonlit rim
    // candle light glowing through the thin wall near the carvings
    float fd = face(p);
    float sss = exp(-max(fd,0.0)*60.0);
    c += vec3(1.0,0.40,0.04)*sss*0.45*I;
    // under-lit by the ground spill
    c += vec3(0.6,0.2,0.02)*smoothstep(-0.3,-1.0,u.y)*0.25*I;

    // ---- carving
    float hole = smoothstep(px, -px, fd);
    float wall = smoothstep(px, -px, face(p + vec2(-0.005, 0.006)));   // inner cut wall, offset
    // inside of the pumpkin, lit by the candle (hotter towards the flame at the bottom)
    vec2 cf = p - (C + vec2(0.0, -0.10));
    float hot = exp(-dot(cf*vec2(1.6,1.0), cf*vec2(1.6,1.0))*18.0);
    vec3 inner = mix(vec3(1.0,0.42,0.05)*1.5, vec3(1.0,0.82,0.42)*2.6, hot)*I;
    // candle flame seen through the mouth
    vec2 fl = p - (C + vec2(0.003*sin(t*2.3), -0.155));
    fl.x *= 1.0 + 0.15*sin(t*3.1);
    float flame = length(vec2(fl.x*(2.2 - fl.y*14.0), max(fl.y,0.0)*0.7 + min(fl.y,0.0)*1.6)) - 0.022*(0.9 + 0.2*I);
    inner += vec3(1.0,0.9,0.6)*smoothstep(0.012, -0.004, flame)*1.5;
    vec3 cut = vec3(1.0,0.66,0.26)*(0.55 + 0.45*I) * (0.8 + 0.2*noise(p*90.0));
    vec3 hc = mix(cut, inner*1.6, wall);
    c = mix(c, hc, hole);

    col = mix(col, c, body);
    a = mix(a, 1.0, body);
  }

  // ---- stem with a curly vine
  vec2 sq = p - vec2(0.0, C.y + R.y*0.86);
  sq.x -= 0.6*sq.y*sq.y + 0.06*sq.y;
  float stem = sdSegT(sq, vec2(0.0, -0.02), vec2(0.012, 0.10), 0.030, 0.019);
  stem = min(stem, length((sq - vec2(0.012, 0.10))*vec2(1.0, 1.8)) - 0.022);
  vec2 vq = p - vec2(0.065, C.y + R.y*0.92);
  float va = atan(vq.y, vq.x + 1e-5);
  float vr = 0.032 + 0.010*va;
  float vine = abs(length(vq) - vr) - 0.0045;
  vine = max(vine, -(vq.y + 0.012));
  vine = min(vine, sdSegT(p, vec2(0.02, C.y + R.y*0.95), vec2(0.06, C.y + R.y*0.92 + 0.02), 0.006, 0.004));
  float sAll = min(stem, vine);
  float sA = smoothstep(px, -px, sAll);
  if (sA > 0.0){
    float across = clamp(sq.x/0.028, -1.0, 1.0);
    vec3 sn = normalize(vec3(across, 0.2, sqrt(max(1.0 - across*across, 0.0))));
    float sd = max(dot(sn, normalize(vec3(-0.55,0.65,0.6))), 0.0);
    vec3 sc = mix(vec3(0.16,0.20,0.06), vec3(0.42,0.46,0.16), sd);
    sc *= 0.85 + 0.3*noise(vec2(sq.x*80.0, sq.y*12.0));
    sc = mix(sc, vec3(0.30,0.38,0.10)*(0.6+0.4*sd), step(stem, vine) * 0.0 + step(vine, stem));
    sc += vec3(0.45,0.30,0.75)*0.12;
    col = mix(col, sc, sA);
    a = mix(a, 1.0, sA);
  }

  // ---- glow from the carved face + warm halo
  float fdG = face(p);
  float glow = exp(-max(fdG, 0.0)*14.0)*0.35 + exp(-max(length((p-C)/vec2(1.2,1.0)) - 0.24, 0.0)*9.0)*0.18;
  glow *= I*(1.0 - body*0.85);
  float edge = max(abs(p.x), abs(p.y));
  glow *= smoothstep(0.5, 0.36, edge);
  vec3 gcol = vec3(1.0,0.48,0.10)*glow;
  col += gcol*(1.0 - a);
  a = a + (1.0 - a)*glow*0.15;

  // gentle tone-map on the light, keep alpha
  col = 1.0 - exp(-col*1.3);
  gl_FragColor = vec4(col*uDim, a);
}
