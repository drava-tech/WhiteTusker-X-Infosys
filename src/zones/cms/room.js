import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glossFloor, roomReflections, squareDisc } from '../../core/bakedRoom.js';
import { url } from '../../util/base.js';

/**
 * Architecture of the Nex Zone: the client's model, public/WT_Room_50x30/ (the four-screen room,
 * 50 × 30 × 14 ft; its README and Dimensions_and_Materials.json give every measure used here),
 * shown as the Welcome Zone shows its model: its light is baked into each material's emissive
 * map; room reflections and a gloss floor go on top (core/bakedRoom.js).
 *
 * Plan (metres, looking down, +x right, +z toward the entrance; the floor is at y = 0):
 *   Interior      x -7.62..7.62, z -4.572..4.572, ceiling 4.267 (the model's 20 ft glowing disc,
 *                 made a stretch fabric panel lined up with a warm cove round the edge: FABRIC)
 *   Front wall    red metal, two 16 × 9 ft screens either side of the White Tusker logo
 *   Left wall     red metal, one screen        Right wall   graphite, one screen
 *   Middle        the kiosk: a 55" 16:9 screen at 45°, facing the entrance
 *   Rear wall     graphite, the entrance (8 × 9 ft) in the middle
 *
 * The Nex Zone stands its own touch point in the room in place of the model's screens and kiosk
 * (2026-10-12, the client's choice): three framed screens on the front wall (WALL_SCREENS,
 * buildWall), and the wide white pedestal kiosk in the middle (KIOSK, buildKiosk).
 *
 * The site loads the model as baked by tools/room-50x30/bake_room.py (2026-12-10), from the client's
 * original in tools/room-50x30/source/: without the model's four screens, their frames and its kiosk
 * (never shown here), the frames' shadows on the walls behind already painted out of the baked maps
 * (once done in the browser on every load), and with the front wall's labels, "Left Wall",
 * "Centre Wall" and "Right Wall", in black on the red panel above the three screens (the mesh
 * Wall_Labels; buildRoom's `labels`), each on a soft pool of lit red baked into the panel so the
 * black type reads. Change the labels or their place there, and bake again.
 */
export const MODEL_URL = url('WT_Room_50x30/WT_Room_50x30_Baked.glb');

export const ROOM = { minX: -7.62, maxX: 7.62, minZ: -4.572, maxZ: 4.572, height: 4.267 };
// The entrance in the rear wall (z: the wall's inside face).
export const ENTRY = { x: 0, z: 4.572, width: 2.438, height: 2.743 };

// The Nex Zone's screens: three on the front wall, left, centre and right, each its own screen in
// the Nex, the same size (16:9) and evenly spaced, each in a thin dark frame, as the Multi-Zone
// Screens (since replaced by the floors) hung theirs (the client's call, 2026-10-12, after a curved
// wall). Larger than those were, as the zone's main wall, seen from the entrance 8.5 m away. They hang high (bottom edge SCREEN_BASE
// up), so that from the entrance they show above the kiosk when it has slid to the front of the
// view (CmsZone, OPERATE), none behind it. The zone hides the model's logo (CmsZone).
// x: each one's centre; SCREEN_Z: their faces, just off the wall (as the floors' screens). The
// baked model's labels sit over these places: move a screen, and move its label in the bake.
export const SCREEN_W = 3.6, SCREEN_H = (SCREEN_W * 9) / 16, SCREEN_BASE = 1.25, SCREEN_Y = SCREEN_BASE + SCREEN_H / 2;
export const SCREEN_Z = ROOM.minZ + 0.122;
export const WALL_SCREENS = [{ x: -4.8 }, { x: 0 }, { x: 4.8 }];

// The kiosk, in the middle of the room where the model's stood: a white pedestal kiosk (flat base
// plate, cranked column with two grey panels, a deep white box holding a wide 20:9 screen). Its
// 2.1 m screen leans back 78° from horizontal, facing the entrance; the front edge is at 0.45 m and
// the top edge about 1.37 m, below the wall in the view where it is used.
// round: the corner radius of the head (its glass's reveal follows it, a little tighter).
export const KIOSK = { x: 0, z: 0, w: 2.1, h: (2.1 * 9) / 20, tilt: THREE.MathUtils.degToRad(78), frontY: 0.45, bezel: 0.07, depth: 0.14, round: 0.05 };
KIOSK.centreY = KIOSK.frontY + (KIOSK.h / 2) * Math.sin(KIOSK.tilt);

