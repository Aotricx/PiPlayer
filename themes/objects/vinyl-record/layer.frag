// Vinyl Record — spinning record, light-catching grooves, art-tinted label, tonearm.
float sq(float x){ return x*x; }
#define PI 3.14159265
float hash(float n){ return fract(sin(n*12.9898)*43758.5453); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }

// tonearm SDF in record space (pivot-relative, rotated by arm angle)
const vec2 PIV = vec2(0.365, 0.300);
float armAngle(){ return mix(0.0, 0.42, uPlaying); }        // idle: parked; playing: on the record
float sdArm(vec2 p, out float part){
  vec2 q = rot(armAngle()) * (p - PIV);
  // parked arm points down: tube from pivot to elbow, headshell angled inward
  vec2 e = vec2(0.010, -0.385);
  vec2 hs = vec2(-0.055, -0.445);
  float tube = sdSeg(q, vec2(0.0), e) - 0.0085;
  float head = sdSeg(q, e, hs) - 0.016;
  float cw   = sdSeg(q, vec2(0.0, 0.045), vec2(0.0, 0.095)) - 0.024;  // counterweight
  float base = length(q) - 0.042;
  float d = min(min(tube, head), min(cw, base));
  part = base < min(min(tube,head),cw) ? 1.0 : (cw < min(tube,head) ? 2.0 : 0.0);
  return d;
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  vec2 C = vec2(-0.045, 0.0);
  float R = 0.355;
  vec2 q = p - C;
  float r = length(q);
  float th = atan(q.y, q.x + (r < 1e-5 ? 1e-5 : 0.0));
  float spin = uTime*3.49;                                  // 33 1/3 rpm (constant: never scale time by audio)
  vec3 art = max(uArtColor, vec3(0.06));

  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // --- soft drop shadow + art glow behind the record
  float sh = exp(-max(length(p - C - vec2(0.012,-0.018)) - R, 0.0)/0.025);
  float glow = exp(-max(r - R, 0.0)/0.035) * (0.06 + 0.25*uBass + 0.18*uBeat) * uPlaying;
  float win = smoothstep(0.5, 0.43, max(abs(p.x),abs(p.y)));
  a += sh*0.55*win;
  col += art*glow*win*1.2;  a += glow*0.1*win;

  // --- record body
  float disc = smoothstep(R+px, R-px, r);
  if (disc > 0.0) {
    float rn = r/R;
    // groove field: fine grooves + darker gaps between tracks
    float gro = 0.5 + 0.5*sin(r*1400.0 + 0.6*sin(th*3.0));
    float trackGap = 0.0;
    for (int i = 0; i < 5; i++) {
      float tr = 0.47 + float(i)*0.105 + 0.01*hash(float(i));
      trackGap += exp(-sq((rn - tr)/0.006));
    }
    float lead = smoothstep(0.955, 0.965, rn);              // lead-in, smoother
    vec3 base = vec3(0.020, 0.020, 0.024);
    // anisotropic light: grooves light up in a bow-tie perpendicular to the light
    float la = 2.25;                                        // light comes from upper-left
    float an = th - la;
    float s1 = pow(abs(sin(an)), 26.0);
    float s2 = pow(abs(sin(an + 0.35)), 6.0)*0.25;
    // the spectrum lights up rings of grooves (outer = bass .. inner = highs)
    float sx = clamp((0.94 - rn)/0.56, 0.0, 1.0);
    float sp = texture2D(uSpectrum, vec2(0.02 + sx*0.9, 0.5)).r;
    float band = (0.35 + 1.3*sp*uPlaying);
    vec3 iri = 0.5 + 0.5*cos(6.2831*(rn*1.6 + vec3(0.0, 0.33, 0.67)) + 0.7);
    vec3 sheen = mix(vec3(0.85,0.85,0.9), iri, 0.35) * (s1*0.55 + s2) * band * (0.55 + 0.45*gro);
    sheen *= (1.0 - trackGap*0.85) * (1.0 - lead*0.5);
    // small specular sparkle travelling with the beat
    sheen += vec3(1.0,0.95,0.85)*s1*exp(-sq((rn - 0.75)/0.15))*0.25*uBeat;
    vec3 rc = base + sheen + vec3(0.03)*gro*0.3;
    // bevelled outer rim
    float rim = smoothstep(R - 0.012, R - 0.002, r) * smoothstep(R + px, R - 0.004, r);
    rc += vec3(0.25,0.25,0.28)*rim*(0.4 + 0.6*sq(max(cos(th - la),0.0)));
    // run-out area between grooves and label
    float runout = smoothstep(0.42*R, 0.43*R, r) * (1.0 - smoothstep(0.455*R, 0.465*R, r));
    rc = mix(rc, base + sheen*0.4, runout*0.0 + (r < 0.465*R ? 0.6 : 0.0));

    // --- label
    float LR = 0.38*R;
    float lab = smoothstep(LR+px, LR-px, r);
    float lth = th - spin;
    vec3 lc = art*(0.75 + 0.25*cos(lth));                   // gentle shading that rotates
    lc = mix(lc, art*1.25 + 0.08, smoothstep(0.62*LR, 0.60*LR, r)*0.0);
    // printed rings + a half-moon design that shows the spin
    lc *= 1.0 - 0.35*smoothstep(0.004, 0.0, abs(r - 0.82*LR) - 0.0015);
    float half_ = smoothstep(-0.02, 0.02, sin(lth)) * smoothstep(0.55*LR, 0.53*LR, r) * smoothstep(0.17*LR, 0.19*LR, r);
    lc = mix(lc, mix(art, vec3(1.0), 0.55), half_*0.55);
    float dotm = length(vec2(cos(lth), sin(lth))*0.68*LR - q) - 0.012;
    lc = mix(lc, vec3(0.98,0.96,0.9), smoothstep(px, -px, dotm)*0.85);
    lc *= 0.85 + 0.15*smoothstep(LR, 0.6*LR, r);
    lc += vec3(1.0)*pow(max(cos(th - la), 0.0), 3.0)*0.08;
    rc = mix(rc, lc, lab);
    // spindle
    float sp1 = smoothstep(0.012+px, 0.012-px, r);
    rc = mix(rc, vec3(0.75,0.75,0.78)*(0.6+0.4*q.y/0.012), sp1);
    float hole = smoothstep(0.005+px, 0.005-px, r);
    rc = mix(rc, vec3(0.03), hole*0.6);

    col = col*(1.0 - disc) + rc*disc;
    a = mix(a, 1.0, disc);
  }

  // --- tonearm (metal), lit with SDF finite-difference normals
  float part;
  float d = sdArm(p, part);
  float aw = smoothstep(px, -px, d);
  // shadow of the arm on the record
  float pt2; float ds = sdArm(p - vec2(0.010, -0.016), pt2);
  float ash = smoothstep(0.02, -0.005, ds);
  col *= 1.0 - ash*0.6;  a = max(a, ash*0.45*win);
  if (aw > 0.0) {
    vec2 e = vec2(0.0015, 0.0);
    float pp;
    vec2 g = vec2(sdArm(p+e.xy,pp) - sdArm(p-e.xy,pp), sdArm(p+e.yx,pp) - sdArm(p-e.yx,pp));
    g = g/max(length(g), 1e-5);
    float w = part > 0.5 ? (part > 1.5 ? 0.024 : 0.042) : 0.012;
    float t = clamp(-d/w, 0.0, 1.0);
    float nz = sqrt(max(1.0 - (1.0-t)*(1.0-t), 0.0));
    vec3 n = normalize(vec3(g*(1.0 - t), nz + 0.05));
    vec3 L = normalize(vec3(-0.5, 0.6, 0.65));
    float dif = max(dot(n, L), 0.0);
    float spc = pow(max(dot(reflect(-L, n), vec3(0,0,1)), 0.0), 24.0);
    vec3 metal = part > 1.5 ? vec3(0.16,0.16,0.18) : vec3(0.62,0.63,0.66);
    if (part > 0.5 && part < 1.5) metal = vec3(0.30,0.30,0.33);
    vec3 ac = metal*(0.18 + 0.85*dif) + vec3(1.0,0.97,0.92)*spc*0.9;
    ac += art*0.08*(1.0 - dif);
    col = col*(1.0 - aw) + ac*aw;
    a = max(a, aw);
  }
  col = 1.0 - exp(-col*1.25);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
