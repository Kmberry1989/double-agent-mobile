import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createBotsForRoom, tickBots, resolveHumanShot, applyGrenadeBlasts, checkMines, placeMine, grenadeDamageAt, GRENADE_FUSE_MS, shouldStartMatch, nextAlarmAt, IncomingRateCap, MOVE_GAP_MS, ACTION_GAP_MS, EXCESS_LIMIT } from '../src/index.ts';
import type { RoomState } from '../src/index.ts';

// A fabricated co-op room for the pure-helper tests (no DO websockets:
// Cloudflare's Vitest integration cannot test Durable Object sockets).
function coopState(overrides: Partial<RoomState> = {}): RoomState {
  const bots = createBotsForRoom('courtyard', 1, 'hard', 'Glock');
  const state: RoomState = {
    map: 'courtyard',
    players: [
      { token: 'human-0', name: 'Host', character: 'Agent_Kyle.fbx', loadout: 'black', slot: 0, x: 0, z: 0, yaw: 0, health: 100, score: 0, ammo: 12, weapon: 'Glock', lastMove: 0, lastShot: 0, reloadAt: 0, disconnectedAt: null, respawnAt: 0, counts: {} },
      null,
    ],
    startedAt: 1000,
    createdAt: 0,
    finished: false,
    winner: null,
    finishReason: null,
    mode: 'coop',
    bots,
    difficulty: 'hard',
    teamScore: { humans: 0, bots: 0 },
    winnerTeam: null,
    lastBotTick: 1000,
    grenades: [],
    mines: [],
    events: [],
  };
  return { ...state, ...overrides };
}

describe('deathmatch room service', () => {
  it('creates a private six-character room and reserves one opponent slot', async () => {
    const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host'}) }),env);
    const room = await created.json() as {code:string;token:string};
    expect(created.status).toBe(200);
    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const joined = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Guest',code:room.code}) }),env);
    expect(joined.status).toBe(200);
    const overflow = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Third',code:room.code}) }),env);
    expect(overflow.status).toBe(409);
  });

  it('rejects malformed room codes and unknown room codes', async () => {
    const malformed = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({code:'!bad!'}) }),env);
    const unknown = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({code:'AAAAAA'}) }),env);
    expect(malformed.status).toBe(400);
    expect(unknown.status).toBe(404);
  });

  it('carries the map and character, and rejects an unknown map or a path-traversal character', async () => {
    const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',map:'mall',character:'Rochelle_combat.fbx'}) }),env);
    const room = await created.json() as {code:string;token:string;map:string};
    expect(created.status).toBe(200);
    expect(room.map).toBe('mall');
    const joined = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Guest',code:room.code,character:'Kyle_combat.fbx'}) }),env);
    const joinedRoom = await joined.json() as {code:string;token:string;map:string};
    expect(joined.status).toBe(200);
    expect(joinedRoom.map).toBe('mall');
    const badMap = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',map:'bogus'}) }),env);
    expect(badMap.status).toBe(400);
    const badCharacter = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',character:'../../evil.fbx'}) }),env);
    expect(badCharacter.status).toBe(400);
  });

  it('carries the loadout and starting weapon, and rejects an unknown weapon or loadout', async () => {
    const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',loadout:'white',weapon:'Shotgun'}) }),env);
    expect(created.status).toBe(200);
    const badWeapon = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',weapon:'Blaster'}) }),env);
    expect(badWeapon.status).toBe(400);
    const badLoadout = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',loadout:'gold'}) }),env);
    expect(badLoadout.status).toBe(400);
  });

  it('accepts the five new weapons as a starting weapon', async () => {
    for (const weapon of ['Knife', 'ThrowingKnife', 'Grenade', 'Claymore', 'SniperRifle']) {
      const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',weapon}) }),env);
      expect(created.status).toBe(200);
    }
  });
});

