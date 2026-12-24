// Double Agent ballroom Thriller — Kyle's Thrilled_Island.mid (same file
// as S.S. Wildberry), parsed in-browser and re-voiced as a jazz combo
// (Kyle, Dec 24: jazz instruments and snapping fingers instead of
// shakers). Single-track MIDI at 120 BPM; notes voiced by register:
// low = walking upright bass, low-mid = piano comping, mid = muted
// trumpet, high = vibraphone. A lead piano still follows every note.
// Finger snaps land on the backbeat (beats 2 and 4) with brushed
// ride ticks between; there is no shaker anywhere. Leading silence
// is trimmed so music starts on tap; the full piece loops.
const MIDI_URL = new URL('../thrilled-island.mid', import.meta.url).href;
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

function parseMidi(buf) {
  const b = new Uint8Array(buf);
  const dv = new DataView(buf);
  let pos = 0;
  const tag = () => { const t = String.fromCharCode(b[pos], b[pos+1], b[pos+2], b[pos+3]); pos += 4; return t; };
  if (tag() !== 'MThd') throw new Error('not a MIDI file');
  const headerLen = dv.getUint32(pos); pos += 4;
  const format = dv.getUint16(pos), trackCount = dv.getUint16(pos + 2), division = dv.getUint16(pos + 4);
  pos += headerLen;
  const tempoEvents = [{ tick: 0, usPerBeat: 500000 }];
  const rawNotes = [];
  let maxTick = 0;
  for (let tr = 0; tr < trackCount; tr++) {
    if (tag() !== 'MTrk') throw new Error('missing track');
    const len = dv.getUint32(pos); pos += 4;
    const end = pos + len;
    let tick = 0, status = 0;
    const active = new Map();
    const vlq = () => { let v = 0; while (pos < end) { const c = b[pos++]; v = (v << 7) | (c & 0x7f); if (!(c & 0x80)) break; } return v; };
    while (pos < end) {
      tick += vlq();
      let c = b[pos];
      if (c & 0x80) { status = c; pos++; }
      if (status === 0xff) {
        const type = b[pos++]; const l = vlq();
        if (type === 0x51 && l === 3) tempoEvents.push({ tick, usPerBeat: (b[pos] << 16) | (b[pos+1] << 8) | b[pos+2] });
        pos += l;
      } else if (status === 0xf0 || status === 0xf7) {
        pos += vlq();
      } else {
        const hi = status & 0xf0, ch = status & 0x0f;
        const n = (hi === 0xc0 || hi === 0xd0) ? 1 : 2;
        const d0 = b[pos], d1 = n > 1 ? b[pos+1] : 0; pos += n;
        if (hi === 0x90 && d1 > 0) {
          const k = ch * 128 + d0;
          if (!active.has(k)) active.set(k, []);
          active.get(k).push({ tick, vel: d1, ch, pitch: d0 });
        } else if (hi === 0x80 || (hi === 0x90 && d1 === 0)) {
          const k = ch * 128 + d0, q = active.get(k);
          if (q && q.length) { const s = q.shift(); rawNotes.push({ ...s, endTick: tick }); }
        }
      }
      if (tick > maxTick) maxTick = tick;
    }
    pos = end;
  }
  tempoEvents.sort((a, b2) => a.tick - b2.tick);
  const tickToSec = tick => {
    let sec = 0, last = 0, tempo = 500000;
    for (const e of tempoEvents) {
      if (e.tick > tick) break;
      sec += (e.tick - last) * tempo / division / 1e6; last = e.tick; tempo = e.usPerBeat;
    }
    return sec + (tick - last) * tempo / division / 1e6;
  };
  const notes = rawNotes.map(n => ({
    start: tickToSec(n.tick), dur: Math.max(0.05, tickToSec(n.endTick) - tickToSec(n.tick)),
    pitch: n.pitch, vel: n.vel, ch: n.ch,
  })).sort((a, b2) => a.start - b2.start);
  const firstStart = notes.length ? notes[0].start : 0;
  for (const n of notes) n.start -= firstStart;
  const duration = tickToSec(maxTick) - firstStart;
  const bpm = Math.round(60e6 / tempoEvents[tempoEvents.length - 1].usPerBeat);
  // Accent hits for the camera director (Kyle, Dec 24: cuts should hit
  // with the music). The MIDI is humanized, so real hits are onset
  // clusters, not a strict grid: group notes starting within 70ms,
  // score by velocity with a bonus for low (bass) notes and cluster
  // size, keep the strong ones. Times are in the same trimmed
  // music-position seconds the dance syncs to.
  const accents = [];
  for (const n of notes) {
    const last = accents[accents.length - 1];
    if (last && n.start - last.t <= 0.07) {
      last.score += n.vel + (n.pitch < 45 ? 40 : 0) + 10;
      last.count++;
      if (n.pitch < last.low) last.low = n.pitch;
    } else {
      accents.push({ t: n.start, score: n.vel + (n.pitch < 45 ? 40 : 0) + 10, count: 1, low: n.pitch });
    }
  }
  const strongAccents = accents.filter(a => a.score >= 230);
  return { format, trackCount, division, bpm, notes, duration, rawDuration: tickToSec(maxTick), firstStart, accents: strongAccents };
}

