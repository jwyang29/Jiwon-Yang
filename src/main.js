import * as THREE from 'three';
import { AudioAnalyser }                  from './audio.js';
import { buildObjects, layoutObjects, animateObjects, freezeObjects, PROJECTS } from './objects.js';
import { buildFishField, HAZE_COLOR }       from './fish.js';
import { buildLeaves, animateLeaves }       from './leaves.js';
import { BBoxOverlay, worldToScreenRect } from './bbox.js';

import floorVert from './shaders/floor.vert?raw';
import floorFrag from './shaders/floor.frag?raw';
import waterVert from './shaders/water.vert?raw';
import waterFrag from './shaders/water.frag?raw';
import snowVert  from './shaders/snow.vert?raw';
import snowFrag  from './shaders/snow.frag?raw';

import { createSnowMask, POOL_W, POOL_D } from './snowmask.js';
import { createDustTexture }                from './snowdust.js';
import { buildSnowfall }                     from './winter.js';

// ─── Season ───────────────────────────────────────────────────────────────────
// The pool has frozen over and snow has settled on it. Everything the summer
// pool needs is still in this file and in its own shaders: take class="winter"
// off <html> in index.html and the water, the fish, the drifting leaves and
// the cursor ripples all come back exactly as they were.
//
// Read from the class rather than kept as a second flag here. The stylesheet
// needs to know the season before this module has even loaded, so the markup
// is the switch and this follows it; a copy in each place would eventually
// disagree with the other.
const WINTER = document.documentElement.classList.contains('winter');

// ─── Renderer ─────────────────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('canvas'),
  antialias: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
// Nothing in the winter scene receives a shadow map: the snow is a raw
// ShaderMaterial, which carries none of the shadow chunks, and its contact
// shadows are drawn procedurally in snow.frag instead.
renderer.shadowMap.enabled   = !WINTER;
renderer.shadowMap.type      = THREE.PCFSoftShadowMap;
renderer.toneMapping         = THREE.ACESFilmicToneMapping;
// Autumn ran a touch under-exposed for dusk. A snowfield is the opposite
// problem: grey objects on a near-white ground go muddy unless the exposure
// comes back up.
renderer.toneMappingExposure = WINTER ? 1.06 : 0.92;

// ─── Scene ────────────────────────────────────────────────────────────────────
const scene = new THREE.Scene();
scene.background = new THREE.Color(WINTER ? 0xd7e2ec : 0x1b2c3b);
// Distance fog did the pool's depth. The snowfield is lit flat from a white
// sky and its edges dissolve inside snow.frag, so fog here would only wash the
// objects out.
scene.fog = WINTER ? null : new THREE.Fog(0x34495b, 18, 38);

// ─── Camera ───────────────────────────────────────────────────────────────────
const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 40);
camera.position.set(0, 11, 0.001);
camera.up.set(0, 0, -1);
camera.lookAt(0, 0, 0);

