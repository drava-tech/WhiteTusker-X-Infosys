import '@fontsource-variable/inter';
import * as THREE from 'three';
import { buildBakedRoom, squareDisc } from './core/bakedRoom.js';
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';
import { PERSON_HEIGHT, TABLET, buildPresenter } from './core/presenter.js';
import { WallDisplay } from './zones/cms/WallDisplay.js';
import { WALLS as GRID_WALLS, loadPush, openPushChannel, resolvePush } from './zones/cms/push/state.js';
import { setPushLook, setPushState } from './zones/cms/push/board.js';
import { RoomDevices } from './zones/cms/RoomDevices.js';
import { loadState, openChannel } from './zones/cms/shared/state.js';
import { url } from './util/base.js';

/**
 * A walk-round preview of the new Drava Grid room (public/WT_Room_25x20_Grid, built by
 * tools/room-grid): 25 × 20 × 14 ft, a 16:9 screen (16 × 9 ft) on each of the front, right and rear walls, the
 * left wall plain red, the entry in the rear-left corner. It's laid out for someone facing the right wall: that
 * screen is the centre one, the front and rear screens face each other on its left and right. The model's kiosk is hidden: you are a
 * man in a suit holding a tablet (core/presenter.js), 6 ft tall, which gives the room its scale. Shown as
 * the zones show their baked rooms (core/bakedRoom.js): baked light and room reflections (no gloss floor).
 * Standalone: the zones still use their own rooms.
 *
 * The camera never moves on its own: the person moves (W A S D, Q and E or a drag to turn, Z and C to look up and down) and the camera goes
 * with them, behind their shoulder (third person) or through their eyes (first person); V switches.
 * Hold the right button to zoom in on a spot; the mouse wheel sets the lens.
 */
// The 16:9 version: a 16 × 9 ft screen centred on each screen wall (tools/room-grid, build_room.py 16x9;
// the wall-to-wall version, WT_Room_25x20_Grid.glb, is kept beside it).
const URL = url('WT_Room_25x20_Grid/WT_Room_25x20_Grid_16x9.glb');
const FT = 0.3048;
const ROOM = { minX: -12.5 * FT, maxX: 12.5 * FT, minZ: -10 * FT, maxZ: 10 * FT };
const ENTRY = { x: ROOM.minX + 2.5 * FT, z: ROOM.maxZ, width: 5 * FT, height: 9 * FT };
// The Nex Zone's lens (zones/cms/CmsZone.js): 60° vertical; the mouse wheel narrows or widens it.
const LENS = { start: 60, min: 40, max: 90 };
let lens = LENS.start;
// Each screen's active width (tools/room-grid/Dimensions_and_Materials.json), all 9 ft high (16:9), and
// which of the Grid's three room screens it is (push/state.js, WALLS: left, centre and right). Facing the
// centre screen (the right wall's), the front wall's is on the left and the rear wall's on the right.
const SCREENS = [
  { name: 'Screen_Right', label: 'Centre screen', ft: 16, grid: 'cms-centre' },
  { name: 'Screen_Front', label: 'Left screen', ft: 16, grid: 'cms-left' },
  { name: 'Screen_Rear', label: 'Right screen', ft: 16, grid: 'cms-right' },
];
// Where the buttons put the person, and what they face (a floor point).
// "centre" (the start): square in front of the centre screen, the left and right screens either side.
const SPOTS = {
  centre: { x: -1.0, z: 0, face: [ROOM.maxX, 0] },
  door: { x: ENTRY.x + 0.25, z: ROOM.maxZ - 0.45, face: [ROOM.maxX, -0.8] },
  corner: { x: ROOM.minX + 0.55, z: ROOM.minZ + 0.65, face: [3.8, 2.4] },
  wall: { x: 1.5, z: -0.75, face: [ROOM.maxX, -0.75] },
};
// Walking: metres a second (Shift to hurry), how far they keep from the walls, a stride (one full
// swing of the legs), and turning on the arrow keys (radians a second).
const WALK = { speed: 1.4, run: 2.3, pad: 0.32, stride: 1.3, turn: 1.9 };
// The cameras. Third person: behind and a little above the right shoulder. First person: the eyes.
// Heights go with the person's (eyes at 93 % of it).
const TPP = { back: 1.9, side: 0.34, height: PERSON_HEIGHT * 0.926, pitch: [-0.65, 0.45] };
const FPP = { eye: PERSON_HEIGHT * 0.931, ahead: 0.07, pitch: [-1.15, 1.0] };
// Right button: zoom in (times) on the point under the cursor while held; how fast it eases.
const ZOOM = { times: 2.5, rate: 9 };

