// Saved NE staircase — removed from the ballroom 2026-12-06 (Kyle's call:
// incomplete, balcony becomes decorative-only). DO NOT import this file —
// it is a save, not a module. To restore, paste the code in the block
// comment below back into each ballroom page (ballroom.html,
// ballroom-rochelle.html, ballroom-handoff.html — the room is one room)
// where the staircase block was removed, with these names in scope:
// scene, box, applyTex, colliders, STAIR_TOP, BALC, BALC2, and the
// stairBalconyY() function (restore its flight branch, also below).
// What was removed, per page:
//   - the STAIR const + treads + stringers + handrails/balusters (meshes)
//   - the flight-side colliders (x=15 / x=17 circles)
//   - the south-railing gap (x 15.5-16.5) in the rail mesh + its collider
//     gap — the live pages now run the south rail the full x 5..17 with a
//     post at 16.25 and a collider there
//   - the flight branch of stairBalconyY() + the stairOn flag
// Kept live: the balcony floors (balcW, balcN, balcS, walkS, walkE), the
// balcony railings (gap closed), BALC / BALC2, STAIR_TOP, and the
// balcony-rectangle branch of stairBalconyY().

/*
const STAIR = { x0: 15, x1: 17, zTop: -10.5, zBot: -2.1, steps: 24, rise: 0.25, depth: 0.35 };
// Treads: step i (0..23) tops at y=(i+1)*0.25, centred at
// z = -10.5 + (23-i)*0.35 (bottom step z=-2.45, top step z=-10.5, y=6).
// Treads are 0.4 deep on a 0.35 spacing, so they overlap and read as one
// continuous stepped surface.
for (let i = 0; i < STAIR.steps; i++) {
  const st = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 0.4), new THREE.MeshStandardMaterial({ color: 0x6b4a26 }));
  st.position.set(16, (i + 1) * STAIR.rise - 0.09, STAIR.zTop + (STAIR.steps - 1 - i) * STAIR.depth);
  scene.add(st);
  applyTex(st, 'assets/textures/ballroom/ballroom_floor_polished_wood_honey_brown_1024.webp', 1, 1);
}
// Stringers: solid sloped boards under the treads on both sides, so the
// flight reads as a real staircase, not floating steps. Slope angle
// atan(6/8.4) = 35.5 deg; length sqrt(8.4^2+6^2) = 10.32 m. Centred just
// below the tread line (0.3 m down the slope normal).
const STAIR_ANG = Math.atan2(6, 8.4), STAIR_LEN = Math.hypot(8.4, 6);
for (const sx of [STAIR.x0, STAIR.x1]) {
  const str = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, STAIR_LEN + 0.1), new THREE.MeshStandardMaterial({ color: 0x3a2a18 }));
  str.position.set(sx, 2.75, -6.47); str.rotation.x = STAIR_ANG; scene.add(str);
}
// Handrails: sloped top rails 1 m above the tread line on both sides,
// plus vertical balusters every 1.5 m from the treads up to the rail.
for (const sx of [STAIR.x0, STAIR.x1]) {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, STAIR_LEN + 0.1), new THREE.MeshStandardMaterial({ color: 0x3a2a18 }));
  rail.position.set(sx, 4.0, -6.3); rail.rotation.x = STAIR_ANG; scene.add(rail);
  for (let z = -3; z >= -10; z -= 1.5) {
    const ty = (STAIR.zBot - z) / (STAIR.zBot - STAIR.zTop) * STAIR_TOP; // tread height at this z
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08), new THREE.MeshStandardMaterial({ color: 0x3a2a18 }));
    post.position.set(sx, ty + 0.5, z); scene.add(post);
  }
}

// --- Original south railing, with the stair-arrival gap (x 15.5-16.5) ---
// (live pages: single rail box(11, 7.0, -10.5, 12, ...), posts to 16.25)
box(10.25, 7.0, -10.5, 10.5, 0.08, 0.08, 0x3a2a18); // south rail, x 5-15.5
box(16.75, 7.0, -10.5, 0.5, 0.08, 0.08, 0x3a2a18); // south rail stub, x 16.5-17
for (let x = 5.75; x <= 14.75; x += 1.5) box(x, 6.5, -10.5, 0.08, 1, 0.08, 0x3a2a18);

// --- Flight-side colliders (were in the "Staircase + balcony colliders" block) ---
// Flight sides: circles along both stringers (x=15 and x=17), r=0.45,
// spaced 0.7 m so they overlap into a solid wall; the bottom entry
// (z=-2.1) and top exit (z=-10.5) stay open.
for (let z = -10; z >= -2.8; z -= 0.7) {
  colliders.push({ x: STAIR.x0, z, r: 0.45 });
  colliders.push({ x: STAIR.x1, z, r: 0.45 });
}
// Original south-railing collider list, with the stair-arrival gap:
// [5.75, 7.25, 8.75, 10.25, 11.75, 13.25, 14.75, 17].forEach((x)=>colliders.push({ x, z: -10.5, r: 0.8, yMin: 5.5 }));

// --- stairBalconyY() flight branch (were inside stairBalconyY, with `let stairOn = false;` above it) ---
//   const onFlight = p.x >= STAIR.x0 && p.x <= STAIR.x1 && p.z >= STAIR.zTop && p.z <= STAIR.zBot;
//   if (!stairOn && onFlight) {
//     if ((p.y < 0.5 && p.z > STAIR.zBot - 1.2) || (p.y > 5.5 && p.z < STAIR.zTop + 1.2)) stairOn = true;
//   }
//   if (stairOn) {
//     if (!onFlight) { stairOn = false; }
//     else {
//       const t = (STAIR.zBot - p.z) / (STAIR.zBot - STAIR.zTop);
//       return Math.min(Math.max(t * STAIR_TOP, 0), STAIR_TOP);
//     }
//   }
*/