describe('match start', () => {
  function fakePlayer(token: string, slot: number) {
    return { token, name: 'P', character: 'Agent_Kyle.fbx', loadout: 'black' as const, slot, x: 0, z: 0, yaw: 0, health: 100, score: 0, ammo: 12, weapon: 'Glock', lastMove: 0, lastShot: 0, reloadAt: 0, disconnectedAt: null, respawnAt: 0, counts: {} };
  }
  it('pvp does not start with only the host online, even when both slots are reserved', () => {
    const players = [fakePlayer('host-token', 0), fakePlayer('guest-token', 1)];
    expect(shouldStartMatch('pvp', players, new Set(['host-token']))).toBe(false);
  });
  it('pvp starts once both reserved players are online', () => {
    const players = [fakePlayer('host-token', 0), fakePlayer('guest-token', 1)];
    expect(shouldStartMatch('pvp', players, new Set(['host-token', 'guest-token']))).toBe(true);
  });
  it('pvp does not start when the guest slot is not reserved yet', () => {
    const players = [fakePlayer('host-token', 0), null];
    expect(shouldStartMatch('pvp', players, new Set(['host-token']))).toBe(false);
  });
  it('duel needs both players online too', () => {
    const players = [fakePlayer('host-token', 0), fakePlayer('guest-token', 1)];
    expect(shouldStartMatch('duel', players, new Set(['host-token']))).toBe(false);
    expect(shouldStartMatch('duel', players, new Set(['host-token', 'guest-token']))).toBe(true);
  });
  it('coop still starts with one human online', () => {
    const players = [fakePlayer('host-token', 0), null];
    expect(shouldStartMatch('coop', players, new Set(['host-token']))).toBe(true);
    expect(shouldStartMatch('coop', players, new Set())).toBe(false);
  });
});

