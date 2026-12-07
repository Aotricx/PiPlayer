// Autumn Leaves — golden-hour forest bokeh with tumbling maple leaves.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<3;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s + 0.03125; }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
// maple leaf: polar outline with 5 pointed lobes + stem. v in leaf space (unit ~ leaf size)
float maple(vec2 v){
  v.y += 0.12;
  float r = length(v);
  float a = atan(v.x, v.y + 1e-5);                       // 0 = up
  float lobes = 0.5 + 0.5*cos(a*5.0);
  float teeth = 0.05*pow(abs(sin(a*20.0)), 0.6);
  float big = mix(1.0, 0.55, smoothstep(1.6, 2.6, abs(a)));
  float R = (0.58 + 0.42*pow(lobes, 1.3))*big - teeth;
  R *= 1.0 - 0.5*smoothstep(2.6, 3.14, abs(a));          // notch at the stem
  float d = r - R*0.5;
  float stem = max(abs(v.x) - 0.02, max(v.y + 0.42, -v.y - 0.05));
  return min(d, stem);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  float t = uTime;
  // --- warm forest backdrop: blurred trunks + canopy glow
  mediump vec3 col = mix(vec3(0.20,0.08,0.03), vec3(0.75,0.40,0.12), smoothstep(-0.2, 0.5, q.y));
  vec2 sun = vec2(0.25*uRes.x/m, 0.30);
  float sd = length(q - sun);
  col += vec3(1.0,0.75,0.35)*exp(-sd/0.35)*0.7 + vec3(1.0,0.9,0.6)*exp(-sd/0.08)*0.5;
  float canopy = fbm(q*2.5 + vec2(t*0.01, 0.0));
  col = mix(col, col*vec3(1.1,0.6,0.35), smoothstep(0.45, 0.7, canopy)*smoothstep(0.0, 0.5, q.y));
  // soft dark tree trunks (out of focus)
  float tr = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float x = (fi - 2.5)*0.36 + 0.08*sin(fi*3.7);
    float w = 0.03 + 0.03*hash(vec2(fi, 2.0));
    float side = smoothstep(0.15, 0.5, abs(x));
    tr = max(tr, smoothstep(w + 0.03, w - 0.01, abs(q.x - x - 0.03*q.y))*(0.35 + 0.5*side));
  }
  col = mix(col, vec3(0.12,0.05,0.03), tr*0.75);
  // golden bokeh discs
  for (int L = 0; L < 2; L++) {
    float sc = 4.0 + float(L)*3.0;
    vec2 g = q*sc + vec2(t*0.02*(1.0 + float(L)), 0.0);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash(id + float(L)*5.0);
    vec2 c = (vec2(hash(id + 1.7), hash(id + 3.3)) - 0.5)*0.4;
    float rr = 0.18 + 0.14*h;
    float d = length(f - c);
    float disc = smoothstep(rr, rr - 0.03, d)*(0.8 + 0.2*smoothstep(rr - 0.05, rr - 0.01, d));
    vec2 oc = q - vec2(0.0, 0.075*uRes.y/m);
    float on = step(0.62, h)*smoothstep(-0.3, 0.3, q.y)*(0.35 + 0.65*smoothstep(0.15, 0.5, length(oc)));
    vec3 bc = mix(vec3(1.0,0.65,0.25), vec3(1.0,0.85,0.5), hash(id + 7.0));
    col += bc*disc*on*(0.13 + 0.07*sin(t*0.7 + h*30.0))*(1.0 + 0.4*uEnergy*uPlaying);
  }
  // --- falling maple leaves (3 depths)
  float gust = 0.4 + 0.6*(0.30*uBass + 1.15*uBeat)*uPlaying;
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 2.4 + fl*2.0;
    vec2 g = q*sc;
    g += vec2(t*(0.30 + 0.10*fl) + gust*0.8, t*(0.35 + 0.12*fl));
    g.x += 0.4*sin(g.y*0.8 + fl*2.0 + t*0.3);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash(id + fl*11.0);
    if (h < 0.30) {
      vec2 c = (vec2(hash(id + 2.1), hash(id + 4.3)) - 0.5)*0.3;
      vec2 v = f - c;
      float spin = t*(0.6 + 1.2*h) + h*30.0;
      v = rot(spin*0.7 + h*6.0)*v;
      v.x /= 0.35 + 0.65*abs(cos(spin*0.8));          // tumble in 3D
      float sz = 0.50 + 0.10*h;
      float d = maple(v/sz)*sz;
      float blur = fl == 0.0 ? 0.03 : 0.006 + 0.004*(2.0 - fl);
      float lm = smoothstep(blur, -blur, d);
      // colour per leaf: crimson .. orange .. gold
      float k = hash(id + 9.9);
      vec3 lc = k < 0.33 ? vec3(0.75,0.12,0.05) : (k < 0.66 ? vec3(0.95,0.42,0.06) : vec3(0.98,0.70,0.12));
      // veins + backlight
      float av = atan(v.x, v.y + 0.12/sz*sz + 1e-5);
      float vein = smoothstep(0.08, 0.0, abs(fract(av/(2.0*PI)*5.0 + 0.5) - 0.5))*0.25;
      lc *= 0.75 + 0.35*smoothstep(-0.15, 0.15, v.y) - vein;
      lc += vec3(1.0,0.6,0.2)*0.2*cos(spin*0.8)*cos(spin*0.8);
      lc *= fl == 0.0 ? 0.55 : 1.0;
      col = mix(col, lc, lm*(fl == 0.0 ? 0.7 : 1.0));
    }
  }
  // --- ground of leaf litter, dark for the text row
  float gy = -0.36 + 0.02*noise(vec2(q.x*6.0, 0.0));
  float gm = smoothstep(0.02, -0.02, q.y - gy);
  vec3 gc = mix(vec3(0.20,0.07,0.03), vec3(0.45,0.18,0.05), noise(q*40.0));
  col = mix(col, gc*0.6, gm);
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.6*dot(vq, vq);
  col = 1.0 - exp(-col*1.4);
  gl_FragColor = vec4(col*uDim, 1.0);
}
