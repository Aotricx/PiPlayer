// new-dawn — a sun rising over layered misty hills, god rays reaching up through an indigo-to-gold sky.

float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ return ppNoise(p); }
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(5.2, 1.3); a *= 0.5; }
  return s + 0.03125;
}
// 1D ridge profile (3 octaves)
float ridge(float x, float seed){
  return vnoise(vec2(x * 2.2, seed)) * 0.60 + vnoise(vec2(x * 5.3, seed + 7.0)) * 0.28 + vnoise(vec2(x * 13.0, seed + 3.0)) * 0.12;
}

void main(){
  vec2 res = uRes;
  vec2 uv = gl_FragCoord.xy / res;
  float X = (gl_FragCoord.x - 0.5 * res.x) / res.y;
  float Y = uv.y;
  float t = uTime;
  float pl = uPlaying;
  float en = uEnergy * pl, beat = uBeat * pl;
  float pxY = 1.0 / res.y;

  float y0 = 0.30;                                         // horizon / sun centre height
  vec2 sun = vec2(0.0, y0 + 0.005 + 0.004 * sin(t * 0.05));
  vec2 dv = vec2(X, Y) - sun;
  float dist = length(dv);

  // ---------- sky gradient ----------
  float hy = max(Y - y0, 0.0);
  vec3 cTop  = vec3(0.030, 0.040, 0.140);
  vec3 cHigh = vec3(0.120, 0.110, 0.300);
  vec3 cMid  = vec3(0.520, 0.280, 0.360);
  vec3 cLow  = vec3(1.000, 0.620, 0.300);
  vec3 sky = mix(cLow, cMid, smoothstep(0.0, 0.16, hy));
  sky = mix(sky, cHigh, smoothstep(0.10, 0.40, hy));
  sky = mix(sky, cTop, smoothstep(0.35, 0.72, hy));
  // warm bloom around the sun, wider horizontally
  float bloom = exp(-length(dv * vec2(0.55, 1.4)) * 4.0);
  sky += vec3(1.00, 0.62, 0.30) * bloom * (0.55 + 0.15 * en);
  sky += vec3(1.00, 0.85, 0.60) * exp(-dist * 14.0) * 0.6;

  // ---------- god rays (angular noise from the sun) ----------
  float ang = atan(dv.x, dv.y + 1e-5);                    // 0 = straight up
  vec2 ad = vec2(sin(ang), cos(ang));
  float r1 = vnoise(ad * 9.0 + vec2(t * 0.020, 0.0));
  float r2 = vnoise(ad * 23.0 - vec2(0.0, t * 0.030));
  float spec = texture2D(uSpectrum, vec2(clamp(abs(ang) / 1.6, 0.02, 0.98), 0.5)).r * pl;
  float rays = smoothstep(0.35, 0.95, r1) * 0.7 + smoothstep(0.55, 1.0, r2) * 0.45;
  rays *= 0.75 + 0.35 * en + 0.45 * spec + 0.15 * beat;
  rays *= 0.85 + 0.15 * sin(t * 0.35 + ang * 5.0);
  float rayFall = exp(-dist * 1.9) * smoothstep(0.0, 0.05, hy) * smoothstep(1.35, 0.0, abs(ang));
  sky += vec3(1.0, 0.78, 0.48) * rays * rayFall * 0.45;

  // thin high clouds, gold-lit from beneath
  float cn = fbm(vec2(X * 1.4 + t * 0.006, Y * 7.0));
  float cl = smoothstep(0.50, 0.78, cn) * smoothstep(y0 + 0.08, y0 + 0.20, Y) * smoothstep(0.92, 0.60, Y);
  vec3 cloudC = mix(vec3(1.0, 0.66, 0.42), vec3(0.42, 0.28, 0.45), smoothstep(0.40, 0.80, Y));
  cloudC *= 0.65 + 0.55 * exp(-abs(X) * 1.2);
  sky = mix(sky, cloudC, cl * 0.45);

  // last few stars fading at the top
  vec2 sg = gl_FragCoord.xy / 3.0;
  vec2 cell = floor(sg / 10.0);
  float hs = hash12(cell);
  vec2 sp = (cell + 0.2 + 0.6 * vec2(hash12(cell + 7.1), hash12(cell + 3.3))) * 10.0;
  float star = smoothstep(1.1, 0.0, length(sg - sp)) * step(0.94, hs) * smoothstep(0.70, 0.95, Y);
  sky += vec3(0.8, 0.85, 1.0) * star * 0.35 * (0.6 + 0.4 * sin(t * 0.7 + hs * 40.0));

  // ---------- sun disc ----------
  float sr = 0.052 * (1.0 + 0.02 * beat);
  float disc = smoothstep(sr + 1.5 * pxY, sr - 1.5 * pxY, dist);
  float limb = sqrt(max(1.0 - (dist * dist) / (sr * sr), 0.0));
  vec3 sunC = mix(vec3(1.0, 0.62, 0.25), vec3(1.0, 0.96, 0.85), limb);
  mediump vec3 col = mix(sky, sunC * 1.6, disc);

  // ---------- layered hills with valley mist ----------
  // far -> near; each layer: ridge height, colour, mist above it
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float base = y0 + 0.004 - fi * 0.058;
    float amp = 0.040 + fi * 0.028;
    float sc = 1.3 + fi * 0.40;
    float h = base + amp * ridge(X * sc + fi * 3.7, fi * 11.0);
    float m = smoothstep(h + pxY * 1.2, h - pxY * 1.2, Y);
    float near = fi / 3.0;
    // atmospheric perspective: far hills take the warm haze, near hills go deep indigo
    vec3 haze = mix(vec3(0.85, 0.52, 0.38), vec3(0.42, 0.26, 0.36), smoothstep(0.0, 0.6, abs(X)));
    vec3 hill = mix(haze * 0.95, vec3(0.022, 0.024, 0.060), pow(near, 0.8));
    // sun-facing rim light along the ridge crest
    float crest = exp(-max(h - Y, 0.0) / 0.006) * m;
    hill += vec3(1.0, 0.62, 0.32) * crest * (0.55 - 0.40 * near) * exp(-abs(X) * 1.6);
    // vertical gradient inside the layer: mist pooling at the bottom of each layer
    float inLayer = clamp((h - Y) / 0.08, 0.0, 1.0);
    hill = mix(hill, hill * 0.55, inLayer);
    col = mix(col, hill, m);
    // mist band hugging the top of this layer (drifting)
    float mistN = vnoise(vec2(X * 3.0 - t * 0.010 * (1.0 + fi), fi * 5.0 + Y * 8.0));
    float mist = exp(-abs(Y - (h - 0.030)) / 0.022) * (0.35 + 0.65 * mistN) * (1.0 - near * 0.7);
    col += mix(vec3(0.95, 0.65, 0.50), vec3(0.45, 0.35, 0.55), near) * mist * 0.10 * m;
  }

  // ---------- grade: calm centre, vignette, dark bottom ----------
  vec2 vq = uv - vec2(0.5, 0.45);
  col *= 1.0 - 0.45 * smoothstep(0.35, 0.95, length(vq * vec2(1.0, 1.15)));
  col *= mix(0.40, 1.0, smoothstep(0.0, 0.20, Y));

  col = 1.0 - exp(-col * 1.35);
  col = pow(col, vec3(0.98, 1.0, 1.04));
  col += (hash12(gl_FragCoord.xy + fract(t) * 71.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uDim, 1.0);
}
