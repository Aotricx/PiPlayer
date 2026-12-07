// memorial-dusk — rows of white headstones in perspective, back-lit by an ember dusk.
// A distant flag (half-staff in May, full staff in November). Very gentle audio response.

float hash11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; }
  return s + 0.03125;
}

void main(){
  vec2 res = uRes;
  vec2 uv = gl_FragCoord.xy / res;
  float X = (gl_FragCoord.x - 0.5 * res.x) / res.y;       // aspect-correct horizontal
  float Y = uv.y;
  float t = uTime;
  float pl = uPlaying;
  float breath = 1.0 + 0.10 * uEnergy * pl + 0.04 * uBeat * pl + 0.03 * sin(t * 0.25);
  float pxY = 1.0 / res.y;

  float y0 = 0.33;                                         // horizon
  vec2 sun = vec2(0.18, y0 - 0.02);

  // ---------- sky ----------
  float hy = max(Y - y0, 0.0);
  vec3 skyTop = vec3(0.020, 0.024, 0.070);
  vec3 skyMid = vec3(0.090, 0.070, 0.190);
  vec3 skyLow = vec3(0.420, 0.170, 0.120);
  vec3 sky = mix(skyLow, skyMid, smoothstep(0.0, 0.22, hy));
  sky = mix(sky, skyTop, smoothstep(0.18, 0.62, hy));
  float sd = length((vec2(X, Y) - sun) * vec2(0.55, 1.6));
  sky += vec3(1.00, 0.45, 0.16) * exp(-sd * 5.5) * 0.65 * breath;
  sky += vec3(0.90, 0.35, 0.22) * exp(-hy * 22.0) * 0.40 * breath;

  // thin stratus clouds lit from below
  float cn = fbm(vec2(X * 1.6 + t * 0.004, Y * 11.0 - t * 0.002));
  float band = smoothstep(0.42, 0.75, cn) * smoothstep(y0 + 0.03, y0 + 0.12, Y) * smoothstep(0.80, 0.52, Y);
  vec3 cloudLit = mix(vec3(0.85, 0.42, 0.25), vec3(0.20, 0.14, 0.28), smoothstep(y0 + 0.05, 0.65, Y));
  cloudLit *= 0.6 + 0.6 * exp(-abs(X - sun.x) * 1.5);
  sky = mix(sky, cloudLit * breath, band * 0.55);

  // faint first stars
  vec2 sg = gl_FragCoord.xy / 3.0;
  vec2 cell = floor(sg / 9.0);
  float hs = hash12(cell);
  vec2 sp = (cell + 0.2 + 0.6 * vec2(hash12(cell + 7.1), hash12(cell + 3.3))) * 9.0;
  float star = smoothstep(1.1, 0.0, length(sg - sp)) * step(0.93, hs);
  star *= smoothstep(0.55, 0.85, Y) * (0.6 + 0.4 * sin(t * (0.5 + hs * 2.0) + hs * 30.0));
  sky += vec3(0.80, 0.85, 1.0) * star * 0.35;

  mediump vec3 col = sky;

  // ---------- distant tree line ----------
  float tl = y0 + 0.010 + 0.018 * (vnoise(vec2(X * 9.0, 1.0)) * 0.6 + vnoise(vec2(X * 23.0, 5.0)) * 0.3 + vnoise(vec2(X * 60.0, 9.0)) * 0.1);
  tl += 0.010 * smoothstep(0.3, 0.9, vnoise(vec2(X * 4.0, 3.0)));
  float treeM = smoothstep(tl + pxY, tl - pxY, Y);
  vec3 treeC = mix(vec3(0.10, 0.06, 0.10), vec3(0.20, 0.09, 0.08), exp(-abs(X - sun.x) * 3.0));
  col = mix(col, treeC, treeM);

  // ---------- flag on its pole (half-staff in May, full staff otherwise) ----------
  float poleX = -0.52;
  float poleTop = 0.80;
  float poleD = abs(X - poleX);
  float poleM = smoothstep(1.6 * pxY, 0.4 * pxY, poleD) * step(y0 - 0.05, Y) * step(Y, poleTop);
  float fin = length(vec2(X - poleX, Y - poleTop - 0.004)) - 0.005;
  poleM = max(poleM, smoothstep(pxY, -pxY, fin));
  float half_ = (uDate.y > 4.5 && uDate.y < 5.5) ? 1.0 : 0.0;
  float flagTop = mix(poleTop - 0.008, 0.615, half_);
  float fx = X - poleX;
  float wave = 0.0055 * sin(fx * 38.0 - t * 1.8) * smoothstep(0.0, 0.05, fx) + 0.003 * sin(fx * 71.0 - t * 2.9) * fx * 8.0;
  float fl = 0.125;
  float fh = 0.068;
  float fyl = Y - (flagTop - fh) - wave - fx * 0.05;
  float flagD = max(max(-fx, fx - fl), max(-fyl, fyl - fh));
  float flagM = smoothstep(pxY, -pxY, flagD);
  // hint of stripes and canton in the dim back-light
  float stripe = step(0.5, fract(fyl / fh * 6.5));
  float canton = step(fx, fl * 0.40) * step(fh * 0.46, fyl);
  vec3 flagC = mix(vec3(0.080, 0.032, 0.045), vec3(0.10, 0.085, 0.095), stripe * 0.7);
  flagC = mix(flagC, vec3(0.030, 0.035, 0.070), canton);
  float sheen = 0.5 + 0.5 * sin(fx * 38.0 - t * 1.8 + 1.2);
  flagC *= 0.75 + 0.6 * sheen;
  vec3 silC = vec3(0.025, 0.022, 0.040);
  col = mix(col, silC, poleM);
  col = mix(col, flagC * breath, flagM);

  // ---------- field + headstone rows ----------
  if (Y < tl + 0.002){
    // grass: dark, fogging toward the horizon glow
    float depth = clamp((y0 - Y) / y0, 0.0, 1.0);
    vec3 grass = mix(vec3(0.23, 0.12, 0.11), vec3(0.035, 0.050, 0.055), smoothstep(0.0, 0.35, depth));
    grass += vec3(0.30, 0.12, 0.06) * exp(-depth * 18.0) * exp(-abs(X - sun.x) * 2.0) * breath;
    if (Y < y0) col = grass;

    float hc = 0.062;                                     // camera height
    for (int k = 0; k < 18; k++){
      float fk = float(k);
      float Z = 0.40 * pow(1.19, fk);
      float yg = y0 - hc / Z;
      float Hs = 0.029, Ws = 0.0135, S = 0.046;
      float top = yg + Hs / Z;
      if (Y < yg - 0.002 || Y > top + 2.0 * pxY) continue;
      float wx = X * Z + hash11(fk) * S + 0.15 * fk * S;   // world x (rows slightly staggered)
      float ci = floor(wx / S);
      float lx = wx - (ci + 0.5) * S;
      float wy = (Y - yg) * Z;
      // rounded-top tablet
      float r = Ws * 0.5;
      vec2 q = vec2(abs(lx), wy - (Hs - r));
      float dTab = (q.y > 0.0) ? length(q) - r : abs(lx) - r;
      dTab = max(dTab, -wy);
      float aa = pxY * Z * 1.2;
      float m = smoothstep(aa, -aa, dTab);
      if (m > 0.001){
        // back-lit marble: cool shadowed face, warm rim along the top edge
        float fog = smoothstep(0.0, 1.0, fk / 17.0);
        float topRim = exp(-max(-dTab, 0.0) / (0.0016 + 0.4 * aa)) * smoothstep(Hs * 0.45, Hs * 0.95, wy);
        float side = lx / r;
        vec3 face = vec3(0.125, 0.13, 0.17) * (0.75 + 0.25 * wy / Hs) * (0.92 + 0.08 * side);
        face += vec3(0.16, 0.09, 0.07) * smoothstep(0.2 * Hs, Hs, wy) * 0.5;
        vec3 rim = vec3(1.00, 0.66, 0.40) * breath * (0.9 - 0.4 * fog);
        vec3 stone = face + rim * topRim * 0.9;
        float lightSide = smoothstep(-0.2, 1.0, side * sign(sun.x - X + 1e-4));
        stone += vec3(0.35, 0.18, 0.10) * lightSide * 0.10;
        // atmospheric haze toward the horizon
        vec3 haze = mix(vec3(0.30, 0.15, 0.14), vec3(0.55, 0.25, 0.15), exp(-abs(X - sun.x) * 2.0));
        stone = mix(stone, haze, fog * 0.75);
        // small soft shadow at the base
        col = mix(col, stone, m);
        break;
      }
      // contact shadow on the grass just in front of the row
      float sh = smoothstep(0.004, 0.0, abs(lx) - r) * smoothstep(-0.004 / Z, 0.0, Y - yg) * step(Y, yg);
      col *= 1.0 - 0.35 * sh;
    }
  }

  // ---------- drifting motes of light ----------
  vec3 motes = vec3(0.0);
  for (int i = 0; i < 9; i++){
    float fi = float(i);
    float spd = 0.004 + 0.006 * hash11(fi + 1.0);
    float mx = fract(hash11(fi + 2.0) + t * spd) * 2.0 - 1.0;
    float my = 0.20 + 0.20 * hash11(fi + 4.0) + 0.015 * sin(t * 0.3 + fi * 2.0);
    vec2 d = vec2(X - mx * 0.9, Y - my);
    float tw = 0.5 + 0.5 * sin(t * (0.4 + 0.3 * hash11(fi + 6.0)) + fi * 3.0);
    motes += vec3(1.0, 0.72, 0.42) * tw * 0.000012 / (dot(d, d) + 0.000012);
  }
  col += motes * 0.35 * (0.8 + 0.3 * uEnergy * pl);

  // ---------- calm centre, vignette, dark bottom ----------
  vec2 oc = vec2(X, Y - 0.575);
  col *= 1.0 - 0.12 * exp(-dot(oc, oc) * 6.0);
  vec2 vq = uv - vec2(0.5, 0.55);
  col *= 1.0 - 0.55 * smoothstep(0.35, 0.95, length(vq * vec2(1.0, 1.1)));
  col *= mix(0.30, 1.0, smoothstep(0.0, 0.22, Y));

  col = 1.0 - exp(-col * 1.45);
  col = pow(col, vec3(1.0, 1.02, 0.98));
  col += (hash12(gl_FragCoord.xy + fract(t) * 51.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uDim, 1.0);
}
