// Black Hole — tilted accretion disk, gravitationally lensed back side, photon ring.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
const float RS = 0.105;      // shadow radius
const float RIN = 0.14;     // disk inner edge (disk plane)
const float ROUT = 0.46;     // disk outer edge
vec3 temp(float x){          // 0 cool .. 1 hot
  vec3 c = mix(vec3(0.55,0.08,0.02), vec3(1.0,0.45,0.10), smoothstep(0.0,0.45,x));
  c = mix(c, vec3(1.0,0.85,0.6), smoothstep(0.4,0.8,x));
  return mix(c, vec3(0.85,0.9,1.0), smoothstep(0.8,1.0,x));
}
// emission of the disk at disk-plane radius rd and angle ph
vec3 disk(float rd, float ph, float t){
  if (rd < RIN || rd > ROUT) return vec3(0.0);
  float x = (rd - RIN)/(ROUT - RIN);
  float om = 0.9/pow(rd/RIN, 1.5);                         // Kepler-ish shear
  float spd = 0.9;
  float a = ph + t*om*spd;
  vec2 cs = vec2(cos(a), sin(a));
  float streak = noise(vec2(rd*55.0, 0.0) + cs*1.6) * 0.7 + noise(cs*rd*26.0 + rd*9.0)*0.5;
  float prof = smoothstep(0.0, 0.04, x) * pow(1.0 - x, 1.6);
  float hot = pow(1.0 - x, 2.5);
  float lv = texture2D(uSpectrum, vec2(0.03 + x*0.85, 0.5)).r;
  float I = prof*(0.45 + 0.85*streak)*(0.8 + 0.25*uBass + 0.9*lv*uPlaying);
  // relativistic beaming: the approaching side (left) is brighter and bluer
  float dop = 1.0 + 0.75*cos(ph + PI);
  return temp(clamp(hot*0.9 + 0.15*dop - 0.1 + 0.25*lv*uPlaying, 0.0, 1.0))*I*dop*1.6;
}
void main(){
  vec2 p0 = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  float t = uTime;
  // gentle tilt of the whole system
  float tilt = -0.18;
  vec2 p = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p0;
  float r = length(p);
  float ps = atan(p.y, p.x + (r < 1e-5 ? 1e-5 : 0.0));
  const float COSI = 0.21;                                // inclination (edge-on-ish)
  mediump vec3 col = vec3(0.0);
  float a = 0.0;
  float win = smoothstep(0.495, 0.43, max(abs(p0.x), abs(p0.y)));

  // faint lensing glow / einstein ring
  float er = exp(-abs(r - RS*1.6)/0.05)*0.07;
  col += vec3(0.9,0.6,0.4)*er*win;

  // --- lensed image of the far side of the disk: a ring hugging the shadow
  float rr = r - RS*1.04;
  if (rr > 0.0) {
    float sw = 0.22 + 0.78*abs(sin(ps));                  // thicker above/below, thin at the sides
    float rd = RIN + rr/(0.36*sw);
    vec3 lens = disk(rd, (ps > 0.0 ? -ps : ps), t) * (0.6 + 0.5*abs(sin(ps)));
    lens *= smoothstep(0.0, 0.004, rr);
    col += lens*win;  a += dot(lens, vec3(0.3))*0.2*win;
  }

  // --- disk plane (back half first: hidden by the shadow)
  vec2 dpos = vec2(p.x, p.y/COSI);
  float rd = length(dpos);
  float ph = atan(dpos.y, dpos.x + (rd < 1e-5 ? 1e-5 : 0.0));
  vec3 dk = disk(rd, ph, t);
  float thick = smoothstep(ROUT, ROUT*0.8, rd);
  bool front = p.y < 0.0;

  // --- shadow + photon ring
  float sh = smoothstep(RS+px, RS-px, r);
  if (!front) dk *= 1.0 - sh;
  col = col*(1.0 - sh);
  a = max(a, sh);
  float pr = abs(r - RS*1.015);
  float beat = uBeat*uPlaying;
  vec3 ring = vec3(1.0,0.85,0.65)*(exp(-pr/0.0022)*(0.9 + 0.9*beat) + exp(-pr/0.012)*(0.18 + 0.35*uBass + 0.3*beat));
  ring *= 0.8 + 0.4*cos(ps - PI);                         // brighter on the approaching side
  col += ring*win;  a += dot(ring, vec3(0.3))*0.2*win;

  // disk over everything (front half drawn over the shadow)
  col += dk*win;
  a = max(a, clamp(dot(dk, vec3(0.4)), 0.0, 1.0)*0.7*thick*win);

  // faint polar jets on strong beats
  float jet = exp(-abs(p.x)/0.004)*exp(-abs(p.y)/0.09)*smoothstep(RS, RS+0.05, abs(p.y));
  col += vec3(0.55,0.7,1.0)*jet*(0.03 + 0.3*beat + 0.1*uHigh*uPlaying)*win;

  col = 1.0 - exp(-col*1.3);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