// alpha: the tablet's screen is a hole in the canvas, the live Grid behind it (see the tablet, below).
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);
// Dynamic resolution, as the zones' engine does (core/Engine.js): the pixel ratio steps down while
// frames run slow (under ~45 fps) and back up with headroom, never past MAX_PIXELS a frame. Motion
// stays smooth; only sharpness gives.
// Kept light (this page also runs the live Grid on the tablet): at most 1.5× and 3 MP a frame, and it
// steps down as soon as frames fall under ~50 fps.
const RES = { maxPixels: 3e6, cap: 1.5, min: 0.7, slow: 1 / 50, fast: 1 / 57 };
const res = { ratio: 1, ceiling: Infinity, avg: 1 / 60, wait: 2 };
const maxRatio = () => Math.max(RES.min, Math.min(window.devicePixelRatio || 1, RES.cap, Math.sqrt(RES.maxPixels / (innerWidth * innerHeight)), res.ceiling));
function setRatio(r) { res.ratio = r; renderer.setPixelRatio(r); }
function adapt(dt) {
  if (dt > 0.25) return;                       // a stall or a background tab, not the GPU's pace
  res.avg += (dt - res.avg) * 0.05;
  if ((res.wait -= dt) > 0) return;
  if (res.avg > RES.slow && res.ratio > RES.min) {
    res.ceiling = res.ratio - 0.05;
    setRatio(Math.max(RES.min, res.ratio - 0.15));
    res.wait = 1.5;
  } else if (res.avg < RES.fast && res.ratio < maxRatio() - 0.01) {
    setRatio(Math.min(maxRatio(), res.ratio + 0.1));
    res.wait = 4;
  }
}
setRatio(maxRatio());

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d0f12');
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60);
camera.rotation.order = 'YXZ';

const room = buildBakedRoom(scene, {
  // No gloss floor (the client's call): 'low' leaves it out, so the room isn't drawn twice a frame.
  engine: { renderer, quality: 'low' }, url: URL, name: 'grid-room',
  box: [new THREE.Vector3(ROOM.minX - 0.15, 0, ROOM.minZ - 0.15), new THREE.Vector3(ROOM.maxX + 0.15, 4.387, ROOM.maxZ + 0.15)],
  probe: { x: 0, z: 0.8 }, entry: ENTRY,
  prepare: squareDisc,   // the stretch fabric square, not round (before the reflections are captured)
});

const presenter = buildPresenter();
scene.add(presenter.group);

// The tablet's screen is the Grid itself: the live page (/push/), one and the same whether the
// tablet is down in the person's hands or lifted to use. Down, it's placed in 3D on the screen
// (a CSS 3D layer behind the canvas, drawn with the same camera) and seen through a hole the
// screen cuts in the canvas: transparent, but in the depth buffer, so a thumb or the body in
// front of it still covers it. Lifted, it lies flat in the tablet's bezel (setTablet).
const GRID_URL = url('push/');
const TABLET_VIEW = [1280, 800];   // the Grid's window, CSS pixels (16:10, the screen's shape)
const css = new CSS3DRenderer();
css.domElement.classList.add('css-layer');
document.body.prepend(css.domElement);
const cssScene = new THREE.Scene();
const tabletFrame = document.createElement('iframe');
tabletFrame.title = 'Drava Grid';
tabletFrame.allow = 'fullscreen; autoplay; clipboard-read; clipboard-write';
// Down in the hands it's moved in 3D every frame the person walks or turns: no rounded corners (the
// tablet's screen in the canvas already shapes it; a rounded clip would be masked afresh every frame)
// and its own layer (will-change), so it's moved as it is rather than painted again at every new size.
// Lifted, it gets its corners back and loses the layer hint, so the flat page is drawn sharp (setTablet).
const DOWN_STYLE = { borderRadius: '0', willChange: 'transform' };
const UP_STYLE = { borderRadius: '14px', willChange: 'auto' };
Object.assign(tabletFrame.style, {
  width: `${TABLET_VIEW[0]}px`, height: `${TABLET_VIEW[1]}px`, border: '0',
  background: '#0a0c0f', backfaceVisibility: 'hidden', ...DOWN_STYLE,
});
const tabletPage = new CSS3DObject(tabletFrame);
tabletFrame.style.pointerEvents = 'none';   // CSS3DObject sets 'auto': down, the room takes the clicks
cssScene.add(tabletPage);
presenter.screen.material = new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, transparent: true, blending: THREE.NoBlending });
const pageScale = new THREE.Vector3();
const pageView = { frustum: new THREE.Frustum(), m: new THREE.Matrix4(), shown: true };
/**
 * The page onto the tablet's screen, as it is now, and the CSS layer drawn. Out of view (looking up, or
 * past it in first person) the page is hidden and the layer isn't drawn at all; the Grid keeps running,
 * so the walls stay in step. Call after the frame is rendered (the matrices are current then).
 */
