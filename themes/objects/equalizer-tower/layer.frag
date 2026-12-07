// Equalizer Tower — mirrored segmented LED spectrum with peak caps and a floor reflection.
float sdBox(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }
vec3 heat(float h){
  vec3 c0=vec3(0.05,0.85,0.95), c1=vec3(0.35,0.45,1.00), c2=vec3(0.95,0.30,0.95), c3=vec3(1.00,0.55,0.45);
  vec3 c = mix(c0,c1,smoothstep(0.0,0.45,h));
  c = mix(c,c2,smoothstep(0.40,0.80,h));
  return mix(c,c3,smoothstep(0.80,1.0,h));
}
float idleLv(float x){ return (0.12 + 0.045*sin(x*9.0 - uTime*0.9) + 0.025*sin(x*23.0 + uTime*1.7)) * (1.0-uPlaying); }
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  const float NB = 16.0;           // bars per side
  const float W  = 0.43;           // half width of the tower
  const float Y0 = -0.10;          // floor line
  const float HMAX = 0.40;
  const float PITCH = 0.020;       // LED cell pitch
  float bw = W/NB;
  float ax = abs(p.x);
  float k = min(floor(ax/bw), NB-1.0);
  float xc = (k+0.5)*bw;
  float fx = 0.012 + (k+0.5)/NB*0.93;
  float lv = max(texture2D(uSpectrum, vec2(fx,0.5)).r, idleLv(fx));
  float pk = max(max(texture2D(uSpectrum, vec2(fx,0.5)).g, lv), idleLv(fx)*0.0);
  float h = HMAX*lv;

  mediump vec3 col = vec3(0.0);
  float a = 0.0;
  bool refl = p.y < Y0;
  // reflection: mirror around floor, slightly squashed
  float yy = refl ? Y0 + (Y0 - p.y)*1.35 : p.y;
  float rk = refl ? 0.28*exp(-(Y0-p.y)*9.0) : 1.0;

  float yl = yy - Y0;                                  // height above the floor
  float j = floor(yl/PITCH);
  float cy = Y0 + (j+0.5)*PITCH;
  float dcell = sdBox(vec2(ax - xc, yy - cy), vec2(bw*0.36, PITCH*0.34), 0.0025);
  float cell = smoothstep(px, -px, dcell) * step(0.0, yl) * step(yl, HMAX);
  float ch = (j+0.5)*PITCH/HMAX;                       // 0..1 height of this cell
  float lit = clamp((h - j*PITCH)/PITCH, 0.0, 1.0);    // partial top cell = dimmer
  vec3 hc = heat(ch);
  // lit LED: bright core, slightly lighter top edge (bevel)
  float bev = smoothstep(-PITCH*0.34, PITCH*0.34, yy - cy);
  vec3 ledOn = hc*(1.05 + 0.35*bev) + vec3(0.25)*bev*lit;
  vec3 ledOff = vec3(0.05,0.07,0.12) + hc*0.05;
  vec3 cc = mix(ledOff, ledOn, lit);
  col += cc*cell*rk;
  a = max(a, cell*mix(0.35, 1.0, lit)*rk);

  // peak caps (.g peak hold)
  float ph = Y0 + HMAX*pk + 0.010;
  float dpk = sdBox(vec2(ax - xc, yy - ph), vec2(bw*0.36, 0.0032), 0.002);
  float pf = smoothstep(px, -px, dpk) * step(0.01, pk);
  vec3 pcol = mix(heat(pk), vec3(1.0), 0.6);
  col += pcol*pf*1.3*rk;  a = max(a, pf*rk);

  // bloom: continuous spectrum envelope glow
  float fxc = 0.012 + clamp(ax/W,0.0,1.0)*0.93;
  float lc = max(texture2D(uSpectrum, vec2(fxc,0.5)).r, idleLv(fxc));
  float hcnt = HMAX*lc;
  float inside = smoothstep(0.0, 0.02, yl) * (1.0 - smoothstep(hcnt, hcnt + 0.10, yl));
  float above = exp(-max(yl - hcnt, 0.0)/0.05);
  float side = 1.0 - smoothstep(W-0.02, W+0.05, ax);
  float glow = (0.12*inside + 0.10*above*step(0.0,yl))*side*(0.4 + 0.8*lc);
  vec3 gcol = heat(clamp(yl/HMAX,0.0,1.0));
  col += gcol*glow*rk;  a += glow*0.25*rk;

  // floor line: thin glowing horizon that brightens with bass
  float fl = exp(-abs(p.y - Y0)/0.004)*(1.0 - smoothstep(W-0.06, W+0.04, ax));
  float fh = exp(-abs(p.y - Y0)/0.03)*(1.0 - smoothstep(0.0, W+0.04, ax));
  col += vec3(0.55,0.75,1.0)*(fl*(0.35 + 0.5*uBass) + fh*(0.10 + 0.25*uBass + 0.2*uBeat));
  a += fl*0.3;

  // fade everything before the square edge
  float win = smoothstep(0.5, 0.44, ax) * smoothstep(0.5, 0.44, abs(p.y)) * smoothstep(-0.48, -0.30, p.y);
  col *= win;  a *= win;
  col = 1.0 - exp(-col*1.1);
  gl_FragColor = vec4(col*uDim, clamp(a,0.0,1.0));
}
