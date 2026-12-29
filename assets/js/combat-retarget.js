// combat-retarget — world-space delta retarget of Mixamo combat clips
// onto the snake_case Unreal-style rig (Kyle_tux.glb: pelvis / spine_01 /
// hand_l / upperarm_r ...). The lobby preview already idles this rig via
// idle-retarget.js; this is the same math generalised for every combat
// state (walk/run/aim/fire/reload/melee/throw/hit/death/roll...) and
// made model-transform independent: rest pose is snapshotted relative
// to the model root, so the PI yaw / fit scale the DM pages apply to
// the model cannot twist the retargeted pose. Hips XZ stays pinned to
// the rest spot (game code moves the character); hips height bob/fall
// from the clip is kept, scaled to the target's proportions.
const SNAKE_TO_MIX = { pelvis:'mixamorig:Hips', spine_01:'mixamorig:Spine',
  spine_02:'mixamorig:Spine1', spine_03:'mixamorig:Spine2',
  neck_01:'mixamorig:Neck', head:'mixamorig:Head' };
for (const [side, pre] of [['l','Left'],['r','Right']]) {
  SNAKE_TO_MIX[`clavicle_${side}`]=`mixamorig:${pre}Shoulder`;
  SNAKE_TO_MIX[`upperarm_${side}`]=`mixamorig:${pre}Arm`;
  SNAKE_TO_MIX[`lowerarm_${side}`]=`mixamorig:${pre}ForeArm`;
  SNAKE_TO_MIX[`hand_${side}`]=`mixamorig:${pre}Hand`;
  SNAKE_TO_MIX[`thigh_${side}`]=`mixamorig:${pre}UpLeg`;
  SNAKE_TO_MIX[`calf_${side}`]=`mixamorig:${pre}Leg`;
  SNAKE_TO_MIX[`foot_${side}`]=`mixamorig:${pre}Foot`;
  SNAKE_TO_MIX[`ball_${side}`]=`mixamorig:${pre}ToeBase`;
}
const normName = n => (n || '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
const NORM_MAP = {};
for (const [snake, mix] of Object.entries(SNAKE_TO_MIX))
  NORM_MAP[normName(snake)] = normName(mix);
const isBoneLike = o => o.isBone || /^mixamorig/i.test(o.name || '');

// True for the snake_case rig (pelvis + hand_r, no mixamorig bones).
export function isSnakeRig(model) {
  if (!model) return false;
  let pelvis = false, handR = false, mixamo = false;
  model.traverse(o => {
    if (!o.isBone) return;
    const n = (o.name || '').toLowerCase();
    if (n === 'pelvis') pelvis = true;
    if (n === 'hand_r') handR = true;
    if (n.indexOf('mixamorig') >= 0) mixamo = true;
  });
  return pelvis && handR && !mixamo;
}

// Snapshot the bind/rest pose BEFORE any clip plays on the model.
// World transforms are stored relative to the model root (rotation and
// uniform scale divided out), so later group yaw/position changes do
// not affect the retarget.
export function snapshotRest(THREE, model) {
  model.updateMatrixWorld(true);
  const mq = new THREE.Quaternion(), mp = new THREE.Vector3(), ms = new THREE.Vector3();
  model.matrixWorld.decompose(mp, mq, ms);
  const mqInv = mq.clone().invert();
  const mScale = Math.abs(ms.x) > 1e-9 ? ms.x : 1;
  const rest = new Map();
  model.traverse(o => {
    if (!o.isBone) return;
    const wq = new THREE.Quaternion(), wp = new THREE.Vector3(), ws = new THREE.Vector3();
    o.matrixWorld.decompose(wp, wq, ws);
    const relQ = mqInv.clone().multiply(wq);
    const relP = wp.clone().sub(mp).applyQuaternion(mqInv).divideScalar(mScale);
    let parentRelQ = new THREE.Quaternion();
    let parentRelS = new THREE.Vector3(1, 1, 1);
    if (o.parent) {
      const pq = new THREE.Quaternion(), pp = new THREE.Vector3(), ps = new THREE.Vector3();
      o.parent.matrixWorld.decompose(pp, pq, ps);
      parentRelQ = mqInv.clone().multiply(pq);
      parentRelS = ps.clone().divideScalar(mScale);
    }
    rest.set(normName(o.name), {
      bone: o, worldQ: relQ, worldP: relP,
      parentWorldQ: parentRelQ, parentWorldS: parentRelS,
      localP: o.position.clone(),
      parent: o.parent && o.parent.isBone ? normName(o.parent.name) : null,
    });
  });
  return rest;
}

// Snake_case finger bones retarget splayed (jazz hands) — curl them
// once so hands read relaxed; the mixer never touches these bones.
export function curlSnakeFingers(THREE, model) {
  model.traverse(o => {
    if (!o.isBone) return;
    const m = /^(thumb|index|middle|ring|pinky)_0([123])_[lr]$/.exec(o.name);
    if (!m) return;
    const amt = m[1] === 'thumb' ? 0.35 : [0, 0.55, 0.75, 0.6][+m[2]];
    o.quaternion.multiply(new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(1, 0, 0), amt));
  });
}