// ─── Lighting ─────────────────────────────────────────────────────────────────
// NOTE: the water and floor are ShaderMaterials with baked-in colour, so none
// of these lights touch them. Lighting here only shapes the floating project
// objects and the leaves — which lets the pool stay dusky while the objects
// themselves read bright and crisp.
const sun = new THREE.DirectionalLight(0xfddab8, 3.1);   // wing light — warm key
sun.position.set(2, 14, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near   =  0.5;
sun.shadow.camera.far    = 40;
sun.shadow.camera.left   = sun.shadow.camera.bottom = -10;
sun.shadow.camera.right  = sun.shadow.camera.top    =  10;
sun.shadow.bias          = -0.001;
scene.add(sun);
scene.add(new THREE.AmbientLight(0xf0d4b4, 0.85));       // warm fill
// Sky-warm / water-cool wrap so object colours stay saturated, not muddy
scene.add(new THREE.HemisphereLight(0xfddab8, 0x3c4c5e, 1.00));
const fill = new THREE.PointLight(0xd05b00, 0.95, 24);   // monarch counter-light
fill.position.set(-4, 6, -3);
scene.add(fill);

// Winter re-aims the same rig rather than replacing it. The key drops low so
// objects throw a long shadow the way they do on a bright overcast day, the
// warm fills go cold, and the counter-light is dimmed almost out: against a
// white ground an orange rim reads as a colour cast, not as a highlight.
if (WINTER) {
  sun.color.set(0xeef4fc);
  sun.intensity = 2.5;
  sun.position.set(2.2, 5.6, -3.0);
  scene.children.forEach((o) => {
    if (o.isAmbientLight)    { o.color.set(0xdbe6f3); o.intensity = 1.25; }
    if (o.isHemisphereLight) { o.color.set(0xf4f8ff); o.groundColor.set(0xaebecd); o.intensity = 1.15; }
  });
  fill.color.set(0x9fb4c6);
  fill.intensity = 0.35;
}

// ─── Shared sun + object arrays (used by both floor and water shaders) ────────
// Winter's sun sits lower, and on the far side of the pool: the camera looks
// straight down with up = -z, so world +z is the BOTTOM of the screen. A sun
// at +z lights everything from below the frame, and the eye, which assumes
// light comes from above, reads every dent in the snow as a bump instead.
// Negative z puts it at the top of the screen where it belongs.
const sunDir      = WINTER
  ? new THREE.Vector3(2.2, 5.6, -3.0).normalize()
  : new THREE.Vector3(5, 12, 8).normalize();
const canHover = window.matchMedia('(hover: hover)').matches;

// Resting swell. At zero the pool only moves when something touches it — the
// cursor on desktop, a tap on touch — and when the mic hears something, which
// the shaders add on top of this rather than multiplying into it.
const SWELL = 0.0;

// Objects used to radiate a ring each, always on. That is a default ripple too,
// so it rests at zero — raise it to let them disturb the water again.
const OBJ_RIPPLE = 0.0;

const objPositions = PROJECTS.map(() => new THREE.Vector2());
const objStrengths = PROJECTS.map((p) => p.rippleStrength * OBJ_RIPPLE);


// ─── Cursor ripples ───────────────────────────────────────────────────────────
// A ring buffer of rings: the shader reads position, birth time and strength,
// and decides everything else from age, so JS never has to tick them down.
const RIPPLE_COUNT = 28;
const ripplePos  = Array.from({ length: RIPPLE_COUNT }, () => new THREE.Vector2());
const rippleTime = new Float32Array(RIPPLE_COUNT).fill(-999);
const rippleAmp  = new Float32Array(RIPPLE_COUNT);
let   rippleSlot = 0;

// Per-object shadow ellipse semi-axes and current rotation angles
const objShadowRx    = new Float32Array(PROJECTS.map(p => p.shadowRx));
const objShadowRz    = new Float32Array(PROJECTS.map(p => p.shadowRz));
const objShadowAngle = new Float32Array(PROJECTS.length);

// ─── Pool palette ────────────────────────────────────────────────────────────
// Vector3, not THREE.Color, on purpose. The pool shaders write gl_FragColor
// without <colorspace_fragment>, so what they output lands in the framebuffer
// unconverted — these have to reach the GPU as sRGB fractions. THREE.Color
// would convert them to linear on the way in and the pool would come out dark.
// Mutated in place so the uniforms below stay pointed at the same objects.
export const POOL = {
  // Tuned in the dev panel: tile #224877, grid 0.85, water film 0.94. The film
  // sitting below 1.0 means the surface reads a shade darker than the floor,
  // which is what keeps this blue from going bright.
  tile:  new THREE.Vector3(0.133, 0.282, 0.467),
  grout: new THREE.Vector3(0.111, 0.234, 0.388),
  tint:  new THREE.Vector3(0.131, 0.276, 0.458),
  // Two colours the navy drifts toward in broad, slow fields, so the water is
  // not one flat blue. Both move the hue, not just the brightness: a first
  // attempt used a lighter version of the same blue and the measured spread in
  // blue over red was 0.06 on a mean of 3.5, which is no variation at all.
  // Cool pulls red down while lifting green and blue, warm does the reverse.
  driftCool: new THREE.Vector3(0.427, 0.780, 0.933),
  driftWarm: new THREE.Vector3(0.933, 0.710, 0.227),
  // x: how far the cool field pulls, y: how far the warm one does, z: the
  // noise level the warm field starts at. Navy and orange are near opposites,
  // so a weak warm mix just greys the water out. It reads as warmth only if it
  // is strong where it lands, which means a high cutoff and a large amount
  // rather than a little of it everywhere.
  //
  // The cutoff is read against a two octave noise that sits in a bell around
  // 0.5, so it behaves like a percentile: measured over the visible water,
  // 0.52 turns 38 per cent of it warm, 0.56 turns 8 per cent, and 0.60 turns
  // 3 per cent. 0.56 is the setting where the median pixel is still the plain
  // navy baseline and only the patches carry the orange.
  driftMix:  new THREE.Vector3(0.44, 0.70, 0.615),
};

// ─── Snow palette ────────────────────────────────────────────────────────────
// Vector3 for the same reason as POOL above: snow.frag writes gl_FragColor
// itself, so these reach the framebuffer unconverted and have to be sRGB
// fractions. A THREE.Color here would come out of the shader grey.
//
// The spread between hi and lo is what the whole surface lives on. Snow is
// nearly white in the light and distinctly blue in its own shadow, and that
// gap, not brightness, is what stops a snowfield reading as a sheet of paper.
export const SNOW = {
  // Let down from pure white. Over an all-snow field the brightest value was
  // right; against the ice it is a strip of paper glued to the frame.
  hi:   new THREE.Vector3(0.941, 0.961, 0.980),   // sky on it
  lo:   new THREE.Vector3(0.796, 0.841, 0.890),   // its own shade
  // The pool, frozen. Still the same navy the water was, let up and pulled
  // toward cyan the way ice does to the colour under it: a sweep has to
  // reveal the pool, not some other surface.
  iceDeep:  new THREE.Vector3(0.208, 0.376, 0.494),
  iceLight: new THREE.Vector3(0.498, 0.651, 0.745),
  haze:     new THREE.Vector3(0.843, 0.886, 0.925),  // matches the clear colour
};

// ─── Snow and drawing feel ───────────────────────────────────────────────────
// Every number here is something you can only judge by looking at it, so they
// live in one object the dev panel writes to live rather than scattered as
// literals through a shader and an event handler. Mutated in place: the
// uniforms below hold references into it.
//
// `relief` and `grain` are the snow's own surface. The four `draw` values are
// what a stroke does to it.
export const SNOW_TUNE = {
  cover:    1.27,  // how dense the snow is where it lies
  bank:     2.60,  // how far in from the frame's edge it reaches
  bankEdge: 0.52,  // how far the drift line wanders off a straight one
  midSnow:  0.26,  // the thin dust left over the open ice, so it can be drawn on
  dust:    0.262,  // dust tile repeats per world unit: higher is finer grain
  erase:   0.91,   // how completely a sweep takes the snow off
  feather: 0.45,   // how far a sweep fades out from the middle of the stroke
  rim:     0.75,   // how much it banks along the edge of a sweep
  ragged:  0.90,   // how far the grain eats into a sweep's edge

  crack:   0.55,   // the ice's own fractures
  sparkle: 0.16,   // and the light coming off it
  iceAlpha: 0.66,  // how much the ice hides what is swimming below

  drawWide:  0.260, // stroke width at rest, in world units
  drawFine:  0.290, // the narrowest a fast stroke gets
  drawSpeed: 0.0110,// how quickly speed narrows it
  drawDepth: 0.84,  // how hard the sweep presses
};

// ─── Pool Floor (tile, refraction and procedural shadow shader) ──────────────
const floorUniforms = {
  uTime:       { value: 0 },
  uAudioLevel: { value: 0 },
  uSunDir:     { value: sunDir },
  uTileBase:   { value: POOL.tile },
  uTileGrout:  { value: POOL.grout },
  uDriftCool:  { value: POOL.driftCool },
  uDriftWarm:  { value: POOL.driftWarm },
  uDriftMix:   { value: POOL.driftMix },
  uObjPos:     { value: objPositions },
  uSwell:      { value: SWELL },
  uRipPos:     { value: ripplePos },
  uRipTime:    { value: rippleTime },
  uRipAmp:     { value: rippleAmp },
  uObjRx:      { value: objShadowRx },
  uObjRz:      { value: objShadowRz },
  uObjAngle:   { value: objShadowAngle },
};

// The pool's warm drift was late sun in the water: broad orange patches over
// the navy. Under ice it is no longer light in water, it is a stain on the
// snow, so winter points that field at a second cold blue and leaves the cool
// drift carrying the variation. Written as its own vectors rather than onto
// POOL, which the summer colour panel still reads and writes.
if (WINTER) {
  floorUniforms.uDriftWarm.value = new THREE.Vector3(0.439, 0.627, 0.722);
  floorUniforms.uDriftMix.value  = new THREE.Vector3(0.44, 0.52, 0.60);
}
// Pool is elongated along Z (22 x 98) so scrolling pans down to more objects
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(22, 98),
  new THREE.ShaderMaterial({ vertexShader: floorVert, fragmentShader: floorFrag, uniforms: floorUniforms }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.8;
// Kept in both seasons. Under ice it is the whole point of letting the
// surface be see-through: the pool is still a pool down there.
scene.add(floor);

// ─── Water Surface ────────────────────────────────────────────────────────────
const waterUniforms = {
  uTime:        { value: 0 },
  uAudioLevel:  { value: 0 },
  uSunDir:      { value: sunDir },
  uSunColor:    { value: new THREE.Color(0xfddab8) },
  uWaterColor:  { value: POOL.tint },
  uDriftCool:   { value: POOL.driftCool },
  uDriftWarm:   { value: POOL.driftWarm },
  uDriftMix:    { value: POOL.driftMix },
  uCameraPos:   { value: camera.position },
  uObjPos:      { value: objPositions },
  uObjStrength: { value: objStrengths },
  uSwell:       { value: SWELL },
  uRipPos:      { value: ripplePos },
  uRipTime:     { value: rippleTime },
  uRipAmp:      { value: rippleAmp },
};
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(22, 98, 96, 300),
  new THREE.ShaderMaterial({
    vertexShader:   waterVert,
    fragmentShader: waterFrag,
    uniforms:       waterUniforms,
    transparent:    true,
    depthWrite:     false,
  }),
);
water.rotation.x  = -Math.PI / 2;
water.renderOrder = 1;
if (!WINTER) scene.add(water);

// ─── Frozen Surface ───────────────────────────────────────────────────────────
// Snow over ice, as one opaque shader rather than a snow layer above an ice
// one: two meshes a few centimetres apart slide against each other the moment
// the camera moves, and the whole illusion is that the snow is sitting on the
// pool rather than hovering over it.
let snowMask = null, snow = null, snowfall = null;
// How far the dust scale has to be pushed to hold the grain at one size across
// tile resolutions. 1 on a desktop, 2 on the half size tile a phone gets.
let DUST_FIT = 1;
if (WINTER) {
  snowMask = createSnowMask();
  const dustPx  = Math.min(window.innerWidth, window.innerHeight) > 620 ? 1024 : 512;
  const dustTex = createDustTexture(dustPx);
  DUST_FIT = 1024 / dustPx;
  snow = new THREE.Mesh(
    new THREE.PlaneGeometry(POOL_W, POOL_D),
    new THREE.ShaderMaterial({
      vertexShader:   snowVert,
      // The object loop needs a constant bound, and the count comes from the
      // project list, so the shader is compiled against it rather than
      // hard-coding a number in two files that would drift apart.
      fragmentShader: snowFrag.replace(/OBJ_COUNT/g, String(PROJECTS.length)),
      // Only the surface froze. The ice is let through to the water below so
      // the fish still read, which means this draws in the transparent pass:
      // after the floor and the fish layer, and after the project objects,
      // whose own depth keeps them from being painted over.
      transparent: true,
      depthWrite:  false,
      uniforms: {
        uCarve:      { value: snowMask.texture },
        uCarveTexel: { value: snowMask.texel },
        uDust:       { value: dustTex },
        // The tile always covers 1 / scale world units, whatever it is made
        // of, so halving its texels on a small screen would double the size
        // of every grain. Scaling with it keeps the same number of texels per
        // world unit, and so the same grain, on both.
        uDustScale:  { value: SNOW_TUNE.dust * DUST_FIT },
        uTime:       { value: 0 },
        uCover:      { value: SNOW_TUNE.cover },
        uBank:       { value: SNOW_TUNE.bank },
        uBankFit:    { value: 1 },
        uBankEdge:   { value: SNOW_TUNE.bankEdge },
        uMidSnow:    { value: SNOW_TUNE.midSnow },
        // Written by resize(): the band is anchored to the frame, not the
        // pool, so it has to know how much of the pool the frame is showing.
        uViewHalfX:  { value: 8.0 },
        uErase:      { value: SNOW_TUNE.erase },
        uFeather:    { value: SNOW_TUNE.feather },
        uRim:        { value: SNOW_TUNE.rim },
        uRagged:     { value: SNOW_TUNE.ragged },
        uCrack:      { value: SNOW_TUNE.crack },
        uSparkle:    { value: SNOW_TUNE.sparkle },
        uIceAlpha:   { value: SNOW_TUNE.iceAlpha },
        uSunDir:     { value: sunDir },
        uSnowHi:     { value: SNOW.hi },
        uSnowLo:     { value: SNOW.lo },
        uIceDeep:    { value: SNOW.iceDeep },
        uIceLight:   { value: SNOW.iceLight },
        uHaze:       { value: SNOW.haze },
        uObjPos:     { value: objPositions },
        uObjRx:      { value: objShadowRx },
        uObjRz:      { value: objShadowRz },
        uObjAngle:   { value: objShadowAngle },
      },
    }),
  );
  snow.rotation.x = -Math.PI / 2;
  snow.renderOrder = 1;          // over the fish layer, which sits at 0
  scene.add(snow);

  snowfall = buildSnowfall(scene);
}

// ─── Project Objects ──────────────────────────────────────────────────────────
// Loaded GLBs report their real footprint → shadow ellipse follows the model
const objects = buildObjects(scene, (i, rx, rz) => {
  objShadowRx[i] = rx;
  objShadowRz[i] = rz;
});
// Winter stops them drifting but leaves them their own colour: against ice
// and snow they are the only thing in the frame that is not blue.
if (WINTER) freezeObjects(objects);

// ─── Autumn life: goldfish below the surface, maple leaves on top ─────────────
// Both are decorative — deliberately excluded from the raycast set so they
// never steal a click from a project object.
// The pool froze at the surface, so the fish are still swimming: winter only
// moves them further off, behind a sheet of ice.
const fishField = buildFishField(scene, renderer, WINTER
  // Only the haze is turned up: how faint they look is the ice's job, below,
  // and dimming them here as well took them to nothing at all.
  ? { haze: 0x2f6287, hazeAmt: 0.30, strength: 0.90 }
  : {});
// Leaves float on water and there is none to float on
const leaves    = WINTER ? null : buildLeaves(scene);

// ─── Audio ────────────────────────────────────────────────────────────────────
const audio  = new AudioAnalyser();
const micBtn = document.getElementById('mic-btn');
// The mic fed the water shaders, and nothing on the frozen surface responds to
// it, so in winter its slot in the UI goes to the drawing controls instead.
if (WINTER) micBtn.remove();
micBtn.addEventListener('click', async () => {
  if (audio.active) {
    // toggle off
    audio.stop();
    micBtn.textContent = 'MIC';
    micBtn.classList.remove('active');
    return;
  }
  await audio.start();
  if (audio.active) {
    micBtn.textContent = 'LISTENING — TAP TO STOP';
    micBtn.classList.add('active');
  }
});

// ─── Selection (hover on desktop, tap-select on touch) ───────────────────────
// Interaction model: first tap/hover shows the bounding box (select);
// tapping/clicking the already-selected object navigates to its page.
const raycaster   = new THREE.Raycaster();
const pointer     = new THREE.Vector2(-10, -10);
const bboxOverlay = new BBoxOverlay();
let   selectedRoot = null;

window.addEventListener('mousemove', (e) => {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.x =  ((e.clientX - r.left) / r.width)  * 2 - 1;
  pointer.y = -((e.clientY - r.top)  / r.height) * 2 + 1;
  if (!WINTER) spawnRipple(e.clientX, e.clientY);
});

// The ray meets the mathematical plane, not the water mesh — the mesh is
// 96 x 300 quads and raycasting it on every mousemove would not be free.
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ripplePoint = new THREE.Vector3();
const rippleNdc   = new THREE.Vector2();
let   lastRipX = 1e9, lastRipZ = 1e9;

/** Drop a ring at a world XZ. Strength follows the same curve as the cursor's. */
function addRipple(x, z, step, scale) {
  ripplePos[rippleSlot].set(x, z);
  rippleTime[rippleSlot] = clock.getElapsedTime();
  rippleAmp[rippleSlot]  = THREE.MathUtils.clamp(step / 1.2, 0.4, 1.0) * scale;
  rippleSlot = (rippleSlot + 1) % RIPPLE_COUNT;
}


function spawnRipple(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  rippleNdc.set(
     ((clientX - r.left) / r.width)  * 2 - 1,
    -((clientY - r.top)  / r.height) * 2 + 1,
  );
  raycaster.setFromCamera(rippleNdc, camera);
  if (!raycaster.ray.intersectPlane(waterPlane, ripplePoint)) return;

  // Spawn by distance travelled, not by event — a fast mouse fires far more
  // mousemoves than a slow one, and the trail should not thin out because of it
  const step = Math.hypot(ripplePoint.x - lastRipX, ripplePoint.z - lastRipZ);
  if (step < 0.38) return;
  lastRipX = ripplePoint.x;
  lastRipZ = ripplePoint.z;

  // A longer step means the pointer was moving faster — let it hit harder
  addRipple(ripplePoint.x, ripplePoint.z, step, 1.0);
}

// ─── Fish wakes ───────────────────────────────────────────────────────────────
// Each fish lays the same rings the cursor does, at half strength. They spawn by
// distance swum, and only while the fish is in frame: a ring the camera can't
// see still costs every pixel a loop iteration.
const FISH_RIPPLE_SCALE = 0.5;
const FISH_RIPPLE_STEP  = 0.9;
const fishLast = fishField ? fishField.fish.map(() => ({ x: 1e9, z: 1e9 })) : [];

function spawnFishWakes(camZ, halfZ) {
  if (!fishField) return;
  fishField.fish.forEach((f, i) => {
    const p = f.group.position;
    if (Math.abs(p.z - camZ) > halfZ + 2.0) return;
    const last = fishLast[i];
    const step = Math.hypot(p.x - last.x, p.z - last.z);
    if (step < FISH_RIPPLE_STEP) return;
    last.x = p.x; last.z = p.z;
    addRipple(p.x, p.z, step, FISH_RIPPLE_SCALE);
  });
}

// Touch has no hover, so a tap is the only way to disturb the water there
window.addEventListener('pointerdown', (e) => {
  if (WINTER) return;
  if (e.pointerType !== 'mouse') { lastRipX = 1e9; spawnRipple(e.clientX, e.clientY); }
}, { passive: true });

function raycastRootAt(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  const p = new THREE.Vector2(
     ((clientX - r.left) / r.width)  * 2 - 1,
    -((clientY - r.top)  / r.height) * 2 + 1,
  );
  raycaster.setFromCamera(p, camera);
  const hits = raycaster.intersectObjects(objects, true);
  if (hits.length === 0) return null;
  let root = hits[0].object;
  while (root.parent && root.parent !== scene) root = root.parent;
  return root;
}

// Tap detection via pointer events — `click` is unreliable on iOS once the
// page scrolls (small finger movements get eaten as scroll gestures).
let downX = 0, downY = 0, downT = 0;
window.addEventListener('pointerdown', (e) => {
  downX = e.clientX; downY = e.clientY; downT = performance.now();
});
window.addEventListener('pointerup', (e) => {
  // UI elements handle their own clicks — don't raycast through them
  if (e.target.closest && e.target.closest(
    '#mic-btn, #floating-name, #pool-btn, #pool-modal, #draw-btn, #clear-btn')) return;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 12) return; // scroll/drag
  if (performance.now() - downT > 600) return;                       // long press

  const root = raycastRootAt(e.clientX, e.clientY);
  if (root) {
    if (root === selectedRoot) {
      window.location.href = `./projects/${root.userData.project.id}.html`;
    } else {
      selectedRoot = root;                 // first tap: select + show bbox
    }
  } else {
    selectedRoot = null;                   // tap on open surface: deselect
  }
});

