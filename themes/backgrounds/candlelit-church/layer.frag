// Candlelit Church — a quiet nave at night seen through a soft lens: a warm golden apse,
// gothic arches and pillars, moonlit stained-glass lancets, banks of votive candles that
// bloom into bokeh, and a pale moonbeam full of drifting dust.
// Music: candles flicker brighter with the spectrum, bokeh breathes with the bass,
// dust motes swirl on beats.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s/0.875; }

// signed distance to a gothic (pointed) arch opening: half width w, springing line at ys
float archSD(vec2 p, float w, float ys){
  float r = w*1.6;                                   // equilateral-ish lancet
  vec2 q = vec2(abs(p.x), p.y - ys);
  float side = abs(p.x) - w;
  float top = length(q - vec2(w - r, 0.0)) - r;      // circle centred on the far side
  return q.y < 0.0 ? side : max(side, top);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/m;          // y in [-0.5,0.5]
  vec2 sc = gl_FragCoord.xy/uRes;
  float t = uTime;
  float pl = uPlaying;
  float ax = 0.5*uRes.x/m;                           // half width in uv units

  // --- base: warm stone dark at eye level, cool blue vault above
  mediump vec3 col = mix(vec3(0.026,0.017,0.016), vec3(0.006,0.010,0.030), smoothstep(-0.2, 0.45, uv.y));
  float stone = fbm(uv*vec2(5.0, 9.0) + 3.0);
  col *= 0.75 + 0.5*stone;

  // --- apse: a tall arch behind the centrepiece, lit from below by the altar candles
  float aSD = archSD(uv, 0.30, 0.16);
  float apse = smoothstep(0.05, -0.05, aSD);
  vec3 gold = vec3(1.0, 0.62, 0.26);
  float altar = exp(-sq((uv.y + 0.30)/0.42))*exp(-sq(uv.x/0.34));
  float apL = 0.025 + 0.30*altar;
  apL *= 0.80 + 0.30*fbm(uv*vec2(4.0, 1.5) + vec2(0.0, t*0.02));
  col = mix(col, col*0.4 + gold*apL, apse);
  // moulding: a slightly brighter rim around the arch, dark recess just outside it
  col += gold*0.07*exp(-sq((aSD + 0.012)/0.012))*(0.3 + altar);
  col *= 1.0 - 0.45*exp(-sq((aSD - 0.03)/0.03));
  // three high lancets in the apse, deep blue night glass
  for (int i = -1; i <= 1; i++){
    float fi = float(i);
    vec2 lp = uv - vec2(fi*0.13, 0.20 + 0.02*(1.0 - abs(fi)));
    float lsd = archSD(lp, 0.035, 0.08 + 0.05*(1.0 - abs(fi)));
    float lw = smoothstep(0.012, -0.012, lsd)*step(-0.12, lp.y);
    vec2 cell = floor(lp*vec2(52.0, 40.0));
    float hc = h21(cell + fi*13.0);
    vec3 glass = hc < 0.45 ? vec3(0.10,0.18,0.55) : (hc < 0.70 ? vec3(0.45,0.08,0.12) : (hc < 0.88 ? vec3(0.55,0.40,0.10) : vec3(0.15,0.35,0.30)));
    col = mix(col, glass*(0.16 + 0.05*sin(t*0.3 + hc*6.0)), lw*0.75);
  }

  // --- side walls: lancet windows with moonlit stained glass (soft focus)
  for (int s = 0; s < 2; s++){
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 wp = vec2(uv.x*sx - 0.56, uv.y - 0.06);
    float wsd = archSD(wp, 0.065, 0.20);
    float win = smoothstep(0.012, -0.012, wsd)*smoothstep(-0.02, 0.02, wp.y + 0.02);
    vec2 g = wp*vec2(34.0, 26.0);
    vec2 cell = floor(g + vec2(0.0, 0.5*mod(floor(g.x), 2.0)));
    float hc = h21(cell + sx*7.0);
    vec3 glass = hc < 0.40 ? vec3(0.12,0.22,0.70) : (hc < 0.62 ? vec3(0.60,0.10,0.16) : (hc < 0.80 ? vec3(0.70,0.52,0.14) : vec3(0.35,0.18,0.55)));
    vec2 fg = fract(g + vec2(0.0, 0.5*mod(floor(g.x), 2.0)));
    float lead = smoothstep(0.0, 0.25, min(min(fg.x, 1.0 - fg.x), min(fg.y, 1.0 - fg.y)));
    // tracery: two lancets under an oculus
    float mull = max(smoothstep(0.003, 0.007, abs(wp.x)), step(0.205, wp.y));
    float ocu = abs(length(wp - vec2(0.0, 0.245)) - 0.032);
    float trac = mull*smoothstep(0.002, 0.006, ocu);
    float moon = 0.45 + 0.55*smoothstep(-0.1, 0.3, wp.y);
    col = mix(col, mix(vec3(0.010,0.009,0.012), glass*0.30*moon*(0.45 + 0.55*lead), trac), win);
    col += vec3(0.25,0.30,0.60)*0.035*exp(-sq(max(wsd, 0.0)/0.06))*(1.0 - win);
  }

  // --- pillars (near ones darker, rim-lit from the apse)
  for (int s = 0; s < 2; s++){
    float sx = s == 0 ? -1.0 : 1.0;
    float x = uv.x*sx;
    // far pillar
    float p1 = smoothstep(0.035, 0.020, abs(x - 0.36));
    float rim1 = exp(-sq((x - 0.335)/0.010));
    col = mix(col, vec3(0.012,0.008,0.010), p1*0.85);
    col += gold*rim1*0.07*smoothstep(0.45, -0.1, uv.y);
    // near pillar, larger and softer
    float p2 = smoothstep(0.08, 0.05, abs(x - 0.80));
    float rim2 = exp(-sq((x - 0.735)/0.016));
    col = mix(col, vec3(0.006,0.004,0.006), p2);
    col += gold*rim2*0.06*smoothstep(0.5, -0.2, uv.y);
    // arch springing between pillars, high up
    float arc = length(vec2(x - 0.58, uv.y - 0.30)) - 0.22;
    col *= 1.0 - 0.6*smoothstep(0.0, 0.05, arc)*smoothstep(0.30, 0.42, uv.y)*step(0.36, x);
  }

  // --- moonbeam from the upper left with dust
  vec2 bd = normalize(vec2(0.55, -1.0));
  vec2 bo = vec2(-0.56, 0.36);
  vec2 rel = uv - bo;
  float along = dot(rel, bd);
  float across = abs(rel.x*bd.y - rel.y*bd.x);
  float bw = 0.05 + 0.10*max(along, 0.0);
  float beam = smoothstep(bw, bw*0.2, across)*smoothstep(-0.02, 0.06, along)*smoothstep(0.95, 0.25, along);
  float bn = fbm(vec2(across*12.0, along*3.0 - t*0.05));
  col += vec3(0.45,0.55,0.85)*beam*(0.050 + 0.025*bn)*(0.85 + 0.35*uEnergy*pl);
  // dust motes in the beam
  vec2 dg = uv*42.0 + vec2(t*0.25 + 0.6*uBeat*pl*sin(uv.y*9.0), -t*0.35);
  vec2 dc = floor(dg); vec2 df = fract(dg) - 0.5;
  float dh = h21(dc);
  vec2 dj = vec2(h21(dc + 3.1), h21(dc + 7.7)) - 0.5;
  float mote = smoothstep(0.10, 0.0, length(df - dj*0.6))*step(0.86, dh);
  col += vec3(0.85,0.90,1.0)*mote*beam*(0.45 + 0.35*sin(t*1.5 + dh*40.0));

  // --- banks of votive candles left and right (soft bokeh), with their light on the stone
  vec3 candle = vec3(0.0);
  float warm = 0.0;
  for (int s = 0; s < 2; s++){
    float sx = s == 0 ? -1.0 : 1.0;
    vec2 cp = vec2(uv.x*sx, uv.y);
    // light pooled on the wall above each bank
    float bank = exp(-sq((cp.x - 0.50)/0.20) - sq((cp.y + 0.14)/0.16));
    warm += bank;
    // three tiers of candles, 9 per tier
    for (int r = 0; r < 3; r++){
      float fr = float(r);
      float ty = -0.235 + fr*0.045;
      float cx = (cp.x - 0.30 - fr*0.022)/0.045;
      for (int nb = 0; nb < 2; nb++){
      float ci = floor(cx) + (nb == 0 ? 0.0 : (fract(cx) < 0.5 ? -1.0 : 1.0));
      if (ci < 0.0 || ci > 8.0 - fr) continue;
      float jx = h21(vec2(ci, fr + sx*3.0));
      vec2 c = vec2(0.30 + (ci + 0.5 + 0.3*(jx - 0.5))*0.045 + fr*0.022, ty + 0.010*(jx - 0.5));
      float spec = texture2D(uSpectrum, vec2(fract(ci*0.13 + fr*0.31 + jx*0.2), 0.5)).r;
      float flick = 0.75 + 0.25*vnoise(vec2(t*2.0 + ci*3.1 + fr*7.0, sx)) + 0.55*spec*pl;
      float rad = 0.010 + 0.004*fr;
      float dd = length(cp - c);
      float disk = smoothstep(rad, rad*0.55, dd);
      float glow = exp(-dd*dd/(rad*rad*3.5));
      candle += vec3(1.0, 0.66, 0.30)*(disk*0.45 + glow*0.25)*flick;
      }
    }
  }
  col += gold*warm*0.10*(0.9 + 0.2*uBass*pl);
  col += candle;

  // --- large foreground bokeh drifting slowly (out of focus candles closer to us)
  for (int i = 0; i < 7; i++){
    float fi = float(i);
    float hx = h21(vec2(fi, 1.7)), hy = h21(vec2(fi, 9.3)), hr = h21(vec2(fi, 4.1));
    float sgn = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;
    vec2 c = vec2(sgn*(0.48 + 0.35*hx), -0.30 + 0.62*hy) + 0.02*vec2(sin(t*0.07 + fi), cos(t*0.05 + fi*2.0));
    if (abs(c.x) > ax + 0.05) c.x = sgn*(ax - 0.05 - 0.1*hx);
    float rad = 0.04 + 0.05*hr;
    float dd = length(uv - c);
    float disk = smoothstep(rad, rad - 0.012, dd);
    float ring = exp(-sq((dd - rad*0.90)/(rad*0.10)));
    float br = 0.035 + 0.025*hr + 0.03*uBass*pl;
    col += mix(vec3(1.0, 0.60, 0.25), vec3(1.0, 0.82, 0.55), hx)*(disk*br + ring*br*0.25);
  }

  // --- pews: dark silhouettes in the bottom band, a little warm rim on their tops
  float pew = 0.0;
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    float yTop = -0.33 - fi*0.07;
    float edge = smoothstep(yTop + 0.006, yTop - 0.004, uv.y);
    pew = max(pew, edge);
    col += gold*0.05*exp(-sq((uv.y - yTop)/0.004))*smoothstep(0.75, 0.15, abs(uv.x))*(1.0 - fi*0.3);
  }
  col *= 1.0 - 0.75*pew;
  // aisle gap in the centre of the pews
  col += gold*0.015*smoothstep(0.08, 0.0, abs(uv.x))*pew;

  // --- grading: vignette, darker bottom band, tone-map, dither
  float vig = 1.0 - 0.55*pow(length(vec2(uv.x/(ax + 0.2), uv.y*1.1)), 2.2);
  col *= max(vig, 0.0);
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.20, sc.y));
  col = 1.0 - exp(-col*1.6);
  col = pow(col, vec3(0.95, 1.0, 1.05));
  col += (h21(gl_FragCoord.xy + fract(t)*17.0) - 0.5)/255.0;
  gl_FragColor = vec4(col*uDim, 1.0);
}