// The cove's centre line (a rounded rectangle round the ceiling, from the model) and its glow.
const COVE_LINE = { hx: 7.405, hz: 4.357, r: 0.45, y: 4.155 };
const COVE_GLOW = { inner: 0.42, outer: 0.17, level: 0.55 };   // metres in toward the room and out to the wall
// The stretch fabric (the client's call, 2026-12-12): the model's ceiling disc made a rectangle
// with rounded corners, lined up with the cove, the same gap of dark ceiling all round it. At the
// disc's height, in its frame. The room's baked light was relit for this panel
// (tools/room-50x30/bake_room.py, FABRIC): change it there too, and bake again.
const FABRIC_GAP = 1.8;
const FABRIC = { halfX: COVE_LINE.hx - FABRIC_GAP, halfZ: COVE_LINE.hz - FABRIC_GAP, radius: 0.6 };

const FLOOR = 'Floor';
const DISC = 'Ceiling_Disc_Light';
const COVE = 'Warm_Perimeter_Cove';
const LABELS = 'Wall_Labels';
// The red front panel twice on one geometry (tools/room-50x30): lit behind the labels, and plain (as
// the room was baked) for the rooms that don't show them.
const PANEL_LIT = 'Red_Front_Panel', PANEL_PLAIN = 'Red_Front_Panel_Plain';
const STAND_IN = new THREE.PlaneGeometry(0.01, 0.01);   // for compiling the zone's pieces' shaders (buildRoom)
// Box projection volume for the reflections: the model's outer box.
const BOX_MIN = new THREE.Vector3(-7.77, 0, -4.722);
const BOX_MAX = new THREE.Vector3(7.77, 4.387, 4.722);
// With every light off the room keeps this much of its baked light (the screens and the kiosk
// still glow), so it reads as a dark room, not a black screen.
const DARK = 0.08;

/**
 * The model, loaded and made ready once for every room that shows it (the Nex Zone and the two
 * floors, all built at the start): parsed once, its textures uploaded once, its reflections
 * captured once (the same room in all three). Each room then takes a copy (copyOf) sharing its
 * geometry, textures and reflections, with materials of its own, as each room's light is its own.
 */
let base = null;
function loadBase(engine) {
  base ??= new GLTFLoader().loadAsync(MODEL_URL).then((gltf) => {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    // The stretch fabric out to the cove, before the reflections are captured (they show it).
    squareDisc(model, FABRIC);
    // The labels sit out the reflections: captured from each surface's baked map they'd show as
    // pale panels, and plain black lettering has nothing to reflect.
    const labels = model.getObjectByName(LABELS);
    const labelsParent = labels?.parent;
    labels?.removeFromParent();
    // Captured with the plain panel: the room's own light, the same in every room.
    const lit = model.getObjectByName(PANEL_LIT), plain = model.getObjectByName(PANEL_PLAIN);
    if (lit && plain) lit.visible = false;
    roomReflections(engine.renderer, model, {
      boxMin: BOX_MIN, boxMax: BOX_MAX, isFloor: (o) => o.name === FLOOR,
      centre: new THREE.Vector3(0, 1.8, 1.2), low: new THREE.Vector3(0, 0.16, 1.2),
    });
    if (labels) { labels.visible = false; labelsParent.add(labels); }
    const targets = model.userData.reflectionTargets;
    delete model.userData.reflectionTargets;           // not copied with the model (copyOf)
    const textures = new Set();
    model.traverse((o) => {
      for (const m of o.isMesh ? [o.material].flat() : []) {
        for (const t of [m.map, m.emissiveMap, m.aoMap, m.normalMap, m.metalnessMap, m.roughnessMap]) if (t) textures.add(t);
      }
    });
    for (const t of textures) {
      // The baked light is in these textures: filtered anisotropically, or walls and floor seen at a
      // glancing angle go soft. Uploaded now, once for all the rooms.
      t.anisotropy = engine.renderer.capabilities.getMaxAnisotropy();
      t.needsUpdate = true;
      engine.renderer.initTexture(t);
    }
    return { model, targets, env: targets[0].texture };
  });
  return base;
}

