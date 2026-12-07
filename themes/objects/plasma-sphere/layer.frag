// Plasma Sphere — glass globe with electric filaments driven by the spectrum.
float sq(float x){ return x*x; }
#define PI 3.14159265
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f); return mix(hash1(i), hash1(i+1.0), f); }
float angd(float a, float b){ float d = mod(a - b + PI, 2.0*PI) - PI; return d; }
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  vec2 C = vec2(0.0, 0.035);
  float R = 0.33;
  vec2 q = p - C;
  float r = length(q);
  float th = atan(q.y, q.x + (r < 1e-5 ? 1e-5 : 0.0));
  float t = uTime;
  float act = mix(0.45, 1.0, uPlaying);
  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // --- base (dark lacquered stand)
  vec2 b = p - vec2(0.0, -0.355);
  float wB = mix(0.10, 0.16, clamp((-b.y + 0.045)/0.09, 0.0, 1.0));
  float dB = max(abs(b.x) - wB, abs(b.y) - 0.045);
  dB = min(dB, length(vec2(b.x, (b.y+0.045)*3.0)) - 0.16*1.0) ;
  dB = max(dB, -b.y - 0.045); dB = max(dB, b.y - 0.045);
  float base = smoothstep(px, -px, dB);
  vec3 bc = vec3(0.035,0.03,0.045) + vec3(0.25,0.22,0.3)*exp(-abs(b.y - 0.04)/0.004)*0.6;
  bc += vec3(0.9,0.4,1.0)*exp(-abs(b.y-0.045)/0.01)*(0.15 + 0.3*uBass)*smoothstep(0.12,0.0,abs(b.x));
  bc += vec3(0.2)*pow(max(1.0 - abs(b.x + 0.05)/0.04, 0.0), 3.0)*0.3;
  col = bc*base;  a = base;

  float glass = smoothstep(R+px, R-px, r);
  if (glass > 0.0) {
    // interior: deep violet gas, brighter towards the centre
    vec3 ic = vec3(0.03, 0.01, 0.07) + vec3(0.25, 0.05, 0.35)*exp(-r*r*18.0)*(0.5 + 0.5*uEnergy);
    float fil = 0.0, core = 0.0;
    vec3 fc = vec3(0.0);
    for (int i = 0; i < 10; i++) {
      float fi = float(i);
      float lv = texture2D(uSpectrum, vec2(0.04 + fi/10.0*0.9, 0.5)).r;
      float strength = mix(0.55 + 0.25*sin(t*0.7 + fi*2.1), 0.25 + 1.2*lv, uPlaying);
      // drifting root angle
      float base0 = fi*(2.0*PI/10.0) + 0.6*sin(t*0.13 + fi*1.7) + 0.4*(n1(t*0.25 + fi*7.3) - 0.5);
      // jagged path towards the glass
      float jag = (n1(r*22.0 - t*4.5 + fi*13.0) - 0.5)*0.55 + (n1(r*55.0 + t*9.0 + fi*5.0) - 0.5)*0.22;
      float ta = base0 + jag*smoothstep(0.03, 0.2, r)*act + 0.3*r*sin(t*0.9 + fi);
      float dd = abs(angd(th, ta))*r;                           // arc distance to filament
      float w = (0.0022 + 0.0025*strength)*(1.0 + 0.6*uBeat);
      float reach = smoothstep(R*1.02, R*0.94, r);
      float f = (exp(-dd/w)*0.9 + exp(-dd/(w*6.0))*0.22)*strength*reach*smoothstep(0.035, 0.06, r);
      // fork near the glass
      float fork = abs(angd(th, ta + 0.12*sin(fi*3.1 + t)))*r;
      f += exp(-fork/w)*0.5*strength*smoothstep(0.6*R, 0.85*R, r)*reach;
      fil += f;
      // bright contact spot where it touches the glass
      float tip = length(q - vec2(cos(ta), sin(ta))*R*0.985);
      core += exp(-tip/0.012)*strength*0.6;
    }
    vec3 hot = vec3(1.0, 0.8, 1.0);
    vec3 mag = vec3(0.95, 0.25, 1.0);
    vec3 blu = vec3(0.35, 0.35, 1.0);
    vec3 fcol = mix(mix(hot, mag, smoothstep(0.03, 0.15, r)), blu, smoothstep(0.18, 0.33, r));
    ic += fcol*fil*0.85;
    ic += mix(mag, hot, 0.4)*core;
    // central electrode
    float er = 0.045*(1.0 + 0.12*uBass);
    float el = smoothstep(er+px, er-px, r);
    vec3 ec = mix(vec3(1.0,0.85,1.0), vec3(0.85,0.3,1.0), smoothstep(0.0, er, r));
    ec += vec3(1.0)*pow(max(1.0 - length(q - vec2(-0.015,0.015))/er, 0.0), 3.0)*0.6;
    ic = mix(ic, ec*(1.2 + 0.8*uBeat), el);
    ic += vec3(1.0,0.5,1.0)*exp(-max(r - er, 0.0)/0.03)*(0.35 + 0.6*uBass + 0.4*uBeat);
    // glass: fresnel rim and a curved window reflection
    float fr = pow(clamp(r/R, 0.0, 1.0), 6.0);
    ic += vec3(0.5,0.45,0.9)*fr*0.35;
    ic += vec3(0.85,0.8,1.0)*exp(-(R - r)/0.004)*0.45;
    vec2 hq = q - vec2(-0.12, 0.14);
    float hl = exp(-sq(length(hq*vec2(1.0, 1.6))/0.06));
    float arc = exp(-sq((length(q - vec2(0.03,-0.03)) - 0.27)/0.008)) * smoothstep(0.2, -0.2, q.x + q.y*0.3) * step(q.y, 0.1) * step(-0.25, q.y);
    ic += vec3(1.0)*hl*0.25 + vec3(0.9,0.9,1.0)*arc*0.12;
    col = mix(col, ic, glass);
    a = mix(a, 0.82 + 0.18*clamp(fil, 0.0, 1.0), glass);
  }
  // outer haze (fades well before the square edge)
  float halo = exp(-max(r - R, 0.0)/0.03)*(1.0 - glass)*(0.10 + 0.25*uEnergy + 0.2*uBeat);
  float win = smoothstep(0.48, 0.38, r);
  col += vec3(0.75,0.3,1.0)*halo*win;  a += halo*0.1*win;

  col = 1.0 - exp(-col*1.3);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