function drawTabletPage() {
  presenter.screen.updateWorldMatrix(true, false);
  pageView.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  pageView.frustum.setFromProjectionMatrix(pageView.m);
  const inView = pageView.frustum.intersectsObject(presenter.screen);
  if (inView !== pageView.shown) { pageView.shown = inView; tabletFrame.style.visibility = inView ? '' : 'hidden'; }
  if (!inView) return;
  presenter.screen.matrixWorld.decompose(tabletPage.position, tabletPage.quaternion, pageScale);
  tabletPage.scale.setScalar(TABLET.screenW / TABLET_VIEW[0]);
  css.render(cssScene, camera);
}

// The wall screens run the Grid, as the Nex Zone's do (CmsZone.js, #buildScreens): each has the
// zone's WallDisplay, showing what's thrown onto it from the tablet (the Grid's state, over its
// BroadcastChannel), and its idle screen when nothing is on it (or its width: the Sizes button).
const walls = {};   // Grid screen id → { display, mesh, centre, label }
// The person's materials take the room's reflections and light, so the room waits for them too.
Promise.all([room.ready, presenter.ready]).then(([model]) => {
  for (const s of SCREENS) {
    const mesh = model.getObjectByName(s.name);
    if (!mesh) continue;
    // The model's screen is a flat rectangle in world coordinates: its middle, facing and size.
    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const box = geo.boundingBox, size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const normal = new THREE.Vector3().fromBufferAttribute(geo.attributes.normal, 0).normalize();
    const display = new WallDisplay({ width: Math.max(size.x, size.z), height: size.y, bezel: false });
    display.group.position.copy(centre).addScaledVector(normal, 0.004);
    display.group.lookAt(centre.clone().add(normal));
    scene.add(display.group);
    mesh.material = new THREE.MeshBasicMaterial({ map: placeholder(s), toneMapped: false });
    walls[s.grid] = { display, mesh, centre };
  }
  showGrid(false);
  // No kiosk: the person with the tablet takes its place.
  model.traverse((o) => { if (o.isMesh && /^Kiosk_/.test(o.name)) o.visible = false; });
  const env = model.userData.reflectionTargets[0].texture;
  for (const m of presenter.materials) { m.envMap = env; m.envMapIntensity = 0.9; m.needsUpdate = true; }
  roomLights(model);
  document.getElementById('loading').remove();
  tabletFrame.src = GRID_URL;   // the Grid, on the tablet's screen, once the room is in
}).catch((err) => {
  document.getElementById('loading').textContent = 'The room could not load.';
  console.error(err);
});

