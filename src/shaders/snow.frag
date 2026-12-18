precision highp float;

uniform sampler2D uCarve;      // where the visitor has swept; red channel only
uniform vec2      uCarveTexel; // 1 / texture size
uniform sampler2D uDust;       // the dusting, tiled: red is coverage
uniform float uTime;
uniform float uDustScale;      // tile repeats per world unit
uniform float uCover;          // how dense the snow is where it lies
uniform float uViewHalfX;      // world x at the left and right of the frame
uniform float uBank;           // how far in from there the snow reaches
uniform float uBankFit;        // that distance narrowed on a tall frame
uniform float uBankEdge;       // how far the drift line wanders
uniform float uMidSnow;        // the thin dust left over the open ice
uniform float uErase;          // how completely a sweep takes it off
uniform float uFeather;        // how far a sweep fades out from its middle
uniform float uRim;            // how much it banks along the edge of a sweep
uniform float uRagged;         // how far the grain eats into a sweep's edge
uniform float uCrack;          // the ice's own fractures
uniform float uSparkle;        // and the light coming off it
uniform float uIceAlpha;       // how much the ice hides what is swimming below
uniform vec3  uSunDir;
uniform vec3  uSnowHi;         // snow with the sky on it
uniform vec3  uSnowLo;         // snow in its own shade, which is blue
uniform vec3  uIceDeep;        // the frozen pool, where it set clear
uniform vec3  uIceLight;       // and where it clouded
uniform vec3  uHaze;           // the cold air the pool's edges dissolve into
uniform vec2  uObjPos[OBJ_COUNT];
uniform float uObjRx[OBJ_COUNT];
uniform float uObjRz[OBJ_COUNT];
uniform float uObjAngle[OBJ_COUNT];

varying vec2 vWorldXZ;

