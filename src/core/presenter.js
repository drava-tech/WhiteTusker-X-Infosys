import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { url } from '../util/base.js';

/**
 * A man in a three-piece suit, 6 ft (1.83 m) tall, holding a tablet in both hands at chest height: a
 * scale figure (and the room's touch point in place of a kiosk). The man is a rigged, textured model
 * (public/people/businessman.glb: Grab3D's "Businessman", CC0, simplified to 50k triangles; see
 * public/people/CREDITS.txt). His arms are posed onto the tablet once, as it loads; his walk is the
 * model's own walk clip, legs and hips only, so the arms keep holding the tablet.
 *
 * Built at the origin, feet on the floor, facing -z (the person looks along -z; the tablet's screen
 * faces back up at them). The tablet is there at once; the man comes in when `ready` resolves.
 * Returns { group, tablet, screen, legs, head, materials, walk(phase, amount), ready }:
 *   head     things to hide for a first-person view (set .visible): here one stand-in that folds
 *            the head away (hair, face and beard are one skinned mesh with the body)
 *   walk     pose for a walk: phase in radians (advance it with distance; 2π a stride), amount
 *            0 (standing) to 1
 *   tablet   the tablet (move or re-parent it to hand it over; once the man is in, it's carried
 *            on his chest, so it moves as he walks)
 *   screen   the tablet's screen face (a mesh: give it a material to show something on it; the
 *            Grid room viewer makes it a hole the live Grid page shows through)
 *   materials  MeshStandardMaterials lit mostly by their emissive colour, as the baked rooms' own
 *            pieces are; give them the room's envMap for shape. The man's joins the list as he loads.
 *   ready    a promise: the man is in (and `materials` complete)
 */
export const PERSON_HEIGHT = 6 * 0.3048;   // 6 ft, floor to the top of the head
export const TABLET = { w: 0.32, h: 0.215, depth: 0.012, screenW: 0.3, screenH: 0.1875 };