// The room's lights, as the Nex Zone runs its own (CmsZone.js, RoomDevices): set from the Grid's
// Environment (or the Nex's), in the Nex's state over its channel. The model's ceiling disc is the
// stretch fabric (Stretch Fabric 0 and 1), its warm cove the strip light (Strip Light); the room's
// baked light follows them, so turning them down or colouring them changes the whole room.
const LIGHT = { disc: 'Ceiling_Disc_Light', cove: 'Warm_Perimeter_Cove', dark: 0.08 };   // dark: the room with every light off
let devices = null;
let lightState = loadState();
function roomLights(model) {
  const disc = model.getObjectByName(LIGHT.disc), cove = model.getObjectByName(LIGHT.cove);
  if (!disc || !cove) return;
  // The materials with the room's light baked in (not the lights, screens or kiosk), and the person's.
  const skip = new Set([LIGHT.disc, LIGHT.cove, ...SCREENS.map((s) => s.name)]);
  const baked = new Set();
  model.traverse((o) => {
    if (!o.isMesh || skip.has(o.name) || /^Kiosk_/.test(o.name)) return;
    for (const m of [o.material].flat()) if (m.emissiveMap) baked.add(m);
  });
  for (const m of presenter.materials) m.userData.emissive = m.emissive.clone();
  cove.material = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  devices = new RoomDevices(room.group, {
    room: { height: 4.2672 }, lines: [{ mesh: cove, level: 1 }], fabric: { mesh: disc }, ac: null, entry: null,
  });
  // rel: the light relative to what was baked (the lights at their default, warm white at 85 %).
  devices.adoptRoomGlow((rel) => {
    const k = (v) => LIGHT.dark + (1 - LIGHT.dark) * v;
    const glow = new THREE.Color(k(rel.r), k(rel.g), k(rel.b));
    const level = Math.max(glow.r, glow.g, glow.b);
    for (const m of baked) { m.emissive.copy(glow); m.envMapIntensity = level; }
    for (const m of presenter.materials) { m.emissive.copy(m.userData.emissive).multiply(glow); m.envMapIntensity = 0.9 * level; }
  });
  devices.apply(lightState.environment);
  // Already as they are on arrival, not easing in from dark.
  for (const f of Object.values(devices.fixtures)) f.now.copy(f.target);
}
openChannel((msg) => {
  if (msg?.type === 'state' && msg.state?.environment) { lightState = msg.state; devices?.apply(lightState.environment); }
  if (msg?.type === 'identify') devices?.identify(msg.uuids ?? []);
});

// The Grid's state, kept in step as the zone keeps it (CmsZone.js): its saved state to start, then
// every change; hello and a heartbeat so the Grid shows the room's screens online.
let grid = loadPush();
setPushState(grid);
setPushLook({ line: 2 });   // the canvas's grid lines, thick enough to read across the room
let showSizes = false;   // empty screens show the Grid's idle screen, as in the zone
function showGrid(slide = true) {
  for (const [id, w] of Object.entries(walls)) {
    const r = resolvePush(grid, id);
    const sizes = showSizes && r.kind === 'idle';
    w.mesh.visible = sizes;
    w.display.group.visible = !sizes;
    const s = grid.screens.find((x) => x.id === id);
    w.display.show(r, { enter: slide ? s?.enter : null });
  }
}
const gridChannel = openPushChannel((msg) => {
  if (msg?.type === 'state') { grid = msg.state; setPushState(grid); showGrid(); }
  if (msg?.type === 'video') walls[msg.screenId]?.display.command(msg.action, msg.value);
  if (msg?.type === 'event' && msg.name === 'push') landed(msg.ids ?? []);
});
gridChannel.post({ type: 'hello', ids: GRID_WALLS });
setInterval(() => gridChannel.post({ type: 'online', ids: GRID_WALLS }), 2000);
setInterval(() => {
  for (const [id, w] of Object.entries(walls)) { const v = w.display.videoState(); if (v) gridChannel.post({ type: 'video-state', screenId: id, ...v }); }
}, 500);
// A push onto one of this room's screens: the tablet comes down and the person turns to it, so it's
// seen landing.
function landed(ids) {
  const w = ids.map((id) => walls[id]).find(Boolean);
  if (!w) return;
  setTimeout(() => {
    setTablet(false);
    const want = Math.atan2(-(w.centre.x - me.x), -(w.centre.z - me.z));
    me.faceTo = me.heading + Math.atan2(Math.sin(want - me.heading), Math.cos(want - me.heading));
  }, 250);
}

const screensButton = document.getElementById('screens');
screensButton.addEventListener('click', () => {
  showSizes = !showSizes;
  screensButton.textContent = showSizes ? 'Sizes: on' : 'Sizes: off';
  showGrid(false);
});

