// Crystal Prism — a glass prism splitting white light into a spectrum-driven rainbow.
#define PI 3.14159265
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h); }
float sdTri(vec2 p, float r){           // equilateral triangle, apex up, inradius-ish r
  const float k = 1.7320508;
  p.x = abs(p.x) - r; p.y = p.y + r/k;
  if (p.x + k*p.y > 0.0) p = vec2(p.x - k*p.y, -k*p.x - p.y)/2.0;
  p.x -= clamp(p.x, -2.0*r, 0.0);
  return -length(p)*sign(p.y);
}
vec3 rainbow(float t){                  // t: 0 red .. 1 violet
  vec3 c = 0.5 + 0.5*cos(6.2831*(vec3(0.0,0.33,0.67) - t*0.78 + 0.02));
  return pow(c, vec3(1.3));
}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) / uScale;
  float px = 1.0 / max(uScale, 1.0);
  vec2 P = vec2(-0.085, 0.025);                    // prism centre
  float S = 0.17;
  vec2 q = p - P;
  float d = sdTri(q, S);
  mediump vec3 col = vec3(0.0);
  float a = 0.0;
  float t = uTime;
  float win = smoothstep(0.5, 0.44, abs(p.x)) * smoothstep(0.5, 0.44, abs(p.y));

  // geometry: entry on the left face, exit on the right face
  vec2 entry = P + vec2(-0.0935, 0.034);
  vec2 exitp = P + vec2( 0.098, 0.026);
  vec2 src = vec2(-0.52, -0.12);
  float energy = mix(0.35, 0.75 + 0.35*uEnergy, uPlaying);

  // --- incoming white beam
  float db = sdSeg(p, src, entry);
  float outside = smoothstep(-0.002, 0.004, d);
  float beam = (exp(-db/0.0035)*0.9 + exp(-db/0.02)*0.18) * outside;
  beam *= smoothstep(-0.5, -0.30, p.x);
  col += vec3(1.0,0.98,0.95)*beam*energy*(1.0 + 0.4*uBeat);
  a += beam*0.15;

  // --- dispersed rainbow fan
  vec2 v = p - exitp;
  float ang = atan(v.y, max(v.x, 1e-4));
  float spread = 0.36 + 0.08*uBass + 0.02*sin(t*0.5);
  float a0 = -0.10;                                // red edge angle
  float ft = (a0 - ang)/spread;                   // 0 red .. 1 violet
  float fan = smoothstep(-0.04, 0.03, ft) * smoothstep(1.04, 0.97, ft) * step(0.0, v.x);
  float dist = length(v);
  if (fan > 0.0) {
    float bt = clamp(ft, 0.0, 1.0);
    // seven bands, each driven by a slice of the spectrum (red = bass .. violet = highs)
    float bi = floor(bt*7.0);
    float lv = texture2D(uSpectrum, vec2((bi+0.5)/7.0*0.9 + 0.03, 0.5)).r;
    float lvs = texture2D(uSpectrum, vec2(bt*0.9 + 0.03, 0.5)).r;
    float idle = 0.35 + 0.15*sin(bt*9.0 - t*0.8);
    float lvl = mix(idle, 0.25 + 1.1*mix(lvs, lv, 0.5), uPlaying);
    float edge = 1.0 - 0.35*smoothstep(0.35, 0.5, abs(fract(bt*7.0) - 0.5));  // soft band separation
    float fall = smoothstep(0.0, 0.03, dist) * exp(-dist*1.5);
    float shimmer = 1.0 + 0.10*sin(dist*40.0 - t*5.0)*uPlaying;
    vec3 rc = rainbow(bt)*lvl*edge*fall*shimmer*fan*1.3;
    rc *= outside * smoothstep(0.46, 0.20, p.x) * smoothstep(0.49, 0.36, abs(p.y));
    col += rc;  a += dot(rc, vec3(0.333))*0.15;
  }

  // --- glass body
  float body = smoothstep(px, -px, d);
  if (body > 0.0) {
    // facet shading: three inner faces meeting at the centre (pyramid look)
    // glass body: cool vertical gradient + a chamfered inner edge
    vec3 g = mix(vec3(0.05,0.08,0.14), vec3(0.16,0.22,0.32), smoothstep(-0.1, 0.2, q.y));
    float cham = smoothstep(-0.016, -0.012, d);           // bevel band along the edges
    // bevel lighting from SDF finite differences
    vec2 e = vec2(0.002, 0.0);
    vec2 gn = normalize(vec2(sdTri(q+e.xy,S)-sdTri(q-e.xy,S), sdTri(q+e.yx,S)-sdTri(q-e.yx,S)) + 1e-6);
    float bl = dot(gn, normalize(vec2(-0.6, 0.8)));
    g += vec3(0.55,0.7,0.95)*cham*(0.25 + 0.45*max(bl,0.0));
    g -= vec3(0.03)*cham*max(-bl, 0.0);
    // inner beam (white, fading into colour towards the exit)
    float di = sdSeg(p, entry, exitp);
    float u = clamp((p.x - entry.x)/(exitp.x - entry.x), 0.0, 1.0);
    vec3 inner = mix(vec3(1.0), rainbow(fract(u*0.6 + 0.1)), u*0.6);
    g += inner*(exp(-di/0.004)*0.7 + exp(-di/0.03)*0.18)*energy;
    // internal caustic sparkle
    // dispersion already starting inside, along the exit face
    float ex = exp(-length(p - exitp)/0.04);
    g += rainbow(clamp(0.5 - (p.y - exitp.y)*8.0, 0.0, 1.0))*ex*0.25*energy;
    // edge highlights (bright rim near the edges, stronger on the lit top-left)
    float rim = exp(d/0.006);
    float lit = 0.6 + 0.4*dot(normalize(q + 1e-4), normalize(vec2(-0.6, 0.8)));
    g += vec3(0.75,0.88,1.0)*rim*lit*0.9;
    // light catching the facets' ridges
    // soft internal reflection of the inner beam off the base
    g += vec3(0.7,0.8,1.0)*exp(-abs(q.y + S/1.732 - 0.03)/0.01)*0.08*energy;
    // subtle rainbow film tinting
    g += rainbow(fract(q.x*3.0 - q.y*2.0 + t*0.05))*0.05;
    col = col*(1.0 - body*0.85) + g*body;
    a = max(a, body*0.8);
  }
  // vertex glints
  vec2 apex = P + vec2(0.0, 2.0*S/1.7320508);
  float gl = exp(-length(p - apex)/0.012)*(0.35 + 0.4*uHigh);
  col += vec3(0.9,0.95,1.0)*gl;
  // exit flare on beats
  float ef = exp(-length(p - exitp)/0.02)*(0.25 + 0.6*uBeat*uPlaying);
  col += vec3(1.0,0.95,0.9)*ef;
  a += (gl + ef)*0.1;

  col *= win;  a *= win;
  col = 1.0 - exp(-col*1.2);
  gl_FragColor = vec4(col*uDim, clamp(a, 0.0, 1.0));
}