describe('new weapons', () => {
  it('knife: hits inside 2.2 m in front, misses beyond range or behind', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    // Human faces +z (yaw 0): a bot 2 m ahead is in range.
    bot.x = 0; bot.z = 2;
    const swing = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Knife' }, 5000);
    expect(swing.fired).toBe(true);
    expect(swing.hit).toBe(true);
    expect(bot.health).toBe(100 - 50);
    // Beyond 2.2 m: a whiff (fired, no hit).
    bot.x = 0; bot.z = 3; bot.health = 100; human.lastShot = 0;
    const far = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Knife' }, 6000);
    expect(far.fired).toBe(true);
    expect(far.hit).toBe(false);
    expect(bot.health).toBe(100);
    // Behind the shooter: also a whiff.
    bot.x = 0; bot.z = -2; human.lastShot = 0;
    const behind = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Knife' }, 7000);
    expect(behind.hit).toBe(false);
    expect(bot.health).toBe(100);
  });

  it('throwing knife: a ray that reaches 30 m but not 40 m', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = -25;
    const packet = { type: 'shoot', weapon: 'ThrowingKnife', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
    const hit = resolveHumanShot(state, 0, packet, 5000);
    expect(hit.fired).toBe(true);
    expect(hit.hit).toBe(true);
    expect(bot.health).toBe(100 - 40);
    expect(human.ammo).toBe(1); // one of two thrown
    bot.x = 0; bot.z = -40; bot.health = 100; human.lastShot = 0;
    const far = resolveHumanShot(state, 0, packet, 6000);
    expect(far.fired).toBe(true);
    expect(far.hit).toBe(false);
    expect(bot.health).toBe(100);
  });

  it('grenade: the throw stores a pending blast, the fuse applies falloff damage', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = -10;
    const packet = { type: 'shoot', weapon: 'Grenade', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 }, point: { x: 0, z: -10 } };
    const thrown = resolveHumanShot(state, 0, packet, 5000);
    expect(thrown.fired).toBe(true);
    expect(state.grenades.length).toBe(1);
    expect(state.grenades[0].detonateAt).toBe(5000 + GRENADE_FUSE_MS);
    expect(human.ammo).toBe(0); // the one grenade thrown
    // Before the fuse, nothing has happened.
    expect(applyGrenadeBlasts(state, 6000)).toBe(false);
    expect(bot.health).toBe(100);
    // At the fuse: the bot is at the blast centre, full 90 damage.
    expect(applyGrenadeBlasts(state, 7000)).toBe(true);
    expect(state.grenades.length).toBe(0);
    expect(bot.health).toBe(100 - 90);
    // Falloff: 4 m from the blast is the 20-damage floor.
    expect(grenadeDamageAt(90, 0, 5)).toBe(90);
    expect(grenadeDamageAt(90, 2.5, 5)).toBe(45);
    expect(grenadeDamageAt(90, 4, 5)).toBe(20);
    expect(grenadeDamageAt(90, 5, 5)).toBe(20);
    // A point beyond throw range is rejected, no grenade stored.
    const state2 = coopState();
    const far = resolveHumanShot(state2, 0, { type: 'shoot', weapon: 'Grenade', point: { x: 0, z: -30 } }, 5000);
    expect(far.fired).toBe(false);
    expect(state2.grenades.length).toBe(0);
  });

  it('claymore: places, arms, trips on an enemy in the front arc only', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    // Human at (0,0) facing +z; the mine goes 1 m ahead, facing +z.
    expect(placeMine(state, 0, { type: 'place', weapon: 'Claymore', x: 0, z: 1, yaw: 0 }, 5000)).toBe(true);
    expect(state.mines.length).toBe(1);
    expect(human.ammo).toBe(0); // the one claymore placed
    // Before it arms, a bot in the arc does not trip it.
    bot.x = 0; bot.z = 5;
    expect(checkMines(state, 5500)).toBe(false);
    expect(bot.health).toBe(100);
    // After arming (1 s), the bot 4 m ahead in the arc trips it: 100 damage.
    expect(checkMines(state, 6500)).toBe(true);
    expect(state.mines.length).toBe(0);
    expect(bot.health).toBe(0);
    expect(bot.dead).toBe(true);
    expect(state.teamScore.humans).toBe(1);
    // Behind the mine: no trip.
    const state2 = coopState();
    placeMine(state2, 0, { type: 'place', weapon: 'Claymore', x: 0, z: 1, yaw: 0 }, 5000);
    const bot2 = state2.bots[0];
    bot2.x = 0; bot2.z = -4; // behind the mine's facing
    expect(checkMines(state2, 6500)).toBe(false);
    expect(bot2.health).toBe(100);
    expect(state2.mines.length).toBe(1);
    // A point beyond 3 m of the placer is rejected.
    expect(placeMine(state2, 0, { type: 'place', weapon: 'Claymore', x: 0, z: 10, yaw: 0 }, 7000)).toBe(false);
    expect(state2.mines.length).toBe(1);
  });

  it('sniper: a ray that reaches 70 m, past the old 60 m cap', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = -70;
    const packet = { type: 'shoot', weapon: 'SniperRifle', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
    const hit = resolveHumanShot(state, 0, packet, 5000);
    expect(hit.fired).toBe(true);
    expect(hit.hit).toBe(true);
    expect(bot.health).toBe(0); // 100 damage, one-shot kill
    expect(bot.dead).toBe(true);
  });

  it('consumables are spent for the life: no reload refills a grenade', () => {
    const state = coopState();
    const human = state.players[0]!;
    const packet = { type: 'shoot', weapon: 'Grenade', point: { x: 0, z: -5 } };
    // Throw the one.
    human.lastShot = 0; resolveHumanShot(state, 0, packet, 5000);
    expect(human.ammo).toBe(0);
    expect(human.counts.Grenade).toBe(0);
    // A second throw is refused, and no reload starts.
    human.lastShot = 0;
    const spent = resolveHumanShot(state, 0, packet, 12000);
    expect(spent.fired).toBe(false);
    expect(human.reloadAt).toBe(0);
    expect(state.grenades.length).toBe(1);
  });

  it('bot weapons: a grenade bot is rejected, a sniper bot hits for 100', () => {
    const bad = createBotsForRoom('courtyard', 1, 'hard', 'Grenade');
    expect(bad[0].weapon).toBe('Glock'); // the brain falls back, never a grenade bot
    const snipers = createBotsForRoom('courtyard', 1, 'hard', 'SniperRifle');
    expect(snipers[0].weapon).toBe('SniperRifle');
    const state = coopState();
    state.bots = snipers;
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 5; bot.z = 0;
    state.lastBotTick = 1000; tickBots(state, 1500, () => 0);
    expect(human.health).toBe(100);
    state.lastBotTick = 1500; tickBots(state, 2000, () => 0);
    expect(human.health).toBe(0); // sniper damage 100, one-shot
    expect(state.teamScore.bots).toBe(1);
  });
});