// A screen's placeholder: its width as a dimension line across it (the figure in the middle), its
// name and height under it. Drawn at the screen's own proportions (9 ft high), so nothing stretches.
function placeholder({ label, ft }) {
  const c = document.createElement('canvas');
  c.height = 768;
  c.width = Math.round((768 * ft) / 9);
  const g = c.getContext('2d');
  const W = c.width, H = c.height;
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#393b3d');
  grad.addColorStop(1, '#25272a');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // The width: a lime line edge to edge, ticked at both ends, broken in the middle for the figure.
  const y = H * 0.46, x0 = 40, x1 = W - 40, text = `${ft} ft`;
  g.font = '700 200px "Inter Variable", Inter, sans-serif';
  const tw = g.measureText(text).width, gap = tw / 2 + 60;
  g.strokeStyle = '#92ff5f';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(x0, y); g.lineTo(W / 2 - gap, y);
  g.moveTo(W / 2 + gap, y); g.lineTo(x1, y);
  g.moveTo(x0, y - 50); g.lineTo(x0, y + 50);
  g.moveTo(x1, y - 50); g.lineTo(x1, y + 50);
  for (const [x, d] of [[x0, 1], [x1, -1]]) { g.moveTo(x + d * 40, y - 22); g.lineTo(x, y); g.lineTo(x + d * 40, y + 22); }
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#d8e2e5';
  g.fillText(text, W / 2, y + 8);
  g.font = '500 56px "Inter Variable", Inter, sans-serif';
  g.fillStyle = '#c3c3cb';
  g.fillText(`${label} · 9 ft high`, W / 2, y + 190);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;   // the model's screen UVs run top-down (glTF)
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

// ------------------------------------------------------------------ the person and the camera

// heading: where they face (0 = toward the front wall, -z; positive turns left), pitch: where they
// look, up or down (the camera only). speed and phase drive the walk.
const me = { x: 0, z: 0, heading: 0, pitch: -0.06, speed: 0, phase: 0, faceTo: null };
let mode = 'tpp';   // tpp | fpp
const camAt = new THREE.Vector3();
let camSnap = true;   // the next frame puts the camera straight where it belongs
let camGlide = 0;     // seconds left of a glide between first and third person (V)

const buttons = [...document.querySelectorAll('[data-spot]')];
function placeAt(id) {
  const s = SPOTS[id];
  me.x = s.x; me.z = s.z;
  me.heading = Math.atan2(-(s.face[0] - s.x), -(s.face[1] - s.z));
  me.pitch = -0.06;
  me.speed = 0;
  zoom.to = zoom.k = 0; zoom.yaw = zoom.pitch = 0; zoom.aimYaw = zoom.aimPitch = 0;
  applyLens();
  camSnap = true;
  for (const b of buttons) b.classList.toggle('on', b.dataset.spot === id);
}
for (const b of buttons) b.addEventListener('click', () => placeAt(b.dataset.spot));

const modeButton = document.getElementById('mode');
function setMode(m) {
  mode = m;
  for (const o of presenter.head) o.visible = mode === 'tpp';   // no head in the way of the eyes
  const p = FPP.pitch, t = TPP.pitch, lim = mode === 'fpp' ? p : t;
  me.pitch = THREE.MathUtils.clamp(me.pitch, lim[0], lim[1]);
  modeButton.textContent = mode === 'tpp' ? 'Third person · V' : 'First person · V';
  camGlide = 0.35;
}
modeButton.addEventListener('click', () => setMode(mode === 'tpp' ? 'fpp' : 'tpp'));

// Drag: turn the person (left and right) and look up or down.
const canvas = renderer.domElement;
canvas.tabIndex = -1;   // focusable, so putting the tablet down takes the keyboard back from the Grid
canvas.style.outline = 'none';
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;   // the right button zooms
  drag = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const lim = mode === 'fpp' ? FPP.pitch : TPP.pitch;
  me.heading += (e.clientX - drag.x) * 0.0042;   // drag right turns them left ("grab the room")
  me.faceTo = null;
  me.pitch = THREE.MathUtils.clamp(me.pitch - (e.clientY - drag.y) * 0.0032, lim[0], lim[1]);
  drag = { x: e.clientX, y: e.clientY };
});
const endDrag = (e) => { if (e?.button === 2) return; drag = null; canvas.classList.remove('dragging'); };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// Right button, held: the camera (not the person) turns to the point under the cursor and zooms in;
// let go and it comes back. As the Nex Zone's camera does (core/Player.js).
const zoom = { k: 0, to: 0, yaw: 0, pitch: 0, aimYaw: 0, aimPitch: 0 };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 2) return;
  const r = canvas.getBoundingClientRect();
  const at = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
  const d = at.sub(camera.position);
  const yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  zoom.aimYaw = Math.atan2(Math.sin(yaw - me.heading), Math.cos(yaw - me.heading));
  zoom.aimPitch = pitch - me.pitch;
  zoom.to = 1;
  canvas.setPointerCapture(e.pointerId);
});
const unzoom = () => { zoom.to = 0; zoom.aimYaw = zoom.aimPitch = 0; };
canvas.addEventListener('pointerup', (e) => { if (e.button === 2) unzoom(); });
addEventListener('blur', unzoom);