/* ── Drawing in the snow ─────────────────────────────────────────────────────
 * Hold and drag, and the pointer cuts a line into the snow: the reference is
 * a word written across a snowfield by ski tracks, so what the visitor leaves
 * is a groove rather than a mark painted on top of it.
 *
 * Nothing here draws anything. It paints world-space strokes into the carve
 * mask and snow.frag reads that back as a depth map, which is why a stroke
 * lights correctly from whatever direction the sun happens to be: the groove
 * is shaded, not coloured in.
 */
const DRAW_MIN_STEP = 0.015;   // world units, below which the stroke is a no-op
const snowPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const drawPoint = new THREE.Vector3();
const drawNdc   = new THREE.Vector2();
let drawing  = false;
let drawX = 0, drawZ = 0, drawT = 0;
// A finger cannot both draw and scroll the page, so on touch the mode is
// explicit. A mouse has a button to hold, so it needs no such thing.
let touchDraw = false;

function surfaceAt(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  drawNdc.set(
     ((clientX - r.left) / r.width)  * 2 - 1,
    -((clientY - r.top)  / r.height) * 2 + 1,
  );
  raycaster.setFromCamera(drawNdc, camera);
  return raycaster.ray.intersectPlane(snowPlane, drawPoint) ? drawPoint : null;
}

