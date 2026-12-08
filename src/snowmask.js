import * as THREE from 'three';

/**
 * The snow a visitor draws in.
 *
 * One canvas laid over the whole pool in world XZ. JS paints strokes into it,
 * snow.frag reads it back as a depth map and does all the shading. Nothing in
 * here knows what a groove looks like, and the shader knows nothing about
 * where the pointer has been.
 *
 * Mapping, used identically on both sides:
 *   u = (worldX + 11) / 22      v = (worldZ + 49) / 98
 * flipY is off so canvas row 0 is v = 0 and world Z runs straight down the
 * image with no flip to keep track of.
 */
export const POOL_W = 22;
export const POOL_D = 98;

export function createSnowMask() {
  // About 46 px per world unit on a desktop. A drawn line is roughly 0.26
  // units across, so it lands as a twelve pixel line here and covers about two
  // texels per screen pixel at the camera's height: enough that the five tap
  // read in the shader always has a soft edge to work with rather than a step.
  const big = Math.min(window.innerWidth, window.innerHeight) > 620;
  const W = big ? 1024 : 512;
  const H = W * 4;          // 22 by 98 is near enough 1:4 to ignore the rest

  const canvas = document.createElement('canvas');
  canvas.width  = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  ctx.lineCap  = 'round';
  ctx.lineJoin = 'round';

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY          = false;
  texture.minFilter      = THREE.LinearFilter;
  texture.magFilter      = THREE.LinearFilter;
  texture.wrapS          = THREE.ClampToEdgeWrapping;
  texture.wrapT          = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;

  // World to canvas. X and Z scale by slightly different amounts (22/W against
  // 98/H, about 11 per cent apart) which is why widths go through pw().
  const px = (x) => (x + POOL_W / 2) / POOL_W * W;
  const py = (z) => (z + POOL_D / 2) / POOL_D * H;
  const pw = (w) => (w / POOL_W) * W;

  let dirty = false;

  function reset() {
    // The filter has to be cleared before the fill or the blur eats the edges
    // of the canvas and leaves a carved border all the way round the pool.
    ctx.filter = 'none';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    // Takes the staircase off a stroke's edge before the shader ever reads it.
    // Kept small on purpose: a footprint is only about four texels across, and
    // at the blur this started on it had no interior left at all, just one
    // continuous gradient that the shader then lit as a single dark lump. The
    // shader's own five tap read does most of the smoothing anyway.
    if (typeof ctx.filter === 'string') ctx.filter = `blur(${(W / 1400).toFixed(2)}px)`;
    ctx.fillStyle   = '#fff';
    ctx.strokeStyle = '#fff';
    dirty = true;
  }
  reset();

  return {
    texture,
    texel: new THREE.Vector2(1 / W, 1 / H),

    /* White is as far as the snow goes and black is untouched, so painting
     * below full white is how a light scuff is told apart from a full sweep.
     * snow.frag reads this back as how much of the dusting has gone. */

    /** A straight segment of a drawn line, in world units. */
    stroke(x0, z0, x1, z1, width, depth = 1) {
      ctx.globalAlpha = depth;
      ctx.lineWidth = Math.max(1.2, pw(width));
      ctx.beginPath();
      ctx.moveTo(px(x0), py(z0));
      ctx.lineTo(px(x1), py(z1));
      ctx.stroke();
      ctx.globalAlpha = 1;
      dirty = true;
    },

    /** A round press into the snow: where a stroke starts, or a tap lands. */
    dot(x, z, r, depth = 1) {
      ctx.globalAlpha = depth;
      ctx.beginPath();
      ctx.arc(px(x), py(z), Math.max(0.8, pw(r)), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      dirty = true;
    },

    /** Called once a frame. Uploading on every pointer move would be wasteful. */
    commit() {
      if (!dirty) return;
      texture.needsUpdate = true;
      dirty = false;
    },

    clear() { reset(); },
  };
}