// Keys: W A S D (or the up and down arrows) walk, Q and E (or the left and right arrows) turn, Z and C
// look up and down, Shift hurries, V switches first and third person.
const keys = new Set();
const WALK_KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
const TURN_KEYS = { KeyQ: 1, KeyE: -1, ArrowLeft: 1, ArrowRight: -1 };
const LOOK_KEYS = { KeyZ: 1, KeyC: -1 };   // up, down
const LOOK_RATE = 1.1;                     // radians a second
addEventListener('keydown', (e) => {
  if (tabletOpen) return;
  if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey) { setMode(mode === 'tpp' ? 'fpp' : 'tpp'); return; }
  if (WALK_KEYS[e.code] || TURN_KEYS[e.code] || LOOK_KEYS[e.code] || e.code.startsWith('Shift')) { keys.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

function step(dt) {
  for (const k of keys) if (TURN_KEYS[k]) { me.heading += TURN_KEYS[k] * WALK.turn * dt; me.faceTo = null; }
  for (const k of keys) {
    if (!LOOK_KEYS[k]) continue;
    const lim = mode === 'fpp' ? FPP.pitch : TPP.pitch;
    me.pitch = THREE.MathUtils.clamp(me.pitch + LOOK_KEYS[k] * LOOK_RATE * dt, lim[0], lim[1]);
  }
  if (me.faceTo != null) {   // turning to a screen a push landed on
    me.heading += (me.faceTo - me.heading) * (1 - Math.exp(-5 * dt));
    if (Math.abs(me.faceTo - me.heading) < 0.002) me.faceTo = null;
  }
  let side = 0, fwd = 0;
  for (const k of keys) if (WALK_KEYS[k]) { side += WALK_KEYS[k][0]; fwd += WALK_KEYS[k][1]; }
  const len = Math.hypot(side, fwd);
  const want = len ? (keys.has('ShiftLeft') || keys.has('ShiftRight') ? WALK.run : WALK.speed) : 0;
  me.speed += (want - me.speed) * (1 - Math.exp(-10 * dt));
  if (len && me.speed > 0.01) {
    const s = Math.sin(me.heading), c = Math.cos(me.heading);   // forward (-s, -c), right (c, -s)
    const dx = ((-s * fwd + c * side) / len) * me.speed * dt;
    const dz = ((-c * fwd - s * side) / len) * me.speed * dt;
    const x = THREE.MathUtils.clamp(me.x + dx, ROOM.minX + WALK.pad, ROOM.maxX - WALK.pad);
    const z = THREE.MathUtils.clamp(me.z + dz, ROOM.minZ + WALK.pad, ROOM.maxZ - WALK.pad);
    me.phase += (Math.hypot(x - me.x, z - me.z) / WALK.stride) * Math.PI * 2;
    me.x = x; me.z = z;
    for (const b of buttons) b.classList.remove('on');
  }
  const amount = THREE.MathUtils.clamp(me.speed / WALK.speed, 0, 1);
  presenter.walk(me.phase, amount);
  presenter.group.position.set(me.x, 0, me.z);
  presenter.group.rotation.y = me.heading;
}

// Where the camera belongs now: the eyes, or behind the shoulder (kept inside the room).
const cameraGoal = new THREE.Vector3();
function placeCamera(dt, ease) {
  const yaw = me.heading + zoom.yaw, pitch = me.pitch + zoom.pitch;
  const s = Math.sin(me.heading), c = Math.cos(me.heading);
  if (mode === 'fpp') {
    cameraGoal.set(me.x - s * FPP.ahead, FPP.eye, me.z - c * FPP.ahead);
  } else {
    // Behind them along where they look, shifted over the right shoulder.
    const cp = Math.cos(me.pitch), back = TPP.back;
    cameraGoal.set(me.x + c * TPP.side + s * cp * back, TPP.height - Math.sin(me.pitch) * back, me.z - s * TPP.side + c * cp * back);
    cameraGoal.x = THREE.MathUtils.clamp(cameraGoal.x, ROOM.minX + 0.12, ROOM.maxX - 0.12);
    cameraGoal.z = THREE.MathUtils.clamp(cameraGoal.z, ROOM.minZ + 0.12, ROOM.maxZ - 0.12);
    cameraGoal.y = THREE.MathUtils.clamp(cameraGoal.y, 0.35, 4.0);
  }
  // Locked to the person (no trailing), except for a short glide when V switches the view.
  if (camSnap || camGlide <= 0) camAt.copy(cameraGoal);
  else { camGlide -= dt; camAt.lerp(cameraGoal, ease(18)); }
  camSnap = false;
  camera.position.copy(camAt);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

function applyLens() {
  const f = THREE.MathUtils.degToRad(lens) / 2;
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(f) / (1 + (ZOOM.times - 1) * zoom.k)));
  camera.updateProjectionMatrix();
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  lens = THREE.MathUtils.clamp(lens + Math.sign(e.deltaY) * 4, LENS.min, LENS.max);
  applyLens();
}, { passive: false });
function resize() {
  res.ceiling = Infinity;   // a new size may afford more
  if (res.ratio > maxRatio()) setRatio(maxRatio());
  renderer.setSize(innerWidth, innerHeight);
  css.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  applyLens();
}
addEventListener('resize', resize);
resize();

