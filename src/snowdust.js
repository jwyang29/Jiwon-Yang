import * as THREE from 'three';

/**
 * The dusting itself, baked once into a tiling texture.
 *
 * Snow this thin is a scatter of grains, not a surface, and a scatter is the
 * one thing a procedural shader handles badly: at the size a grain has to be
 * to read as a grain it sits near a single pixel, where it either crawls
 * against the pixel grid as the camera pans or averages away to a flat grey.
 * A texture has mipmaps, so the hardware filters it correctly at every
 * distance and the field stays quiet when the camera moves.
 *
 * The red channel is coverage: 0 is bare ice, 1 is buried. snow.frag
 * thresholds it against how much snow is meant to be lying, so one texture
 * covers everything from a faint dust to a solid blanket.
 */

/** A square of white noise, read back with wrap so the tile joins itself. */
function lattice(n, rnd) {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return g;
}

function sample(g, n, u, v) {
  const x = u * n, y = v * n;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  // Smoothstep rather than straight bilinear: linear interpolation leaves a
  // crease along every lattice line, which on a tile this size reads as a grid
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const r0 = ((yi % n) + n) % n, r1 = (r0 + 1) % n;
  const c0 = ((xi % n) + n) % n, c1 = (c0 + 1) % n;
  const top = g[r0 * n + c0] + (g[r0 * n + c1] - g[r0 * n + c0]) * sx;
  const bot = g[r1 * n + c0] + (g[r1 * n + c1] - g[r1 * n + c0]) * sx;
  return top + (bot - top) * sy;
}

/** Deterministic, so the snow lies the same way on every reload. */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDustTexture(size = 1024) {
  const rnd = mulberry32(0x5E3A17);

  // Four bands. The finest is the grain itself, two texels across, which is
  // what a flake comes out as once the tile is laid over the pool at roughly
  // one texel to the pixel, and it carries most of the weight. The three
  // coarser ones only lean on it: enough that the cover is uneven the way
  // wind leaves it, not so much that the field breaks into bare patches the
  // size of a fist.
  const grain  = lattice(size / 2,  rnd);
  const clump  = lattice(size / 8,  rnd);
  const patch  = lattice(size / 32, rnd);
  const drift  = lattice(size / 128, rnd);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px  = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const d = sample(grain, size / 2,   u, v) * 0.70
              + sample(clump, size / 8,   u, v) * 0.18
              + sample(patch, size / 32,  u, v) * 0.08
              + sample(drift, size / 128, u, v) * 0.04;
      // Stretched across most of the range so the shader's threshold has room
      // to move on either side of it without clipping to all or nothing
      const c = Math.max(0, Math.min(1, (d - 0.26) / 0.46)) * 255;
      const i = (y * size + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = c;
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;   // coverage, not colour
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  // The surface is seen at a steep angle at the far end of the pool, where
  // without this the grain smears into streaks along the view direction
  tex.anisotropy = 8;
  return tex;
}
