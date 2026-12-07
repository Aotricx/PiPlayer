// Liquid Metal — ray-marched chrome blob deformed by bass and spectrum.
float sq(float x){ return x*x; }
#define PI 3.14159265
float gT, gLo, gMi;
float spec(float x){ return texture2D(uSpectrum, vec2(x, 0.5)).r; }
float map(vec3 p){
  float t = gT;
  float b = 0.10*uBass + 0.03*uBeat;
  float d = length(p) - 0.80;
  float w1 = sin(2.6*p.x + t*0.9)*sin(2.3*p.y + t*0.7)*sin(2.4*p.z + t*1.1);
  float w2 = sin(4.8*p.y - t*1.3 + 1.7)*sin(5.1*p.x + t*0.8)*sin(4.6*p.z - t);
  float lo = gLo, mi = gMi;
  d -= w1*(0.03 + 0.45*b + 0.05*lo*uPlaying);
  d -= w2*(0.010 + 0.035*mi*uPlaying);
  float w3 = sin(7.0*(p.x + p.y) + t*2.2)*sin(6.0*p.z - t*1.7);
  d -= w3*(0.008 + 0.035*uBass*uPlaying);
  // a slow drip/stretch so it feels liquid even when idle
  d -= 0.05*sin(t*0.5)*p.y*p.y;
  return d;
}
vec3 env(vec3 d){
  vec3 art = max(uArtColor, vec3(0.05));
  float y = d.y;
  // sky: bright hazy horizon to deep zenith; ground: dark with a coloured horizon bounce
  vec3 sky = mix(vec3(0.62,0.66,0.76), vec3(0.08,0.09,0.14), pow(clamp(y, 0.0, 1.0), 0.45));
  vec3 gnd = mix(vec3(0.20,0.19,0.21) + art*0.45, vec3(0.02,0.02,0.03), pow(clamp(-y, 0.0, 1.0), 0.55));
  gnd += vec3(0.35,0.37,0.42)*smoothstep(-0.80, -0.95, y);          // floor bounce light
  vec3 c = y > 0.0 ? sky : gnd;
  c = mix(gnd, sky, smoothstep(-0.012, 0.012, y));
  // overhead softbox + two strip lights
  c += vec3(1.0)*smoothstep(0.82, 0.88, y)*1.8;
  float sl = smoothstep(0.07, 0.03, abs(d.x - 0.70)) * smoothstep(0.05, 0.15, y)*smoothstep(0.75, 0.6, y);
  float sr = smoothstep(0.05, 0.02, abs(d.x + 0.78)) * smoothstep(0.05, 0.15, y)*smoothstep(0.65, 0.5, y);
  c += vec3(1.0,0.97,0.92)*sl*1.6 + vec3(0.85,0.9,1.0)*sr*1.1;
  // spectrum-coloured rim light low on the horizon
  float ang = atan(d.x, d.z + 1e-4)/PI*0.5 + 0.5;
  vec3 sc = mix(vec3(1.0,0.35,0.7), vec3(0.25,0.7,1.0), ang);
  c += sc*exp(-abs(y - 0.02)/0.05)*(0.1 + 1.2*spec(0.05 + ang*0.85)*uPlaying);
  return c;
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  gT = uTime;
  gLo = spec(0.12); gMi = spec(0.45);
  vec3 ro = vec3(0.0, 0.0, 3.2);
  vec3 rd = normalize(vec3(p*1.18, -1.0));
  // slow turn of the scene
  float ca = cos(uTime*0.15), sa = sin(uTime*0.15);
  ro.xz = mat2(ca, sa, -sa, ca)*ro.xz;  rd.xz = mat2(ca, sa, -sa, ca)*rd.xz;
  mediump vec3 col = vec3(0.0);
  float a = 0.0;
  // bounding sphere
  float bR = 1.15;
  float bb = dot(ro, rd), cc = dot(ro, ro) - bR*bR, h = bb*bb - cc;
  float minD = 1e3; float hit = 0.0; float t = 0.0;
  if (h > 0.0) {
    t = -bb - sqrt(h);
    for (int i = 0; i < 40; i++) {
      vec3 pos = ro + rd*t;
      float d = map(pos);
      minD = min(minD, d/max(t, 0.5));
      if (d < 0.0015) { hit = 1.0; break; }
      t += d*0.75;
      if (t > -bb + sqrt(h)) break;
    }
  }
  if (hit > 0.5) {
    vec3 pos = ro + rd*t;
    const vec2 k = vec2(1.0, -1.0);
    const float e = 0.0015;
    vec3 n = normalize(k.xyy*map(pos + k.xyy*e) + k.yyx*map(pos + k.yyx*e) + k.yxy*map(pos + k.yxy*e) + k.xxx*map(pos + k.xxx*e));
    vec3 rf = reflect(rd, n);
    float fres = 0.65 + 0.35*pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    vec3 tint = vec3(0.93, 0.95, 1.0);
    col = env(rf)*tint*fres;
    // secondary sharp highlight
    col += vec3(1.0)*pow(max(dot(rf, normalize(vec3(-0.4, 0.75, 0.5))), 0.0), 60.0)*1.5;
    // ambient occlusion-ish darkening in creases
    float ao = clamp(0.5 + 0.5*map(pos + n*0.08)/0.08, 0.0, 1.0);
    col *= 0.6 + 0.4*ao;
    a = 1.0;
  } else {
    // anti-aliased silhouette from the closest approach
    a = 0.0;
  }
  // anti-aliased silhouette from the ray's closest approach (angular units)
  float pa = px*1.18;
  float edge = smoothstep(1.5*pa, 0.0, minD) * (1.0 - hit);
  col += vec3(0.35,0.38,0.45)*edge;  a = max(a, edge);
  // glow and floor reflection below the droplet
  float r = length(p);
  float glow = exp(-max(minD, 0.0)/0.025)*(0.06 + 0.22*uBass + 0.15*uBeat)*(1.0 - hit)*(1.0 - edge);
  vec3 art = max(uArtColor, vec3(0.1));
  float win = smoothstep(0.48, 0.38, r);
  col += mix(vec3(0.6,0.7,1.0), art, 0.5)*glow*win;  a += glow*0.1*win;
  float floorG = exp(-sq((p.y + 0.37)/0.018))*exp(-p.x*p.x/0.03)*(0.15 + 0.2*uBass);
  col += mix(vec3(0.6,0.7,1.0), art, 0.5)*floorG*win;  a += floorG*0.2*win;
  col = 1.0 - exp(-col*1.25);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
