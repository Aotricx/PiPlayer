// stained-glass-wall — a wall of leaded glass in Chartres blue, ruby and amber, lit from behind
// by a slow-moving sky; each pane brightens with its band of the spectrum.
// Budget: voronoi 2 x 9 taps, 1 fbm (4 octaves), 1 spectrum sample per pixel.

float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ return ppNoise(p); }
const mat2 ROT = mat2(0.80,0.60,-0.60,0.80);
float fbm4(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=ROT*p*2.03+vec2(3.1,1.7); a*=0.5; } return s/0.875; }

// voronoi: returns (distance to nearest border, cell id x, cell id y) and the offset to the site
vec3 voronoi(vec2 x, out vec2 toSite){
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = 0.15 + 0.7*hash22(n + g);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 o = 0.15 + 0.7*hash22(n + g);
    vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5*(mr + r), normalize(r - mr)));
  }
  toSite = mr;
  return vec3(md, n + mg);
}

float lancet(vec2 p, float w, float hs){
  float side = max(abs(p.x) - w, -p.y);
  float body = max(side, p.y - hs);
  vec2 a = vec2(abs(p.x) + w, p.y - hs);
  float arch = max(max(length(a) - 2.0*w, hs - p.y), abs(p.x) - w);
  return min(body, arch);
}

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes) / m;
  vec2 st = gl_FragCoord.xy / uRes;
  float px = 1.0 / m;
  float t = uTime;
  float en = uEnergy*uPlaying, bass = uBass*uPlaying, beat = uBeat*uPlaying;
  vec2 oc = vec2(0.0, 0.075*uRes.y/m);
  float rc = length(uv - oc);

  // ---- stone tracery: tall lancet lights side by side, oculi in the spandrels ----
  float colW = 0.27;
  float cx = (fract(uv.x/colW + 0.5) - 0.5)*colW;            // x inside a light, centred
  float colId = floor(uv.x/colW + 0.5);
  float stoneW = 0.013;
  float wA = colW*0.5 - stoneW;
  float sY = 0.20;                                              // arch springing height
  vec2 lp = vec2(cx, uv.y - sY);
  float lanD = lancet(lp, wA, 0.0);                             // < 0 inside the light
  lanD = min(lanD, max(abs(cx) - wA, lp.y));                    // straight sides all the way down
  vec2 op = vec2(abs(cx) - colW*0.5, uv.y - (sY + 0.21));
  float ocD = length(op) - 0.062;
  float glassD = min(lanD, ocD);
  float stone = smoothstep(-px, px, glassD);

  // ---- glass pieces ----
  float VS = 14.0;
  vec2 gp = uv*VS + vec2(colId*3.17, 0.0);
  vec2 toSite;
  vec3 v = voronoi(gp, toSite);
  float edgeUV = v.x/VS;                                       // distance to the nearest piece border (uv units)
  vec2 cid = v.yz;
  float h = hash12(cid);

  // design regions inside each lancet: border strip, stacked medallions with a ruby frame, blue ground
  float bordW = 0.020;
  float dBord = (wA - bordW) - abs(cx);                        // > 0 inside the border line
  float mStep = 0.25;
  float my = mod(uv.y - 0.005, mStep) - 0.5*mStep;
  float rM = length(vec2(cx, my));
  float R = 0.088, ringW = 0.013;
  vec3 deep = vec3(0.04, 0.12, 0.62), sky = vec3(0.12, 0.34, 0.82), ruby = vec3(0.74, 0.03, 0.07);
  vec3 amber = vec3(0.98, 0.58, 0.08), emer = vec3(0.03, 0.44, 0.24), pearl = vec3(0.80, 0.78, 0.66);
  vec3 glass;
  float leadD;
  if (dBord < 0.0) {                                           // border: alternating small pieces
    float k = floor(uv.y/0.045);
    float alt = mod(k, 2.0);
    glass = alt < 1.0 ? ruby*0.95 : amber*0.85;
    float fy = fract(uv.y/0.045);
    float jew = length(vec2((abs(cx) - (wA - 0.5*bordW))/0.045, fy - 0.5)) - 0.16;
    glass = mix(glass, pearl*0.8, step(jew, 0.0)*step(alt, 0.5));
    leadD = min(fy, 1.0 - fy)*0.045;
    leadD = min(leadD, abs(jew)*0.045*step(alt, 0.5) + step(0.5, alt));
    leadD = min(leadD, -dBord);
    leadD = min(leadD, abs(abs(cx) - wA));
  } else if (rM > R) {                                         // blue ground
    glass = mix(deep, sky, step(0.68, h));
    glass = mix(glass, ruby, step(0.90, h));
    glass = mix(glass, amber, step(0.96, h));
    glass *= 0.85 + 0.3*hash12(cid + 1.3);
    leadD = min(edgeUV, min(dBord, rM - R));
  } else if (rM > R - ringW) {                                 // medallion frame
    glass = ruby*(0.9 + 0.2*h);
    float seg = abs(fract(atan(my, cx + 1e-5)*1.9099) - 0.5);    // 12 segments
    leadD = min(min(rM - (R - ringW), R - rM), seg*rM*0.5236*2.0);
  } else {                                                     // medallion interior: a cross or a rosette
    vec2 mid = vec2(floor((uv.y - 0.005)/mStep), colId);
    float mh = hash12(mid*1.31 + 2.0);
    vec3 ground = mh < 0.5 ? ruby : deep;
    vec3 figure = mh < 0.5 ? amber : amber;
    vec3 trim = mh < 0.5 ? sky : ruby;
    float rIn = R - ringW;
    glass = ground*(0.85 + 0.3*hash12(cid + 5.0));
    leadD = min(edgeUV, rIn - rM);
    if (hash12(mid + 7.7) < 0.55) {
      // cross with flared ends
      float aw = 0.013 + 0.010*smoothstep(0.02, 0.07, max(abs(cx), abs(my)));
      float dC = min(abs(cx), abs(my)) - aw;
      dC = max(dC, rM - (rIn - 0.010));
      float inC = step(dC, 0.0);
      glass = mix(glass, figure*(0.9 + 0.2*hash12(cid)), inC);
      float jewel = rM - 0.014;
      glass = mix(glass, pearl, step(jewel, 0.0));
      leadD = mix(leadD, 1.0, inC);
      leadD = min(leadD, abs(dC));
      leadD = min(leadD, abs(jewel));
      // pearls in the corners
      vec2 pc = abs(vec2(cx, my)) - vec2(0.040);
      float pearlD = length(pc) - 0.010;
      glass = mix(glass, trim, step(pearlD, 0.0));
      leadD = min(leadD, abs(pearlD));
    } else {
      // eight-petal rosette
      float an = atan(my, cx + 1e-5);
      float pr = 0.066*(0.50 + 0.50*abs(cos(4.0*an)));
      float dP = rM - pr;
      glass = mix(glass, mix(figure, trim, step(0.040, rM)), step(dP, 0.0));
      float hub = rM - 0.018;
      glass = mix(glass, pearl*0.9, step(hub, 0.0));
      leadD = mix(leadD, 1.0, step(dP, 0.0));
      leadD = min(leadD, abs(dP)*0.7);
      leadD = min(leadD, abs(rM - 0.040));
      leadD = min(leadD, abs(hub));
    }
  }
  // in the oculi: a simple rosette
  if (ocD < 0.0 && lanD > 0.0) {
    float a = atan(op.y, op.x + 1e-5);
    float ro = length(op);
    float prr = 0.050*(0.45 + 0.55*abs(cos(3.0*a)));
    float dP = ro - prr;
    glass = mix(deep, amber, step(dP, 0.0));
    glass = mix(glass, ruby, step(ro, 0.014));
    leadD = min(min(abs(dP)*0.7, abs(ro - 0.014)), abs(ocD));
  }
  float calm = 1.0 - smoothstep(0.12, 0.42, rc);

  // backlight: a slow bright sky with drifting cloud shadows
  float clouds = fbm4(uv*1.6 + vec2(t*0.012, t*0.004));
  float back = 0.60 + 0.70*smoothstep(0.25, 0.8, clouds);
  back *= 0.80 + 0.35*smoothstep(-0.3, 0.5, uv.y);
  // texture inside each piece: brighter centre, mottled, seedy streaks
  float inner = smoothstep(0.0, 0.02, leadD);
  float mottle = vnoise(uv*90.0 + h*17.0);
  float streak = vnoise(vec2(dot(toSite, vec2(0.7, 0.7))*14.0, h*40.0));
  float tex = (0.62 + 0.38*inner)*(0.82 + 0.20*streak)*(0.85 + 0.30*mottle);
  // spectrum: each lancet listens to its own band (lows on the left, highs on the right)
  float band = clamp((colId*colW*m + 0.5*uRes.x)/uRes.x*0.85 + 0.05, 0.0, 1.0);
  float spec = texture2D(uSpectrum, vec2(band, 0.5)).r * uPlaying;
  float isMed = step(rM, R)*step(0.0, dBord);
  float lift = 1.0 + spec*spec*(0.5 + 1.2*isMed) + 0.12*beat*isMed;
  float idleShimmer = 0.92 + 0.08*sin(t*0.6 + h*40.0);
  mediump vec3 col = glass * back * tex * lift * idleShimmer * (1.05 + 0.25*en);

  // lead came between pieces, with a faint highlight
  float leadW = 0.0028 + px*0.5;
  float lead = 1.0 - smoothstep(leadW, leadW + px*1.5, leadD);
  col = mix(col, vec3(0.02, 0.02, 0.025) + vec3(0.05)*(1.0 - smoothstep(0.0, leadW, abs(leadD - leadW*0.5))), lead);
  // iron saddle bars
  float bar = abs(fract(uv.y*4.0 + 0.5) - 0.5)/4.0;
  col *= mix(1.0, 0.12, (1.0 - smoothstep(0.0025, 0.0025 + px*1.5, bar))*step(lanD, 0.0));

  // stone with warm light grazing its edges
  vec3 stoneC = vec3(0.05, 0.045, 0.045)*(0.8 + 0.4*vnoise(uv*40.0));
  col = mix(col, stoneC, stone);

  // light bleeding into the room (soft bloom of the brightest areas)
  col += vec3(0.20, 0.25, 0.55)*0.06*back;

  // ---- grade ----
  col = 1.0 - exp(-col*1.25);
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, 1.10);
  col *= 1.0 - 0.30*calm;
  float bottom = mix(0.14, 1.0, smoothstep(0.02, 0.26, st.y));
  col *= bottom;
  vec2 vg = st - 0.5;
  col *= 1.0 - 0.8*dot(vg, vg)*1.4;
  col += (hash12(gl_FragCoord.xy + fract(t*7.13)*91.0) - 0.5) * 0.018;
  gl_FragColor = vec4(max(col, 0.0)*uDim, 1.0);
}
