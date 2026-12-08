import * as THREE from 'three';

/* ── Falling snow ───────────────────────────────────────────────────────────
 * A field of points that travels with the camera down the pool, so the air is
 * never empty however far the page has scrolled. The top sits below the camera
 * at y = 11: a flake born above it would cross the lens and smear across the
 * frame as one enormous blurred disc.
 */
const FALL_TOP   = 9.2;
const FALL_SPAN_X = 30;
const FALL_SPAN_Z = 34;

function flakeTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0.00, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.78)');
  grad.addColorStop(1.00, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildSnowfall(scene, count = 640) {
  const pos   = new Float32Array(count * 3);
  const fall  = new Float32Array(count);        // units per second
  const sway  = new Float32Array(count);        // sideways wander
  const phase = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = (Math.random() - 0.5) * FALL_SPAN_X;
    pos[i * 3 + 1] = Math.random() * FALL_TOP;
    pos[i * 3 + 2] = (Math.random() - 0.5) * FALL_SPAN_Z;
    fall[i]  = 0.35 + Math.random() * 0.75;
    sway[i]  = 0.12 + Math.random() * 0.30;
    phase[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    map: flakeTexture(),
    // Size is in world units with attenuation on. A flake 11 units from the
    // camera lands around four pixels tall on a laptop, which is the size it
    // needs to be to read as snow rather than as dust or as confetti.
    size: 0.075,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    // Snow is lit from every side at once, so it stays white against white.
    // Additive would blow out the moment two flakes crossed.
    blending: THREE.NormalBlending,
  }));
  points.frustumCulled = false;
  points.renderOrder   = 3;
  scene.add(points);

  let last = 0;
  return {
    points,
    update(t, camZ) {
      const dt = Math.min(t - last, 0.1);
      last = t;
      const arr = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        arr[j + 1] -= fall[i] * dt;
        arr[j + 0] += Math.sin(t * sway[i] + phase[i]) * 0.26 * dt;
        if (arr[j + 1] < 0.02) {
          arr[j + 1] = FALL_TOP;
          arr[j + 0] = (Math.random() - 0.5) * FALL_SPAN_X;
          arr[j + 2] = camZ + (Math.random() - 0.5) * FALL_SPAN_Z;
        }
        // Keep the field centred on the camera without teleporting a flake
        // that is already in frame: only the ones past the far edge wrap.
        const rel = arr[j + 2] - camZ;
        if (rel >  FALL_SPAN_Z / 2) arr[j + 2] -= FALL_SPAN_Z;
        if (rel < -FALL_SPAN_Z / 2) arr[j + 2] += FALL_SPAN_Z;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