// Trig-free hash, kept from the summer shaders for the same reason: the usual
// fract(sin(dot(...))) loses its low bits out at the far end of a 98 unit pool
// and the field collapses into stripes.
vec2 _h2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return -1.0 + 2.0 * fract((p3.xx + p3.yz) * p3.zy);
}
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(dot(_h2(i),f),                    dot(_h2(i+vec2(1,0)),f-vec2(1,0)),u.x),
             mix(dot(_h2(i+vec2(0,1)),f-vec2(0,1)),dot(_h2(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * gnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 cuv = vec2((vWorldXZ.x + 11.0) / 22.0, (vWorldXZ.y + 49.0) / 98.0);

  // ── What has been swept ───────────────────────────────────────────────────
  // Five taps give the swept amount and the slope of its boundary at once. The
  // slope is only non-zero at the edge of a stroke, which is where the snow a
  // sweep pushed has to end up.
  vec2  e  = uCarveTexel * 1.25;
  float c  = texture2D(uCarve, cuv).r;
  float cl = texture2D(uCarve, cuv - vec2(e.x, 0.0)).r;
  float cr = texture2D(uCarve, cuv + vec2(e.x, 0.0)).r;
  float cb = texture2D(uCarve, cuv - vec2(0.0, e.y)).r;
  float ct = texture2D(uCarve, cuv + vec2(0.0, e.y)).r;
  float swept = (c * 2.0 + cl + cr + cb + ct) / 6.0;
  float edge  = length(vec2(cr - cl, ct - cb));

  // ── The grain ─────────────────────────────────────────────────────────────
  // Read first, because it is both what lies on the ice and what decides where
  // the edge of a sweep falls. Coverage, not a surface: snow this thin has no
  // relief to light, and what you see is how much of the ice each patch of
  // grains happens to hide.
  //
  // It comes from a mipmapped tile rather than from noise evaluated per pixel,
  // and the mipmaps are the whole point. A grain is about a pixel across, and
  // a procedural one that size crawls against the pixel grid whenever the
  // camera pans. The second read is the same tile at an unrelated scale and
  // offset, so the repeat has nothing to line up with and never shows.
  vec2  duv  = vWorldXZ * uDustScale;
  float g1   = texture2D(uDust, duv).r;
  float g2   = texture2D(uDust, duv * 0.411 + vec2(0.31, 0.67)).r;
  float dust = g1 * 0.72 + g2 * 0.28;

  // ── The frozen pool ───────────────────────────────────────────────────────
  // What is under the snow, and all a sweep has to reveal. Where the ice set
  // clear it stays dark and reads as depth, where it clouded as it froze it
  // goes pale.
  float clearness = fbm(vWorldXZ * 0.21) * 0.5 + 0.5;
  float vein      = fbm(vWorldXZ * 1.70) * 0.5 + 0.5;
  vec3  ice = mix(uIceDeep, uIceLight,
                  smoothstep(0.26, 0.80, clearness * 0.72 + vein * 0.28));

  // Fractures. Ridged noise peaks along the curve where the field crosses
  // zero rather than inside a blob, so thresholding it near the top leaves
  // thin lines that branch and stop the way a crack in ice does.
  //
  // Both scales are low and both thresholds sit close to 1. A frozen pool has
  // a few long fractures running across it, not a web: at twice these
  // frequencies the whole sheet reads as shattered glass.
  float f1    = 1.0 - abs(fbm(vWorldXZ * 0.42));
  float f2    = 1.0 - abs(fbm(vWorldXZ * 1.15 + 11.3));
  float crack = smoothstep(0.955, 0.9995, f1) * 0.75
              + smoothstep(0.972, 0.9998, f2) * 0.40;
  ice = mix(ice, uIceLight, clamp(crack, 0.0, 1.0) * uCrack);

  // Sparkle, read from the dust tile at a scale of its own so it mipmaps like
  // everything else and never crawls. A procedural point field at the
  // frequency this needs is the one thing that always aliases.
  float sp  = texture2D(uDust, duv * 0.287 + vec2(0.63, 0.19)).r;
  float spk = pow(smoothstep(0.74, 1.0, sp), 3.0);
  // Each catches the light and loses it again on a clock of its own, taken
  // from its own value so no two are in step
  spk *= max(0.35 + 0.65 * sin(uTime * 1.6 + sp * 48.0), 0.0);
  ice += spk * uSparkle;

  // ── Where the snow is lying ───────────────────────────────────────────────
  // Not everywhere. The middle of the pool is blown clear and the snow has
  // banked along the sides, which is what you want to be looking at: the ice
  // is the interesting surface and the snow is the frame around it.
  //
  // Measured from the edge of the frame rather than from the pool's wall at
  // 11. The pool is 22 across and no window shows more than about 17 of it,
  // so a band against the real wall would sit off screen on every shape.
  // Clamped so a very wide window still banks inside the pool.
  float wall  = min(uViewHalfX, 10.6);

  // uBank is a world distance, and on a tall frame that is the wrong unit: a
  // phone held upright shows barely half the world width a laptop does, so the
  // same 2.6 units eat most of it. uBankFit carries the correction, worked out
  // from the frame's own shape in main.js, and is exactly 1.0 on anything
  // landscape so the band there is untouched.
  float bank  = max(uBank * uBankFit, 0.15);

  float side  = (wall - abs(vWorldXZ.x)) / bank;
  // The pool's own far ends do come into frame, at the very top and bottom.
  // Measured down the length of the pool, which a portrait screen shows more
  // of rather than less, so this one keeps the full width.
  float ends  = (49.0 - abs(vWorldXZ.y)) / max(uBank * 1.6, 0.15);
  float inward = min(side, ends);

  // A drift line is not a contour line. Two scales of noise break it, so the
  // snow sends tongues out into the ice and the ice opens bays back into the
  // snow instead of the two meeting along a clean curve.
  inward += fbm(vWorldXZ * 0.19) * uBankEdge * 2.4
          + fbm(vWorldXZ * 0.78) * uBankEdge * 0.9;

  // A tight ramp. Spread across the whole band the threshold below crosses so
  // slowly that the drift line dissolves into a couple of hundred pixels of
  // speckle, which reads as static rather than as an edge. Confining it to the
  // last third leaves a line you can see, with the grain only at the line
  // itself, and the noise above is what keeps that line from being a curve.
  float band = 1.0 - smoothstep(0.66, 0.98, inward);

  // And a dust left lying over the open ice. Without it the banks are the only
  // snow in the frame, which means they are the only place anything can be
  // drawn: the middle of the pool would be a surface you cannot touch. Set it
  // to zero for bare ice and give up the drawing there.
  float lay = max(band, uMidSnow);

  // One threshold does the rest: the lower it sits, the more of the grain
  // field clears it and lies. Starting above 1 rather than at it means the
  // open ice comes out genuinely bare, bar a few grains the wind missed.
  float thr   = 1.15 - clamp(uCover * lay, 0.0, 1.3);
  float cover = smoothstep(thr - 0.17, thr + 0.17, dust);

  // ── The sweep ─────────────────────────────────────────────────────────────
  // Two things have to be true at once: a sweep fades off gradually from the
  // middle of the stroke, and its boundary is ragged. One smoothstep cannot do
  // both, which is why the first version had to pick. A wide ramp washes the
  // raggedness out and a narrow one draws a clean curve.
  //
  // So the falloff is a plain linear reach, which gives the gradient, and the
  // grain is subtracted before the clamp, which gives the ragged edge. Two
  // scales of it: lobes that make the boundary wander at about the width of a
  // fingertip, and the dust itself, which bites at the size of a flake.
  //
  // The sign is the physical one. Where the snow lies thickest it resists, so
  // the densest grains survive inside the stroke and the thin patches at its
  // edge give way first.
  float lobe  = fbm(vWorldXZ * 6.5);
  float jag   = ((dust - 0.5) * 0.90 + lobe * 1.15) * uRagged;
  float reach = swept / max(uFeather, 0.04);
  float wipe  = clamp(reach - 0.55 - jag, 0.0, 1.0) * uErase;

  // A finger does not make snow vanish, it pushes it aside. The (1 - wipe)
  // keeps the banked snow outside the stroke rather than back in the middle.
  cover = clamp(cover * (1.0 - wipe) + edge * uRim * (1.0 - wipe), 0.0, 1.0);

  // ── Compose ───────────────────────────────────────────────────────────────
  vec3 snowCol = mix(uSnowLo, uSnowHi, smoothstep(0.30, 0.92, g1 * 0.55 + lay * 0.45));
  vec3 col     = mix(ice, snowCol, cover);

  // Thicker snow sits a hair proud of thin snow, so the light catches it. Far
  // too little to model as relief, but leaving it out makes the field look
  // printed on.
  col *= 1.0 + (cover - 0.5) * 0.07;

  // ── Objects resting on the surface ────────────────────────────────────────
  // A short contact shadow, offset along the sun the same way the summer pool
  // did it. The sun is up-screen, so these fall toward the bottom of the frame
  // and the eye reads the objects as sitting on the snow rather than under it.
  vec3 L = normalize(uSunDir);
  {
    float shadow = 1.0;
    vec2  off = -vec2(L.x, L.z) / max(L.y, 0.05) * 0.42;
    for (int i = 0; i < OBJ_COUNT; i++) {
      vec2  rel = vWorldXZ - (uObjPos[i] + off);
      float ca  = cos(uObjAngle[i]);
      float sa  = sin(uObjAngle[i]);
      float lx  =  rel.x * ca + rel.y * sa;
      float lz  = -rel.x * sa + rel.y * ca;
      float d   = sqrt((lx / uObjRx[i]) * (lx / uObjRx[i]) +
                       (lz / uObjRz[i]) * (lz / uObjRz[i]));
      shadow = min(shadow, 1.0 - (1.0 - smoothstep(0.50, 1.70, d)) * 0.55);
    }
    // Snow bounces light back into its own shadows, so they go blue before
    // they go dark. Straight multiplication would turn them grey.
    col = mix(uSnowLo * 0.80, col, shadow * 0.62 + 0.38);
    col *= shadow * 0.30 + 0.70;
  }

  // ── Edges ─────────────────────────────────────────────────────────────────
  // The pool stops at 11 and 49. Letting it dissolve into the same cold air
  // the scene is cleared to means a wide window sees a field running off the
  // frame instead of a rectangle with a border.
  float fade = min(smoothstep(11.0, 10.1, abs(vWorldXZ.x)),
                   smoothstep(49.0, 46.5, abs(vWorldXZ.y)));
  col = mix(uHaze, col, fade);

  // ── What shows through ────────────────────────────────────────────────────
  // Only the surface of the pool froze. The water, and the fish in it, are
  // still down there, so the ice is let through to them while lying snow is
  // not: a sweep is the only way to see anything swimming. Opaque again at the
  // edges, where there is no pool left to look into, only cold air.
  float alpha = mix(1.0, mix(uIceAlpha, 1.0, cover), fade);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