export function createBallroomThrillerMusic() {
  let ctx = null, master = null, sfxBus = null, analyser = null, noiseBuf = null;
  let sfxEnabled = false;
  let timer = null, playing = false, song = null, loadPromise = null;
  let loopStart = 0, nextIdx = 0, nextBeat = 0, level = 1;
  const stats = { notes: 0, piano: 0, bass: 0, comping: 0, trumpet: 0, vibes: 0, snap: 0, brush: 0, shaker: 0, nodes: 0, loops: 0,
    pops: 0, sfxSkipped: 0 };

  function ensureCtx() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 6;
    comp.attack.value = 0.003; comp.release.value = 0.18;
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
    // SFX bus (confetti pops, Kyle Dec 24): same compressor and
    // analyser as the music so levels balance against it, but its own
    // gain so the finale SFX keep sounding through the song-stopped
    // alive ending, and pause/mute can silence them instantly.
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxEnabled ? 0.9 : 0;
    sfxBus.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function load() {
    if (song) return Promise.resolve(song);
    if (!loadPromise) loadPromise = fetch(MIDI_URL).then(r => {
      if (!r.ok) throw new Error('MIDI fetch ' + r.status);
      return r.arrayBuffer();
    }).then(buf => { song = parseMidi(buf); return song; })
      .catch(e => { loadPromise = null; throw e; }); // failed load stays retryable
    return loadPromise;
  }
  load().catch(() => {});

  function voice(t, peak, dur, release = 0.18) {
    const g = ctx.createGain();
    const hold = Math.max(0.03, dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.setTargetAtTime(peak * 0.55, t + 0.01, Math.max(0.05, hold / 3));
    g.gain.setTargetAtTime(0.0008, t + hold, release / 3);
    g.connect(master); stats.nodes++;
    return g;
  }
  function osc(type, freq, t, dur, dest) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    o.connect(dest); o.start(t); o.stop(t + dur + 0.6); stats.nodes++;
    return o;
  }

  function pianoNote(n, t) {
    // Lead piano following every note of the piece, in front of the
    // island instruments: hammer attack, decaying harmonics.
    const f = midiHz(n.pitch), v = n.vel / 127;
    let decay = Math.min(Math.max(n.dur * 1.25, 0.85), 3.6);
    if (n.pitch < 45) decay *= 1.3; else if (n.pitch >= 74) decay *= 0.72;
    const peak = (n.pitch < 45 ? 0.24 : 0.30) * v + 0.045;
    const partial = (type, freq, level, dec) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.005);
      g.gain.exponentialRampToValueAtTime(Math.max(level * 0.32, 0.0009), t + Math.min(0.28, dec * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0008, t + dec);
      g.connect(master); stats.nodes++;
      osc(type, freq, t, dec, g);
    };
    partial('triangle', f, peak, decay);
    partial('sine', f * 2, peak * 0.46, decay * 0.62);
    partial('sine', f * 3.01, peak * 0.18, decay * 0.36);
    partial('sine', f * 4.2, peak * 0.07, Math.min(decay * 0.2, 0.35));
    if (n.pitch >= 45) noiseHit(t, 0.025, 'highpass', 3200, 0.7, 0.014 * v + 0.003); // hammer
    stats.piano++;
  }
  function playNote(n, t) {
    pianoNote(n, t);
    const f = midiHz(n.pitch), v = n.vel / 127, dur = Math.min(n.dur, 6);
    if (n.pitch < 45) { // walking upright bass: round pluck, quick bloom
      const d = Math.min(Math.max(dur, 0.32), 1.6);
      const g = voice(t, 0.34 * v + 0.05, d, 0.16);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
      lp.frequency.setValueAtTime(720, t);
      lp.frequency.exponentialRampToValueAtTime(240, t + Math.min(d, 0.5));
      lp.connect(g); stats.nodes++;
      osc('triangle', f, t, d, lp);
      osc('sine', f * 2, t, d * 0.5, voice(t, 0.10 * v, d * 0.5, 0.1));
      noiseHit(t, 0.02, 'lowpass', 900, 0.7, 0.02 * v + 0.004); // finger pluck
      stats.bass++;
    } else if (n.pitch < 60) { // piano comping chord tone, softer than lead
      const d = Math.min(Math.max(dur, 0.3), 1.4);
      osc('triangle', f, t, d, voice(t, 0.10 * v + 0.01, d, 0.22));
      osc('sine', f * 2, t, d * 0.6, voice(t, 0.045 * v, d * 0.6, 0.16));
      osc('sine', f * 3.01, t, 0.18, voice(t, 0.018 * v, 0.16, 0.08));
      stats.comping++;
    } else if (n.pitch < 74) { // muted trumpet: saw through a narrow band
      const d = Math.min(Math.max(dur, 0.28), 2.0);
      const g = voice(t, 0.13 * v + 0.015, d, 0.14);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
      bp.frequency.setValueAtTime(Math.min(2600, f * 2.4), t);
      bp.frequency.exponentialRampToValueAtTime(Math.max(500, f * 1.6), t + Math.min(d, 0.6));
      bp.connect(g); stats.nodes++;
      const o = osc('sawtooth', f, t, d, bp);
      // gentle vibrato arriving after the attack, like a held horn note
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
      const lfoG = ctx.createGain();
      lfoG.gain.setValueAtTime(0, t);
      lfoG.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.45, d));
      lfo.connect(lfoG); lfoG.connect(o.frequency);
      lfo.start(t); lfo.stop(t + d + 0.3); stats.nodes += 2;
      osc('sine', f, t, d, voice(t, 0.05 * v, d, 0.14));
      stats.trumpet++;
    } else { // vibraphone: bright bar, tremolo shimmer, long ring
      const d = Math.min(Math.max(dur, 0.5), 2.6);
      const g = voice(t, 0.10 * v + 0.012, d, 0.5);
      const trem = ctx.createOscillator(); trem.frequency.value = 6.5;
      const tremG = ctx.createGain(); tremG.gain.value = 0.028 * v + 0.004;
      trem.connect(tremG); tremG.connect(g.gain);
      trem.start(t); trem.stop(t + d + 0.4); stats.nodes += 2;
      osc('sine', f, t, d, g);
      osc('sine', f * 3.9, t, 0.22, voice(t, 0.03 * v, 0.2, 0.1));
      stats.vibes++;
    }
    stats.notes++;
  }
  function noiseHit(t, dur, type, freq, q, peak) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    src.connect(f); f.connect(voice(t, peak, dur, dur));
    src.start(t, Math.random()); src.stop(t + dur + 0.1); stats.nodes += 2;
  }
  // Finger snap: short bandpassed noise crack with a little pitched
  // body, the way a real snap pops. Slight random detune/level so a
  // roomful of guests never snaps like a machine.
  function fingerSnap(t, peak) {
    const f0 = 1650 + Math.random() * 500;
    noiseHit(t, 0.045, 'bandpass', f0, 2.2, peak);
    noiseHit(t + 0.008, 0.03, 'highpass', 3800, 0.7, peak * 0.55);
    const body = osc('sine', 620 + Math.random() * 160, t, 0.05, voice(t, peak * 0.35, 0.045, 0.04));
    body.frequency.exponentialRampToValueAtTime(340, t + 0.045);
    stats.snap++;
  }
  function percussion(step, t) {
    // Jazz time, no shaker (Kyle, Dec 24): finger snaps on the
    // backbeat (beats 2 and 4 of every bar), a soft doubled snap on
    // the bar's last eighth, brushed ride ticks on the swing eighths
    // in between. Steps are sixteenths; a bar is 16 steps.
    const inBar = step % 16;
    if (inBar === 4 || inBar === 12) {
      fingerSnap(t, 0.16);
      if (Math.random() < 0.5) fingerSnap(t + 0.012, 0.07); // second guest, a hair late
    } else if (inBar === 14) {
      fingerSnap(t, 0.075);
    }
    if (step % 2 === 0) { // brushed ride: soft swish, accent on 1 and 3
      const peak = inBar === 0 || inBar === 8 ? 0.020 : 0.012;
      noiseHit(t, 0.09, 'highpass', 6200, 0.6, peak);
      stats.brush++;
    }
  }

  // ---------- finale SFX: confetti pops (Kyle, Dec 24) ----------
  // Synthesized on the music context, synced by the page to the exact
  // confetti moments. Gated by setSfxEnabled: the page
  // enables SFX only once the show has begun with music loaded and
  // audible, and disables them when the show pauses/mutes — so SFX
  // never play before the music or over a muted show. They stay
  // enabled through the alive ending after the song stops.
  function setSfxEnabled(v) {
    sfxEnabled = !!v;
    if (ctx && sfxBus) {
      sfxBus.gain.cancelScheduledValues(ctx.currentTime);
      sfxBus.gain.setTargetAtTime(sfxEnabled ? 0.9 : 0, ctx.currentTime, 0.02);
    }
  }
  function sfxVoice(t, peak, dur, release = 0.18) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.01);
    g.gain.setTargetAtTime(0.0008, t + Math.max(0.03, dur), release / 3);
    g.connect(sfxBus); stats.nodes++;
    return g;
  }
  function sfxNoise(t, dur, type, f0, f1, q, peak) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    src.connect(f); f.connect(sfxVoice(t, peak, dur, dur * 0.7));
    src.start(t, Math.random()); src.stop(t + dur + 0.15); stats.nodes += 2;
  }
  function sfx(kind, opts = {}) {
    if (!sfxEnabled || !ctx || ctx.state !== 'running' || !sfxBus) { stats.sfxSkipped++; return false; }
    const t = ctx.currentTime + 0.01;
    const big = Math.max(0.5, Math.min(1.8, opts.big || 1));
    if (kind === 'pop') {
      // Confetti cannon pop for the indoor finale: soft thump + paper spray.
      const thump = osc('sine', 130, t, 0.35, sfxVoice(t, 0.16 * big, 0.06, 0.3));
      thump.frequency.exponentialRampToValueAtTime(58, t + 0.3);
      sfxNoise(t, 0.5, 'bandpass', 2400, 900, 0.7, 0.07 * big);
      for (let i = 0; i < 8; i++)
        sfxNoise(t + 0.05 + Math.random() * 0.5, 0.025, 'highpass', 4200 + Math.random() * 2200, 5600, 0.7, 0.012 * big);
      stats.pops++;
    } else { stats.sfxSkipped++; return false; }
    return true;
  }
  function scheduler() {
    if (!song) return;
    const ahead = ctx.currentTime + 0.35;
    const beatDur = 60 / song.bpm / 4; // sixteenth-note steps (snaps + brush)
    while (true) {
      if (nextIdx >= song.notes.length) {
        if (loopStart + song.duration > ahead) break;
        loopStart += song.duration; nextIdx = 0; nextBeat = 0; stats.loops++;
      }
      const n = song.notes[nextIdx];
      const t = loopStart + n.start;
      if (t > ahead) break;
      if (t >= ctx.currentTime - 0.05) playNote(n, Math.max(t, ctx.currentTime));
      nextIdx++;
    }
    while (loopStart + nextBeat * beatDur <= ahead) {
      const t = loopStart + nextBeat * beatDur;
      if (t >= ctx.currentTime - 0.05 && t < loopStart + song.duration) percussion(nextBeat, Math.max(t, ctx.currentTime));
      nextBeat++;
      if (nextBeat * beatDur >= song.duration && nextIdx >= song.notes.length) break;
    }
  }
  // Kyle, Dec 24: the dance must only ever play with the music loaded
  // and actually audible — never before it, never muted. So start()
  // gates hard: the MIDI must be fetched and parsed first, and the
  // AudioContext must be verified 'running' before `playing` is set.
  // `playing === true` therefore always means loaded + running +
  // scheduled. Concurrent starts share one attempt (a tap during a
  // blocked autoplay attempt nudges resume() again inside the
  // gesture instead of double-scheduling).
  let startPromise = null;
  function start() {
    if (playing && ctx && ctx.state === 'running' && song) return Promise.resolve(true);
    if (startPromise) { if (ctx) ctx.resume().catch(() => {}); return startPromise; }
    startPromise = (async () => {
      ensureCtx();
      await load(); // MIDI loaded + parsed before any audio clock runs
      if (ctx.state !== 'running') {
        // Never await one resume() promise: a blocked autoplay resume
        // can hang forever even after a later tap unlocks audio.
        // Poll the state instead, so a gesture nudge (the dedupe
        // branch above) unblocks this same attempt, and a still-
        // blocked attempt fails cleanly for the next tap to retry.
        ctx.resume().catch(() => {});
        const t0 = Date.now();
        while (ctx.state !== 'running' && Date.now() - t0 < 2500)
          await new Promise(r => setTimeout(r, 50));
      }
      if (ctx.state !== 'running') throw new Error('audio context not running: ' + ctx.state);
      if (playing) return true;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0.9 * level, ctx.currentTime);
      playing = true; nextIdx = 0; nextBeat = 0;
      loopStart = ctx.currentTime + 0.08;
      scheduler();
      if (timer) clearInterval(timer);
      timer = setInterval(scheduler, 90);
      return true;
    })();
    const p = startPromise;
    p.catch(() => {}).then(() => { if (startPromise === p) startPromise = null; });
    return p;
  }
  function stop() {
    playing = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (ctx && master) { // silence already-scheduled voices
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    }
  }
  function rms() {
    if (!analyser) return 0;
    const buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  }
  function setLevel(v) { // ending fade: 1 = full, 0 = silent
    level = Math.max(0, Math.min(1, v));
    if (ctx && master && playing) master.gain.setTargetAtTime(0.9 * level, ctx.currentTime, 0.12);
  }
  return {
    start, stop, rms, stats, setLevel, sfx, setSfxEnabled,
    get sfxEnabled() { return sfxEnabled; },
    get level() { return level; },
    get playing() { return playing; },
    get loaded() { return !!song; },
    // The one gate the dance checks: MIDI loaded, context running,
    // notes scheduled. Anything less and the video does not play.
    get audible() { return !!(playing && song && ctx && ctx.state === 'running' && level > 0); },
    get ctx() { return ctx; },
    get analyser() { return analyser; },
    get bpm() { return song ? song.bpm : 120; },
    // Strong MIDI accent hits [{t, score, count, low}] in music-position
    // seconds, for beat/accent-synced camera cuts. Empty until loaded.
    get accents() { return song ? song.accents : []; },
    // Seconds since the first note's scheduled start (negative during
    // the short lead-in), so the dance can line its Idle hold and
    // Part 1 entrance up with the music.
    get position() { return ctx && playing ? ctx.currentTime - loopStart : 0; },
    get startedAt() { return loopStart; },
    get song() { return song; },
    ready: load,
  };
}