describe('co-op vs bots', () => {
  it('creates a co-op room with bots and rejects a bad bot count, weapon or difficulty', async () => {
    const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',mode:'coop',botCount:2,difficulty:'hard',botWeapon:'MP5K'}) }),env);
    const room = await created.json() as {code:string;token:string;map:string;mode:string;botCount:number;difficulty:string};
    expect(created.status).toBe(200);
    expect(room.mode).toBe('coop');
    expect(room.botCount).toBe(2);
    expect(room.difficulty).toBe('hard');
    const joined = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Guest',code:room.code}) }),env);
    const joinedRoom = await joined.json() as {mode:string;botCount:number;difficulty:string;map:string};
    expect(joined.status).toBe(200);
    expect(joinedRoom.mode).toBe('coop');
    expect(joinedRoom.botCount).toBe(2);
    expect(joinedRoom.difficulty).toBe('hard');
    expect(joinedRoom.map).toBe('courtyard');
    for (const badCount of [0, 5, 'three']) {
      const bad = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',mode:'coop',botCount:badCount}) }),env);
      expect(bad.status).toBe(400);
    }
    const badWeapon = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',mode:'coop',botWeapon:'Blaster'}) }),env);
    expect(badWeapon.status).toBe(400);
    const badDifficulty = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Host',mode:'coop',difficulty:'impossible'}) }),env);
    expect(badDifficulty.status).toBe(400);
  });

  it('bot shoot: a ticked bot hits the human, and a low-health human dies and respawns for the bots', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    // Park the bot 5 m from the human, inside hard sight range (22 m).
    bot.x = 5; bot.z = 0;
    // Tick 1 sights the human (reaction gate not yet met); tick 2 fires.
    // Fixed random () => 0 always beats hard hitChance 0.75, so it hits.
    state.lastBotTick = 1000; tickBots(state, 1500, () => 0);
    expect(human.health).toBe(100);
    state.lastBotTick = 1500; tickBots(state, 2000, () => 0);
    expect(human.health).toBe(100 - 34); // Glock damage
    expect(bot.lastShotAt).toBe(2000);
    // Low-health kill: the bot's cadence gate needs 800 ms since its last shot.
    human.health = 30;
    state.lastBotTick = 2000; tickBots(state, 3000, () => 0);
    expect(human.health).toBe(0);
    expect(state.teamScore.bots).toBe(1);
    expect(human.respawnAt).toBe(3000 + 2500);
  });

  it('human shot: the ray hits a bot, a low-health bot dies for the humans, and 10 wins the match', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = -10; // straight ahead of the human, down -z
    const packet = { type: 'shoot', weapon: 'Glock', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
    const hit = resolveHumanShot(state, 0, packet, 5000);
    expect(hit.fired).toBe(true);
    expect(hit.hit).toBe(true);
    expect(bot.health).toBe(100 - 34);
    expect(state.teamScore.humans).toBe(0);
    // Low-health kill.
    bot.health = 20;
    human.lastShot = 0;
    const kill = resolveHumanShot(state, 0, packet, 6000);
    expect(kill.hit).toBe(true);
    expect(bot.dead).toBe(true);
    expect(bot.respawnAt).toBe(6000 + 2500);
    expect(human.score).toBe(1);
    expect(state.teamScore.humans).toBe(1);
    // Win case: the humans are one takedown from 10.
    state.teamScore.humans = 9;
    bot.dead = false; bot.health = 20; bot.respawnAt = 0;
    human.lastShot = 0;
    resolveHumanShot(state, 0, packet, 7000);
    expect(state.teamScore.humans).toBe(10);
    expect(state.finished).toBe(true);
    expect(state.winnerTeam).toBe('humans');
    expect(state.finishReason).toBe('score');
  });
});