/** A room's own copy of the base model: shared geometry and textures, materials of its own. */
function copyOf(model) {
  const copy = model.clone(true);
  const own = (m) => {
    const c = m.clone();
    // The reflections' box projection (bakedRoom.js) is a patch on the material, which clone() leaves out.
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    return c;
  };
  copy.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
  return copy;
}

/**
 * Builds the room into `scene` and starts loading the model. Returns at once:
 *   group, occluders (filled when the model is in), ready (resolves with the model),
 *   disc / cove: { material } for the ceiling disc and the warm cove. The room's devices
 *     (RoomDevices: the Environment page's fabric and strip light) set these before the model is
 *     in, and the model's disc and cove take them as it loads,
 *   setReflections(on): the gloss floor, on high quality,
 *   options: cove (a colour: the cove lit as baked, for a zone without RoomDevices), labels: true
 *     (the front wall's three screen labels shown, on the panel lit behind them: the Nex Zone's;
 *     the floors, with one screen in the middle, keep the plain panel and no labels),
 *   setLight(rel): the room's light, as a colour relative to the light it was baked with (white:
 *     as baked; RoomDevices drives it from the Environment page's lights). The baked glow of every
 *     surface, its reflections and the gloss floor follow it, down to DARK when the lights are off.
 *   adopt(materials): the zone's own pieces in the room (MeshStandardMaterials, lit by their
 *     emissive colour): they take the room's reflections and follow setLight as the model does.
 */
export function buildRoom(scene, { engine, cove = null, labels: showLabels = false }) {
  const group = new THREE.Group();
  group.name = 'cms-room';
  scene.add(group);

  const occluders = [];
  const room = {
    group, occluders,
    disc: { material: null },
    cove: { material: new THREE.MeshBasicMaterial({ color: cove ?? 0x000000, toneMapped: false }) },
    ready: null,
    setReflections: () => {},
    light: new THREE.Color(1, 1, 1),
    setLight(rel) {
      room.light.copy(rel);
      const k = (v) => DARK + (1 - DARK) * v;
      const glow = new THREE.Color(k(rel.r), k(rel.g), k(rel.b));
      const level = Math.max(glow.r, glow.g, glow.b);
      for (const m of baked) { m.emissive.copy(glow); m.envMapIntensity = level; }
      if (room.floor) room.floor.material.uniforms.tint.value.copy(glow);
      for (const m of adopted) { m.emissive.copy(m.userData.emissive).multiply(glow); m.envMapIntensity = level; }
    },
    adopt(materials) {
      for (const m of materials) {
        if (adopted.includes(m)) continue;
        m.userData.emissive = m.emissive.clone();
        adopted.push(m);
        if (room.env) { m.envMap = room.env; m.needsUpdate = true; }
      }
      room.setLight(room.light);
    },
  };
  const baked = [];      // the materials whose light is baked (all but the screens and the lights)
  const adopted = [];    // the zone's own (adopt)

  // The cove's glow on the ceiling round it (the model's cove itself is a 5 cm strip): it takes
  // the cove's colour, so the Strip Light reads from across the room.
  group.add(coveGlow(room.cove.material));

  // A dark lobby behind the entrance, so the doorway doesn't open on nothing. Seen from inside
  // only (its faces point in), so from the room its near face is open.
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(3.4, ENTRY.height + 0.2, 3), new THREE.MeshBasicMaterial({ color: 0x0d0f12, side: THREE.BackSide }));
  lobby.position.set(ENTRY.x, (ENTRY.height + 0.2) / 2 - 0.01, ENTRY.z + 0.15 + 1.5);
  lobby.raycast = () => {};
  group.add(lobby);

  room.ready = loadBase(engine).then(async (shared) => {
    const model = copyOf(shared.model);
    model.userData.reflectionTargets = shared.targets;
    const labels = model.getObjectByName(LABELS);
    if (labels) labels.visible = showLabels;
    const lit = model.getObjectByName(PANEL_LIT), plain = model.getObjectByName(PANEL_PLAIN);
    if (lit && plain) { lit.visible = showLabels; plain.visible = !showLabels; }
    // Everything the model brings is put together off the scene and its shaders compiled in the
    // background (engine.warm) before it goes into the room. Put in at once, the first frame that
    // drew it would wait on every one of them: a freeze of a few hundred ms, measured.
    const holder = new THREE.Group();
    holder.name = 'cms-room-model';
    holder.add(model);

    model.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name !== FLOOR && o.name !== LABELS && o.visible) occluders.push(o);
      if (o.name !== DISC && o.name !== COVE) {
        for (const m of [o.material].flat()) if (m.emissiveMap && !baked.includes(m)) baked.push(m);
      }
    });

    // The lights the Environment page runs (after the reflections were captured from their baked glow).
    const disc = model.getObjectByName(DISC), cove = model.getObjectByName(COVE);
    if (disc && room.disc.material) disc.material = room.disc.material;
    if (cove) cove.material = room.cove.material;
    room.env = shared.env;

    const floor = glossFloor(model.getObjectByName(FLOOR));
    if (floor) {
      // The floor's mirror is drawn just before the frame instead of from inside it. three's
      // Reflector draws it in the floor's onBeforeRender: a render within the render, for which three
      // keeps a second light state, and then every lit material in the room flips between the two
      // and has its shader looked up afresh in both, every frame (36 lookups a frame, measured).
      const reflect = floor.onBeforeRender;
      floor.onBeforeRender = () => {};
      engine.onBeforeRender((renderer) => {
        for (let o = floor; o; o = o.parent) if (!o.visible) return;   // its zone not shown, or reflections off
        engine.camera.updateMatrixWorld();
        reflect.call(floor, renderer, engine.scene, engine.camera);
      });
      holder.add(floor);
      room.floor = floor;
      room.setReflections = (on) => { floor.visible = on; };
      room.setReflections(engine.quality === 'high');
    }

    // The zone's own pieces (adopt) change shader when they take the room's reflections: stand-ins
    // wearing copies of their materials, reflections on, are compiled with the rest (the same
    // shaders, so the pieces find them ready), then the pieces take them.
    const standIns = adopted.map((m) => {
      const copy = m.clone();
      copy.envMap = room.env;
      return new THREE.Mesh(STAND_IN, copy);
    });
    if (standIns.length) holder.add(...standIns);   // add() with nothing logs an error
    await engine.warm(holder);
    for (const s of standIns) { holder.remove(s); s.material.dispose(); }
    for (const m of adopted) { m.envMap = room.env; m.needsUpdate = true; }
    group.add(holder);

    room.setLight(room.light);   // as the lights are now (they may have changed while it loaded)
    return model;
  });

  return room;
}

