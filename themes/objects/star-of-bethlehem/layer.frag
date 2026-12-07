// Star of Bethlehem — a faceted, luminous eight-pointed star with long tapering rays; the
// lowest ray stretches down like a beam toward the manger. Fine light streaks turn slowly.
// Music: rays lengthen with the bass, glints run along the rays with the highs, beats swell
// the core.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }

const float PI = 3.14159265;
float PX;

// tapered light ray from the centre along dir
float ray(vec2 q, vec2 dir, float len, float w0){
  float a = dot(q, dir);
  if (a <= 0.0) return 0.0;
  float c = abs(q.x*dir.y - q.y*dir.x);
  float u = a/len;
  float w = w0*pow(max(1.0 - u, 0.0), 1.4) + 1e-4;
  float core = exp(-c/w);
  return core*smoothstep(1.0, 0.0, u);
}

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  PX = 1.0/max(uScale, 1.0);
  float em = smoothstep(0.5, 0.40, max(abs(p.x), abs(p.y)));
  if (em <= 0.0){ gl_FragColor = vec4(0.0); return; }
  float t = uTime;
  float pl = uPlaying;
  vec2 c = vec2(0.0, 0.10);
  vec2 q = p - c;
  float r = length(q);

  float breathe = 0.5 + 0.5*sin(t*0.5);
  float bass = uBass*pl, beat = uBeat*pl, high = uHigh*pl;
  float grow = 1.0 + 0.22*bass + 0.04*breathe;

  // --- rays: 4 cardinal (bottom one long), 4 diagonal
  float R = 0.0;
  R += ray(q, vec2(0.0, 1.0), 0.27*grow, 0.010);
  R += ray(q, vec2(1.0, 0.0), 0.30*grow, 0.010);
  R += ray(q, vec2(-1.0, 0.0), 0.30*grow, 0.010);
  R += 1.15*ray(q, vec2(0.0, -1.0), 0.50, 0.013);           // the beam toward the manger
  float d = 0.70710678;
  R += 0.55*ray(q, vec2(d, d), 0.16*grow, 0.007);
  R += 0.55*ray(q, vec2(-d, d), 0.16*grow, 0.007);
  R += 0.55*ray(q, vec2(d, -d), 0.16*grow, 0.007);
  R += 0.55*ray(q, vec2(-d, -d), 0.16*grow, 0.007);

  // --- slowly turning fine streaks (glory)
  float ang = atan(q.y, q.x + 1e-6);
  float st = 0.0;
  st += pow(vnoise(vec2(ang*9.0 + t*0.05, 0.5)), 3.0);
  st += pow(vnoise(vec2(ang*17.0 - t*0.035, 4.5)), 4.0);
  float glory = st*exp(-r*7.5)*smoothstep(0.03, 0.10, r)*(0.30 + 0.25*uEnergy*pl);

  // --- glints running outward along the main rays with the highs
  float glint = 0.0;
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    vec2 dir = i == 0 ? vec2(0.0, 1.0) : (i == 1 ? vec2(1.0, 0.0) : (i == 2 ? vec2(-1.0, 0.0) : vec2(0.0, -1.0)));
    float len = i == 3 ? 0.40 : 0.22;
    float ph = fract(t*0.22 + fi*0.37);
    vec2 gp = dir*(0.05 + ph*len);
    float gd = length(q - gp);
    glint += exp(-gd*gd/0.00012)*sin(ph*PI)*(0.25 + 1.2*high);
  }

  // --- faceted star body (8 points) with bevel shading
  float n = 8.0;
  float sector = 2.0*PI/n;
  float a = mod(ang + PI*0.5 + sector*0.5, sector) - sector*0.5;  // points on the axes
  float fa = a/(sector*0.5);                                      // -1..1 across a point
  float longP = mod(floor((ang + PI*0.5 + sector*0.5)/sector), 2.0) < 0.5 ? 1.0 : 0.62;
  float rOut = 0.115*longP*(1.0 + 0.05*beat), rIn = 0.036;
  // star edge: straight line between inner vertex and tip, in polar form
  float tip = rOut, inner = rIn;
  float edgeR = mix(tip, inner, smoothstep(0.0, 1.0, abs(fa)));
  edgeR = 1.0/mix(1.0/tip, 1.0/inner, abs(fa));                   // straight edges
  float body = smoothstep(edgeR + PX*1.5, edgeR - PX*1.5, r);
  float side = fa > 0.0 ? 1.0 : 0.0;
  float lightA = mod(floor((ang + PI*0.5 + sector*0.5)/sector), 8.0);
  float facet = side > 0.5 ? 0.75 + 0.25*sin(lightA*0.9 + 0.3) : 1.0 - 0.15*cos(lightA*0.9);
  float ridge = exp(-sq(fa/0.06));
  vec3 bodyCol = mix(vec3(1.0,0.82,0.50), vec3(1.0,0.97,0.90), smoothstep(edgeR, 0.0, r))*facet;
  bodyCol += vec3(1.0)*ridge*0.35;

  // --- core + halo
  float coreI = 1.0 + 0.6*beat + 0.15*breathe;
  float core = exp(-r*r/0.0009)*coreI;
  float halo = exp(-r*r/0.010)*0.55 + exp(-r*r/0.05)*0.22 + exp(-r/0.18)*0.10;
  halo *= 0.9 + 0.25*bass;

  vec3 gold = vec3(1.0, 0.78, 0.42);
  vec3 white = vec3(1.0, 0.96, 0.88);
  vec3 blue = vec3(0.55, 0.70, 1.0);
  mediump vec3 col = vec3(0.0);
  col += mix(gold, white, exp(-r*8.0))*R*1.25*(1.0 + 0.3*bass);
  col += mix(gold, blue, smoothstep(0.05, 0.25, r))*glory;
  col += white*glint;
  col += mix(gold*0.85, blue*0.6, smoothstep(0.05, 0.35, r))*halo;
  col += white*core*1.4;
  // body sits over the glow (but is itself luminous)
  col = mix(col, bodyCol*1.6 + white*core*0.6, body);

  float alpha = clamp(body + 0.35*(R + halo + core + glint), 0.0, 1.0);
  col = 1.0 - exp(-col*1.2);
  col *= em*uDim;
  gl_FragColor = vec4(col, alpha*em);
}