if (WINTER) {
  const UI_SEL = '#ui, #pool-modal, #pool-btn, #floating-name, #statement, #draw-btn, #clear-btn';

  window.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest(UI_SEL)) return;
    if (e.pointerType !== 'mouse' && !touchDraw) return;
    // A press on an object is a press on an object. Drawing over one would
    // also put a line under it, which looks like the object is see-through.
    if (raycastRootAt(e.clientX, e.clientY)) return;
    const p = surfaceAt(e.clientX, e.clientY);
    if (!p) return;
    drawing = true;
    drawX = p.x; drawZ = p.z; drawT = performance.now();
    // So a press with no drag still leaves something
    snowMask.dot(p.x, p.z, SNOW_TUNE.drawWide * 0.3, SNOW_TUNE.drawDepth);
  });

  window.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = surfaceAt(e.clientX, e.clientY);
    if (!p) return;
    const now  = performance.now();
    const step = Math.hypot(p.x - drawX, p.z - drawZ);
    if (step < DRAW_MIN_STEP) return;
    // Slow means pressing in, fast means skimming across. Width by speed is
    // what keeps a drawn line from reading as a constant-weight vector stroke.
    const speed = step / Math.max((now - drawT) / 1000, 0.008);
    const width = THREE.MathUtils.clamp(
      SNOW_TUNE.drawWide - speed * SNOW_TUNE.drawSpeed,
      SNOW_TUNE.drawFine, SNOW_TUNE.drawWide + 0.02,
    );
    snowMask.stroke(drawX, drawZ, p.x, p.z, width, SNOW_TUNE.drawDepth);
    drawX = p.x; drawZ = p.z; drawT = now;
  }, { passive: true });

  const stop = () => { drawing = false; };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
  window.addEventListener('blur', stop);

  document.getElementById('clear-btn')
    .addEventListener('click', () => dressSnow());

  // Touch only, and hidden by CSS elsewhere. While it is on, the page cannot
  // scroll: a drag has to be one thing or the other, and a finger has no
  // button to hold down to say which.
  const drawBtn = document.getElementById('draw-btn');
  drawBtn.addEventListener('click', () => {
    touchDraw = !touchDraw;
    drawBtn.classList.toggle('active', touchDraw);
    drawBtn.textContent = touchDraw ? 'DRAWING' : 'DRAW';
    document.documentElement.style.touchAction = touchDraw ? 'none' : '';
  });
}

