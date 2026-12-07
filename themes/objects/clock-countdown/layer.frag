// clock-countdown — a gold-cased, midnight-blue sunburst clock sweeping toward twelve.
// A 64 s loop: 11:55 -> 12:00 in 60 s (second hand: 12 s per turn), a gold bloom at midnight,
// then the hands wind back. Hour marks chime with light on beats; the halo breathes with the bass.
// Lighting: one height field (bezel dome, rehaut, raised indices, faceted dauphine hands) lit via
// finite differences of that field.

const float PI = 3.14159265;
const float TAU = 6.28318531;

vec2 handFrame(vec2 p, float a){ vec2 d = vec2(sin(a), cos(a)); return vec2(dot(p, vec2(d.y, -d.x)), dot(p, d)); }

// faceted dauphine hand: widest at y0, pointed tip at L, short tail
float sdHand(vec2 q, float L, float wmax, float tail){
  float y0 = 0.16*L;
  float w = q.y < y0 ? wmax*mix(0.55, 1.0, clamp((q.y + tail)/(y0 + tail), 0.0, 1.0))
                     : wmax*clamp((L - q.y)/(L - y0), 0.0, 1.0);
  float d = (abs(q.x) - w)*0.96;
  return max(d, max(-q.y - tail, q.y - L));
}
float sdSecond(vec2 q){
  float d = max(abs(q.x) - 0.0024, max(-q.y - 0.075, q.y - 0.285));
  float cw = abs(length(q - vec2(0.0, -0.052)) - 0.010) - 0.0032;
  return min(d, cw);
}
// applied hour indices (12 = double baton, 3/6/9 wider)
float sdIndex(vec2 p, out float which){
  float a = atan(p.x, p.y);
  float sec = TAU/12.0;
  float k = floor((a + sec*0.5)/sec);
  float al = a - k*sec;
  float r = length(p);
  vec2 q = r*vec2(sin(al), cos(al));
  which = mod(k + 12.0, 12.0);
  float main = mod(which, 3.0) < 0.5 ? 1.0 : 0.0;
  float hw = mix(0.0065, 0.0095, main);
  vec2 c = vec2(0.0, 0.238);
  vec2 hs = vec2(hw, mix(0.024, 0.030, main));
  vec2 dq = q - c;
  if (which < 0.5) dq.x = abs(dq.x) - 0.0125;
  vec2 b = abs(dq) - hs + 0.003;
  return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.003;
}