describe('shot events', () => {
  it('a ray hit appends a shot event with the hit point on the victim', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = -10;
    const packet = { type: 'shoot', weapon: 'Glock', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
    const hit = resolveHumanShot(state, 0, packet, 5000);
    expect(hit.fired).toBe(true);
    expect(hit.hit).toBe(true);
    expect(state.events.length).toBe(1);
    const ev = state.events[0];
    expect(ev.type).toBe('shot');
    expect(ev.slot).toBe(0);
    expect(ev.weapon).toBe('Glock');
    expect(ev.hit).toBe(true);
    expect(ev.origin).toEqual({ x: 0, y: 1.5, z: 0 });
    expect(ev.dir).toEqual({ x: 0, y: 0, z: -1 });
    // The hit point is on the ray at the bot's chest (z ≈ -10, y ≈ 1.5).
    expect(ev.point).toBeDefined();
    expect(Math.abs(ev.point!.z + 10)).toBeLessThan(0.5);
    expect(Math.abs(ev.point!.y - 1.5)).toBeLessThan(0.5);
  });

  it('a ray miss appends a shot event with no hit point', () => {
    const state = coopState();
    const bot = state.bots[0];
    bot.x = 5; bot.z = -10; // off-axis: the ray passes more than 0.78 m wide
    const packet = { type: 'shoot', weapon: 'Glock', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
    const miss = resolveHumanShot(state, 0, packet, 5000);
    expect(miss.fired).toBe(true);
    expect(miss.hit).toBe(false);
    expect(state.events.length).toBe(1);
    expect(state.events[0].hit).toBe(false);
    expect(state.events[0].point).toBeUndefined();
  });

  it('a knife swing appends a shot event with the victim chest point on a hit', () => {
    const state = coopState();
    const human = state.players[0]!;
    const bot = state.bots[0];
    bot.x = 0; bot.z = 2; // 2 m ahead, inside 2.2 m, human faces +z
    const swing = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Knife' }, 5000);
    expect(swing.fired).toBe(true);
    expect(swing.hit).toBe(true);
    expect(state.events.length).toBe(1);
    const ev = state.events[0];
    expect(ev.weapon).toBe('Knife');
    expect(ev.hit).toBe(true);
    expect(ev.point).toEqual({ x: 0, y: 1.4, z: 2 });
    // A whiff still appends an event (the clients render the swing's miss).
    bot.x = 0; bot.z = 3; bot.health = 100; human.lastShot = 0;
    const whiff = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Knife' }, 6000);
    expect(whiff.hit).toBe(false);
    expect(state.events.length).toBe(2);
    expect(state.events[1].hit).toBe(false);
    expect(state.events[1].point).toBeUndefined();
  });

  it('a grenade throw appends no shot event (the pending blast is the signal)', () => {
    const state = coopState();
    const packet = { type: 'shoot', weapon: 'Grenade', origin: { x: 0, y: 1.5, z: 0 }, dir: { x: 0, y: 0, z: -1 }, point: { x: 0, z: -10 } };
    const thrown = resolveHumanShot(state, 0, packet, 5000);
    expect(thrown.fired).toBe(true);
    expect(state.grenades.length).toBe(1);
    expect(state.events.length).toBe(0);
  });
});

// A fabricated katana-duel room for the pure-helper tests: two duelists
// on the theater stage, 3 hits each, no bots.
function duelState(overrides: Partial<RoomState> = {}): RoomState {
  const state: RoomState = {
    map: 'theater',
    players: [
      { token: 'duelist-0', name: 'Rochelle', character: 'Rochelle_combat.fbx', loadout: 'black', slot: 0, x: -6, z: 2, yaw: -1.25, health: 3, score: 0, ammo: 0, weapon: 'Katana', lastMove: 0, lastShot: 0, reloadAt: 0, disconnectedAt: null, respawnAt: 0, counts: {} },
      { token: 'duelist-1', name: 'Kyle', character: 'Kyle_combat.fbx', loadout: 'black', slot: 1, x: 6, z: -2, yaw: 1.89, health: 3, score: 0, ammo: 0, weapon: 'Katana', lastMove: 0, lastShot: 0, reloadAt: 0, disconnectedAt: null, respawnAt: 0, counts: {} },
    ],
    startedAt: 1000,
    createdAt: 0,
    finished: false,
    winner: null,
    finishReason: null,
    mode: 'duel',
    bots: [],
    difficulty: 'normal',
    teamScore: { humans: 0, bots: 0 },
    winnerTeam: null,
    lastBotTick: 1000,
    grenades: [],
    mines: [],
    events: [],
  };
  return { ...state, ...overrides };
}

describe('katana duel', () => {
  it('creates a katana duel room on the theater, and rejects an unknown duel weapon or mode', async () => {
    const created = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Rochelle',mode:'duel',map:'theater',weapon:'Katana',character:'Rochelle_combat.fbx'}) }),env);
    const room = await created.json() as {code:string;token:string;map:string;mode:string};
    expect(created.status).toBe(200);
    expect(room.mode).toBe('duel');
    expect(room.map).toBe('theater');
    const joined = await exports.default.fetch(new Request('https://relay/api/rooms/join', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Kyle',code:room.code,character:'Kyle_combat.fbx'}) }),env);
    const joinedRoom = await joined.json() as {mode:string;map:string};
    expect(joined.status).toBe(200);
    expect(joinedRoom.mode).toBe('duel');
    expect(joinedRoom.map).toBe('theater');
    const badWeapon = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Rochelle',mode:'duel',weapon:'Blaster'}) }),env);
    expect(badWeapon.status).toBe(400);
    const badMode = await exports.default.fetch(new Request('https://relay/api/rooms/create', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({name:'Rochelle',mode:'swordfight'}) }),env);
    expect(badMode.status).toBe(400);
  });

  it('katana: hits inside 2.5 m in front for 1 damage, three hits end the duel with no respawn', () => {
    const state = duelState();
    const shooter = state.players[0]!;
    const other = state.players[1]!;
    // Face each other: shooter at (0,0) facing +z, opponent 2 m ahead.
    shooter.x = 0; shooter.z = 0; shooter.yaw = 0;
    other.x = 0; other.z = 2;
    const first = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 5000);
    expect(first.fired).toBe(true);
    expect(first.hit).toBe(true);
    expect(other.health).toBe(2); // 3 - 1
    expect(state.events.length).toBe(1);
    expect(state.events[0].weapon).toBe('Katana');
    expect(state.events[0].hit).toBe(true);
    expect(state.events[0].point).toEqual({ x: 0, y: 1.4, z: 2 });
    expect(state.finished).toBe(false);
    // Second hit (rate gate is 490 ms — 600 ms later is fine).
    const second = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 5600);
    expect(second.hit).toBe(true);
    expect(other.health).toBe(1);
    // A swing inside the 490 ms rate gate is refused.
    const gated = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 5800);
    expect(gated.fired).toBe(false);
    expect(other.health).toBe(1);
    // Third hit ends the duel: winner, no respawn.
    const third = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 6200);
    expect(third.hit).toBe(true);
    expect(other.health).toBe(0);
    expect(other.respawnAt).toBe(0); // no respawn in a duel
    expect(state.finished).toBe(true);
    expect(state.winner).toBe(0);
    expect(state.finishReason).toBe('score');
    expect(shooter.score).toBe(1);
  });

  it('katana: a swing beyond 2.5 m or behind the shooter whiffs', () => {
    const state = duelState();
    const shooter = state.players[0]!;
    const other = state.players[1]!;
    shooter.x = 0; shooter.z = 0; shooter.yaw = 0;
    other.x = 0; other.z = 3; // beyond 2.5 m
    const far = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 5000);
    expect(far.fired).toBe(true);
    expect(far.hit).toBe(false);
    expect(other.health).toBe(3);
    expect(state.events.length).toBe(1);
    expect(state.events[0].hit).toBe(false);
    expect(state.events[0].point).toBeUndefined();
    // Behind the shooter: also a whiff.
    other.x = 0; other.z = -2; shooter.lastShot = 0;
    const behind = resolveHumanShot(state, 0, { type: 'shoot', weapon: 'Katana' }, 6000);
    expect(behind.hit).toBe(false);
    expect(other.health).toBe(3);
  });
});