// ─── Resize + scroll-driven camera pan ────────────────────────────────────────
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(52 / 2));
const POOL_HALF_Z  = 49;   // pool plane is 98 deep
// Scroll distance is derived from the pan distance rather than a fixed vh, so a
// tall phone — which sees more of the pool at once — doesn't end up racing past
// the objects in the same 300vh a desktop gets.
const SCROLL_PX_PER_UNIT = 90;
// The opening stretch, before the pool starts panning at full rate: the name
// clears, the water sits empty for a beat, then the statement reads. Measured
// in viewport heights so the beats land the same on a laptop and a phone. The
// camera still creeps forward a little across it, so the water is never frozen.
const INTRO_H       = 3.80;
const INTRO_CREEP_Z = 2.2;
// Statement beats, also in viewport heights. It is on screen for 2.4 of them,
// most of that at full opacity, so the slow rise in onScroll() is what keeps
// it from reading as a banner pinned to the middle of the window.
const ST_IN   = 1.40;   // starts surfacing, a full screen after the name has gone
const ST_FULL = 1.85;
const ST_OUT  = 3.30;   // starts leaving; gone by INTRO_H
let cameraY  = 11;
let scrollMaxZ = 10;       // how far the camera can pan down the pool
let halfZ      = 5.4;      // half the pool depth currently in frame
let introPx    = 0;        // scroll length of that opening stretch