float heightField(vec2 p, float aH, float aM, float aS, float px){
  float r = length(p);
  float h = 0.0;
  // bezel dome with a fine coin-edge knurl on its outer shoulder
  float x = (r - 0.300)/0.056;
  if (x > 0.0 && x < 1.0){
    float a = atan(p.y, p.x);
    h = 0.035*sqrt(max(sin(PI*x), 0.0)) + 0.0015*sin(a*170.0)*smoothstep(0.7, 0.95, x);
  }
  // rehaut (sloped chapter ring)
  h = max(h, 0.010*clamp((r - 0.268)/0.032, 0.0, 1.0)*step(r, 0.300));
  float wi;
  float di = sdIndex(p, wi);
  h = max(h, smoothstep(px, -px, di)*(0.008 + 0.25*min(-di, 0.004)));
  float dh = uPlate > 0.5 ? 1.0 : sdHand(handFrame(p, aH), 0.165, 0.017, 0.032);
  h = max(h, smoothstep(px, -px, dh)*(0.018 + 0.55*(-dh)));
  float dm = uPlate > 0.5 ? 1.0 : sdHand(handFrame(p, aM), 0.250, 0.0125, 0.036);
  h = max(h, smoothstep(px, -px, dm)*(0.022 + 0.6*(-dm)));
  float ds = uPlate > 0.5 ? 1.0 : sdSecond(handFrame(p, aS));
  h = max(h, smoothstep(px, -px, ds)*0.026);
  float dc = r - 0.017;
  h = max(h, smoothstep(px, -px, dc)*(0.028 + 0.6*sqrt(max(-dc, 0.0))*0.1));
  return h;
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.0/uScale;
  float r = length(p);
  if (r > 0.5){ gl_FragColor = vec4(0.0); return; }
  float t = uTime;

  // --- countdown clock ---
  float s = mod(t, 64.0);
  float before = s < 60.0 ? 300.0*(1.0 - s/60.0) : 300.0*smoothstep(62.0, 64.0, s);   // seconds to midnight
  float mins = 60.0 - before/60.0;                    // minutes past eleven
  float aM = mins/60.0*TAU;
  float aH = (11.0 + mins/60.0)/12.0*TAU;
  float aS = mod(-before, 60.0)/60.0*TAU;
  float midnight = smoothstep(59.5, 60.0, s)*smoothstep(63.2, 61.0, s);
  float anticip = smoothstep(48.0, 60.0, s)*step(s, 60.0);

  float beat = uBeat*uPlaying;
  float chime = clamp(0.12 + 0.10*sin(t*1.3) + 0.9*beat + 0.35*anticip + 1.4*midnight, 0.0, 2.5);

  // --- normals from the height field (finite differences) ---
  float e = max(0.0012, 1.2*px);
  float h0 = heightField(p, aH, aM, aS, px);
  float hx = heightField(p + vec2(e, 0.0), aH, aM, aS, px);
  float hy = heightField(p + vec2(0.0, e), aH, aM, aS, px);
  vec3 n = normalize(vec3(-(hx - h0)/e, -(hy - h0)/e, 1.0));
  vec3 L = normalize(vec3(-0.55, 0.65, 0.55));
  vec3 V = vec3(0.0, 0.0, 1.0);
  float dif = max(dot(n, L), 0.0);
  float spe = pow(max(dot(reflect(-L, n), V), 0.0), 36.0);
  float env = 0.5 + 0.5*n.y;
  vec3 gold = vec3(1.0, 0.74, 0.40);
  vec3 L2 = normalize(vec3(0.6, -0.55, 0.5));                  // warm low rim light
  float spe2 = pow(max(dot(reflect(-L2, n), V), 0.0), 20.0);
  float band = smoothstep(0.15, 0.55, n.y) - 0.6*smoothstep(-0.1, -0.5, n.y);   // horizon-style env band
  vec3 metal = gold*(0.08 + 0.50*dif + 0.45*env*env + 0.25*band) + vec3(1.0, 0.93, 0.80)*spe*1.3 + vec3(1.0, 0.6, 0.3)*spe2*0.35;

  // --- dial: midnight-blue sunburst enamel ---
  float a = atan(p.y, p.x);
  float sheen = pow(abs(sin(a - 2.35)), 10.0);
  vec3 dial = vec3(0.020, 0.035, 0.085)*(1.15 - 1.4*r*r);
  dial *= 0.92 + 0.08*sin(a*260.0);
  dial += vec3(0.10, 0.13, 0.24)*sheen*(0.35 + 0.65*smoothstep(0.27, 0.05, r))*0.6;
  dial += vec3(1.0, 0.62, 0.25)*0.22*midnight*exp(-r*r*30.0);  // warm bloom from the centre at midnight
  // printed minute track on the rehaut
  float mk = mod(a/TAU*60.0 + 0.5, 1.0) - 0.5;
  float five = step(abs(mod(a/TAU*12.0 + 0.5, 1.0) - 0.5), 0.02);
  float tick = smoothstep(1.2*px, 0.0, abs(mk)*TAU/60.0*r - mix(0.0012, 0.0024, five));
  tick *= step(0.276, r)*step(r, 0.296);
  dial = mix(dial, gold*0.55, tick);
  // hand shadows
  vec2 so = p - vec2(0.006, -0.009);
  float sd = uPlate > 0.5 ? 1.0 : min(min(sdHand(handFrame(so, aH), 0.165, 0.017, 0.032), sdHand(handFrame(so, aM), 0.250, 0.0125, 0.036)), sdSecond(handFrame(so, aS)));
  dial *= 0.45 + 0.55*smoothstep(-0.004, 0.008, sd);

  // --- compose the face ---
  float wi;
  float di = sdIndex(p, wi);
  float dh = uPlate > 0.5 ? 1.0 : sdHand(handFrame(p, aH), 0.165, 0.017, 0.032);
  float dm = uPlate > 0.5 ? 1.0 : sdHand(handFrame(p, aM), 0.250, 0.0125, 0.036);
  float ds = uPlate > 0.5 ? 1.0 : sdSecond(handFrame(p, aS));
  float dc = r - 0.017;
  float onBezel = smoothstep(0.300 - px, 0.300 + px, r);
  float onRehaut = smoothstep(0.268 - px, 0.268 + px, r)*(1.0 - onBezel);
  mediump vec3 col = dial;
  col = mix(col, mix(dial, metal*0.55, 0.55), onRehaut*(1.0 - tick)*0.6);
  float mi = smoothstep(px, -px, di);
  vec3 idxCol = metal + gold*chime*0.9;
  col = mix(col, idxCol, mi);
  // chime light spilling from the indices onto the dial
  col += gold*chime*0.10*exp(-max(di, 0.0)*90.0)*(1.0 - mi)*(1.0 - onBezel);
  col = mix(col, metal*1.05, smoothstep(px, -px, dh));
  col = mix(col, metal*1.1, smoothstep(px, -px, dm));
  vec3 secCol = mix(metal, vec3(0.95, 0.32, 0.20)*(0.35 + 0.8*dif) + spe, 0.55);
  col = mix(col, secCol, smoothstep(px, -px, ds));
  col = mix(col, metal*1.1, smoothstep(px, -px, dc));
  col = mix(col, metal*(1.0 + 0.4*uBass*uPlaying), onBezel);
  // crystal: soft arc reflection across the glass
  float arc = smoothstep(0.035, 0.0, abs(length(p - vec2(-0.20, 0.30)) - 0.40));
  col += vec3(0.8, 0.85, 1.0)*arc*0.045*(1.0 - onBezel)*step(r, 0.3);

  // --- outer halo (glow) — fades to zero before the square's edge ---
  float halo = exp(-max(r - 0.356, 0.0)*24.0)*smoothstep(0.495, 0.38, r);
  float hi = 0.10 + 0.20*sin(t*0.8)*0.25 + 0.35*uBass*uPlaying + 0.35*beat + 0.30*anticip + 1.1*midnight;
  vec3 glow = vec3(1.0, 0.72, 0.36)*halo*hi;
  // midnight sparkle ring
  float sp = pow(max(sin(a*24.0 + t*0.6), 0.0), 24.0)*exp(-abs(r - 0.39)*45.0)*midnight;
  glow += vec3(1.0, 0.9, 0.7)*sp*0.45*smoothstep(0.48, 0.42, r);

  float alpha = smoothstep(0.356 + px, 0.356 - px, r);
  col = 1.0 - exp(-col*1.5);
  glow = 1.0 - exp(-glow*1.3);
  vec3 rgb = col*alpha + glow*(1.0 - alpha);
  gl_FragColor = vec4(rgb*uDim, alpha);
}