describe('nextAlarmAt', () => {
  it('never schedules in the past: an untripped claymore cannot loop the alarm', () => {
    // Regression class from the FWF relay's Dec 15, 2026 quota burn: a
    // past deadline left in state (here a claymore's armedAt) made every
    // alarm reschedule itself immediately.
    const s = coopState({ mines: [{ owner: 0, x: 1, z: 1, yaw: 0, armedAt: 2000 }], lastBotTick: 100_000 });
    const at = nextAlarmAt(s, 100_000);
    expect(at).toBeGreaterThan(100_000);
    expect(at).toBe(100_500); // next bot tick, not the past armedAt
  });
  it('floors a late bot tick 100 ms out instead of refiring immediately', () => {
    const s = coopState({ lastBotTick: 1000 });
    expect(nextAlarmAt(s, 100_000)).toBe(100_100);
  });
});


describe('IncomingRateCap (quota guard)', () => {
  it('passes legitimate 20 Hz moves untouched', () => {
    const cap = new IncomingRateCap(MOVE_GAP_MS);
    for (let t = 0; t < 10000; t += 50) expect(cap.check(t)).toBe('pass');
  });
  it('passes legitimate fastest-weapon shots (105 ms) untouched', () => {
    const cap = new IncomingRateCap(ACTION_GAP_MS);
    for (let t = 0; t < 10000; t += 105) expect(cap.check(t)).toBe('pass');
  });
  it('caps move processing at 25 Hz and coalesces excess latest-wins', () => {
    const cap = new IncomingRateCap(MOVE_GAP_MS);
    expect(cap.check(0)).toBe('pass');
    expect(cap.check(10)).toBe('coalesce');
    expect(cap.check(39)).toBe('coalesce');
    expect(cap.flushInMs(10)).toBe(MOVE_GAP_MS - 10);
    expect(cap.check(MOVE_GAP_MS)).toBe('pass');
  });
  it('closes only on sustained flooding, not a brief burst', () => {
    const cap = new IncomingRateCap(MOVE_GAP_MS);
    expect(cap.check(0)).toBe('pass');
    for (let i = 0; i < EXCESS_LIMIT; i++) expect(cap.check(1)).toBe('coalesce');
    expect(cap.check(1)).toBe('close');
    const cap2 = new IncomingRateCap(MOVE_GAP_MS);
    cap2.check(0);
    for (let i = 0; i < EXCESS_LIMIT; i++) cap2.check(1);
    expect(cap2.check(6000)).toBe('pass');
    expect(cap2.check(6001)).toBe('coalesce');
  });
  it('alarm guard intact: nextAlarmAt never returns a past time', () => {
    const state = coopState({ mines: [{ owner: 0, x: 0, z: 0, yaw: 0, armedAt: 500 }] });
    expect(nextAlarmAt(state, 100000)).toBeGreaterThan(100000);
  });
});