// Centimetre-authored clips (Kyle's Dec 27 ambient set + Dec 28 hostage
// set) declare a different FBX unit scale, so the loader leaves Hips
// positions ~77x too big (standing Hips Y ~41.586 instead of the repo
// clips' 0.538) and any character playing one raw is flung tens of
// metres up (theater masquerade Offensive_Idle measured hips at 75 m,
// ballroom guest Talking_2 at 74 m). Convert with the FIXED unit factor
// 0.538/41.586 — not a per-clip yMax anchor, which would raise
// crouch/kneel-only clips (Ninja_Idle_2 yMax 31.9, Kneeling_Pointing
// yMax 16.6) to standing height and float them. Only the Hips position
// track carries the unit scale in these clips; rotations are unitless.
// Clips outside the cm band (metre clips yMax ~0.54, true-cm Drive
// clips like Melee_Hook yMax ~96, handled by their own loaders) pass
// through untouched. Returns the original clip when no conversion ran.
export const CM_CLIP_STAND_Y = 41.586;
export const REPO_STAND_HIPS_Y = 0.538;
export function normalizeCmClip(THREE, clip) {
  if (!clip || !clip.tracks) return clip;
  const track = clip.tracks.find(t =>
    /(^|:|mixamorig)hips\.position$/i.test(t.name) && t.values && t.values.length >= 3);
  if (!track) return clip;
  let yMax = -Infinity;
  for (let i = 1; i < track.values.length; i += 3)
    if (track.values[i] > yMax) yMax = track.values[i];
  if (!(yMax > 3 && yMax < 60)) return clip;
  const unit = REPO_STAND_HIPS_Y / CM_CLIP_STAND_Y;
  const tracks = clip.tracks.map(t => {
    const nt = t.clone();
    if (/(^|:|mixamorig)hips\.position$/i.test(t.name) && nt.values)
      for (let i = 0; i < nt.values.length; i++) nt.values[i] *= unit;
    return nt;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

// entry: { scene, clip } — a loaded Mixamo clip file (FBX object + its
// first animation). Returns a clip retargeted onto model, or null if
// no bones matched. The entry's source rest pose is cached on it, so
// one loaded clip file can retarget onto several characters.
export function retargetCombatClip(THREE, model, restPose, entry) {
  if (!entry || !entry.scene || !entry.clip || !restPose) return null;
  const src = entry.scene;
  if (!entry.srcRest) {
    entry.srcRest = [];
    src.traverse(o => { if (isBoneLike(o)) entry.srcRest.push(
      { bone: o, q: o.quaternion.clone(), p: o.position.clone() }); });
  } else {
    for (const r of entry.srcRest) { r.bone.quaternion.copy(r.q); r.bone.position.copy(r.p); }
  }
  src.updateMatrixWorld(true);
  const srcBones = new Map(), srcRest = new Map();
  src.traverse(o => {
    if (!isBoneLike(o)) return;
    srcBones.set(normName(o.name), o);
    const wq = new THREE.Quaternion(), wp = new THREE.Vector3();
    o.getWorldQuaternion(wq); o.getWorldPosition(wp);
    srcRest.set(normName(o.name), { worldQ: wq, worldP: wp });
  });
  const pairs = [], seen = new Set();
  const visit = (norm) => {
    if (seen.has(norm)) return; seen.add(norm);
    const rest = restPose.get(norm);
    if (!rest) return;
    if (rest.parent) visit(rest.parent);
    if (/(thumb|index|middle|ring|pinky)_0\d/.test(rest.bone.name)) return;
    const srcNorm = NORM_MAP[norm];
    if (srcNorm && srcBones.has(srcNorm)) pairs.push({ norm, srcNorm, rest });
  };
  for (const norm of restPose.keys()) visit(norm);
  if (!pairs.length) return null;
  const hipsPair = pairs.find(p => p.norm === 'pelvis');
  const srcMixer = new THREE.AnimationMixer(src);
  // NOTE: cm-authored source clips are safe here WITHOUT normalizeCmClip:
  // the clip scene's bind Hips is cm too (~42), so the dy scale below
  // (target rest / source rest) already converts the delta. Normalizing
  // the track first would double-shrink and collapse the hips.
  const srcAction = srcMixer.clipAction(entry.clip);
  srcAction.play();
  const dur = entry.clip.duration;
  const frames = Math.max(2, Math.min(1200, Math.round(dur * 30) + 1));
  const times = [], quatValues = new Map(pairs.map(p => [p.norm, []])), hipsPos = [];
  const scale = hipsPair && Math.abs(srcRest.get(hipsPair.srcNorm).worldP.y) > 1e-6
    ? Math.abs(hipsPair.rest.worldP.y / srcRest.get(hipsPair.srcNorm).worldP.y) : 1;
  for (let i = 0; i < frames; i++) {
    const t = dur * i / (frames - 1);
    times.push(t);
    srcAction.time = t; srcMixer.update(0);
    src.updateMatrixWorld(true);
    const tgtWorldQ = new Map();
    for (const p of pairs) {
      const srcBone = srcBones.get(p.srcNorm);
      const srcWQ = new THREE.Quaternion(); srcBone.getWorldQuaternion(srcWQ);
      const delta = srcWQ.multiply(srcRest.get(p.srcNorm).worldQ.clone().invert());
      const desiredWorldQ = delta.multiply(p.rest.worldQ.clone());
      tgtWorldQ.set(p.norm, desiredWorldQ);
      const parentQ = p.rest.parent && tgtWorldQ.has(p.rest.parent)
        ? tgtWorldQ.get(p.rest.parent) : p.rest.parentWorldQ;
      const localQ = parentQ.clone().invert().multiply(desiredWorldQ);
      quatValues.get(p.norm).push(localQ.x, localQ.y, localQ.z, localQ.w);
      if (p === hipsPair) {
        const srcWP = new THREE.Vector3(); srcBone.getWorldPosition(srcWP);
        const dy = (srcWP.y - srcRest.get(p.srcNorm).worldP.y) * scale;
        // Hips local position: rest local + the height delta expressed
        // in the parent bone's frame (XZ pinned to the rest spot).
        const deltaLocal = new THREE.Vector3(0, dy, 0)
          .applyQuaternion(p.rest.parentWorldQ.clone().invert());
        deltaLocal.x /= (p.rest.parentWorldS.x || 1);
        deltaLocal.y /= (p.rest.parentWorldS.y || 1);
        deltaLocal.z /= (p.rest.parentWorldS.z || 1);
        const localP = p.rest.localP.clone().add(deltaLocal);
        hipsPos.push(localP.x, localP.y, localP.z);
      }
    }
  }
  srcAction.stop();
  const tracks = pairs.map(p => new THREE.QuaternionKeyframeTrack(
    p.rest.bone.name + '.quaternion', times, quatValues.get(p.norm)));
  if (hipsPair) tracks.push(new THREE.VectorKeyframeTrack(
    hipsPair.rest.bone.name + '.position', times, hipsPos));
  const clip = new THREE.AnimationClip(entry.clip.name + '_snake', dur, tracks);
  clip.userData = { retargetedBones: pairs.length };
  return clip;
}

// Some roster models are centimetre-scale (trickortreater-witch.fbx is
// 100 units tall; the shared clips' Hips track is ~0.54 m). Played raw,
// the clip's Hips Y replaces the model's ~54-unit bind height and the
// character collapses to the floor. Scale the Hips position track to
// the model's bind height when the units clearly mismatch (either
// direction — a cm-authored clip on a metre model flies instead).
// Returns the original clip when units already agree.
export function scaleClipHipsForModel(THREE, clip, model) {
  if (!clip || !model) return clip;
  let hips = null;
  model.traverse(o => {
    if (!hips && o.isBone && /(^|:|mixamorig)hips$/i.test(o.name || '')) hips = o;
  });
  if (!hips) return clip;
  const bindY = Math.abs(hips.position.y);
  const track = clip.tracks.find(t =>
    /(^|:|mixamorig)hips\.position$/i.test(t.name) && t.values && t.values.length >= 3);
  if (!track || bindY < 1e-6) return clip;
  let yMax = -Infinity;
  for (let i = 1; i < track.values.length; i += 3)
    if (track.values[i] > yMax) yMax = track.values[i];
  // Fixed unit factors, never first-frame anchoring: a kneel/crouch-first
  // clip anchored on frame 1 floats when it stands. Cm clip (Dec 27/28
  // set, standing Hips ~41.586) onto any model: scale so standing lands
  // on the model's bind height. Metre clip onto a cm model: scale by
  // bind/0.538 (the repo standing height), same reasoning.
  let ratio;
  if (yMax > 3 && yMax < 60) ratio = bindY / CM_CLIP_STAND_Y;
  else if (bindY > 3 && yMax > 0 && yMax < 3) ratio = bindY / REPO_STAND_HIPS_Y;
  else return clip;
  const tracks = clip.tracks.map(t => {
    const nt = t.clone();
    if (/(^|:|mixamorig)hips\.position$/i.test(t.name) && nt.values)
      for (let i = 0; i < nt.values.length; i++) nt.values[i] *= ratio;
    return nt;
  });
  return new THREE.AnimationClip(clip.name + '_hipsScaled', clip.duration, tracks);
}
