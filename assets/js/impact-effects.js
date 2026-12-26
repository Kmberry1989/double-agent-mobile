// Small reusable hit effects for mission NPCs. The mist is a soft sprite
// cloud rather than a pile of sharp particles; character decals are
// parented to the hit mesh/bone so they move with the victim.
export function createImpactEffects(THREE, scene, holeTextures = [], options = {}) {
  const maxMist = options.maxMist || 96;
  const maxHolesPerOwner = options.maxHolesPerOwner || 8;
  const mist = [];
  const holes = new Map();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  glow.addColorStop(0, 'rgba(255,255,255,0.56)');
  glow.addColorStop(0.32, 'rgba(255,255,255,0.34)');
  glow.addColorStop(0.72, 'rgba(255,255,255,0.10)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const mistTexture = new THREE.CanvasTexture(canvas);

  function spawnMist(point, direction = null, strength = 1) {
    if (!point) return;
    const forward = direction && direction.lengthSq() > 1e-5
      ? direction.clone().normalize()
      : new THREE.Vector3(0, 0.25, 1);
    const side = new THREE.Vector3(-forward.z, 0, forward.x).normalize();
    const count = Math.max(4, Math.round(7 * Math.min(1.4, Math.max(0.6, strength))));
    for (let i = 0; i < count; i++) {
      const color = i % 3 === 0 ? 0x9f3338 : (i % 2 === 0 ? 0x74252b : 0x562126);
      const material = new THREE.SpriteMaterial({
        map: mistTexture, color, transparent: true, opacity: 0.36,
        depthWrite: false, blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(material);
      const start = 0.12 + Math.random() * 0.12;
      sprite.scale.set(start * (0.8 + Math.random() * 0.45), start, 1);
      sprite.position.copy(point);
      const along = 0.45 + Math.random() * 0.9;
      const lateral = (Math.random() - 0.5) * 0.7;
      const velocity = forward.clone().multiplyScalar(along)
        .addScaledVector(side, lateral)
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.22, 0.18 + Math.random() * 0.5, (Math.random() - 0.5) * 0.22));
      mist.push({ sprite, velocity, age: 0, life: 0.38 + Math.random() * 0.16, start });
    }
    while (mist.length > maxMist) {
      const old = mist.shift();
      scene.remove(old.sprite);
      old.sprite.material.dispose();
    }
  }

  function spawnModelHole(owner, point, normal, hitObject = null) {
    if (!owner || !point || !normal || !holeTextures.length) return false;
    const holeTexture = holeTextures[Math.floor(Math.random() * holeTextures.length)];
    const size = 0.075 + Math.random() * 0.018;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: holeTexture, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2,
    }));
    decal.position.copy(point).addScaledVector(normal, 0.008);
    decal.lookAt(point.x + normal.x, point.y + normal.y, point.z + normal.z);
    decal.rotateZ(Math.random() * Math.PI * 2);

    // Prefer the closest bone ancestor when the ray hit a skinned rig;
    // a mesh/capsule is the fallback for unrigged guards.
    let host = hitObject;
    let bone = null;
    while (host && host !== owner) {
      if (host.isBone) { bone = host; break; }
      host = host.parent;
    }
    host = bone || (hitObject && hitObject.isMesh ? hitObject : owner);
    scene.updateMatrixWorld(true);
    scene.add(decal);
    host.attach(decal);

    let list = holes.get(owner);
    if (!list) { list = []; holes.set(owner, list); }
    list.push(decal);
    while (list.length > maxHolesPerOwner) {
      const old = list.shift();
      old.removeFromParent();
      old.geometry.dispose();
      old.material.dispose();
    }
    return true;
  }

  function clearModelHoles(owner) {
    const list = holes.get(owner);
    if (!list) return;
    for (const decal of list) {
      decal.removeFromParent();
      decal.geometry.dispose();
      decal.material.dispose();
    }
    holes.delete(owner);
  }

  function update(dt) {
    for (let i = mist.length - 1; i >= 0; i--) {
      const puff = mist[i];
      puff.age += Math.max(0, dt);
      if (puff.age >= puff.life) {
        scene.remove(puff.sprite);
        puff.sprite.material.dispose();
        mist.splice(i, 1);
        continue;
      }
      const k = puff.age / puff.life;
      puff.sprite.position.addScaledVector(puff.velocity, dt);
      puff.velocity.multiplyScalar(Math.exp(-2.8 * dt));
      const size = puff.start * (1 + 1.7 * k);
      puff.sprite.scale.set(size * 1.25, size, 1);
      puff.sprite.material.opacity = 0.36 * (1 - k) * (1 - k);
    }
  }

  return {
    spawnMist,
    spawnModelHole,
    clearModelHoles,
    update,
    get activeMistCount() { return mist.length; },
  };
}
