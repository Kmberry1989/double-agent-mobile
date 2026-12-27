// idle-retarget — world-space delta retarget of a Mixamo clip onto any
// rig in the game (Mixamo FBX, plain-named, or the snake_case
// Unreal-style GLB rig: pelvis/spine_01/hand_l/upperarm_r...).
// Same math as ballroom-thriller.html's retargetClip (from index.html),
// plus the snake_case name map so Kyle tux / masquerade-style GLBs idle
// instead of standing in a T-pose. Kyle (Dec 26, 2026): no T-poses —
// previews stand in a real idle.
const PLAIN_TO_MIX = { hips:'mixamorig:Hips', spine:'mixamorig:Spine', spine1:'mixamorig:Spine1',
  spine2:'mixamorig:Spine2', neck:'mixamorig:Neck', head:'mixamorig:Head', headtop_end:'mixamorig:HeadTop_End' };
for (const [side, pre] of [['L','Left'],['R','Right']]) {
  PLAIN_TO_MIX[`shoulder.${side}`]=`mixamorig:${pre}Shoulder`;
  PLAIN_TO_MIX[`arm.${side}`]=`mixamorig:${pre}Arm`;
  PLAIN_TO_MIX[`forearm.${side}`]=`mixamorig:${pre}ForeArm`;
  PLAIN_TO_MIX[`hand.${side}`]=`mixamorig:${pre}Hand`;
  PLAIN_TO_MIX[`upleg.${side}`]=`mixamorig:${pre}UpLeg`;
  PLAIN_TO_MIX[`leg.${side}`]=`mixamorig:${pre}Leg`;
  PLAIN_TO_MIX[`foot.${side}`]=`mixamorig:${pre}Foot`;
  PLAIN_TO_MIX[`toebase.${side}`]=`mixamorig:${pre}ToeBase`;
  PLAIN_TO_MIX[`toe_end.${side}`]=`mixamorig:${pre}Toe_End`;
  for (const f of ['thumb','index','middle','ring','pinky'])
    for (let i=1;i<=4;i++) PLAIN_TO_MIX[`hand${f}${i}.${side}`]=`mixamorig:${pre}Hand${f[0].toUpperCase()+f.slice(1)}${i}`;
}
// Snake_case Unreal-style rig (Kyle_tux.glb and kin).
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
  for (const f of ['thumb','index','middle','ring','pinky'])
    for (let i=1;i<=3;i++) SNAKE_TO_MIX[`${f}_0${i}_${side}`]=
      `mixamorig:${pre}Hand${f[0].toUpperCase()+f.slice(1)}${i}`;
}
const normName = n => (n || '').replace(/[^a-zA-Z0-9_]/g, '');
const NORM_MAP = {};
for (const map of [PLAIN_TO_MIX, SNAKE_TO_MIX])
  for (const [plain, mix] of Object.entries(map)) {
    NORM_MAP[normName(plain)] = normName(mix);
    if (!NORM_MAP[normName(mix)]) NORM_MAP[normName(mix)] = normName(plain);
  }
const isBoneLike = o => o.isBone || /^mixamorig/i.test(o.name || '');

export function snapshotRest(THREE, model) {
  model.updateMatrixWorld(true);
  const rest = new Map();
  model.traverse(o => {
    if (!o.isBone) return;
    const wq = new THREE.Quaternion(), wp = new THREE.Vector3();
    o.getWorldQuaternion(wq); o.getWorldPosition(wp);
    const pq = new THREE.Quaternion();
    if (o.parent) o.parent.getWorldQuaternion(pq);
    rest.set(normName(o.name), { bone: o, worldQ: wq, worldP: wp, parentWorldQ: pq,
      parent: o.parent && o.parent.isBone ? normName(o.parent.name) : null });
  });
  return rest;
}

// entry: { scene, clip } — the loaded clip file (FBX object + its first
// animation). Returns a clip retargeted onto model, or null if no bones
// matched. Hips travel is pinned to the rest spot (idle in place) —
// only the hips height bob from the clip is kept.
export function retargetClip(THREE, model, restPose, entry) {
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
    const srcNorm = srcBones.has(norm) ? norm : NORM_MAP[norm];
    // Snake_case finger bones retarget splayed (jazz hands) — their
    // bind curl reads more natural, so leave fingers at rest there.
    if (/(thumb|index|middle|ring|pinky)_0\d/.test(rest.bone.name)) return;
    if (srcNorm && srcBones.has(srcNorm)) pairs.push({ norm, srcNorm, rest });
  };
  for (const norm of restPose.keys()) visit(norm);
  if (!pairs.length) return null;
  const hipsPair = pairs.find(p => /(hips|pelvis)$/i.test(p.rest.bone.name));
  const srcMixer = new THREE.AnimationMixer(src);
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
        const worldP = p.rest.worldP.clone(); worldP.y += dy;
        const parent = p.rest.bone.parent;
        if (parent) parent.updateMatrixWorld(true);
        const localP = parent ? parent.worldToLocal(worldP.clone()) : worldP;
        hipsPos.push(localP.x, localP.y, localP.z);
      }
    }
  }
  srcAction.stop();
  const tracks = pairs.map(p => new THREE.QuaternionKeyframeTrack(
    p.rest.bone.name + '.quaternion', times, quatValues.get(p.norm)));
  if (hipsPair) tracks.push(new THREE.VectorKeyframeTrack(
    hipsPair.rest.bone.name + '.position', times, hipsPos));
  const clip = new THREE.AnimationClip(entry.clip.name, dur, tracks);
  clip.userData = { retargetedBones: pairs.length };
  return clip;
}