/**
 * The three wall screens' places (WALL_SCREENS) into `parent`, each with its frame. Returns
 * { sections, hits, materials }: sections, left to right, { group (put the display in it, facing
 * +z), width, height }; hits: the frames; materials: to adopt into the room's light.
 */
export function buildWall(parent) {
  // As WallDisplay's own bezel, shared by the two displays in each place (the Nex's and the canvas's).
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.5, metalness: 0.6, emissive: 0x050608 });
  const hits = [];
  const sections = WALL_SCREENS.map(({ x }) => {
    const g = new THREE.Group();
    g.position.set(x, SCREEN_Y, SCREEN_Z);
    parent.add(g);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(SCREEN_W + 0.12, SCREEN_H + 0.12, 0.1), frameMat);
    frame.position.z = -0.055;
    g.add(frame);
    hits.push(frame);
    return { group: g, width: SCREEN_W, height: SCREEN_H };
  });
  return { sections, hits, materials: [frameMat] };
}

/**
 * The kiosk (KIOSK) into `parent`. Returns { group, mount, hits, materials }: group, the whole
 * kiosk (move it to move the kiosk); mount, the group on its screen (put the page in it, facing +z,
 * KIOSK.w × KIOSK.h); hits: what you point at to use it.
 */
export function buildKiosk(parent) {
  const g = new THREE.Group();
  g.position.set(KIOSK.x, 0, KIOSK.z);
  parent.add(g);
  // Lit mostly from within, as the room's baked surfaces are; enough is left to show the shape.
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f3ef, roughness: 0.6, metalness: 0, emissive: 0xb8b6b0 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x8e9096, roughness: 0.35, metalness: 0.4, emissive: 0x3a3b3e });
  const black = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.3, metalness: 0.2 });

  // Flat base plate.
  const plate = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.035, 0.68, 3, 0.017), white);
  plate.position.set(0, 0.0175, 0.04);

  // Cranked column, as a side profile (z toward the entrance, y up) extruded across its width:
  // the lower part leans back, the upper part rises straight into the head.
  const bend = 0.5, back = 0.24, lean = 0.2, top = KIOSK.centreY - 0.06;
  const profile = new THREE.Shape([
    [0.14, 0.035], [0.14 - lean, bend], [0.14 - lean, top],
    [0.14 - lean - back, top + 0.12], [0.14 - lean - back, bend], [0.14 - back, 0.035],
  ].map(([z, y]) => new THREE.Vector2(z, y)));
  const colW = 0.46;
  const colGeo = new THREE.ExtrudeGeometry(profile, { depth: colW, bevelEnabled: false });
  // The shape is drawn in x/y: turn it so its x is the room's z, and centre the extrusion.
  colGeo.rotateY(-Math.PI / 2);
  colGeo.translate(colW / 2, 0, 0);
  const column = new THREE.Mesh(colGeo, white);

  // Two grey panels on the front of the upright.
  for (const x of [-0.095, 0.095]) {
    const p = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.16, 0.012, 2, 0.005), grey);
    p.position.set(x, bend + 0.17, 0.14 - lean + 0.006);
    g.add(p);
  }

  // Tilted head: a deep white box with a thin black reveal round the glass. Leaning back: its top
  // edge is further from the visitor and higher, the screen facing up and toward the entrance.
  const mount = new THREE.Group();
  mount.position.set(0, KIOSK.centreY, 0);
  mount.rotation.x = -(Math.PI / 2 - KIOSK.tilt);
  const head = new THREE.Mesh(new RoundedBoxGeometry(KIOSK.w + KIOSK.bezel * 2, KIOSK.h + KIOSK.bezel * 2, KIOSK.depth, 4, KIOSK.round), white);
  head.position.z = -KIOSK.depth / 2 - 0.004;
  const reveal = new THREE.Mesh(roundedRect(KIOSK.w + 0.03, KIOSK.h + 0.03, KIOSK.round * 0.5), black);
  reveal.position.z = -0.002;
  mount.add(head, reveal);
  g.add(plate, column, mount);
  return { group: g, mount, hits: [plate, column, head, reveal], materials: [white, grey, black] };
}