const params = new URLSearchParams(location.search);
setMode(params.get('mode') === 'fpp' ? 'fpp' : 'tpp');
placeAt(SPOTS[params.get('spot')] ? params.get('spot') : 'centre');


// ------------------------------------------------------------------ the tablet, lifted

// T, the Tablet button or a click on the tablet lifts it: the same Grid that's on its screen (the
// live replica, /push/, as the Nex Zone's kiosk runs it), laid flat in a tablet's bezel over the
// room, to use for real. T, Esc, × or a click beside it puts it down, back onto the screen in the
// person's hands. While it's up the room isn't drawn (it holds still behind), so the Grid has the
// machine to itself.
const tabletEl = document.getElementById('tablet');
const tabletGlass = tabletEl.querySelector('.glass');
let tabletOpen = false;
let saved = null;   // the CSS layer's camera and the page's place in 3D, while it lies flat
function fitTablet() {
  const k = Math.min((innerWidth * 0.92 - 28) / TABLET_VIEW[0], (innerHeight * 0.86 - 58) / TABLET_VIEW[1]);
  tabletGlass.style.width = `${Math.round(TABLET_VIEW[0] * k)}px`;
  tabletGlass.style.height = `${Math.round(TABLET_VIEW[1] * k)}px`;
  if (!tabletOpen) return;
  // The page flat over the glass (the CSS layer's camera set aside, as WebScreen does).
  const r = tabletGlass.getBoundingClientRect();
  tabletFrame.style.transform = `translate(${(r.left + r.width / 2 - TABLET_VIEW[0] / 2).toFixed(2)}px, ${(r.top + r.height / 2 - TABLET_VIEW[1] / 2).toFixed(2)}px) scale(${(r.width / TABLET_VIEW[0]).toFixed(5)})`;
}
function setTablet(on) {
  if (on === tabletOpen) return;
  tabletOpen = on;
  keys.clear();
  drag = null;
  unzoom();
  const view = css.domElement.firstElementChild, cam = view.firstElementChild;
  if (on) {
    saved = [view.style.perspective, cam.style.transform, tabletFrame.style.transform];
    view.style.perspective = 'none';
    cam.style.transform = 'none';
  } else if (saved) {
    // Back as the CSS layer left them (it only restyles what changed), then into the hands.
    [view.style.perspective, cam.style.transform, tabletFrame.style.transform] = saved;
    saved = null;
  }
  // Lifted: rounded and drawn sharp, and shown even if it was out of view in the hands.
  Object.assign(tabletFrame.style, on ? UP_STYLE : DOWN_STYLE);
  if (on) { pageView.shown = true; tabletFrame.style.visibility = ''; }
  tabletEl.classList.toggle('open', on);
  fitTablet();
  css.domElement.classList.toggle('up', on);
  tabletFrame.style.pointerEvents = on ? 'auto' : 'none';
  tabletEl.setAttribute('aria-hidden', String(!on));
  tabletButton.classList.toggle('on', on);
  if (on) setTimeout(() => tabletFrame.focus(), 50);
  else { tabletFrame.blur(); canvas.focus?.(); drawTabletPage(); }
}
const tabletButton = document.getElementById('tablet-btn');
tabletButton.addEventListener('click', () => setTablet(!tabletOpen));
tabletEl.querySelector('.close').addEventListener('click', () => setTablet(false));
tabletEl.addEventListener('click', (e) => { if (e.target === tabletEl) setTablet(false); });
// T, whatever the keyboard's layout, unless it's being typed (a note, a name, a search).
const isT = (e) => (e.code === 'KeyT' || e.key?.toLowerCase() === 't') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;
const typing = (t) => t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '');
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && tabletOpen) setTablet(false);
  else if (isT(e) && !typing(e.target)) { e.preventDefault(); setTablet(!tabletOpen); }
});
// Inside the Grid (it has the keyboard while the tablet is up), on every page it loads: Esc puts the
// tablet down, unless it's closing one of the Grid's own dialogs, and so does T.
tabletFrame.addEventListener('load', () => {
  const win = tabletFrame.contentWindow;
  win.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !win.document.querySelector('.modal, dialog[open], .pd')) setTablet(false);
    else if (isT(e) && !typing(e.target)) { e.preventDefault(); setTablet(false); }
  });
});
addEventListener('resize', () => { if (tabletOpen) fitTablet(); });
// A click (not a drag) on the tablet in the room.
const ray = new THREE.Raycaster();
let press = null;
canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) press = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || !press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) { press = null; return; }
  press = null;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  if (ray.intersectObject(presenter.tablet, true).length) setTablet(true);
});