// Convenience: snapshot + retarget + playing mixer for a model that is
// already fitted/positioned in its scene. Returns { mixer, action,
// clip } or null when nothing matched (caller decides the fallback —
// never leave a silent T-pose).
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
export function startIdle(THREE, model, entry, restPose) {
  const rest = restPose || snapshotRest(THREE, model);
  // Snake_case rigs keep bind-pose fingers (untracked above); curl them
  // once so hands read relaxed instead of splayed. Mixer never touches
  // these bones, so the curl holds through the idle.
  curlSnakeFingers(THREE, model);
  const clip = retargetClip(THREE, model, rest, entry);
  if (!clip) return null;
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.play();
  mixer.update(0.001); // pose applied before first render — no T-pose flash
  return { mixer, action, clip, rest };
}

// Mixamo-named GLBs (masquerade kin) are Tripo models whose Armature is
// rotated +90° about X; world-delta retarget twists an arm forward on
// them. They take the clip directly (bone names match) with the
// viewer's stripRootTravel + convertClipForTripo treatment instead.
export function isMixamoRig(model) {
  let found = false;
  model.traverse(o => { if (!found && o.isBone && (o.name || '').toLowerCase().indexOf('mixamorig') >= 0) found = true; });
  return found;
}
function directIdleClip(THREE, model, entry) {
  let hips = null;
  model.traverse(o => { if (!hips && o.isBone && o.name.toLowerCase().indexOf('hips') >= 0) hips = o; });
  if (!hips) return null;
  model.updateMatrixWorld(true);
  const wp = new THREE.Vector3(); hips.getWorldPosition(wp);
  const bindHipsY = (wp.y - model.position.y) / (model.scale.x || 1);
  const boneNames = new Set();
  model.traverse(o => { if (o.isBone) boneNames.add(o.name); });
  let clip = new THREE.AnimationClip(entry.clip.name, entry.clip.duration,
    entry.clip.tracks.filter(t => boneNames.has(t.name.split('.')[0])).map(t => {
      const nt = t.clone();
      const bone = t.name.split('.')[0].toLowerCase();
      if (bone.indexOf('hips') >= 0 && t.name.endsWith('.position')) {
        const x0 = nt.values[0], z0 = nt.values[2];
        for (let i = 0; i + 2 < nt.values.length; i += 3) {
          nt.values[i] = x0; nt.values[i + 2] = z0;
          nt.values[i + 1] = nt.values[i + 1] - 0.538 + bindHipsY;
        }
      }
      return nt;
    }));
  // convertClipForTripo (viewer.html / theater.html)
  if (hips.parent) {
    const q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    let node = hips.parent; const chain = [];
    while (node && node !== model) { chain.unshift(node); node = node.parent; }
    for (const n of chain) { q.multiply(n.quaternion); s.multiply(n.scale); }
    const qInv = q.clone().invert();
    clip = new THREE.AnimationClip(clip.name + '_tripo', clip.duration,
      clip.tracks.map(t => {
        const nt = t.clone();
        if (t.name.split('.')[0].toLowerCase().indexOf('hips') < 0) return nt;
        if (t.name.endsWith('.position')) {
          const v = new THREE.Vector3();
          for (let i = 0; i + 2 < nt.values.length; i += 3) {
            v.set(nt.values[i], nt.values[i + 1], nt.values[i + 2]).applyQuaternion(qInv);
            nt.values[i] = v.x / s.x; nt.values[i + 1] = v.y / s.y; nt.values[i + 2] = v.z / s.z;
          }
        } else if (t.name.endsWith('.quaternion')) {
          const qq = new THREE.Quaternion();
          for (let i = 0; i + 3 < nt.values.length; i += 4) {
            qq.set(nt.values[i], nt.values[i + 1], nt.values[i + 2], nt.values[i + 3]);
            qq.premultiply(qInv);
            nt.values[i] = qq.x; nt.values[i + 1] = qq.y; nt.values[i + 2] = qq.z; nt.values[i + 3] = qq.w;
          }
        }
        return nt;
      }));
  }
  return clip;
}
// isGLB: file extension of the model. Mixamo GLB -> direct+Tripo;
// everything else -> world-delta retarget.
export function startIdleSmart(THREE, model, entry, restPose, isGLB) {
  if (isGLB && isMixamoRig(model)) {
    const clip = directIdleClip(THREE, model, entry);
    if (!clip) return null;
    const mixer = new THREE.AnimationMixer(model);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixer.update(0.001);
    return { mixer, action, clip, rest: restPose };
  }
  return startIdle(THREE, model, entry, restPose);
}
