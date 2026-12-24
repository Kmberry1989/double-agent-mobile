// Undercover: Double Agent — Ballroom Thriller show engine.
// Duplicate of the S.S. Wildberry Skeleton Thriller concept (Kyle,
// Dec 24) with the ballroom cast: Kyle in the tux, Rochelle in the
// dress, and all four ballroom guests (Vickie, Eric, Kristen, Donald)
// perform Thriller Idle + Parts 1-4 (same Mixamo clips, copied into
// assets/animations/thriller/) in the ballroom. The cast has no
// skeleton versions, so nobody swaps models: the mist curtain +
// flash + lighting shift (page side) marks entering and leaving the
// groove, and the formal cast stays itself throughout. Structure is
// Wildberry's: arguing alive intro, get-along casual, groove
// transform, Parts 1-4 on the music clock with full original hips
// travel carried part to part (no snap home), uncertain/lost then
// everyone-celebrates-differently ending while the cast glides home,
// seamless loop.
const PARTS = [
  ['thriller_idle', 'Thriller Idle'],
  ['thriller_part_1', 'Thriller Part 1'],
  ['thriller_part_2', 'Thriller Part 2'],
  ['thriller_part_3', 'Thriller Part 3'],
  ['thriller_part_4', 'Thriller Part 4'],
];