const scrollSpace = document.getElementById('scroll-space');

/* How much of SNOW_TUNE.bank a frame of this shape should actually get.
 *
 * The band is written as a world distance, which holds as long as the frame
 * is wider than it is tall. Below that it stops holding: a portrait screen
 * shows about half the world width a landscape one does, and in the worst
 * case the camera has already risen as far as it will go, so the width keeps
 * shrinking with the aspect. 2.6 units then take most of the screen, and the
 * ice, which is the surface worth looking at, is left as a strip.
 *
 * Exactly 1.0 at 1:1 and above, so no landscape window changes. The exponent
 * is a little over 1, which takes a phone past plain proportion: on a 390 px
 * screen the frame should give up more than its share, not reproduce the
 * desktop picture at a smaller size.
 */
function bankFit(aspect) {
  if (aspect >= 1) return 1;
  return Math.pow(Math.max(aspect, 0.4), 1.4);
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  // Portrait (mobile): lift the camera enough to keep the pool's full width in
  // frame, but no further — every extra unit of height pulls more objects into
  // one screen and leaves each of them less room.
  cameraY = camera.aspect >= 1 ? 11 : Math.min(17, 11 / Math.max(camera.aspect, 0.45));
  // Pan range: stop before the pool's far edge enters the view
  const visibleHalfZ = TAN_HALF_FOV * cameraY;
  halfZ = visibleHalfZ;
  scrollMaxZ = Math.max(0, POOL_HALF_Z - visibleHalfZ - 0.5);
  // The pan is shortened by the creep the intro already spends, so the camera
  // still stops exactly at scrollMaxZ.
  introPx = Math.round(h * INTRO_H);
  const panPx = Math.max(0, scrollMaxZ - INTRO_CREEP_Z) * SCROLL_PX_PER_UNIT;
  scrollSpace.style.height = `${Math.round(h + introPx + panPx)}px`;
  // Opening frame is open water — leaves and fish only. The objects start just
  // past its bottom edge, spread down the pool, and stop short of the far end so
  // the last one isn't pinned to the bottom of the final frame.
  // 5.0 rather than 3.0 leaves a beat of empty water after the statement has
  // gone, so the first object doesn't crest while it is still on screen. It has
  // to clear INTRO_CREEP_Z by enough to cover that beat.
  // 1.35 ≈ an object's half-width plus its drift, so its outer edge stays inside
  const xLimit = visibleHalfZ * camera.aspect - 1.35;
  layoutObjects(objects, visibleHalfZ + 5.0, POOL_HALF_Z - 5.0, xLimit);
  camera.updateProjectionMatrix();
  if (fishField) fishField.setSize();
  if (WINTER) {
    snow.material.uniforms.uViewHalfX.value = visibleHalfZ * camera.aspect;
    snow.material.uniforms.uBankFit.value   = bankFit(camera.aspect);
    // layoutObjects only moved where they belong. In winter they are not
    // drifting, so they have to be put back on their marks.
    freezeObjects(objects);
  }
}

