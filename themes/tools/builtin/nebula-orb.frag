// WebGL port of FS_NEBULA in orb/orb.c.
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=hash(i), b=hash(i+vec2(1.0,0.0)), c=hash(i+vec2(0.0,1.0)), d=hash(i+vec2(1.0,1.0));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
const mat2 M = mat2(0.80,0.60,-0.60,0.80);
float fbm3(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=M*p*2.03+7.1; a*=.5; } return s/.875; }
float fbm4(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=M*p*2.03+7.1; a*=.5; } return s/.9375; }
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter) * (3.0 / max(uScale, 1.0));
  // Approximate the native renderer's audio-driven clocks from layer time.
  float twistPhase = uTime * (0.07 + 0.05*uMid);
  float twist = 0.85*sin(twistPhase) + 0.35*sin(twistPhase*2.3 + 1.0);
  float breath = (0.5 + 0.5*sin(uTime*0.55)) *
                 (1.0 - 0.4*clamp(uEnergy*3.0, 0.0, 1.0));
  float r0 = length(p);
  float swell = 1.0 + 0.19*uBeat + 0.035*uBass + 0.025*breath;
  p /= swell;
  float r = length(p);
  float t = uTime;
  float ang = t*0.10 + twist*exp(-r*r*4.5) + 1.1*(1.0-smoothstep(0.0,1.3,r));
  float cs=cos(ang), sn=sin(ang);
  vec2 q = vec2(p.x*cs-p.y*sn, p.x*sn+p.y*cs);
  float turb = 0.9 + 0.55*uMid + 0.25*uHigh;
  vec2 w1 = vec2(fbm3(q*1.6 + vec2(0.0, t*0.05)), fbm3(q*1.6 + vec2(5.2, 1.3 - t*0.04)));
  vec2 w2 = vec2(fbm3(q*1.9 + 2.8*w1*turb + vec2(1.7, 9.2) + t*0.03), fbm3(q*1.9 + 2.8*w1*turb + vec2(8.3, 2.8) - t*0.03));
  float f = fbm4(q*2.2 + 2.4*w2*turb + t*0.02);
  float edge = r + (f-0.5)*0.62 + (w1.x-0.5)*0.25;
  float body = 1.0 - smoothstep(0.30, 1.02, edge);
  float dens = body*(0.30 + 1.15*f);
  float ridge = 1.0 - abs(2.0*w2.y - 1.0); ridge = ridge*ridge*ridge;
  vec3 deep = vec3(0.020,0.045,0.26);
  vec3 viol = vec3(0.40,0.16,0.88);
  vec3 cyan = vec3(0.25,0.62,1.00);
  vec3 col = mix(deep, viol, smoothstep(0.25,0.85,w1.x));
  col = mix(col, cyan, smoothstep(0.45,0.95,f)*0.75);
  col *= dens*1.55;
  col += vec3(0.55,0.62,1.0)*ridge*body*(0.22+0.20*uMid+0.18*uHigh);
  col += vec3(0.7,0.8,1.0)*pow(f,5.0)*body*(0.35+0.5*uHigh);
  float core = exp(-r*r*(15.0 - 4.0*uBeat)) * (0.80 + 1.10*uBeat + 0.10*breath);
  float halo = exp(-r*r*2.4)*(0.17 + 0.12*uEnergy);
  col += vec3(0.62,0.78,1.0)*core + vec3(0.30,0.28,0.95)*halo;
  col += vec3(1.0,0.97,1.0)*exp(-r*r*70.0)*(0.55+0.5*uBeat);
  col *= (0.82 + 0.38*uEnergy) * uDim;
  col = 1.0 - exp(-col*1.25);
  col *= 1.0 - smoothstep(1.15, 1.48, r0);
  // The native renderer adds its nebula over the starfield.
  // Premultiplied additive emission uses zero coverage in the layer blend.
  gl_FragColor = vec4(col, 0.0);
}
