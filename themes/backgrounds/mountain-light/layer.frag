// Mountain Light — the Transfiguration on the holy mountain: a radiance pours from the summit
// in slow-turning rays, a bright cloud glows around it, and layered ranges fall away into
// blue shadow, their ridges rim-lit by the light.
// Music: the rays swell with the bass and turn a little faster with the energy; the cloud
// shimmers with the highs; beats flare the core softly.

float sq(float x){ return x*x; }
float h21(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s/0.875; }
float vn1(float x){ return vnoise(vec2(x, 0.71)); }
float ridged(float x){ float s = 0.0, a = 0.5, f = 1.0; for (int i = 0; i < 4; i++){ s += a*(1.0 - abs(2.0*vn1(x*f + float(i)*7.3) - 1.0)); f *= 2.1; a *= 0.5; } return s/0.9375; }

float PXU;

void main(){
  float m = min(uRes.x, uRes.y);
  vec2 uv = (gl_FragCoord.xy - 0.5*uRes)/m;
  vec2 sc = gl_FragCoord.xy/uRes;
  float ax = 0.5*uRes.x/m;
  PXU = 1.0/m;
  float t = uTime, pl = uPlaying;
  float bass = uBass*pl, beat = uBeat*pl, high = uHigh*pl;

  vec2 L = vec2(0.0, 0.03);                    // the light, just above the summit
  vec2 lq = uv - L;
  float r = length(lq);
  float ang = atan(lq.y, lq.x + 1e-6);

  // --- sky: deep blue above, luminous toward the light
  mediump vec3 col = mix(vec3(0.07,0.11,0.28), vec3(0.008,0.016,0.060), smoothstep(-0.12, 0.45, uv.y));
  float spin = t*0.012 + 0.08*uEnergy*pl;   // constant speed; audio only nudges (bounded)
  float rays = pow(vnoise(vec2(ang*7.0 + spin*7.0, 1.3)), 2.2)*0.65 + pow(vnoise(vec2(ang*19.0 - spin*11.0, 6.1)), 3.0)*0.45;
  rays *= smoothstep(0.02, 0.12, r)*exp(-r*2.2)*(0.85 + 0.45*bass);
  vec3 lightC = vec3(1.0, 0.90, 0.68);
  col += vec3(1.0, 0.80, 0.48)*rays*0.42*smoothstep(-0.06, 0.02, lq.y);
  col += lightC*(exp(-r*r/0.008)*(1.1 + 0.5*beat) + exp(-r*3.6)*0.40) + vec3(1.0,0.75,0.45)*exp(-r*1.4)*0.10;

  // --- the bright cloud around the summit
  vec2 cp = uv*vec2(2.2, 4.0) + vec2(t*0.006, 0.0);
  float cn = fbm(cp + 3.0);
  float cn2 = fbm(cp*2.1 + vec2(1.7, t*0.01));
  float band = exp(-sq((uv.y - 0.05)/0.14))*exp(-sq(uv.x/0.95));
  float cloud = smoothstep(0.40, 0.78, cn*0.75 + cn2*0.35)*band;
  float lit = exp(-r*2.6);
  vec3 cloudC = mix(vec3(0.16,0.20,0.38), vec3(1.0,0.93,0.78)*1.3, lit);
  cloudC += vec3(1.0,0.9,0.7)*0.25*high*lit*smoothstep(0.6, 0.9, cn2);
  col = mix(col, cloudC, cloud*0.80);
  col += vec3(1.0,0.82,0.55)*0.10*smoothstep(0.55, 0.9, cn2)*band*lit;

  // --- far ranges (violet-blue haze)
  float f1 = -0.19 + 0.16*ridged(uv.x*2.4 + 4.0);
  float m1 = smoothstep(f1 + PXU, f1 - PXU, uv.y);
  vec3 c1 = mix(vec3(0.10,0.12,0.28), vec3(0.36,0.32,0.40), exp(-r*2.5))*(0.8 + 0.2*exp(-(f1 - uv.y)*30.0));
  col = mix(col, c1, m1);

  // --- the holy mountain: a broad dome whose summit holds the light
  float mx = uv.x;
  float mtn = -0.035 - 0.42*mx*mx - 0.05*abs(mx) + 0.030*(ridged(mx*3.5 + 1.0) - 0.5);
  float m2 = smoothstep(mtn + PXU, mtn - PXU, uv.y);
  float depth2 = max(mtn - uv.y, 0.0);
  vec3 c2 = vec3(0.030,0.038,0.095);
  // light washing over the upper slopes and a bright rim on the ridge
  c2 += vec3(1.0,0.78,0.48)*0.16*exp(-depth2*20.0)*exp(-r*3.0);
  c2 += vec3(1.0,0.85,0.60)*0.65*exp(-depth2*220.0)*exp(-r*3.0);
  // gullies
  c2 *= 0.85 + 0.15*fbm(vec2(uv.x*9.0, uv.y*3.0) + 2.0);
  col = mix(col, c2, m2);
  // mist in the valleys
  col += vec3(0.35,0.38,0.55)*0.10*exp(-sq((uv.y + 0.20)/0.05))*(0.7 + 0.3*vnoise(vec2(uv.x*4.0 + t*0.02, 3.0)));

  // --- near foothills, dark for the text row
  float f3 = -0.27 + 0.09*ridged(uv.x*0.9 + 9.0) - 0.04 + 0.05*abs(uv.x);
  float m3 = smoothstep(f3 + PXU, f3 - PXU, uv.y);
  vec3 c3 = vec3(0.018,0.020,0.040) + lightC*0.10*exp(-max(f3 - uv.y, 0.0)*120.0)*exp(-r*1.6);
  col = mix(col, c3, m3);

  // --- grading
  float vig = 1.0 - 0.45*pow(length(vec2(uv.x/(ax + 0.25), (uv.y - 0.05)*1.1)), 2.4);
  col *= max(vig, 0.0);
  col *= mix(0.50, 1.0, smoothstep(0.02, 0.20, sc.y));
  col = 1.0 - exp(-col*1.5);
  col = pow(col, vec3(1.0, 1.0, 1.03));
  col += (h21(gl_FragCoord.xy + fract(t)*13.0) - 0.5)/255.0;
  gl_FragColor = vec4(col*uDim, 1.0);
}
