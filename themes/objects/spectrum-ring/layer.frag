// Spectrum Ring — mirrored bars and peak dots around an album-tinted glass dial.
#define PI 3.14159265
vec3 spectrumColor(float u) {
  return mix(mix(vec3(1.0,.22,.52),vec3(.47,.31,1.0),clamp(u*2.0,0.0,1.0)),
             mix(vec3(.47,.31,1.0),vec3(.28,1.0,.87),clamp(u*1.8-.8,0.0,1.0)),u);
}
void main(){
  vec2 p=(gl_FragCoord.xy-uCenter)/uScale;
  float r=length(p), px=1.0/uScale;
  float a=atan(p.x,p.y+1e-6);
  float u=abs(a)/PI, bin=min(floor(u*36.0),35.0);
  float f=(bin+.5)/36.0;
  vec2 band=texture2D(uSpectrum,vec2(.015+f*.94,.5)).rg;
  float lv=max(band.r,(.037+.022*sin(f*14.0-uTime*1.1))*(1.0-uPlaying));
  float peak=max(band.g,lv), R=.20*(1.0+.025*uBeat);
  float angle=f*PI*sign(a);
  vec2 dir=vec2(sin(angle),cos(angle));
  float x=abs(dot(p,vec2(dir.y,-dir.x))), y=dot(p,dir)-R-.012;
  float barEnd=.010+.165*lv, peakPos=.026+.165*peak;
  float side=1.0-smoothstep(.0062-px,.0062+px,x);
  float bars=side*smoothstep(-px,px,y)*(1.0-smoothstep(barEnd-px,barEnd+px,y));
  float inner=side*smoothstep(-.036-.045*lv-px,-.036-.045*lv+px,y)*(1.0-smoothstep(-.028-px,-.028+px,y));
  float dotPeak=1.0-smoothstep(.0058-px,.0058+px,length(vec2(x,y-peakPos)));
  float ring=1.0-smoothstep(.0018,.0018+px,abs(r-R+.004));
  float halo=exp(-(r-R)*(r-R)/.011)*(.08+.12*uBeat+.20*lv*uPlaying);
  mediump vec3 color=spectrumColor(f);
  mediump vec3 light=color*(bars*(.60+.55*clamp(y/barEnd,0.0,1.0))+.49*inner+halo)
    + mix(color,vec3(.95,.92,1.0),.55)*(dotPeak+(1.0+.30*uBeat)*ring);
  float glass=1.0-smoothstep(R-.030-px,R-.030+px,r);
  float radius=clamp(r/(R-.030),0.0,1.0);
  mediump vec3 core=mix(max(uArtColor,vec3(.08))*.38,vec3(.018,.018,.045),radius*radius);
  core+=vec3(.22,.19,.31)*smoothstep(.86,1.0,radius);
  light=mix(light,core,glass);
  gl_FragColor=vec4((1.0-exp(-light*1.1))*uDim,max(max(max(bars,inner*.8),dotPeak),max(ring,glass*.92)));
}
