/* src/ui/menus_hud.js
 * RTL Arabic Title/Pause/Journal/Map/Settings UI + localStorage save/load.
 * DOM/Canvas only, no external assets.
 */
import { t } from '../data/locale_ar.js';
import { GRAPHICS_PRESETS } from '../core/config.js';

const SAVE_KEY = 'kbs_m4_save_v1';

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

export function createMenusAndHud({ engine, audio, quests, canvas }) {
  const root = document.createElement('div');
  root.id = 'kbs-ui-root';
  root.style.cssText = 'position:fixed;inset:0;z-index:40;pointer-events:none;font-family:Cairo,Tahoma,Segoe UI,sans-serif;';
  document.body.appendChild(root);

  const style = document.createElement('style');
  style.textContent = `
    .kbs-panel{pointer-events:auto;direction:rtl;background:rgba(10,14,24,.86);border:1px solid rgba(217,178,106,.42);color:#f2e7cf;border-radius:14px;box-shadow:0 16px 50px rgba(0,0,0,.45);backdrop-filter: blur(4px);}
    .kbs-btn{display:block;width:100%;text-align:center;margin:8px 0;padding:12px 14px;border-radius:10px;border:1px solid rgba(217,178,106,.35);background:rgba(255,255,255,.04);color:#f2e7cf;font:16px Cairo,Tahoma,sans-serif;cursor:pointer;}
    .kbs-btn:hover,.kbs-btn:focus{background:rgba(217,178,106,.14);outline:none;border-color:rgba(127,230,255,.6);}
    .kbs-btn.small{width:auto;display:inline-block;padding:8px 12px;margin:4px 6px 0 0;font-size:14px;}
    .kbs-title{font-size:38px;color:#f2d79f;margin:0 0 6px 0;text-align:center;}
    .kbs-sub{font-size:14px;color:#c9d7ea;text-align:center;margin-bottom:18px;line-height:1.8;}
    .kbs-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0;}
    .kbs-row label{min-width:140px;font-size:14px;color:#eadfca;}
    .kbs-row input[type=range]{width:220px;}
    .kbs-row select{background:#121a28;color:#f2e7cf;border:1px solid rgba(217,178,106,.35);border-radius:8px;padding:6px 8px;font:14px Cairo,Tahoma,sans-serif;}
    .kbs-overlay{position:absolute;inset:0;display:none;align-items:center;justify-content:center;pointer-events:none;}
    .kbs-overlay.show{display:flex;}
    .kbs-modal{width:min(760px,94vw);max-height:86vh;overflow:auto;padding:22px 22px 18px;}
    .kbs-list{margin:8px 0 0 0;padding:0 18px 0 0;line-height:1.9;}
    .kbs-muted{color:#b9c6d8;font-size:13px;}
    .kbs-map{width:min(760px,92vw);height:min(520px,70vh);background:rgba(7,10,18,.92);border:1px solid rgba(127,230,255,.25);border-radius:10px;position:relative;overflow:hidden;}
    .kbs-map .dot{position:absolute;width:10px;height:10px;border-radius:50%;transform:translate(-50%,-50%);background:#7fe6ff;box-shadow:0 0 10px #7fe6ff;}
    .kbs-map .king{position:absolute;transform:translate(-50%,-50%);color:#e8d9b0;font-size:12px;white-space:nowrap;text-shadow:0 1px 6px #000;}
    .kbs-map .player{background:#f2d79f;box-shadow:0 0 12px #f2d79f;width:12px;height:12px;}
  `;
  document.head.appendChild(style);

  // Title screen
  const titleOverlay = document.createElement('div');
  titleOverlay.className = 'kbs-overlay show';
  titleOverlay.innerHTML = `
    <div class="kbs-panel" style="width:min(520px,92vw);padding:28px 26px;pointer-events:auto;text-align:center;">
      <div class="kbs-title">${t('game_title')}</div>
      <div class="kbs-sub">${t('game_subtitle')}<br><span class="kbs-muted">${t('map_hint')}</span></div>
      <button class="kbs-btn" id="kbs-new">${t('menu_new_game')}</button>
      <button class="kbs-btn" id="kbs-continue">${t('menu_continue')}</button>
      <button class="kbs-btn" id="kbs-settings">${t('menu_settings')}</button>
      <div class="kbs-muted" style="margin-top:14px;">WASD الحركة · F تفاعل · V بصيرة الأثر · 1-4 الأدوات · J السجل · M الخريطة · Esc إيقاف</div>
    </div>`;
  root.appendChild(titleOverlay);

  // Pause/settings/journal/map overlay
  const modalOverlay = document.createElement('div');
  modalOverlay.className = 'kbs-overlay';
  modalOverlay.innerHTML = `<div class="kbs-panel kbs-modal" id="kbs-modal-card"></div>`;
  root.appendChild(modalOverlay);
  const modalCard = modalOverlay.querySelector('#kbs-modal-card');

  const state = {
    mode: 'title', // title | playing | pause | settings | journal | map
    sensitivity: 1.0,
    preset: 'high'
  };

  function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; } }
  function saveGame(manual = false) {
    try {
      const data = {
        v: 1,
        t: Date.now(),
        preset: engine.presetName,
        lutMood: engine.lutMood,
        sensitivity: state.sensitivity,
        audio: audio.getState(),
        quest: quests.getSaveData(),
        player: {
          x: engine.player.pos.x, y: engine.player.feetY, z: engine.player.pos.z,
          yaw: engine.player.yaw, pitch: engine.player.pitch,
          health: engine.player.health, stamina: engine.player.stamina, focus: engine.player.focus
        },
        echoCount: engine.architecture && engine.architecture.state ? Object.values(engine.architecture.state.sixthWorldClues).filter(Boolean).length : 0
      };
      // store discovered/sixth clue/keys minimally
      if (engine.architecture && engine.architecture.state) {
        const s = engine.architecture.state;
        data.world = {
          bellRung: !!s.bellRung,
          gateKeys: { ...s.gateKeys },
          sixthWorldClues: { ...s.sixthWorldClues },
          puzzles: {
            fiveEyed: { ...s.puzzles.fiveEyed, rings: s.puzzles.fiveEyed.rings.slice() },
            solarPrism: { ...s.puzzles.solarPrism, mirrors: s.puzzles.solarPrism.mirrors.slice() },
            phaseTide: { ...s.puzzles.phaseTide }
          }
        };
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      if (manual) showToast(t('save_saved'));
      return true;
    } catch (err) {
      console.warn('[KBS] Save failed', err);
      return false;
    }
  }

  function loadGame(show = true) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) { if (show) showToast(t('save_empty')); return false; }
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return false;
      if (data.preset) engine.applyPreset(data.preset);
      if (Number.isFinite(data.lutMood)) engine.setLutMood(data.lutMood);
      if (Number.isFinite(data.sensitivity)) state.sensitivity = clamp(data.sensitivity, 0.3, 2.0);
      if (data.audio) {
        if (Number.isFinite(data.audio.master)) audio.setMaster(data.audio.master);
        if (Number.isFinite(data.audio.music)) audio.setMusic(data.audio.music);
        if (Number.isFinite(data.audio.sfx)) audio.setSfx(data.audio.sfx);
        if (data.audio.muted && !audio.isMuted()) audio.toggleMute();
        if (!data.audio.muted && audio.isMuted()) audio.toggleMute();
      }
      if (data.quest) quests.applySaveData(data.quest);
      if (data.player && Number.isFinite(data.player.x)) {
        engine.player.pos.set(data.player.x, (data.player.y || 0) + 1.62, data.player.z);
        engine.player.feetY = data.player.y || 0;
        engine.player.vel.set(0, 0, 0);
        if (Number.isFinite(data.player.yaw)) engine.player.yaw = data.player.yaw;
        if (Number.isFinite(data.player.pitch)) engine.player.pitch = data.player.pitch;
        if (Number.isFinite(data.player.health)) engine.player.health = clamp(data.player.health, 0, engine.player.maxHealth);
        if (Number.isFinite(data.player.stamina)) engine.player.stamina = clamp(data.player.stamina, 0, engine.player.maxStamina);
        if (Number.isFinite(data.player.focus)) engine.player.focus = clamp(data.player.focus, 0, engine.player.maxFocus);
        engine.playerController.updateCamera(0.016, engine.camera, engine.terrain);
      }
      if (data.world && engine.architecture && engine.architecture.state) {
        const s = engine.architecture.state;
        const w = data.world;
        if (typeof w.bellRung === 'boolean') s.bellRung = w.bellRung;
        if (w.gateKeys) Object.assign(s.gateKeys, w.gateKeys);
        if (w.sixthWorldClues) Object.assign(s.sixthWorldClues, w.sixthWorldClues);
        if (w.puzzles && w.puzzles.fiveEyed) {
          s.puzzles.fiveEyed.solved = !!w.puzzles.fiveEyed.solved;
          if (Array.isArray(w.puzzles.fiveEyed.rings)) s.puzzles.fiveEyed.rings = w.puzzles.fiveEyed.rings.slice(0,3);
        }
        if (w.puzzles && w.puzzles.solarPrism) {
          s.puzzles.solarPrism.solved = !!w.puzzles.solarPrism.solved;
          if (Array.isArray(w.puzzles.solarPrism.mirrors)) s.puzzles.solarPrism.mirrors = w.puzzles.solarPrism.mirrors.slice(0,3);
        }
        if (w.puzzles && w.puzzles.phaseTide) Object.assign(s.puzzles.phaseTide, w.puzzles.phaseTide);
      }
      if (show) showToast(t('save_loaded'));
      return true;
    } catch (err) {
      console.warn('[KBS] Load failed', err);
      if (show) showToast(t('save_empty'));
      return false;
    }
  }

  function showToast(msg) { if (engine && engine.showToast) engine.showToast(msg); }

  function setMode(mode) {
    state.mode = mode;
    titleOverlay.classList.toggle('show', mode === 'title');
    modalOverlay.classList.toggle('show', mode === 'pause' || mode === 'settings' || mode === 'journal' || mode === 'map');
    engine.setPaused(mode !== 'playing');
    if (mode === 'pause') renderPause();
    if (mode === 'settings') renderSettings();
    if (mode === 'journal') renderJournal();
    if (mode === 'map') renderMap();
    // pointer lock release on menus
    if (mode !== 'playing' && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (mode === 'playing') {
      canvas.focus();
    }
  }

  function startNewGame() {
    quests.reset();
    // reset player to Ash Village
    engine.player.health = engine.player.maxHealth;
    engine.player.stamina = engine.player.maxStamina;
    engine.player.focus = engine.player.maxFocus;
    engine.player.vel.set(0, 0, 0);
    engine.player.yaw = 1.9;
    engine.player.pitch = 0.16;
    engine.playerController.snapToTerrain(-1180, -350);
    engine.applyPreset(state.preset);
    // reset world puzzle state
    if (engine.architecture && engine.architecture.state) {
      const s = engine.architecture.state;
      s.bellRung = false;
      s.gateKeys.first = s.gateKeys.second = s.gateKeys.third = s.gateKeys.fourth = false;
      for (const k of Object.keys(s.sixthWorldClues)) s.sixthWorldClues[k] = false;
      s.puzzles.fiveEyed.solved = false; s.puzzles.fiveEyed.rings = [0,0,0];
      s.puzzles.solarPrism.solved = false; s.puzzles.solarPrism.mirrors = [0,0,0];
      s.puzzles.phaseTide.presentWeight = 0; s.puzzles.phaseTide.memoryWeight = 0; s.puzzles.phaseTide.solved = false;
      // re-show clues
      if (engine.architecture.clues) for (const c of engine.architecture.clues) { c.collected = false; if (c.mesh) c.mesh.visible = true; }
    }
    saveGame(false);
    setMode('playing');
  }

  function continueGame() {
    const ok = loadGame(true);
    if (ok) setMode('playing');
    else showToast(t('save_empty'));
  }

  function renderPause() {
    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${t('btn_resume')}</div>
      <div class="kbs-sub">${t('game_title')}</div>
      <button class="kbs-btn" id="ui-resume">${t('menu_resume')}</button>
      <button class="kbs-btn" id="ui-save">${t('menu_save')}</button>
      <button class="kbs-btn" id="ui-load">${t('menu_load')}</button>
      <button class="kbs-btn" id="ui-settings2">${t('menu_settings')}</button>
      <button class="kbs-btn" id="ui-journal">${t('tab_quests')}</button>
      <button class="kbs-btn" id="ui-map">${t('tab_map')}</button>
      <button class="kbs-btn" id="ui-title">${t('menu_quit_title')}</button>`;
    modalCard.querySelector('#ui-resume').onclick = () => { audio.playUi(); setMode('playing'); };
    modalCard.querySelector('#ui-save').onclick = () => { audio.playUi(); saveGame(true); };
    modalCard.querySelector('#ui-load').onclick = () => { audio.playUi(); loadGame(true); setMode('playing'); };
    modalCard.querySelector('#ui-settings2').onclick = () => { audio.playUi(); setMode('settings'); };
    modalCard.querySelector('#ui-journal').onclick = () => { audio.playUi(); setMode('journal'); };
    modalCard.querySelector('#ui-map').onclick = () => { audio.playUi(); setMode('map'); };
    modalCard.querySelector('#ui-title').onclick = () => { audio.playUi(); saveGame(false); setMode('title'); };
  }

  function renderSettings() {
    const a = audio.getState();
    const presetOptions = Object.keys(GRAPHICS_PRESETS).map((k) => `<option value="${k}" ${engine.presetName===k?'selected':''}>${t('preset_' + k)}</option>`).join('');
    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${t('settings_title')}</div>
      <div class="kbs-row"><label>${t('settings_graphics')}</label><select id="set-preset">${presetOptions}</select></div>
      <div class="kbs-row"><label>${t('settings_master')}</label><input id="set-master" type="range" min="0" max="1" step="0.01" value="${a.master}"></div>
      <div class="kbs-row"><label>${t('settings_music')}</label><input id="set-music" type="range" min="0" max="1" step="0.01" value="${a.music}"></div>
      <div class="kbs-row"><label>${t('settings_sfx')}</label><input id="set-sfx" type="range" min="0" max="1" step="0.01" value="${a.sfx}"></div>
      <div class="kbs-row"><label>${t('settings_mute')}</label><button class="kbs-btn small" id="set-mute">${a.muted ? t('opt_on') : t('opt_off')}</button></div>
      <div class="kbs-row"><label>${t('settings_sensitivity')}</label><input id="set-sens" type="range" min="0.3" max="2" step="0.05" value="${state.sensitivity}"></div>
      <div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-start;">
        <button class="kbs-btn small" id="set-back">${t('settings_back')}</button>
      </div>`;
    modalCard.querySelector('#set-preset').onchange = (e) => { engine.applyPreset(e.target.value); audio.playUi(); };
    modalCard.querySelector('#set-master').oninput = (e) => { audio.setMaster(Number(e.target.value)); };
    modalCard.querySelector('#set-music').oninput = (e) => { audio.setMusic(Number(e.target.value)); };
    modalCard.querySelector('#set-sfx').oninput = (e) => { audio.setSfx(Number(e.target.value)); };
    modalCard.querySelector('#set-mute').onclick = () => { audio.toggleMute(); audio.playUi(); renderSettings(); };
    modalCard.querySelector('#set-sens').oninput = (e) => { state.sensitivity = Number(e.target.value); };
    modalCard.querySelector('#set-back').onclick = () => { audio.playUi(); setMode(state.wasTitleSettings ? 'title' : 'pause'); };
  }

  function renderJournal() {
    const j = quests.getJournalData();
    const completed = j.completed.length ? j.completed.map((n) => `<li>${n}</li>`).join('') : `<li class="kbs-muted">${t('filter_completed')}: 0</li>`;
    const echoes = j.echoes.length ? j.echoes.map((e) => `<li><strong>${t(e.titleKey)}</strong><div class="kbs-muted">${t(e.noteKey)}</div></li>`).join('') : `<li class="kbs-muted">${t('journal_no_echoes')}</li>`;
    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${t('journal_title')}</div>
      <div style="margin-top:10px;"><strong style="color:#f2d79f;">${t('journal_active')}</strong>
        <div style="margin-top:6px;line-height:1.9;">${j.activeTitle ? `${j.activeTitle}<br><span class="kbs-muted">${j.activeObj}</span>` : `<span class="kbs-muted">—</span>`}</div>
      </div>
      <div style="margin-top:14px;"><strong style="color:#f2d79f;">${t('journal_completed')}</strong><ul class="kbs-list">${completed}</ul></div>
      <div style="margin-top:14px;"><strong style="color:#f2d79f;">${t('journal_codex')}</strong><ul class="kbs-list">${echoes}</ul></div>
      <div style="margin-top:16px;"><button class="kbs-btn small" id="journal-back">${t('settings_back')}</button></div>`;
    modalCard.querySelector('#journal-back').onclick = () => { audio.playUi(); setMode('pause'); };
  }

  function renderMap() {
    const px = engine.player.pos.x;
    const pz = engine.player.pos.z;
    // world bounds -2000..2000 map to 0..100%
    const toPct = (x, z) => ({ left: ((x + 2000) / 4000) * 100, top: ((z + 2000) / 4000) * 100 });
    const player = toPct(px, pz);
    const kingdoms = [
      { name: t('kingdom_elora'), x: -1000, z: -300 },
      { name: t('kingdom_varion'), x: 600, z: -1250 },
      { name: t('kingdom_zahir'), x: 1100, z: 600 },
      { name: t('kingdom_miravel'), x: -850, z: 1275 },
      { name: t('kingdom_arcadia'), x: 0, z: -50 }
    ];
    const marks = [
      { name: t('poi_ash_village'), x: -1220, z: -340 },
      { name: t('poi_clocktower'), x: -1040, z: 120 },
      { name: t('poi_guardian_citadel'), x: 360, z: -1275 },
      { name: t('poi_sunken_city'), x: 1495, z: 1045 },
      { name: t('poi_unsinkable_ship'), x: -900, z: 1550 },
      { name: t('poi_heart_spire'), x: 0, z: -10 }
    ];
    const kHtml = kingdoms.map(k => { const p = toPct(k.x, k.z); return `<div class="king" style="left:${p.left}%;top:${p.top}%;">${k.name}</div>`; }).join('');
    const mHtml = marks.map(m => { const p = toPct(m.x, m.z); return `<div class="dot" title="${m.name}" style="left:${p.left}%;top:${p.top}%;"></div>`; }).join('');
    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${t('map_title')}</div>
      <div class="kbs-muted" style="margin-bottom:8px;">${t('map_hint')}</div>
      <div class="kbs-map" id="kbs-mapbox">
        <div style="position:absolute;inset:0;background:
          radial-gradient(circle at 25% 35%, rgba(60,110,70,.25), transparent 30%),
          radial-gradient(circle at 65% 20%, rgba(120,170,220,.18), transparent 28%),
          radial-gradient(circle at 75% 65%, rgba(217,178,106,.18), transparent 30%),
          radial-gradient(circle at 25% 75%, rgba(70,130,180,.18), transparent 28%),
          radial-gradient(circle at 50% 45%, rgba(160,150,210,.16), transparent 18%);"></div>
        ${kHtml}
        ${mHtml}
        <div class="dot player" style="left:${player.left}%;top:${player.top}%;"></div>
      </div>
      <div style="margin-top:10px;" class="kbs-muted">${t('hud_active_quest')}: ${quests.getJournalData().activeTitle || '—'}</div>
      <div style="margin-top:12px;"><button class="kbs-btn small" id="map-back">${t('settings_back')}</button></div>`;
    modalCard.querySelector('#map-back').onclick = () => { audio.playUi(); setMode('pause'); };
  }

  // Title buttons
  titleOverlay.querySelector('#kbs-new').onclick = async () => { await audio.resume(); audio.playUi(); state.wasTitleSettings = false; startNewGame(); };
  titleOverlay.querySelector('#kbs-continue').onclick = async () => { await audio.resume(); audio.playUi(); state.wasTitleSettings = false; continueGame(); };
  titleOverlay.querySelector('#kbs-settings').onclick = async () => { await audio.resume(); audio.playUi(); state.wasTitleSettings = true; setMode('settings'); };

  // Global key handling for menus (capture)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (state.mode === 'playing') {
        if (quests.isActive()) return; // dialogue handles itself / don't pause mid-dialogue
        audio.playUi();
        setMode('pause');
        e.preventDefault();
      } else if (state.mode === 'pause') {
        audio.playUi(); setMode('playing'); e.preventDefault();
      } else if (state.mode === 'settings' || state.mode === 'journal' || state.mode === 'map') {
        audio.playUi(); setMode(state.wasTitleSettings && state.mode === 'settings' ? 'title' : 'pause'); e.preventDefault();
      }
    }
    if (state.mode === 'playing' && !quests.isActive()) {
      if (e.code === 'KeyJ') { audio.playUi(); setMode('journal'); e.preventDefault(); }
      if (e.code === 'KeyM') { audio.playUi(); setMode('map'); e.preventDefault(); }
    }
    // Dialogue inputs
    if (state.mode === 'playing' && quests.isActive()) {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF') { quests.handleAction('advance'); e.preventDefault(); }
      if (e.code === 'ArrowUp' || e.code === 'KeyW') { quests.handleAction('up'); e.preventDefault(); }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') { quests.handleAction('down'); e.preventDefault(); }
      if (e.code === 'Digit1') { quests.handleAction('choice:1'); e.preventDefault(); }
      if (e.code === 'Digit2') { quests.handleAction('choice:2'); e.preventDefault(); }
      if (e.code === 'Digit3') { quests.handleAction('choice:3'); e.preventDefault(); }
      if (e.code === 'Digit4') { quests.handleAction('choice:4'); e.preventDefault(); }
    }
  }, { passive: false });

  // resume audio on first gesture
  const resumeOnce = async () => { await audio.resume(); };
  window.addEventListener('pointerdown', resumeOnce);
  window.addEventListener('keydown', resumeOnce);

  function isGameplayBlocked() {
    return state.mode !== 'playing' || quests.isActive();
  }

  function getSensitivity() { return state.sensitivity; }
  function getMode() { return state.mode; }

  // auto-save timer
  let autosave = 0;
  function update(dt) {
    if (state.mode === 'playing') {
      autosave += dt;
      if (autosave > 45) { autosave = 0; saveGame(false); }
    }
  }

  // expose title at boot: hide old boot screen once start button clicked in main; but we show our own title.
  function showTitle() { state.wasTitleSettings = false; setMode('title'); }

  return {
    setMode,
    showTitle,
    isGameplayBlocked,
    getSensitivity,
    getMode,
    saveGame,
    loadGame,
    update,
    renderJournal,
    renderMap
  };
}
