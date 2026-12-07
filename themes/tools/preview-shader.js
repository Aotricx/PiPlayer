const HEADER = `#version 100
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2  uRes, uCenter;
uniform float uScale;
uniform float uTime, uBass, uMid, uHigh, uEnergy, uBeat, uBeatStrength, uPlaying, uDim;
uniform sampler2D uSpectrum, uNoise;
uniform vec3  uArtColor;
uniform vec4  uDate;
uniform vec2  uSeason;
uniform float uPlate;
float ppNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return texture2D(uNoise,(i+f+256.5)/512.0).r; }
`;
const HEADER_LINES = HEADER.split('\n').length - 1;

/* Same repeating value-noise lattice as the native GLSL path. */
function loadNoise(gl) {
    const size = 512, data = new Uint8Array(size * size);
    const fract = (x) => x - Math.floor(x);
    const f = Math.fround;
    for (let y = 0; y < size; y++) {
        const b = fract(f((y - 256) * f(0.1031)));
        for (let x = 0; x < size; x++) {
            const a = fract(f((x - 256) * f(0.1031)));
            const d = f(f(f(a * f(b + f(33.33))) + f(b * f(a + f(33.33)))) + f(a * f(a + f(33.33))));
            data[y * size + x] = Math.round(fract(f(f(f(a + b) + f(2 * d)) * f(a + d))) * 255);
        }
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, size, size, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
}

/* Musical envelopes for the offline WebGL previews. */
function fakeSong(t, L){
  const key=[0.55,0.8,1,0.85], snA=[0,0.55,1,1], hatA=[0,0.35,1,1];
  t = ((t%8)+8)%8; const u=t*0.5; let f=u-Math.floor(u); const bar=Math.floor(u)&3;
  f=f*f*(3-2*f); const g=key[bar]+(key[(bar+1)&3]-key[bar])*f;
  const bt=t*2, bp=bt-Math.floor(bt), beat=Math.floor(bt)&7;
  const kick = beat===7?0:Math.exp(-bp*7);
  const ghost = bar>=2?0.55*Math.exp(-(((bt+0.5)%1))*9):0;
  const sn = (beat&1)?snA[bar]*Math.exp(-bp*9):0;
  const hat = hatA[bar]*Math.exp(-((bt*2)%1)*14);
  const swell = 0.5+0.5*Math.sin(t*(2*Math.PI/8)-0.5*Math.PI);
  return { bass: L*g*(0.10+0.20*swell+0.75*(kick+ghost)), mid: L*g*(0.18+0.38*swell+0.30*sn+0.10*Math.sin(t*5.3)),
           high: L*g*(0.10+0.12*swell+0.35*sn+0.45*hat), kick: beat===7?0:kick };
}
