// Particle Galaxy — differential-rotating spiral of star particles with dust lanes.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash2(vec2 p){ return vec2(hash(p), hash(p + 17.31)); }
float noise(vec2 p){ return ppNoise(p); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
float arms(vec2 g, float t){
  float r = length(g);
  float th = atan(g.y, g.x + (r < 1e-5 ? 1e-5 : 0.0));
  float ph = th - 2.6*log(r + 0.02) + t;
  float a = 0.5 + 0.5*cos(2.0*ph);
  return pow(a, 2.5);
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  float t = uTime;
  // tilt the galaxy disc a little
  vec2 g = rot(0.35)*p;
  g.y /= 0.72;
  float r = length(g);
  float spin = t*0.09;
  float A = arms(g, -spin);
  float win = smoothstep(0.47, 0.36, r) * smoothstep(0.5, 0.43, max(abs(p.x), abs(p.y)));
  mediump vec3 col = vec3(0.0);
  float a = 0.0;

  // --- diffuse light: bulge + arms + dust lanes
  float disc = exp(-r/0.11);
  float dust = noise(rot(-spin*1.5)*g*14.0)*0.6 + noise(g*31.0)*0.4;
  float lanes = smoothstep(0.25, 0.75, A)*(1.0 - smoothstep(0.32, 0.62, arms(g*1.03, -spin + 0.35)));
  vec3 armC = mix(vec3(0.35,0.45,1.0), vec3(0.75,0.45,1.0), smoothstep(0.1, 0.35, r));
  vec3 diff = armC*A*disc*(0.55 + 0.6*dust)*1.4;
  diff *= 1.0 - 0.4*lanes*smoothstep(0.03, 0.08, r);
  float bulge = exp(-r*r/0.004)*(0.8 + 0.9*uBass*uPlaying + 0.5*uBeat*uPlaying) + exp(-r/0.05)*0.35;
  diff += vec3(1.0,0.82,0.6)*bulge;
  // HII regions: pink knots along the arms
  float hii = smoothstep(0.72, 0.95, noise(rot(-spin)*g*22.0))*A*smoothstep(0.08, 0.15, r)*disc;
  diff += vec3(1.0,0.35,0.6)*hii*1.4;
  col += diff*win;
  a += clamp(dot(diff, vec3(0.3)), 0.0, 1.0)*0.5*win;

  // --- particles: one dense grid with differential rotation
  {
    const float fl = 0.0;
    const float sc = 69.0;
    float om = spin*(1.6 - fl*0.25)/(0.25 + r*3.0);       // inner stars orbit faster
    vec2 gr = rot(om + fl*1.7)*g;
    vec2 cell = floor(gr*sc);
    vec2 f = fract(gr*sc);
    vec2 jp = hash2(cell + fl*31.0);
    vec2 sp = (cell + 0.2 + 0.6*jp)/sc;                   // star position (rotated space)
    float sr = length(sp);
    float dens = arms(rot(-om - fl*1.7)*sp, -spin)*exp(-sr/0.16) + exp(-sr*sr/0.006)*0.8;
    float h = hash(cell*1.37 + fl*7.0);
    if (h < dens*1.6 + 0.04) {
      float d = length(f - (0.2 + 0.6*jp))/sc;
      float band = texture2D(uSpectrum, vec2(clamp(sr/0.42, 0.0, 1.0)*0.9 + 0.03, 0.5)).r;
      float tw = 0.7 + 0.3*sin(t*(1.5 + h*3.0) + h*40.0);
      float br = (0.45 + 1.6*band*uPlaying)*tw*(0.6 + 0.8*hash(cell + 3.3));
      float sz = (0.0016 + 0.0010*h)*(1.0 + 0.6*band*uPlaying);
      float star = exp(-d/sz)*br;
      vec3 sc3 = mix(vec3(1.0,0.85,0.65), vec3(0.65,0.8,1.0), smoothstep(0.05, 0.2, sr));
      sc3 = mix(sc3, vec3(1.0,0.55,0.85), step(0.85, hash(cell + 9.1))*0.6);
      col += sc3*star*win;
      a += star*0.2*win;
    }
  }
  col = 1.0 - exp(-col*1.2);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