/* What the snow looks like before anyone touches it, and what CLEAR puts back. */
function dressSnow() {
  snowMask.clear();
}
window.addEventListener('resize', resize);
resize();

// Scroll position → how far the camera has panned down the pool. A slow creep
// across the intro, then the full-rate pan once the statement has cleared.
function cameraZOffset(y) {
  const panZ   = Math.max(0, scrollMaxZ - INTRO_CREEP_Z);
  const panPx  = panZ * SCROLL_PX_PER_UNIT;
  const introT = introPx > 0 ? THREE.MathUtils.clamp(y / introPx, 0, 1) : 1;
  const panT   = panPx   > 0 ? THREE.MathUtils.clamp((y - introPx) / panPx, 0, 1) : 0;
  return introT * INTRO_CREEP_Z + panT * panZ;
}

// The opening runs name → open water → statement → objects, one after another
// rather than on top of each other. Every beat below is in viewport heights.
const hintEl = document.getElementById('hint');
const nameEl = document.getElementById('floating-name');
const stEl   = document.getElementById('statement');
function onScroll() {
  const y = window.scrollY;
  const v = y / (window.innerHeight || 1);
  hintEl.style.opacity = y > 80 ? '0' : '';

  const nameO = 1 - THREE.MathUtils.smoothstep(v, 0.10, 0.45);
  nameEl.style.opacity       = nameO.toFixed(3);
  nameEl.style.pointerEvents = nameO < 0.15 ? 'none' : 'auto';

  // Holds off a full screen past the name so the pool is empty for a beat
  // first, and clears again before the first object crests the bottom edge.
  const stO = THREE.MathUtils.smoothstep(v, ST_IN, ST_FULL)
            * (1 - THREE.MathUtils.smoothstep(v, ST_OUT, INTRO_H));
  stEl.style.opacity = stO.toFixed(3);
  // Rides upward across its life, so it reads as drifting with the water
  // rather than being pinned to the middle of the screen.
  const rise = THREE.MathUtils.clamp((v - ST_IN) / (INTRO_H - ST_IN), 0, 1);
  stEl.style.transform = `translateY(${(50 - rise * 100).toFixed(1)}px)`;
}
window.addEventListener('scroll', onScroll, { passive: true });
// introPx is derived from the viewport, so the timeline shifts under a resize.
window.addEventListener('resize', onScroll);
// Browsers restore scroll position on reload, so settle the overlays once now.
onScroll();

