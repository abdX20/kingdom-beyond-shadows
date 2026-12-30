/* src/audio/procedural_audio.js
 * Procedural Web Audio engine (no external assets).
 * Safe to init/resume on first user gesture.
 */
export function createProceduralAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let musicBus = null;
  let sfxBus = null;
  let muted = false;
  let started = false;
  let musicTimer = 0;
  let step = 0;
  let currentKingdom = 'elora';
  let lastFoot = 0;

  const state = {
    master: 0.72,
    music: 0.42,
    sfx: 0.72
  };

  const scales = {
    elora: [196, 220, 261.63, 293.66, 329.63, 392],
    varion: [174.61, 196, 220, 261.63, 311.13, 349.23],
    zahir: [164.81, 174.61, 207.65, 220, 261.63, 311.13],
    miravel: [146.83, 174.61, 196, 220, 261.63, 293.66],
    arcadia: [196, 246.94, 293.66, 329.63, 392, 493.88]
  };

  function ensure() {
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        master = ctx.createGain();
        musicBus = ctx.createGain();
        sfxBus = ctx.createGain();
        musicBus.connect(master);
        sfxBus.connect(master);
        master.connect(ctx.destination);
        applyVolumes();
      } catch (_) {
        ctx = null;
        master = null;
        return null;
      }
    }
    return ctx;
  }

  function applyVolumes() {
    if (!master) return;
    const now = ctx.currentTime;
    const m = muted ? 0 : state.master;
    master.gain.setTargetAtTime(m, now, 0.05);
    musicBus.gain.setTargetAtTime(state.music, now, 0.08);
    sfxBus.gain.setTargetAtTime(state.sfx, now, 0.05);
  }

  async function resume() {
    const c = ensure();
    if (!c) return false;
    if (c.state === 'suspended') {
      try { await c.resume(); } catch (_) { /* gesture required */ }
    }
    if (c.state === 'running' && !started) {
      started = true;
      try { startMusic(); } catch (_) { /* audio unavailable */ }
    }
    return c.state === 'running';
  }

  // Safe to call on any first user gesture; never throws if audio is suspended/blocked.
  function unlock() { return resume(); }

  function ready() { return !!ctx && ctx.state === 'running'; }
  function now() { return ctx ? ctx.currentTime : 0; }

  function envGain(bus, t0, a = 0.01, d = 0.2, peak = 0.2) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    g.connect(bus);
    return g;
  }

  function oscTone({ bus = sfxBus, type = 'sine', freq = 440, t0 = 0, dur = 0.2, gain = 0.1, detune = 0, slideTo = null }) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = envGain(bus, t0, Math.min(0.03, dur * 0.2), Math.max(0.05, dur * 0.8), gain);
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    if (detune) o.detune.setValueAtTime(detune, t0);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function noiseBurst({ t0 = 0, dur = 0.12, gain = 0.08, hp = 400, lp = 6000, bus = sfxBus }) {
    if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = envGain(bus, t0, 0.005, dur, gain);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(hp, t0);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(lp, t0);
    src.connect(hpf); hpf.connect(lpf); lpf.connect(g);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function startMusic() {
    if (!ctx || musicTimer) return;
    // Drone layer
    const drone = ctx.createOscillator();
    const drone2 = ctx.createOscillator();
    const droneGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    drone.type = 'sine';
    drone2.type = 'triangle';
    drone.frequency.value = 110;
    drone2.frequency.value = 165;
    droneGain.gain.value = 0.028;
    drone.connect(filter); drone2.connect(filter); filter.connect(droneGain); droneGain.connect(musicBus);
    drone.start();
    drone2.start();

    musicTimer = window.setInterval(() => {
      if (!ctx || ctx.state !== 'running' || muted) return;
      const scale = scales[currentKingdom] || scales.elora;
      const t0 = ctx.currentTime + 0.02;
      // soft pentatonic pluck
      const note = scale[(step * 2 + (step % 3)) % scale.length] * (step % 8 === 0 ? 0.5 : 1);
      oscTone({ bus: musicBus, type: step % 4 === 0 ? 'triangle' : 'sine', freq: note, t0, dur: 1.4, gain: step % 4 === 0 ? 0.035 : 0.022 });
      // occasional high shimmer
      if (step % 5 === 0) {
        const hi = scale[(step + 2) % scale.length] * 2;
        oscTone({ bus: musicBus, type: 'sine', freq: hi, t0: t0 + 0.08, dur: 1.8, gain: 0.012 });
      }
      // kingdom tint
      if (currentKingdom === 'varion' && step % 4 === 0) noiseBurst({ t0, dur: 0.5, gain: 0.01, hp: 1200, lp: 5000, bus: musicBus });
      if (currentKingdom === 'zahir' && step % 6 === 0) oscTone({ bus: musicBus, type: 'triangle', freq: 98, t0, dur: 1.2, gain: 0.018, slideTo: 130 });
      if (currentKingdom === 'miravel' && step % 3 === 0) noiseBurst({ t0, dur: 0.8, gain: 0.012, hp: 200, lp: 1200, bus: musicBus });
      step = (step + 1) % 64;
    }, 1800);
  }

  function setKingdom(id) { if (id && scales[id]) currentKingdom = id; }
  function setMaster(v) { state.master = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function setMusic(v) { state.music = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function setSfx(v) { state.sfx = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function toggleMute() { muted = !muted; applyVolumes(); return muted; }
  function isMuted() { return muted; }
  function getState() { return { ...state, muted, ready: !!ctx }; }

  function playUi() { if (!ready()) return; const t0 = now(); oscTone({ type: 'triangle', freq: 660, t0, dur: 0.08, gain: 0.06 }); oscTone({ type: 'sine', freq: 990, t0: t0 + 0.02, dur: 0.06, gain: 0.03 }); }
  function playFootstep(surface = 'stone') {
    if (!ready()) return;
    const t0 = now();
    if (t0 - lastFoot < 0.28) return;
    lastFoot = t0;
    const soft = surface === 'grass' || surface === 'sand';
    noiseBurst({ t0, dur: soft ? 0.09 : 0.05, gain: soft ? 0.04 : 0.055, hp: soft ? 200 : 500, lp: soft ? 1800 : 3500 });
    oscTone({ type: 'sine', freq: soft ? 90 : 130, t0, dur: 0.05, gain: 0.02, slideTo: 60 });
  }

  // Fast, bright blade whoosh for light strikes.
  function playLightWhoosh() {
    if (!ready()) return;
    const t0 = now();
    noiseBurst({ t0, dur: 0.14, gain: 0.11, hp: 1400, lp: 7600 });
    oscTone({ type: 'sawtooth', freq: 1100, t0, dur: 0.13, gain: 0.035, slideTo: 320 });
    oscTone({ type: 'sine', freq: 520, t0, dur: 0.09, gain: 0.02, slideTo: 240 });
  }

  // Deep, wide cleave whoosh with a low resonant sweep for heavy attacks.
  function playHeavyWhoosh() {
    if (!ready()) return;
    const t0 = now();
    noiseBurst({ t0, dur: 0.26, gain: 0.14, hp: 420, lp: 4200 });
    oscTone({ type: 'sawtooth', freq: 640, t0, dur: 0.24, gain: 0.045, slideTo: 140 });
    oscTone({ type: 'triangle', freq: 180, t0, dur: 0.22, gain: 0.06, slideTo: 72 });
  }

  // Melee impact: low body thud plus a short metallic spark ping.
  function playImpact(heavy = false) {
    if (!ready()) return;
    const t0 = now();
    noiseBurst({ t0, dur: heavy ? 0.15 : 0.10, gain: heavy ? 0.16 : 0.12, hp: 130, lp: heavy ? 2600 : 3200 });
    oscTone({ type: 'sine', freq: heavy ? 130 : 160, t0, dur: heavy ? 0.18 : 0.11, gain: heavy ? 0.10 : 0.07, slideTo: 48 });
    oscTone({ type: 'square', freq: heavy ? 110 : 140, t0, dur: 0.07, gain: 0.04, slideTo: 55 });
    // Metallic spark overtones
    oscTone({ type: 'triangle', freq: heavy ? 1480 : 1860, t0: t0 + 0.008, dur: heavy ? 0.22 : 0.14, gain: 0.045, slideTo: heavy ? 980 : 1320 });
    oscTone({ type: 'sine', freq: heavy ? 2960 : 3520, t0: t0 + 0.012, dur: 0.10, gain: 0.022 });
  }

  // Bright metallic resonant chime for Perfect Parry / Perfect Evade.
  function playResonantChime() {
    if (!ready()) return;
    const t0 = now();
    const partials = [880, 1320, 1980, 2640, 3520];
    const gains = [0.055, 0.06, 0.045, 0.028, 0.016];
    for (let i = 0; i < partials.length; i++) {
      oscTone({ type: 'sine', freq: partials[i], t0: t0 + i * 0.006, dur: 0.70 - i * 0.08, gain: gains[i] });
    }
    oscTone({ type: 'triangle', freq: 660, t0, dur: 0.42, gain: 0.03 });
    noiseBurst({ t0, dur: 0.05, gain: 0.05, hp: 2400, lp: 9000 });
  }

  function playSword() { playLightWhoosh(); }
  function playParry() { playResonantChime(); }
  function playHit() { playImpact(false); }
  function playDodge() {
    if (!ready()) return;
    const t0 = now();
    noiseBurst({ t0, dur: 0.18, gain: 0.06, hp: 800, lp: 5000 });
    oscTone({ type: 'sine', freq: 260, t0, dur: 0.16, gain: 0.03, slideTo: 520 });
  }
  function playGadget(slot = 0) {
    if (!ready()) return; const t0 = now();
    const freqs = [523.25, 392, 783.99, 329.63];
    oscTone({ type: 'triangle', freq: freqs[slot] || 440, t0, dur: 0.22, gain: 0.07 });
    oscTone({ type: 'sine', freq: (freqs[slot] || 440) * 1.5, t0: t0 + 0.03, dur: 0.18, gain: 0.035 });
    if (slot === 1) noiseBurst({ t0, dur: 0.08, gain: 0.05, hp: 900, lp: 5000 });
    if (slot === 3) oscTone({ type: 'sine', freq: 220, t0: t0 + 0.05, dur: 0.5, gain: 0.05 });
  }
  function playEcho() { if (!ready()) return; const t0 = now(); oscTone({ type: 'sine', freq: 220, t0, dur: 1.4, gain: 0.05, slideTo: 880 }); oscTone({ type: 'triangle', freq: 440, t0: t0 + 0.1, dur: 1.1, gain: 0.035, slideTo: 1760 }); noiseBurst({ t0, dur: 0.6, gain: 0.02, hp: 1200, lp: 7000, bus: musicBus }); }

  // Subtle resonant fast-travel chime (safe no-op when audio is suspended).
  function playFastTravel() {
    if (!ready()) return;
    const t0 = now();
    oscTone({ type: 'sine', freq: 392, t0, dur: 1.1, gain: 0.045, slideTo: 784 });
    oscTone({ type: 'triangle', freq: 784, t0: t0 + 0.04, dur: 0.9, gain: 0.03, slideTo: 1176 });
    oscTone({ type: 'sine', freq: 1176, t0: t0 + 0.12, dur: 0.7, gain: 0.018 });
    noiseBurst({ t0, dur: 0.25, gain: 0.012, hp: 1800, lp: 8000, bus: musicBus });
  }
  function playQuest() { if (!ready()) return; const t0 = now(); [392, 523.25, 659.25].forEach((f, i) => oscTone({ type: 'sine', freq: f, t0: t0 + i * 0.09, dur: 0.28, gain: 0.05 })); }

  return {
    resume, unlock, ensure, ready, setKingdom,
    setMaster, setMusic, setSfx, toggleMute, isMuted, getState,
    playUi, playFootstep, playLightWhoosh, playHeavyWhoosh, playImpact, playResonantChime,
    playSword, playParry, playHit, playDodge, playGadget, playEcho, playFastTravel, playQuest
  };
}
