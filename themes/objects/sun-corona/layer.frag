// Sun Corona — granulated sun, spectrum-shaped corona, prominences on beats.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
const mat2 M = mat2(0.8,0.6,-0.6,0.8);
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=M*p*2.02+3.1; a*=0.5; } return s/0.875; }
vec3 bb(float x){   // black-body-ish ramp 0..1
  return clamp(vec3(1.0, 0.25 + 0.75*x, 0.02 + 0.9*x*x*x)*(0.2 + 1.2*x), 0.0, 4.0);
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  float t = uTime;
  float R = 0.165*(1.0 + 0.02*uBass);
  float r = length(p);
  float th = atan(p.y, p.x + (r < 1e-5 ? 1e-5 : 0.0));
  vec2 dir = p/max(r, 1e-5);
  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // --- corona: angular streamers, length shaped by the (mirrored) spectrum
  float u = abs(th)/PI;
  float lv = texture2D(uSpectrum, vec2(0.03 + u*0.9, 0.5)).r;
  float idle = 0.25 + 0.1*sin(th*3.0 + t*0.2);
  float L = mix(idle, 0.2 + 0.9*lv, uPlaying);
  vec2 cw = dir*2.6;
  float st = noise(cw*1.8 + vec2(t*0.08, -t*0.05)) ;
  float st2 = noise(cw*4.5 - vec2(t*0.11, t*0.07));
  float streak = 0.55 + 0.6*st + 0.35*st2;
  float h = max(r - R, 0.0);
  float corona = exp(-h/(0.020 + 0.055*L*streak)) * (0.55 + 0.35*streak) + exp(-h/0.08)*0.22;
  corona *= 0.8 + 0.5*uBeat*uPlaying;
  float win = smoothstep(0.48, 0.34, r);
  vec3 cc = mix(vec3(1.0,0.55,0.12), vec3(1.0,0.85,0.55), exp(-h/0.03));
  col += cc*corona*win*1.1;
  a += corona*0.35*win;

  // --- prominences: plasma loops standing on the limb; they flare on beats
  float slot = floor(t/6.0);
  {
    float fi = floor((th+PI)*(2.0/PI));
    float pa = (fi+0.50)*PI*0.5-PI + (hash(vec2(fi, slot))-0.5)*0.36;
    pa += 0.15*sin(t*0.2 + fi);
    vec2 foot = vec2(cos(pa), sin(pa))*R;
    float life = sin(fract(t/6.0)*PI);
    float hgt = (0.016 + 0.018*hash(vec2(fi+3.0, slot)))*(0.5 + 0.6*life) * (1.0 + 0.45*uBeat*uPlaying + 0.35*uBass);
    vec2 fd = foot/R;
    vec2 lp = p - foot - fd*hgt*0.35;
    // loop: an arch rising from the limb, only the part outside the sun
    float lr = length(lp);
    vec2 ld = lp/max(lr, 1e-5);
    float wob = (noise(ld*2.5 + vec2(t*0.6 + fi*9.0, fi)) - 0.5)*0.010;
    float ring = abs(lr - hgt + wob);
    float out_ = smoothstep(R, R + 0.006, r);
    float knot = 0.6 + 0.6*noise(ld*5.0 + t*0.9 + fi*3.0);
    float pr = (exp(-ring/0.0035)*0.8 + exp(-ring/0.014)*0.3) * out_ * knot;
    col += vec3(1.0, 0.42, 0.12)*pr*(0.6 + 0.8*uBeat*uPlaying + 0.3*uBass)*win;
    a += pr*0.2*win;
  }

  // --- photosphere with granulation and limb darkening
  float disc = smoothstep(R+px, R-px, r);
  if (disc > 0.0) {
    float z = sqrt(max(1.0 - (r/R)*(r/R), 0.0));
    vec2 sp = p/R / (0.35 + 0.65*z);                      // fake sphere warp
    float g = fbm(sp*4.0 + vec2(t*0.05, 0.0));
    float g2 = noise(sp*9.0 - t*0.15);
    float gran = 0.65*g + 0.35*g2;
    float ld = 0.25 + 0.75*pow(z, 0.5);
    float cellg = 1.0 - abs(2.0*g2 - 1.0);                 // bright granule lanes
    float heat = clamp((0.22 + 0.62*g + 0.14*cellg)*ld*1.05 + 0.10*uBass, 0.0, 1.2);
    vec3 sc = mix(vec3(0.85,0.22,0.02), vec3(1.0,0.62,0.15), smoothstep(0.2, 0.6, heat));
    sc = mix(sc, vec3(1.0,0.93,0.72), smoothstep(0.6, 1.05, heat));
    // active regions brighten with the music
    sc += vec3(1.0,0.75,0.3)*smoothstep(0.6, 0.85, g)*(0.15 + 0.5*uMid)*z;
    // sunspot pair
    float spt = length(sp - vec2(0.35, -0.25)) ;
    sc *= 1.0 - 0.6*smoothstep(0.10, 0.05, spt + (g - 0.5)*0.06);
    sc *= 1.1;
    col = col*(1.0 - disc) + sc*disc;
    a = max(a, disc);
  }
  // inner limb glow
  col += vec3(1.0,0.7,0.35)*exp(-abs(r - R)/0.006)*0.35*win;

  col = 1.0 - exp(-col*1.25);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