if (import.meta.env.DEV) window.gridRoom = { me, get mode() { return mode; }, camera, res, setTablet };   // handy in the console

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const raw = (now - last) / 1000;
  last = now;
  // The room holds still behind the tablet, but for its lights changing: drawn until they settle, so a
  // change made on the tablet shows round it.
  if (tabletOpen) {
    if (devices && (!devices.settled('lights') || Object.values(devices.fixtures).some((f) => f.flash > 0))) {
      devices.update(Math.min(raw, 0.25), now / 1000);
      renderer.render(scene, camera);
    }
    return;
  }
  step(Math.min(raw, 0.05));
  // Easing takes the real frame time (up to 1/4 s), so a slow machine still settles.
  const ease = (k) => 1 - Math.exp(-k * Math.min(raw, 0.25));
  zoom.yaw += (zoom.aimYaw - zoom.yaw) * ease(16);
  zoom.pitch += (zoom.aimPitch - zoom.pitch) * ease(16);
  if (zoom.k !== zoom.to) {
    zoom.k += (zoom.to - zoom.k) * ease(ZOOM.rate);
    if (Math.abs(zoom.to - zoom.k) < 1e-3) zoom.k = zoom.to;   // land exactly, in or out
    applyLens();
  }
  placeCamera(Math.min(raw, 0.25), ease);
  for (const w of Object.values(walls)) w.display.update(Math.min(raw, 0.25));
  devices?.update(Math.min(raw, 0.25), now / 1000);
  adapt(raw);
  renderer.render(scene, camera);
  drawTabletPage();
});