// ─── "The Pool" concept popup ─────────────────────────────────────────────────
const poolBtn   = document.getElementById('pool-btn');
const poolModal = document.getElementById('pool-modal');
const poolClose = document.getElementById('pool-close');

poolBtn.addEventListener('click', () => poolModal.classList.add('open'));
poolClose.addEventListener('click', () => poolModal.classList.remove('open'));
poolModal.addEventListener('click', (e) => {
  if (e.target === poolModal) poolModal.classList.remove('open'); // click outside card
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') poolModal.classList.remove('open');
});

// ─── Render Loop ──────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let prevT = 0;

function frame() {
  requestAnimationFrame(frame);
  const t          = clock.getElapsedTime();
  const dt         = Math.min(t - prevT, 0.1);   // clamped: a hidden tab returns a huge delta
  prevT = t;
  const audioLevel = audio.update();

  // Scroll position → camera pans down the pool; overlays stay fixed via CSS
  const zOff = cameraZOffset(window.scrollY);
  camera.position.set(0, cameraY, zOff + 0.001);
  camera.lookAt(0, 0, zOff);

  floorUniforms.uTime.value       = t;
  floorUniforms.uAudioLevel.value = audioLevel;
  waterUniforms.uTime.value       = t;
  waterUniforms.uAudioLevel.value = audioLevel;
  waterUniforms.uCameraPos.value.copy(camera.position);

  fishField.update(t);
  if (WINTER) {
    // Everything the visitor drew this frame goes to the GPU in one upload.
    snowMask.commit();
    snowfall.update(t, camera.position.z);
    snow.material.uniforms.uTime.value = t;
  } else {
    animateObjects(objects, t);
    spawnFishWakes(camera.position.z, halfZ);
    animateLeaves(leaves, t);
  }

  // Sync object XZ positions and rotation angles into shader uniforms
  objects.forEach((obj, i) => {
    objPositions[i].set(obj.position.x, obj.position.z);
    objShadowAngle[i] = obj.rotation.y;
  });

  // Desktop hover drives selection continuously; on touch devices selection
  // only changes via taps (otherwise the stale pointer would clear it).
  if (canHover) {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(objects, true);
    if (hits.length > 0) {
      let root = hits[0].object;
      while (root.parent && root.parent !== scene) root = root.parent;
      selectedRoot = root;
      document.body.style.cursor = 'pointer';
    } else {
      selectedRoot = null;
      // Over bare snow the cursor is the only thing saying the surface can be
      // drawn on, so it says so.
      document.body.style.cursor = WINTER ? 'crosshair' : 'default';
    }
  }

  // BBox follows the selected object (it drifts on the water)
  if (selectedRoot) {
    bboxOverlay.show(
      selectedRoot.userData.project,
      worldToScreenRect(selectedRoot, camera, renderer.domElement),
    );
  } else {
    bboxOverlay.hide();
  }

  if (fishField) fishField.renderPass(camera);
  renderer.render(scene, camera);
}

frame();

// debug handle for automated checks
window.__pool = {
  camera,
  scene,
  water,
  objects,
  get scrollMaxZ() { return scrollMaxZ; },
  snow,
  snowMask,
  dressSnow: () => { if (WINTER) dressSnow(); },
  fishAt: () => (fishField ? fishField.fish : []).map((f) => {
    const p = f.group.position;
    return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +f.group.rotation.y.toFixed(3)];
  }),
  leafAt: () => (leaves || []).slice(0, 3).map((l) => {
    const p = l.mesh.position;
    return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)];
  }),
  // Drive one animation step at an arbitrary time (used to verify motion in
  // headless checks, where requestAnimationFrame is paused).
  stepTo: (t) => { if (fishField) { fishField.update(t); animateLeaves(leaves, t); } },
};

// ─── Dev-only colour panel ────────────────────────────────────────────────────
// Guarded by import.meta.env.DEV and loaded dynamically, so Vite drops both the
// branch and the module from the production bundle.
// One panel per season: the colour sliders are all pool, and the snow sliders
// have nothing to act on while the pool is liquid.
if (import.meta.env.DEV && !WINTER) {
  import('./colorpanel.js').then(({ mountColorPanel }) =>
    mountColorPanel({ scene, POOL, fishHaze: HAZE_COLOR }));
}
if (import.meta.env.DEV && WINTER) {
  import('./snowpanel.js').then(({ mountSnowPanel }) =>
    mountSnowPanel({
      SNOW_TUNE,
      uniforms: snow.material.uniforms,
      scale: { dust: DUST_FIT },
      onClear: dressSnow,
    }));
}