/** A flat rectangle with rounded corners (radius r), centred, facing +z. */
function roundedRect(w, h, r) {
  const x = w / 2, y = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ShapeGeometry(shape, 6);
}

/**
 * A soft band of light along the cove on the ceiling, brightest on the cove and fading either side,
 * added on top (so it shows the cove's colour, and nothing when it's off). It follows `material`'s
 * colour, the strip light's (RoomDevices sets it).
 */
function coveGlow(material) {
  const { hx, hz, r, y } = COVE_LINE;
  const path = [];   // points along the centre line with their outward normal (x, z)
  const corners = [[hx - r, hz - r, 0], [-(hx - r), hz - r, Math.PI / 2], [-(hx - r), -(hz - r), Math.PI], [hx - r, -(hz - r), Math.PI * 1.5]];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      path.push([cx + r * Math.cos(a), cz + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
  }
  path.push(path[0]);
  const pos = [], fade = [], index = [];
  for (const [x, z, nx, nz] of path) {
    for (const [d, f] of [[-COVE_GLOW.inner, 0], [0, 1], [COVE_GLOW.outer, 0]]) { pos.push(x + nx * d, y, z + nz * d); fade.push(f); }
  }
  for (let i = 0; i < path.length - 1; i++) {
    const a = i * 3, b = a + 3;
    for (let k = 0; k < 2; k++) index.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
  geometry.setIndex(index);
  const uniforms = { color: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'attribute float fade; varying float vFade; void main(){ vFade = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; varying float vFade; void main(){ gl_FragColor = vec4(color * vFade * vFade, 1.0); }',
  }));
  mesh.onBeforeRender = () => uniforms.color.value.copy(material.color).multiplyScalar(COVE_GLOW.level);
  mesh.raycast = () => {};
  mesh.name = 'cove-glow';
  return mesh;
}
