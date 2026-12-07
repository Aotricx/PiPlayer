// Lava Lamp — metaball wax blobs with glossy shading (normals from field finite differences).
float sq(float x){ return x*x; }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float gT, gAsp;
float field(vec2 p){
  float f = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float h = hash1(fi*3.7 + 1.0);
    float sp = 0.035 + 0.035*hash1(fi + 9.0);
    // rise and fall slowly along the full height, with some sideways drift
    float ph = gT*sp*2.0 + h*6.28;
    float y = sin(ph)*0.60;
    float x = (hash1(fi*1.3) - 0.5)*gAsp*0.9 + 0.08*sin(gT*0.11 + fi*2.0);
    float r = (0.075 + 0.075*hash1(fi*5.1))*(1.0 + 0.08*uBass*uPlaying);
    vec2 d = p - vec2(x, y);
    d.y *= 0.85 + 0.2*abs(cos(ph));                 // stretch while moving fast
    f += exp(-dot(d, d)/(r*r));                     // smooth gaussian kernel: no centre spikes
  }
  // pools of wax resting at the bottom and clinging to the top
  f += smoothstep(-0.50, -0.66, p.y + 0.03*sin(p.x*7.0 + gT*0.2));
  f += 0.8*smoothstep(0.58, 0.70, p.y + 0.02*sin(p.x*5.0 - gT*0.15));
  return f;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5*uRes)/m;
  gT = uTime; gAsp = uRes.x/m;
  vec3 art = max(uArtColor, vec3(0.05));
  // liquid backdrop: deep violet with a warm lamp glow from below
  mediump vec3 col = mix(vec3(0.20,0.03,0.18), vec3(0.04,0.01,0.08), smoothstep(-0.5, 0.6, q.y));
  col += vec3(1.0,0.35,0.15)*exp(-(q.y + 0.6)*2.5)*0.35;
  col += vec3(0.6,0.1,0.5)*exp(-abs(q.x)/0.6)*0.12;
  float f = field(q);
  float e = 2.0/m;
  vec2 g = vec2(field(q + vec2(e, 0.0)) - f, field(q + vec2(0.0, e)) - f)/e;
  float th = 0.38;
  float edge = (f - th)/max(length(g), 0.5);              // ~signed distance to the wax surface
  float wax = smoothstep(-1.5/m, 1.5/m, edge);
  // glow of the wax into the liquid
  col += vec3(1.0,0.3,0.35)*smoothstep(0.05, 0.38, f)*0.22*(1.0 - wax);
  // wax shading: pseudo-normal from the field gradient, bulging in the middle
  vec3 n = normalize(vec3(-g*0.05, 1.0));
  vec3 L = normalize(vec3(-0.3, -0.6, 0.75));               // lit by the lamp from below
  float dif = max(dot(n, L), 0.0);
  float spec = pow(max(dot(reflect(-normalize(vec3(-0.4, 0.6, 0.7)), n), vec3(0.0, 0.0, 1.0)), 0.0), 22.0);
  vec3 waxC = mix(vec3(1.0,0.22,0.42), vec3(1.0,0.58,0.16), smoothstep(0.4, -0.6, q.y))*1.15;
  waxC = mix(waxC, art, 0.15);
  vec3 wc = waxC*(0.55 + 0.65*dif) + vec3(1.0,0.85,0.75)*spec*0.5;
  wc += vec3(1.0,0.5,0.3)*sq(1.0 - n.z)*0.5;           // subsurface rim
  wc *= 1.0 + 0.15*uBeat*uPlaying;
  col = mix(col, wc, wax);
  // glass: vertical reflection streaks
  col += vec3(1.0,0.85,0.9)*exp(-abs(uv.x - 0.12)/0.012)*0.05 + vec3(1.0)*exp(-abs(uv.x - 0.88)/0.025)*0.03;
  // dark bottom, vignette, calm centre
  vec2 oc = (gl_FragCoord.xy - vec2(0.5, 0.575)*uRes)/m;
  col *= 1.0 - 0.25*exp(-dot(oc, oc)/0.06);
  col *= mix(0.35, 1.0, smoothstep(0.0, 0.22, uv.y));
  vec2 vq = uv - 0.5;
  col *= 1.0 - 0.6*dot(vq, vq);
  col = 1.0 - exp(-col*1.4);
  gl_FragColor = vec4(col*uDim, 1.0);
}
