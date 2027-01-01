/* src/audio/procedural_audio.js
 * Procedural Web Audio engine (no external assets, zero network calls).
 * Safe to init/resume on first user gesture.
 * - Persistent crossfading per-kingdom ambient beds (reused gain/filter/LFO nodes).
 * - Surface-aware procedural footsteps (wood / snow / sand / stone / grass).
 * - One-shot SFX chains stop and disconnect themselves cleanly via a shared handler.
 */
export function createProceduralAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let musicBus = null;
  let sfxBus = null;
  let ambienceBus = null;
  let noiseBuffer = null;
  let muted = false;
  let started = false;
  let ambienceStarted = false;
  let musicTimer = 0;
  let step = 0;
  let currentKingdom = 'elora';
  let lastFoot = 0;

  // Persistent nodes for the ambient/music beds; disposed only on Engine.dispose().
  const persistentNodes = [];
  const ambienceLayers = Object.create(null);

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
        // One shared 2-second white-noise buffer for every burst and ambient bed.
        const frames = Math.floor(ctx.sampleRate * 2);
        noiseBuffer = ctx.createBuffer(1, frames, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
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
    if (ambienceBus) ambienceBus.gain.setTargetAtTime(muted ? 0 : 0.62, now, 0.08);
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

  // Shared onended handler: disconnects every node in a finished one-shot chain.
  // No per-event closures and no lingering Web Audio node references.
  function onOneShotEnded() {
    const chain = this._kbsChain;
    if (!chain) return;
    for (let i = 0; i < chain.length; i++) {
      try { chain[i].disconnect(); } catch (_) { /* already disconnected */ }
    }
    this._kbsChain = null;
    this.onended = null;
  }

  function trackOneShot(source, nodes) {
    source._kbsChain = nodes;
    source.onended = onOneShotEnded;
  }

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
    trackOneShot(o, [o, g]);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function noiseBurst({ t0 = 0, dur = 0.12, gain = 0.08, hp = 400, lp = 6000, q = 0.7, attack = 0.005, bus = sfxBus }) {
    if (!ctx || !noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const g = envGain(bus, t0, attack, dur, gain);
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.setValueAtTime(hp, t0);
    hpf.Q.value = q;
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(lp, t0);
    src.connect(hpf); hpf.connect(lpf); lpf.connect(g);
    const maxOffset = Math.max(0.01, noiseBuffer.duration - dur - 0.1);
    const offset = Math.random() * maxOffset;
    trackOneShot(src, [src, hpf, lpf, g]);
    src.start(t0, offset);
    src.stop(t0 + attack + dur + 0.03);
  }

  // ---------------------------------------------------------------------------
  // Persistent per-kingdom ambient beds (created once after gesture unlock).
  // All beds share one looping noise source; setKingdom() only ramps their gains.
  // Routed through ambienceBus -> musicBus so Music/Master volume and Mute apply.
  // ---------------------------------------------------------------------------
  function makeLfo(rate, amount, target) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.value = amount;
    o.connect(depth);
    depth.connect(target);
    o.start();
    persistentNodes.push(o, depth);
    return o;
  }

  function makeTone(freq, type, gain, target) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g);
    g.connect(target);
    o.start();
    persistentNodes.push(o, g);
    return o;
  }

  function makeNoiseBranch(noiseSrc, out, filters, gainVal) {
    let node = noiseSrc;
    let firstFilter = null;
    for (let i = 0; i < filters.length; i++) {
      const spec = filters[i];
      const f = ctx.createBiquadFilter();
      f.type = spec.type;
      f.frequency.value = spec.freq;
      if (spec.q !== undefined) f.Q.value = spec.q;
      node.connect(f);
      node = f;
      if (firstFilter === null) firstFilter = f;
      persistentNodes.push(f);
    }
    const g = ctx.createGain();
    g.gain.value = gainVal;
    node.connect(g);
    g.connect(out);
    persistentNodes.push(g);
    return { filter: firstFilter, gain: g };
  }

  function startAmbience() {
    if (!ctx || ambienceStarted || !noiseBuffer) return;
    ambienceStarted = true;
    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = muted ? 0 : 0.62;
    ambienceBus.connect(musicBus);
    persistentNodes.push(ambienceBus);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;
    noiseSrc.start();
    persistentNodes.push(noiseSrc);

    const addLayer = (id, build) => {
      const out = ctx.createGain();
      out.gain.value = id === currentKingdom ? 1 : 0;
      out.connect(ambienceBus);
      ambienceLayers[id] = out;
      persistentNodes.push(out);
      build(out);
    };

    // Elora: soft forest breeze + faint warm chime harmonic.
    addLayer('elora', (out) => {
      const breeze = makeNoiseBranch(noiseSrc, out, [{ type: 'lowpass', freq: 640, q: 0.6 }], 0.055);
      makeLfo(0.085, 240, breeze.filter.frequency);
      makeLfo(0.06, 0.018, breeze.gain.gain);
      const harm = ctx.createGain();
      harm.gain.value = 0.007;
      harm.connect(out);
      persistentNodes.push(harm);
      makeTone(392.0, 'sine', 1.0, harm);
      makeTone(587.33, 'sine', 0.55, harm);
      makeLfo(0.045, 0.004, harm.gain.gain);
    });

    // Varion: cold whistling high-altitude wind filter + airy hiss.
    addLayer('varion', (out) => {
      const wind = makeNoiseBranch(noiseSrc, out, [{ type: 'bandpass', freq: 1050, q: 3.0 }], 0.075);
      makeLfo(0.13, 520, wind.filter.frequency);
      makeLfo(0.09, 0.026, wind.gain.gain);
      makeNoiseBranch(noiseSrc, out, [{ type: 'highpass', freq: 2800, q: 0.7 }], 0.020);
    });

    // Zahir: dry desert wind + warm low desert fifth drone.
    addLayer('zahir', (out) => {
      const desert = makeNoiseBranch(noiseSrc, out, [{ type: 'bandpass', freq: 460, q: 1.15 }], 0.066);
      makeLfo(0.07, 170, desert.filter.frequency);
      makeLfo(0.05, 0.022, desert.gain.gain);
      makeTone(98.0, 'sine', 0.015, out);
      makeTone(147.0, 'sine', 0.010, out);
    });

    // Miravel: gentle slow LFO ocean wave swell + low surf rumble.
    addLayer('miravel', (out) => {
      const wave = makeNoiseBranch(noiseSrc, out, [{ type: 'lowpass', freq: 900, q: 0.8 }], 0.052);
      makeLfo(0.10, 420, wave.filter.frequency);
      makeLfo(0.11, 0.032, wave.gain.gain);
      makeNoiseBranch(noiseSrc, out, [{ type: 'lowpass', freq: 200, q: 0.7 }], 0.030);
    });

    // Arcadia: ethereal crystalline harmonic pad + faint high air.
    addLayer('arcadia', (out) => {
      const breath = ctx.createGain();
      breath.gain.value = 0.85;
      breath.connect(out);
      persistentNodes.push(breath);
      makeLfo(0.05, 0.15, breath.gain.gain);
      makeTone(293.66, 'sine', 0.011, breath);
      makeTone(440.0, 'triangle', 0.006, breath);
      makeTone(587.33, 'sine', 0.007, breath);
      makeTone(880.0, 'sine', 0.0035, breath);
      makeNoiseBranch(noiseSrc, out, [{ type: 'highpass', freq: 3400, q: 0.7 }], 0.012);
    });
  }

  function startMusic() {
    if (!ctx || musicTimer) return;
    // Persistent low drone layer.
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
    persistentNodes.push(drone, drone2, filter, droneGain);

    startAmbience();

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

  // Called on kingdom change only (render loop short-circuits when id is unchanged).
  function setKingdom(id) {
    if (!id || !scales[id] || id === currentKingdom) return;
    currentKingdom = id;
    if (!ctx || !ambienceStarted) return;
    const now = ctx.currentTime;
    for (const key in ambienceLayers) {
      ambienceLayers[key].gain.setTargetAtTime(key === id ? 1 : 0, now, 0.65);
    }
  }

  function setMaster(v) { state.master = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function setMusic(v) { state.music = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function setSfx(v) { state.sfx = Math.max(0, Math.min(1, v)); applyVolumes(); }
  function toggleMute() { muted = !muted; applyVolumes(); return muted; }
  function isMuted() { return muted; }
  function getState() { return { ...state, muted, ready: !!ctx }; }

  function playUi() { if (!ready()) return; const t0 = now(); oscTone({ type: 'triangle', freq: 660, t0, dur: 0.08, gain: 0.06 }); oscTone({ type: 'sine', freq: 990, t0: t0 + 0.02, dur: 0.06, gain: 0.03 }); }

  // Surface-aware footsteps: wood / snow / sand / stone / grass (default).
  function playFootstep(surface = 'grass', sprint = false) {
    if (!ready()) return;
    const t0 = now();
    if (t0 - lastFoot < (sprint ? 0.19 : 0.28)) return;
    lastFoot = t0;
    const jitter = 0.92 + Math.random() * 0.16;
    const boost = sprint ? 1.18 : 1.0;

    if (surface === 'wood') {
      // Warm hollow woody knock on Miravel's sea bridge and wooden docks.
      oscTone({ type: 'triangle', freq: 215 * jitter, t0, dur: 0.095, gain: 0.052 * boost * jitter, slideTo: 138 * jitter });
      oscTone({ type: 'sine', freq: 430 * jitter, t0: t0 + 0.004, dur: 0.055, gain: 0.022 * boost });
      noiseBurst({ t0, dur: 0.042, gain: 0.032 * boost, hp: 320, lp: 1900, q: 1.4 });
    } else if (surface === 'snow') {
      // Crisp high-passed crunch burst in Varion.
      noiseBurst({ t0, dur: 0.13, gain: 0.072 * boost * jitter, hp: 2200, lp: 9500, q: 0.9, attack: 0.004 });
      noiseBurst({ t0: t0 + 0.032, dur: 0.065, gain: 0.026 * boost, hp: 3200, lp: 11000, attack: 0.006 });
      oscTone({ type: 'sine', freq: 105 * jitter, t0, dur: 0.05, gain: 0.013 * boost, slideTo: 60 });
    } else if (surface === 'sand') {
      // Soft filtered rustle/shhh across Zahir's dunes.
      noiseBurst({ t0, dur: 0.15, gain: 0.052 * boost * jitter, hp: 700, lp: 3000, attack: 0.018 });
      oscTone({ type: 'sine', freq: 78 * jitter, t0, dur: 0.06, gain: 0.010 * boost, slideTo: 52 });
    } else if (surface === 'stone') {
      // Tight resonant tap on Arcadian marble and stone plazas.
      noiseBurst({ t0, dur: 0.042, gain: 0.042 * boost, hp: 1200, lp: 5200, q: 1.1 });
      oscTone({ type: 'triangle', freq: 720 * jitter, t0, dur: 0.075, gain: 0.028 * boost * jitter, slideTo: 560 * jitter });
      oscTone({ type: 'sine', freq: 135 * jitter, t0, dur: 0.05, gain: 0.028 * boost, slideTo: 75 });
    } else {
      // Grass / dirt: soft muted thud (Elora & natural terrain default).
      noiseBurst({ t0, dur: 0.085, gain: 0.042 * boost * jitter, hp: 160, lp: 1400, attack: 0.008 });
      oscTone({ type: 'sine', freq: 92 * jitter, t0, dur: 0.06, gain: 0.021 * boost * jitter, slideTo: 55 });
    }
  }

  // Soft airy whoosh + chime on Magic Carpet summon / dismount.
  function playCarpet(summoning = true) {
    if (!ready()) return;
    const t0 = now();
    noiseBurst({ t0, dur: 0.42, gain: 0.055, hp: 350, lp: 4200, attack: 0.09 });
    noiseBurst({ t0: t0 + 0.06, dur: 0.32, gain: 0.022, hp: 1800, lp: 8500, attack: 0.06 });
    if (summoning) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const gains = [0.032, 0.028, 0.024, 0.018];
      for (let i = 0; i < notes.length; i++) {
        oscTone({ type: 'sine', freq: notes[i], t0: t0 + i * 0.055, dur: 0.55, gain: gains[i] });
      }
      oscTone({ type: 'triangle', freq: 196, t0, dur: 0.55, gain: 0.024, slideTo: 392 });
    } else {
      const notes = [783.99, 659.25, 523.25];
      const gains = [0.028, 0.024, 0.020];
      for (let i = 0; i < notes.length; i++) {
        oscTone({ type: 'sine', freq: notes[i], t0: t0 + i * 0.05, dur: 0.42, gain: gains[i] });
      }
      oscTone({ type: 'triangle', freq: 392, t0, dur: 0.45, gain: 0.020, slideTo: 196 });
    }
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

  // Bright, crisp metallic resonant ring for Perfect Parry / Perfect Evade.
  function playResonantChime() {
    if (!ready()) return;
    const t0 = now();
    const partials = [880, 1320, 1980, 2640, 3520];
    const gains = [0.055, 0.06, 0.045, 0.028, 0.016];
    for (let i = 0; i < partials.length; i++) {
      oscTone({ type: 'sine', freq: partials[i], t0: t0 + i * 0.006, dur: 0.70 - i * 0.08, gain: gains[i] });
    }
    // Crisper inharmonic steel strike + sharp high-band transient.
    oscTone({ type: 'triangle', freq: 2816, t0: t0 + 0.002, dur: 0.18, gain: 0.032, slideTo: 2640 });
    oscTone({ type: 'sine', freq: 4224, t0: t0 + 0.004, dur: 0.12, gain: 0.018 });
    oscTone({ type: 'triangle', freq: 660, t0, dur: 0.42, gain: 0.03 });
    noiseBurst({ t0, dur: 0.035, gain: 0.055, hp: 3800, lp: 11000, q: 1.2 });
  }

  function playSword() { playLightWhoosh(); }
  function playParry() { playResonantChime(); }
  function playPerfectParry() { playResonantChime(); }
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

  function dispose() {
    if (musicTimer) { window.clearInterval(musicTimer); musicTimer = 0; }
    for (let i = 0; i < persistentNodes.length; i++) {
      try { persistentNodes[i].stop(); } catch (_) { /* Gain/Filter has no stop */ }
      try { persistentNodes[i].disconnect(); } catch (_) { /* already disconnected */ }
    }
    persistentNodes.length = 0;
    for (const key in ambienceLayers) delete ambienceLayers[key];
    if (ctx) { try { ctx.close(); } catch (_) { /* context already closed */ } }
    ctx = null;
    noiseBuffer = null;
    ambienceBus = null;
    started = false;
    ambienceStarted = false;
  }

  return {
    resume, unlock, ensure, ready, setKingdom, dispose,
    setMaster, setMusic, setSfx, toggleMute, isMuted, getState,
    playUi, playFootstep, playCarpet, playLightWhoosh, playHeavyWhoosh, playImpact, playResonantChime,
    playSword, playParry, playPerfectParry, playHit, playDodge, playGadget, playEcho, playFastTravel, playQuest
  };
}