export function createBallroomThriller({ THREE, scene, cast, loadModel, loadClip, retargetClip }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  let actors = null, building = null, active = false, waiting = false, token = 0, resolveDone = null;
  const bursts = [];

  async function build() {
    if (actors) return actors;
    if (building) return building;
    building = (async () => {
      const list = [];
      for (const entry of cast) {
        const form = await loadModel(entry);
        group.add(form.wrap);
        list.push({
          ...entry, ...form,
          form: 'alive', part: null, partDur: 0, carryEnds: {},
          active: null, casualActive: null,
          argueYaw: 0, yawTarget: 0,
          resetFrom: null, resetStart: 0, resetDelay: 0, resetDur: 0,
          pulseT: 1,
        });
      }
      // Arguing pairs: the leads face the guest behind them, the two
      // outer guests face each other across the back row. Yaw clamped
      // so nobody turns their back fully to the camera.
      if (list.length >= 6) {
        for (const [a, b] of [[0, 3], [1, 4], [2, 5]]) {
          for (const [me, other] of [[a, b], [b, a]]) {
            const dx = list[other].home.x - list[me].home.x;
            const dz = list[other].home.z - list[me].home.z;
            list[me].argueYaw = Math.max(-1.15, Math.min(1.15, Math.atan2(dx, dz)));
          }
        }
      }
      // Preload + retarget every Thriller part for every dancer
      // (no T-pose, no hitch mid-dance).
      for (const actor of list) {
        actor.actions = {};
        for (const [name] of PARTS) {
          const entry = await loadClip('assets/animations/thriller/' + name + '.glb');
          const clip = entry && retargetClip(actor.model, actor.rest, entry);
          if (clip) actor.actions[name] = actor.mixer.clipAction(clip);
        }
      }
      // Casual / argue / ending / celebrate clips: real Double Agent
      // library clips, retargeted the same way, hips X/Z pinned so
      // they stay in place on the dance floor.
      for (const actor of list) {
        actor.casualActions = {};
        for (const key of ['casual', 'argue', 'ending', 'laugh']) {
          const path = actor.clips && actor.clips[key];
          if (!path) continue;
          const entry = await loadClip(path);
          const clip = entry && retargetClip(actor.model, actor.rest, entry);
          if (!clip) continue;
          const track = clip.tracks.find(t => /hips\.position$/i.test(t.name));
          if (track) for (let k = 0; k < track.values.length; k += 3) {
            track.values[k] = track.values[0]; track.values[k + 2] = track.values[2];
          }
          actor.casualActions[key] = actor.mixer.clipAction(clip);
        }
      }
      // Carry offsets: bake accumulated travel into each part's hips
      // track so Part 2 starts exactly where Part 1 ended (full
      // original travel, Kyle Dec 24 — no snap home between parts).
      for (const actor of list) {
        const carry = [0, 0, 0];
        for (const [name] of PARTS) {
          const action = actor.actions[name];
          const track = action && action.getClip().tracks.find(t => /hips\.position$/i.test(t.name));
          if (track && track.values.length >= 6) {
            const v = track.values, n = v.length;
            const endD = [v[n - 3] - v[0], v[n - 2] - v[1], v[n - 1] - v[2]];
            for (let i = 0; i < n; i += 3) { v[i] += carry[0]; v[i + 1] += carry[1]; v[i + 2] += carry[2]; }
            carry[0] += endD[0]; carry[1] += endD[1]; carry[2] += endD[2];
          }
          actor.carryEnds[name] = { x: carry[0], y: carry[1], z: carry[2] };
        }
      }
      actors = list;
      return list;
    })();
    return building;
  }

  function fadeTo(actor, action, fade) {
    if (!action) return;
    if (!actor.active || actor.active === action) { action.setEffectiveWeight(1); action.play(); }
    else action.fadeIn(fade).play();
    if (actor.active && actor.active !== action) actor.active.fadeOut(fade);
    actor.active = action;
  }

  function playPart(actor, name, speed = 1, { loop = false, fade = 0.35 } = {}) {
    actor.part = name;
    actor.form = 'groove';
    actor.yawTarget = 0;
    const action = actor.actions[name];
    if (!action) return 0;
    action.reset();
    action.paused = false;
    action.timeScale = speed;
    if (loop) {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    } else {
      // Parts play once and clamp on the end pose; the back row's
      // tiny phase offset must not wrap them back to the start.
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    if (actor.offset) action.time = actor.offset % action.getClip().duration;
    fadeTo(actor, action, fade);
    actor.partDur = action.getClip().duration / speed;
    return actor.partDur;
  }

  function playCasual(actor, index = 0, mode = 'casual') {
    actor.part = mode === 'casual' || mode === 'argue' ? 'alive_intro' : 'alive_ending';
    actor.form = 'alive';
    actor.yawTarget = mode === 'argue' ? actor.argueYaw : 0;
    const action = actor.casualActions[mode] || actor.casualActions.casual;
    if (!action) return 0;
    action.reset(); action.paused = false; action.timeScale = 1;
    action.setLoop(THREE.LoopRepeat, Infinity); action.clampWhenFinished = false;
    const dur = action.getClip().duration;
    action.time = (index * 0.83 + (actor.offset || 0)) % dur; // desync the cast
    fadeTo(actor, action, 0.3);
    return dur;
  }

  function burstAt(pos, color = 0xffe2a8) {
    if (!burstAt.tex) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      const rg = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      rg.addColorStop(0, 'rgba(255,244,214,1)'); rg.addColorStop(.4, 'rgba(230,235,255,.55)'); rg.addColorStop(1, 'rgba(230,235,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
      burstAt.tex = new THREE.CanvasTexture(c);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: burstAt.tex, color, transparent: true, opacity: .72, depthWrite: false }));
    sp.position.copy(pos); sp.position.y = Math.max(.8, pos.y);
    sp.scale.set(.6, .6, 1); group.add(sp);
    bursts.push({ sp, t: 0 });
  }

  // The groove transform: no model swap (formal cast throughout) —
  // a mist burst + scale pulse at each dancer while the page runs
  // the curtain, flash and lighting shift over it.
  function transformMoment(form) {
    for (const actor of actors || []) {
      actor.form = form;
      actor.pulseT = 0;
      burstAt(hipsWorld(actor), form === 'alive' ? 0xffd98a : 0xbdd2f2);
    }
  }

  function finish() {
    if (!active) return;
    active = false;
    token++;
    group.visible = false;
    waiting = false;
    for (const a of actors || []) {
      a.resetFrom = null; a.mixer.stopAllAction(); a.active = null;
      a.wrap.position.copy(a.home); a.wrap.rotation.y = 0; a.wrap.scale.setScalar(1);
      a.yawTarget = 0; a.form = 'alive';
    }
    if (resolveDone) { const r = resolveDone; resolveDone = null; r(); }
  }
  function skip() { finish(); }

  async function play({ idleSeconds = 0, idleLoops = 4, bpm = 0, beatCounts = null, onPart = null, syncNow = null, endingSeconds = 14, onTransform = null, onEnding = null } = {}) {
    const list = await build();
    if (!list.length || !list[0].actions.thriller_part_1) return;
    active = true; waiting = false;
    const my = ++token;
    group.visible = true;
    const done = new Promise(r => { resolveDone = r; });
    const syncStart = syncNow ? syncNow() : 0;
    const perfStart = performance.now();
    let elapsedTarget = 0;
    const waitUntil = async target => {
      let lastSync = -Infinity, lastSyncPerf = 0;
      while (active && token === my) {
        const perfElapsed = (performance.now() - perfStart) / 1000;
        const syncElapsed = syncNow ? syncNow() - syncStart : 0;
        if (syncElapsed > lastSync + 0.001) { lastSync = syncElapsed; lastSyncPerf = perfElapsed; }
        // Follow the music clock while it advances; fall back to
        // real time only if the music clock stalls or wraps.
        let elapsed = syncElapsed;
        if (!syncNow || syncElapsed < 0) elapsed = perfElapsed;
        else if (perfElapsed - lastSyncPerf > 1.5) elapsed = syncElapsed + (perfElapsed - lastSyncPerf);
        const remaining = target - elapsed;
        if (remaining <= 0) return;
        await new Promise(r => setTimeout(r, Math.min(50, Math.max(5, remaining * 1000))));
      }
    };
    (async () => {
      // Alive intro: the ballroom cast argues in facing pairs, then
      // gets along (casual clips, facing front) for the last seconds
      // of the music intro. On the groove, curtain + flash + lights
      // mark the transform and Part 1 lands on the beat.
      for (const actor of list) { actor.wrap.position.copy(actor.home); actor.wrap.rotation.y = actor.argueYaw; actor.resetFrom = null; }
      list.forEach((actor, i) => playCasual(actor, i, 'argue'));
      const introDur = idleSeconds > 0 ? idleSeconds : 8;
      if (onPart) onPart({ name: 'alive_intro', label: 'Alive Intro', dur: introDur, index: 0, total: 6, last: false });
      const getAlong = Math.min(3.4, introDur * 0.32);
      elapsedTarget += introDur;
      if (syncNow) await waitUntil(elapsedTarget - getAlong);
      else await new Promise(r => setTimeout(r, Math.max(0, (introDur - getAlong) * 1000)));
      if (!active || token !== my) return;
      list.forEach((actor, i) => playCasual(actor, i, 'casual'));
      if (syncNow) await waitUntil(elapsedTarget);
      else await new Promise(r => setTimeout(r, getAlong * 1000));
      if (!active || token !== my) return;
      transformMoment('groove');
      if (onTransform) onTransform('groove');
      const sequence = PARTS.map((p, i) => [...p, i]).filter(p => p[2] > 0);
      for (let pi = 0; pi < sequence.length; pi++) {
        const [name, label, index] = sequence[pi];
        if (!active || token !== my) return;
        const clipDur = list[0].actions[name] ? list[0].actions[name].getClip().duration : 0;
        let dur = 0, partSpeed = 1;
        const synced = bpm > 0 && beatCounts;
        if (synced && beatCounts[index] && clipDur > 0) {
          dur = beatCounts[index] * 60 / bpm;
          partSpeed = clipDur / dur;
        }
        for (const actor of list) {
          const played = playPart(actor, name, partSpeed, { fade: synced ? 0.18 : 0.35 });
          if (!dur) dur = Math.max(dur, played);
        }
        if (onPart) onPart({ name, label, dur, index: pi + 1, total: 6, last: pi === sequence.length - 1 });
        elapsedTarget += dur;
        if (synced && syncNow) await waitUntil(elapsedTarget);
        else await new Promise(r => setTimeout(r, Math.max(0, dur * 1000 - (synced ? 0 : 300))));
      }
      if (active && token === my) {
        // Ending: transform back where the dance ended (wrap carries
        // the travel so nobody snaps home), song stops page-side,
        // uncertain/lost first, then everyone celebrates differently
        // while the cast glides home for the next cycle.
        for (const actor of list) {
          const h = hipsWorld(actor);
          actor.wrap.position.set(
            actor.home.x + (h.x - actor.homeHips.x),
            actor.home.y,
            actor.home.z + (h.z - actor.homeHips.z));
          actor.resetFrom = actor.wrap.position.clone();
          actor.resetStart = performance.now() / 1000;
          actor.resetDelay = 1;
          actor.resetDur = Math.max(3, endingSeconds - 2.5);
        }
        transformMoment('alive');
        if (onTransform) onTransform('alive');
        if (onEnding) onEnding();
        list.forEach((actor, i) => playCasual(actor, i, 'ending'));
        setTimeout(() => {
          if (active && token === my) list.forEach((actor, i) => playCasual(actor, i, 'laugh'));
        }, 4200);
        if (onPart) onPart({ name: 'alive_ending', label: 'Alive Ending', dur: endingSeconds, index: 5, total: 6, last: false });
        const endAt = performance.now() + endingSeconds * 1000;
        while (active && token === my && performance.now() < endAt)
          await new Promise(r => setTimeout(r, Math.min(100, Math.max(5, endAt - performance.now()))));
      }
      if (active && token === my) {
        // Stay visible: next play() starts the alive intro at home.
        if (resolveDone) { const r = resolveDone; resolveDone = null; r(); }
      }
    })();
    return done;
  }

  function update(dt) {
    if ((!active && !waiting) || !actors) return;
    for (const a of actors) {
      a.mixer.update(dt);
      const dy = a.yawTarget - a.wrap.rotation.y;
      if (Math.abs(dy) > 0.001) a.wrap.rotation.y += dy * Math.min(1, dt * 3.4);
      if (a.resetFrom) {
        const elapsed = performance.now() / 1000 - a.resetStart;
        const u = Math.max(0, Math.min(1, (elapsed - a.resetDelay) / Math.max(0.001, a.resetDur)));
        const k = u * u * (3 - 2 * u);
        a.wrap.position.lerpVectors(a.resetFrom, a.home, k);
        if (u >= 1) { a.wrap.position.copy(a.home); a.resetFrom = null; }
      }
      if (a.pulseT < 1) {
        a.pulseT = Math.min(1, a.pulseT + dt / .55);
        a.wrap.scale.setScalar(1 + .16 * Math.sin(Math.PI * a.pulseT));
        if (a.pulseT >= 1) a.wrap.scale.setScalar(1);
      }
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.t += dt / .9;
      const k = Math.min(1, b.t);
      const sc = .6 + 2.1 * k;
      b.sp.scale.set(sc, sc * 1.25, 1);
      b.sp.material.opacity = .72 * (1 - k);
      if (b.t >= 1) { group.remove(b.sp); b.sp.material.dispose(); bursts.splice(i, 1); }
    }
  }

  // Waiting to start (no T-pose): cast casual behind the play button.
  async function pose() {
    const list = await build();
    if (!list.length) return;
    group.visible = true;
    waiting = true;
    for (const actor of list) { actor.wrap.position.copy(actor.home); actor.wrap.rotation.y = 0; }
    list.forEach((actor, i) => playCasual(actor, i, 'casual'));
  }

  function hipsWorld(actor) {
    group.updateMatrixWorld(true);
    return actor.hips ? actor.hips.getWorldPosition(new THREE.Vector3()) : actor.wrap.position.clone();
  }
  function travelOffset() {
    if (!actors || !actors.length) return { x: 0, z: 0 };
    let x = 0, z = 0;
    for (const a of actors) { const h = hipsWorld(a); x += h.x - a.homeHips.x; z += h.z - a.homeHips.z; }
    return { x: x / actors.length, z: z / actors.length };
  }

  // Deterministic pose for screenshot verification: play one part
  // (or casual mode) and freeze every mixer at an exact clip time.
  async function debugPose(name, clipTime = 0) {
    const list = await build();
    group.visible = true; waiting = true; active = false; token++;
    for (const actor of list) {
      actor.wrap.position.copy(actor.home); actor.wrap.rotation.y = 0; actor.resetFrom = null;
      actor.mixer.stopAllAction(); actor.active = null;
      if (actor.actions[name]) {
        playPart(actor, name, 1, { fade: 0 });
        const a = actor.actions[name];
        a.time = Math.min(clipTime + (actor.offset || 0), a.getClip().duration - 0.01);
        a.paused = true;
      } else {
        playCasual(actor, list.indexOf(actor), name);
        if (actor.active) { actor.active.time = clipTime % actor.active.getClip().duration; actor.active.paused = true; }
      }
      actor.mixer.update(0);
    }
  }

  return {
    play, skip, update, pose, travelOffset, transformMoment, debugPose,
    preload: build,
    get active() { return active; },
    positions() {
      return (actors || []).map(a => {
        const h = hipsWorld(a);
        return {
          name: a.name, part: a.part, form: a.form, offset: a.offset || 0,
          yaw: +a.wrap.rotation.y.toFixed(3),
          x: +a.wrap.position.x.toFixed(3), z: +a.wrap.position.z.toFixed(3),
          homeX: +a.home.x.toFixed(3), homeZ: +a.home.z.toFixed(3),
          hipsX: +h.x.toFixed(3), hipsY: +h.y.toFixed(3), hipsZ: +h.z.toFixed(3),
          travelX: +(h.x - a.homeHips.x).toFixed(3), travelZ: +(h.z - a.homeHips.z).toFixed(3),
          resetting: !!a.resetFrom,
          clips: Object.keys(a.casualActions || {}),
          parts: Object.keys(a.actions || {}),
        };
      });
    },
    parts: PARTS.map(p => p[1]),
  };
}