const MODEL = url('people/businessman.glb');
// Where the tablet is held (its middle), and how far it leans back toward the face.
const HOLD = { y: 1.18, z: -0.345, lean: 50 };
// Each hand holds the tablet by its side edge, low down, palm against the edge and fingers reaching
// up it and round behind: the wrist, and the way the fingers point, in the tablet's own coordinates
// (x across, toward that hand's side; y up the screen; z out of it).
const GRIP = { x: 0.19, y: -0.07, z: -0.006, fingers: [-0.3, 1, -0.45] };
// Which way each palm faces, in its hand bone's own coordinates (the bone runs along y, toward the
// fingers): measured off the model, the flattest way through each hand's vertices, on the side the
// fingers curl to. (At rest the palms face back.)
const PALM = { Left: [0.72, -0.08, 0.69], Right: [-0.727, -0.024, 0.686] };
// How much of the hand's twist the forearm takes (the rest stays at the wrist).
const FOREARM_TWIST = 0.8;
// Which way each elbow points (before the arm's own side is applied): down, out and back.
const ELBOW = new THREE.Vector3(0.55, -1, 0.45);
// The bones the walk moves; the rest (spine above the waist, arms, head) keep their pose.
const WALKS = new Set(['Hips', 'Spine02', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']);
// The man's texture as light he gives off (the baked rooms' way of lighting things), on top of what
// the room's reflections give him.
const SELF_LIGHT = 0.16;

export function buildPresenter() {
  const group = new THREE.Group();
  group.name = 'presenter';

  const body = new THREE.MeshStandardMaterial({ color: 0x1d1f22, emissive: 0x0a0b0c, roughness: 0.35, metalness: 0.6 });
  const materials = [body];

  // The tablet, its screen leaning back toward the face.
  const tablet = new THREE.Group();
  tablet.name = 'tablet';
  tablet.position.set(0, HOLD.y, HOLD.z);
  tablet.rotation.x = -THREE.MathUtils.degToRad(HOLD.lean);
  group.add(tablet);
  tablet.add(new THREE.Mesh(new RoundedBoxGeometry(TABLET.w, TABLET.h, TABLET.depth, 3, 0.006), body));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(TABLET.screenW, TABLET.screenH), new THREE.MeshBasicMaterial({ color: 0x0a0c0f, toneMapped: false }));
  screen.position.z = TABLET.depth / 2 + 0.0008;
  tablet.add(screen);

  // First person: the head folds into the neck (scaled to nothing at its bone), since it can't be
  // hidden apart from the body it's one mesh with.
  let headBone = null, headShown = true;
  const head = {
    get visible() { return headShown; },
    set visible(v) { headShown = v; headBone?.scale.setScalar(v ? 1 : 1e-4); },
  };

  let mixer = null, action = null, walking = -1;
  const walk = (phase, amount) => {
    if (!action || (amount === 0 && walking === 0)) return;
    walking = amount;
    const turn = phase / (Math.PI * 2);
    action.time = (turn - Math.floor(turn)) * action.getClip().duration;
    action.setEffectiveWeight(amount);
    mixer.update(0);
  };

  const ready = new GLTFLoader().loadAsync(MODEL).then((gltf) => {
    const man = gltf.scene;
    man.rotation.y = Math.PI;                        // the model faces +z
    let skinned = null;
    man.traverse((o) => { if (o.isSkinnedMesh) skinned = o; });
    const size = new THREE.Box3().setFromObject(man).getSize(new THREE.Vector3());
    man.scale.setScalar(PERSON_HEIGHT / size.y);
    skinned.frustumCulled = false;                   // posed and walking, it outgrows its bind-pose bounds
    const m = skinned.material;
    m.emissiveMap = m.map;
    m.emissive = new THREE.Color(SELF_LIGHT, SELF_LIGHT, SELF_LIGHT);
    materials.push(m);

    // Pose and attach in the group's own space: as if it stood at the origin.
    const saved = [group.position.clone(), group.quaternion.clone()];
    group.position.set(0, 0, 0);
    group.quaternion.identity();
    group.add(man);
    group.updateMatrixWorld(true);
    const bone = (name) => man.getObjectByName(name);
    for (const side of ['Left', 'Right']) holdTablet(bone(`${side}Arm`), bone(`${side}ForeArm`), bone(`${side}Hand`), PALM[side], tablet);
    bone('Spine').attach(tablet);                   // carried on the chest
    headBone = bone('Head');
    head.visible = headShown;
    group.position.copy(saved[0]);
    group.quaternion.copy(saved[1]);

    // The walk: hips and legs (and the swing of the waist), nothing above.
    const clip = gltf.animations.find((a) => a.name === 'walk');
    clip.tracks = clip.tracks.filter((t) => {
      const [name, prop] = t.name.split('.');
      return WALKS.has(name) && (prop === 'quaternion' || (name === 'Hips' && prop === 'position'));
    });
    mixer = new THREE.AnimationMixer(man);
    action = mixer.clipAction(clip);
    action.setEffectiveWeight(0);
    action.play();
    action.paused = true;                           // walk() sets its time; it doesn't run on its own
    walking = -1;
  }).catch((err) => console.error('The person could not load.', err));

  return { group, tablet, screen, legs: [], head: [head], walk, materials, ready };
}

const v = () => new THREE.Vector3();
const q = () => new THREE.Quaternion();
const at = (o) => o.getWorldPosition(v());

/**
 * An arm onto the tablet: shoulder, elbow and wrist solved for the wrist to sit at GRIP (two-bone IK,
 * the elbow bent down and back), then the hand laid flat under the tablet, fingers along it.
 */
function holdTablet(arm, fore, hand, palmWay, tablet) {
  const shoulder = at(arm);
  const along = v().set(0, 1, 0);                                     // a bone runs along its own y
  const palm = v().fromArray(palmWay);
  palm.addScaledVector(along, -palm.dot(along)).normalize();

  const l1 = shoulder.distanceTo(at(fore)), l2 = at(fore).distanceTo(at(hand));
  const s = Math.sign(shoulder.x);
  const wrist = tablet.localToWorld(v().set(s * GRIP.x, GRIP.y, GRIP.z));
  const toWrist = wrist.clone().sub(shoulder);
  const d = Math.min(toWrist.length(), (l1 + l2) * 0.999);
  const dir = toWrist.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const pole = ELBOW.clone().setX(ELBOW.x * s);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = shoulder.clone().addScaledVector(dir, a).addScaledVector(pole, h);
  wrist.copy(shoulder).addScaledVector(dir, d);

  aim(arm, at(fore), elbow);
  aim(fore, at(hand), wrist);

  // The hand: fingers up the edge and round behind, palm in against the edge.
  const tq = tablet.getWorldQuaternion(q());
  const fingers = v().set(GRIP.fingers[0] * s, GRIP.fingers[1], GRIP.fingers[2]).normalize().applyQuaternion(tq);
  const inward = v().set(-s, 0, 0).applyQuaternion(tq);
  inward.addScaledVector(fingers, -inward.dot(fingers)).normalize();
  const want = q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fingers, inward, v().crossVectors(fingers, inward)));
  const have = q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, palm, v().crossVectors(along, palm)));
  want.multiply(have.invert());

  // Turn the forearm with the hand, as a real one turns (the two bones of the forearm roll over each
  // other), so the wrist isn't wrung: most of the hand's twist about the forearm goes to the forearm.
  const turn = fore.getWorldQuaternion(q()).invert().multiply(want).multiply(hand.quaternion.clone().invert());
  const axis = hand.position.clone().normalize();                     // the forearm, in its own frame
  const twist = q().set(...axis.clone().multiplyScalar(axis.dot(v().set(turn.x, turn.y, turn.z))).toArray(), turn.w).normalize();
  fore.quaternion.multiply(q().slerp(twist, FOREARM_TWIST));
  fore.updateMatrixWorld(true);
  setWorldQuaternion(hand, want);
}

/** Turn a bone (the least way) so the point `from` (now: its child's) goes to `to`. */
function aim(bone, from, to) {
  const origin = at(bone);
  const turn = q().setFromUnitVectors(from.sub(origin).normalize(), to.clone().sub(origin).normalize());
  setWorldQuaternion(bone, turn.multiply(bone.getWorldQuaternion(q())));
}

function setWorldQuaternion(bone, world) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(q()).invert().multiply(world));
  bone.updateMatrixWorld(true);
}
