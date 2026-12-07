// golden-confetti — foil confetti (flat chips + twisting streamer curls) tumbling through warm bokeh.
// Three depth layers (far soft, mid crisp, near large + defocused) over a deep plum-navy backdrop.
// Foil glints when a chip turns face-on; bass flips the chips, highs sharpen the glints,
// energy adds flutter. Cells are evaluated once per layer (no neighbour search): pieces stay inside.

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y)*p3.z); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

vec3 foil(float h){
  if (h < 0.45) return vec3(1.00, 0.68, 0.26);   // gold
  if (h < 0.70) return vec3(1.00, 0.84, 0.56);   // champagne
  if (h < 0.86) return vec3(0.80, 0.84, 0.94);   // silver
  return vec3(1.00, 0.56, 0.42);                 // rose gold
}

// one depth layer; returns premultiplied rgb + coverage
vec4 confetti(vec2 uv, float sc, float speed, float seed, float blur, float dens, float curls, float t, float px){
  vec2 g = uv*sc + vec2(seed*17.0, t*speed);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h0 = hash(id + seed), h1 = hash(id + seed + 1.3), h2 = hash(id + seed + 2.9), h3 = hash(id + seed + 4.7);
  if (h0 > dens) return vec4(0.0);
  float flutter = 1.0 + 0.8*uEnergy*uPlaying;
  vec2 c = vec2((h1 - 0.5)*0.25 + 0.14*sin(t*(0.6 + h2)*flutter + h3*6.28), (h2 - 0.5)*0.2);
  float th = t*(0.4 + 0.9*h1)*(h3 > 0.5 ? 1.0 : -1.0) + h0*30.0 + 0.6*uEnergy*sin(t*1.7 + h2*9.0);
  float ph = t*(1.4 + 2.2*h2) + h1*20.0 + 0.7*(0.30*uBass + 1.15*uBeat)*uPlaying;          // tumble about the long axis
  vec2 q = rot(th)*(f - c);
  float aa = (blur + px*sc*1.5);
  vec3 base = foil(h3);
  float d, shade;
  if (h2 < curls){
    // streamer curl: a twisting ribbon along x
    float L = 0.36;
    float k = 14.0;
    float yc = 0.06*sin(q.x*k + ph);
    float slope = 0.06*k*cos(q.x*k + ph);
    float tw = cos(q.x*9.0 + ph*1.3);
    float w = 0.012 + 0.026*abs(tw);
    d = abs(q.y - yc)/sqrt(1.0 + slope*slope) - w;
    d = max(d, abs(q.x) - L);
    shade = abs(tw);
    base = mix(base, base*vec3(0.85, 0.8, 0.9), step(0.0, tw)*0.4);
  } else {
    float fl = cos(ph);
    float fs = max(abs(fl), 0.10);
    vec2 hs = vec2(0.15, 0.065)*(0.8 + 0.4*h0/dens);
    vec2 qq = vec2(q.x, q.y/fs);
    vec2 b = abs(qq) - hs;
    d = (length(max(b, 0.0)) + min(max(b.x, b.y), 0.0))*fs;
    shade = abs(fl);
    base = mix(base, base*vec3(0.80, 0.78, 0.86), step(0.0, fl)*0.35);   // back side slightly cooler
  }
  float cov = smoothstep(aa, -aa, d);
  float glint = pow(shade, 24.0)*(1.4 + 2.0*uHigh*uPlaying);
  mediump vec3 col = base*base*(0.12 + 0.95*shade*shade) + mix(base, vec3(1.0), 0.55)*glint;
  // star flare when a chip flashes face-on
  vec2 fq = abs(f - c);
  float flare = (exp(-fq.x*90.0)*exp(-fq.y*9.0) + exp(-fq.y*90.0)*exp(-fq.x*9.0))*pow(shade, 40.0)*(0.6 + 1.2*uHigh*uPlaying);
  return vec4(col*cov + mix(base, vec3(1.0), 0.6)*flare*(1.0 - cov), cov);
}

// soft bokeh discs
vec3 bokeh(vec2 uv, float sc, float seed, float t){
  vec2 g = uv*sc + vec2(seed*7.0, -t*0.03);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id + seed);
  if (h > 0.38) return vec3(0.0);
  vec2 c = (vec2(hash(id + 3.1), hash(id + 5.2)) - 0.5)*0.35;
  float r0 = 0.14 + 0.14*hash(id + 7.7);
  float dd = length(f - c);
  float disc = smoothstep(r0, r0 - 0.05, dd)*(0.82 + 0.18*smoothstep(r0*0.5, r0*0.95, dd));
  float hc = hash(id + 9.9);
  vec3 bc = hc < 0.55 ? vec3(1.0, 0.76, 0.44) : (hc < 0.80 ? vec3(1.0, 0.88, 0.70) : (hc < 0.92 ? vec3(1.0, 0.58, 0.40) : vec3(0.62, 0.72, 1.0)));
  return bc*disc*(0.15 + 0.06*sin(t*0.4 + h*30.0));
}

void main(){
  vec2 R = uRes;
  float H = min(R.x, R.y);
  float px = 1.0/H;
  vec2 uv = (gl_FragCoord.xy - 0.5*R)/H;
  vec2 s01 = gl_FragCoord.xy/R;
  float t = uTime;

  // backdrop: deep plum-navy with a warm glow from above
  mediump vec3 col = mix(vec3(0.006, 0.007, 0.016), vec3(0.028, 0.024, 0.055), smoothstep(0.0, 1.0, s01.y));
  col += vec3(0.20, 0.11, 0.04)*exp(-dot(uv - vec2(0.0, 0.6), uv - vec2(0.0, 0.6))*2.4)*0.45;
  col += vec3(0.030, 0.022, 0.050)*exp(-uv.x*uv.x*1.5);

  // bokeh (two depths)
  float bk = 1.0 + 0.5*uEnergy*uPlaying;
  col += bokeh(uv, 3.2, 1.0, t)*bk;
  col += bokeh(uv + vec2(0.37, 0.11), 5.5, 2.0, t)*0.8*bk;

  // fewer pieces in the lower band and a little calmer behind the object
  float lowFade = smoothstep(0.08, 0.26, s01.y);
  float centre = 1.0 - 0.6*exp(-dot(uv - vec2(0.0, 0.075), uv - vec2(0.0, 0.075))*6.0);

  vec4 c;
  // far: small, soft, dim
  c = confetti(uv, 22.0, 0.9, 3.0, 0.05, 0.32, 0.0, t, px);
  col = col*(1.0 - c.a*0.6*lowFade) + c.rgb*0.40*lowFade*centre;
  // mid: crisp
  c = confetti(uv + vec2(0.13, 0.0), 9.5, 1.25, 7.0, 0.0, 0.30, 0.18, t, px);
  col = col*(1.0 - c.a*lowFade*centre) + c.rgb*0.95*lowFade*centre;
  // near: large and defocused
  c = confetti(uv + vec2(0.41, 0.0), 5.0, 1.15, 11.0, 0.045, 0.16, 0.25, t, px);
  col = col*(1.0 - c.a*0.85*lowFade*centre) + c.rgb*0.8*lowFade*centre;

  // vignette, grade, tone-map, darker text band
  vec2 vq = s01 - 0.5;
  col *= 1.0 - 0.55*dot(vq, vq)*1.6;
  col = 1.0 - exp(-col*1.25);
  col = pow(col, vec3(0.96, 1.0, 1.05));
  col *= mix(0.6, 1.0, smoothstep(0.0, 0.16, s01.y));
  gl_FragColor = vec4(col*uDim, 1.0);
}
