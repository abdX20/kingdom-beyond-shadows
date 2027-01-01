/* src/ui/menus_hud.js
 * RTL Arabic Title/Pause/Journal/Map/Settings UI + localStorage save/load.
 * DOM/Canvas only, no external assets.
 */
import { t } from '../data/locale_ar.js';
import { ACTIONS, GRAPHICS_PRESETS, KEYBINDINGS } from '../core/config.js';
import { FAST_TRAVEL_DESTINATIONS } from '../core/fast_travel.js';

const SAVE_KEY = 'kbs_m4_save_v1';

// Controls guide is derived from the real KEYBINDINGS / ACTION_LIST tables.
const KEY_LABELS = Object.freeze({
  Mouse0: 'key_mouse_left',
  Mouse0Hold: 'key_mouse_hold',
  Mouse1: 'key_mouse_right',
  Mouse2: 'key_mouse_middle',
  ShiftLeft: 'key_shift',
  ShiftRight: 'key_shift',
  ControlLeft: 'key_ctrl',
  KeyC: 'key_c',
  ControlRight: 'key_ctrl',
  Space: 'key_space',
  Tab: 'key_tab',
  Escape: 'key_esc',
  ArrowUp: 'key_arrow_up',
  ArrowDown: 'key_arrow_down',
  ArrowLeft: 'key_arrow_left',
  ArrowRight: 'key_arrow_right'
});

const CONTROL_GROUPS = Object.freeze([
  Object.freeze({
    cat: 'controls_cat_movement',
    rows: Object.freeze([
      Object.freeze({ labelKey: 'controls_move', actions: ['moveForward', 'moveLeft', 'moveBackward', 'moveRight'] }),
      Object.freeze({ labelKey: 'controls_sprint', actions: ['sprint'] }),
      Object.freeze({ labelKey: 'controls_jump', actions: ['jump'] }),
      Object.freeze({ labelKey: 'controls_crouch', actions: ['crouch'] })
    ])
  }),
  Object.freeze({
    cat: 'controls_cat_combat',
    rows: Object.freeze([
      Object.freeze({ labelKey: 'controls_light', actions: ['lightAttack'] }),
      Object.freeze({ labelKey: 'controls_heavy', actions: ['heavyAttack'] }),
      Object.freeze({ labelKey: 'controls_parry', actions: ['parry'] }),
      Object.freeze({ labelKey: 'controls_dodge', actions: ['dodge'] }),
      Object.freeze({ labelKey: 'controls_lockon', actions: ['lockOn'] })
    ])
  }),
  Object.freeze({
    cat: 'controls_cat_echo',
    rows: Object.freeze([
      Object.freeze({ labelKey: 'controls_interact', actions: ['interact'] }),
      Object.freeze({ labelKey: 'controls_echo', actions: ['echoVision'] }),
      Object.freeze({ labelKey: 'controls_burst', actions: ['memoryBurst'] }),
      Object.freeze({ labelKey: 'controls_select_gadget', actions: ['gadget1', 'gadget2', 'gadget3', 'gadget4'] }),
      Object.freeze({ labelKey: 'controls_use_gadget', actions: ['useGadget'] }),
      Object.freeze({ labelKey: 'controls_heal', actions: ['heal'] }),
      Object.freeze({ labelKey: 'controls_tonic', actions: ['focusTonic'] })
    ])
  }),
  Object.freeze({
    cat: 'controls_cat_ui',
    rows: Object.freeze([
      Object.freeze({ labelKey: 'controls_map', actions: ['map'] }),
      Object.freeze({ labelKey: 'controls_journal', actions: ['journal'] }),
      Object.freeze({ labelKey: 'controls_guide', actions: ['controlsGuide'] }),
      Object.freeze({ labelKey: 'controls_photo', actions: ['photoMode'] }),
      Object.freeze({ labelKey: 'controls_profiler', actions: ['profiler'] }),
      Object.freeze({ labelKey: 'controls_pause', actions: ['pause'] }),
      Object.freeze({ labelKey: 'controls_lut', actions: ['lutMood1', 'lutMood2', 'lutMood3', 'lutMood4'] })
    ])
  })
]);

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

function keyLabel(code) {
  const localeKey = KEY_LABELS[code];
  if (localeKey) return t(localeKey);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

function formatRowKeys(row, compact) {
  const out = [];
  for (let i = 0; i < row.actions.length; i++) {
    const action = row.actions[i];
    if (!(action in ACTIONS)) continue;
    const codes = KEYBINDINGS[action] || [];
    if (compact && row.actions.length > 1 && codes.length) {
      const label = keyLabel(codes[0]);
      if (out.indexOf(label) === -1) out.push(label);
    } else {
      for (let j = 0; j < codes.length; j++) {
        const label = keyLabel(codes[j]);
        if (out.indexOf(label) === -1) out.push(label);
      }
    }
  }
  return out.join(' / ');
}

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
    .kbs-map-layout{display:flex;gap:14px;align-items:stretch;flex-wrap:wrap;direction:rtl;}
    .kbs-map{flex:1 1 420px;min-width:min(420px,92vw);height:min(520px,68vh);background:rgba(7,10,18,.92);border:1px solid rgba(127,230,255,.25);border-radius:10px;position:relative;overflow:hidden;}
    .kbs-map .dot{position:absolute;left:50%;top:50%;width:10px;height:10px;border-radius:50%;transform:translate(-50%,-50%);background:#7fe6ff;box-shadow:0 0 10px #7fe6ff;transition:transform .12s ease, box-shadow .12s ease, background .12s ease;}
    .kbs-map .king{position:absolute;transform:translate(-50%,-50%);color:#e8d9b0;font-size:12px;white-space:nowrap;text-shadow:0 1px 6px #000;pointer-events:none;}
    .kbs-map .player{background:#f2d79f;box-shadow:0 0 12px #f2d79f;width:12px;height:12px;}
    .kbs-map .quest{position:absolute;width:14px;height:14px;transform:translate(-50%,-50%) rotate(45deg);background:#ffd97a;box-shadow:0 0 16px #ffd97a,0 0 28px rgba(255,217,122,.6);border:1px solid #fff4d6;animation:kbs-map-pulse 1.2s ease-in-out infinite;}
    .kbs-map .quest-label{position:absolute;transform:translate(-50%,-160%);color:#ffe9b0;font-size:11px;white-space:nowrap;text-shadow:0 1px 6px #000;}
    .kbs-map .arrow{position:absolute;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:14px solid #f2d79f;transform-origin:50% 72%;filter:drop-shadow(0 0 6px #f2d79f);pointer-events:none;}
    .kbs-map .north{position:absolute;top:6px;left:50%;transform:translateX(-50%);color:#f2d79f;font-size:12px;font-weight:700;text-shadow:0 1px 6px #000;pointer-events:none;}
    .kbs-map-mark{position:absolute;width:26px;height:26px;border:0;padding:0;margin:0;background:transparent;border-radius:50%;transform:translate(-50%,-50%);cursor:pointer;z-index:3;}
    .kbs-map-mark .label{position:absolute;left:50%;top:calc(100% + 2px);transform:translateX(-50%);color:#c8d9ec;font-size:10px;white-space:nowrap;text-shadow:0 1px 5px #000;pointer-events:none;}
    .kbs-map-mark:hover .dot,.kbs-map-mark:focus-visible .dot{background:#fff4bf;box-shadow:0 0 14px #7fe6ff,0 0 28px rgba(127,230,255,.85);transform:translate(-50%,-50%) scale(1.45);}
    .kbs-map-mark:hover .label,.kbs-map-mark:focus-visible .label{color:#fff4d6;}
    .kbs-map-mark:focus-visible{outline:1px solid rgba(127,230,255,.8);outline-offset:2px;}
    .kbs-map-tip{position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);background:rgba(8,12,21,.96);color:#f2e7cf;border:1px solid rgba(127,230,255,.35);border-radius:8px;padding:6px 9px;font-size:11px;line-height:1.6;white-space:nowrap;opacity:0;pointer-events:none;box-shadow:0 8px 18px rgba(0,0,0,.35);transition:opacity .12s ease;direction:rtl;text-align:right;z-index:4;}
    .kbs-map-mark.is-below .kbs-map-tip{bottom:auto;top:calc(100% + 4px);}
    .kbs-map-mark.tip-start .kbs-map-tip{left:0;transform:none;}
    .kbs-map-mark.tip-end .kbs-map-tip{left:auto;right:0;transform:none;}
    .kbs-map-tip-action{color:#7fe6ff;}
    .kbs-map-mark:hover .kbs-map-tip,.kbs-map-mark:focus-visible .kbs-map-tip{opacity:1;}
    .kbs-travel-list{width:min(280px,100%);min-width:220px;display:flex;flex-direction:column;gap:6px;max-height:min(520px,68vh);overflow:auto;padding:2px;direction:rtl;}
    .kbs-travel-head{color:#f2d79f;font-size:14px;font-weight:700;padding:4px 2px 8px;border-bottom:1px solid rgba(217,178,106,.28);margin-bottom:2px;text-align:right;}
    .kbs-travel-item{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:9px 10px;border-radius:9px;border:1px solid rgba(127,230,255,.16);background:rgba(255,255,255,.03);color:#f2e7cf;font:13px Cairo,Tahoma,sans-serif;cursor:pointer;text-align:right;}
    .kbs-travel-item:hover,.kbs-travel-item:focus-visible{background:rgba(127,230,255,.1);border-color:rgba(127,230,255,.55);outline:none;}
    .kbs-travel-item.is-here{border-color:rgba(242,215,159,.5);}
    .kbs-travel-name{color:#f2e7cf;}
    .kbs-travel-dist{color:#9fdcff;font-size:12px;white-space:nowrap;direction:ltr;}
    .kbs-ctrl-group{margin:10px 0 12px;}
    .kbs-ctrl-cat{color:#f2d79f;font-size:13px;font-weight:700;border-bottom:1px solid rgba(217,178,106,.28);padding-bottom:4px;margin-bottom:6px;}
    .kbs-ctrl-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:3px 0;font-size:13px;}
    .kbs-ctrl-keys{color:#7fe6ff;font-family:Consolas,monospace;font-size:12px;text-align:left;direction:ltr;white-space:nowrap;}
    .kbs-ctrl-name{color:#f2e7cf;text-align:right;}
    .kbs-ctrl-note{font-size:11px;color:#b9c6d8;line-height:1.7;margin-top:4px;}
    .kbs-ctrl-compact .kbs-ctrl-row{padding:2px 0;font-size:12px;}
    @keyframes kbs-map-pulse{0%,100%{box-shadow:0 0 12px #ffd97a;}50%{box-shadow:0 0 24px #ffd97a,0 0 36px rgba(255,217,122,.75);}}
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
      <div class="kbs-muted" style="margin-top:14px;line-height:2;">${t('title_key_hints')}</div>
    </div>`;
  root.appendChild(titleOverlay);

  // Pause/settings/journal/map overlay
  const modalOverlay = document.createElement('div');
  modalOverlay.className = 'kbs-overlay';
  modalOverlay.innerHTML = `<div class="kbs-panel kbs-modal" id="kbs-modal-card"></div>`;
  root.appendChild(modalOverlay);
  const modalCard = modalOverlay.querySelector('#kbs-modal-card');

  const state = {
    mode: 'title', // title | playing | pause | settings | journal | map | controls
    sensitivity: 1.0,
    preset: 'high',
    compactControls: false,
    controlsFrom: 'pause'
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

  function requestLock() {
    if (document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
    try {
      const result = canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) {
      // Pointer lock may be unavailable in embedded/headless contexts.
    }
  }

  function setMode(mode) {
    state.mode = mode;
    titleOverlay.classList.toggle('show', mode === 'title');
    modalOverlay.classList.toggle('show', mode === 'pause' || mode === 'settings' ||
      mode === 'journal' || mode === 'map' || mode === 'controls');
    engine.setPaused(mode !== 'playing');
    if (mode === 'pause') renderPause();
    if (mode === 'settings') renderSettings();
    if (mode === 'journal') renderJournal();
    if (mode === 'map') renderMap();
    if (mode === 'controls') renderControls(state.compactControls);
    // pointer lock release on menus
    if (mode !== 'playing' && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (_) {}
    }
    if (mode === 'playing') {
      canvas.focus();
    }
  }

  function resumePlay() {
    setMode('playing');
    requestLock();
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
    resumePlay();
  }

  function continueGame() {
    const ok = loadGame(true);
    if (ok) resumePlay();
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
      <button class="kbs-btn" id="ui-controls">${t('tab_controls')}</button>
      <button class="kbs-btn" id="ui-title">${t('menu_quit_title')}</button>`;
    modalCard.querySelector('#ui-resume').onclick = () => { audio.playUi(); resumePlay(); };
    modalCard.querySelector('#ui-save').onclick = () => { audio.playUi(); saveGame(true); };
    modalCard.querySelector('#ui-load').onclick = () => { audio.playUi(); loadGame(true); resumePlay(); };
    modalCard.querySelector('#ui-settings2').onclick = () => { audio.playUi(); setMode('settings'); };
    modalCard.querySelector('#ui-journal').onclick = () => { audio.playUi(); setMode('journal'); };
    modalCard.querySelector('#ui-map').onclick = () => { audio.playUi(); setMode('map'); };
    modalCard.querySelector('#ui-controls').onclick = () => {
      audio.playUi();
      state.compactControls = false;
      state.controlsFrom = 'pause';
      setMode('controls');
    };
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

  // KBS_BATCH4_JOURNAL_V1: Comprehensive Arabic RTL Journal (Quests, 5 Shards + hints, Puzzles, Trust & Echoes)
  function renderJournal() {
    const j = quests.getJournalData();
    const archState = engine && engine.architecture && engine.architecture.state ? engine.architecture.state : null;
    const clues = (archState && archState.sixthWorldClues) || {};
    const puzzles = (archState && archState.puzzles) || {};

    const shardDefs = [
      { key: 'elora',   name: '\u0625\u064a\u0644\u0648\u0631\u0627',   hint: '\u0627\u0642\u0631\u0639 \u0627\u0644\u062c\u0631\u0633 \u0627\u0644\u062e\u0627\u0645\u0633 \u0639\u0646\u062f \u0628\u0631\u062c \u0627\u0644\u0633\u0627\u0639\u0629 \u062b\u0645 \u062a\u0641\u0642\u0651\u062f \u0627\u0644\u0645\u0643\u0627\u0646' },
      { key: 'varion',  name: '\u0641\u0627\u0631\u064a\u0648\u0646',   hint: '\u062f\u0627\u062e\u0644 \u0643\u0647\u0641 \u0643\u0645\u0627\u0644 \u0627\u0644\u062c\u0644\u064a\u062f\u064a \u0642\u0631\u0628 \u0642\u0644\u0639\u0629 \u0627\u0644\u062d\u0631\u0627\u0633' },
      { key: 'zahir',   name: '\u0632\u0627\u0647\u064a\u0631',          hint: '\u0628\u064a\u0646 \u0623\u0639\u0645\u062f\u0629 \u0627\u0644\u0645\u062f\u064a\u0646\u0629 \u0627\u0644\u063a\u0627\u0631\u0642\u0629 \u062a\u062d\u062a \u0627\u0644\u0631\u0645\u0627\u0644' },
      { key: 'miravel', name: '\u0645\u064a\u0631\u0627\u0641\u064a\u0644', hint: '\u0639\u0628\u0631 \u0627\u0644\u062c\u0633\u0631 \u0627\u0644\u062e\u0634\u0628\u064a \u0627\u0644\u0645\u0636\u0627\u0621 \u0645\u0646 \u0645\u064a\u0646\u0627\u0621 \u0627\u0644\u0644\u0647\u0628 \u0627\u0644\u0623\u0632\u0631\u0642' },
      { key: 'arcadia', name: '\u0623\u0631\u0643\u0627\u062f\u064a\u0627', hint: '\u0642\u0631\u0628 \u062e\u0632\u0646\u0629 \u062c\u0644\u0627\u0644 \u0648\u0627\u0644\u0623\u0631\u0634\u064a\u0641 \u0627\u0644\u0643\u0628\u064a\u0631' }
    ];
    let foundShards = 0;
    const shardsHtml = shardDefs.map((s) => {
      const ok = Boolean(clues[s.key]);
      if (ok) foundShards++;
      return `<li style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
        <span><strong style="color:${ok ? '#7fe6a8' : '#f2d79f'};">${ok ? '\u2713 ' : '\u25cb '}${s.name}</strong></span>
        <span class="kbs-muted" style="font-size:12px;text-align:left;">${ok ? '\u062a\u0645 \u0627\u0644\u0639\u062b\u0648\u0631 \u0639\u0644\u064a\u0647\u0627' : s.hint}</span>
      </li>`;
    }).join('');

    const puzzleDefs = [
      { ok: Boolean(puzzles.fiveEyed && puzzles.fiveEyed.solved), name: '\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0639\u064a\u0648\u0646 \u0627\u0644\u062e\u0645\u0633 (\u0625\u064a\u0644\u0648\u0631\u0627)' },
      { ok: Boolean(puzzles.acousticChimes && puzzles.acousticChimes.solved), name: '\u0623\u062c\u0631\u0627\u0633 \u0642\u0644\u0639\u0629 \u0627\u0644\u062d\u0631\u0627\u0633 (\u0641\u0627\u0631\u064a\u0648\u0646)' },
      { ok: Boolean(puzzles.solarPrism && puzzles.solarPrism.solved), name: '\u0645\u0631\u0627\u064a\u0627 \u0627\u0644\u0645\u062f\u064a\u0646\u0629 \u0627\u0644\u063a\u0627\u0631\u0642\u0629 (\u0632\u0627\u0647\u064a\u0631)' },
      { ok: Boolean(puzzles.phaseTide && puzzles.phaseTide.solved), name: '\u0644\u063a\u0632 \u0627\u0644\u0645\u062f\u0651 \u0627\u0644\u0637\u0648\u0631\u064a (\u0645\u064a\u0631\u0627\u0641\u064a\u0644)' },
      { ok: Boolean(archState && archState.bellRung), name: '\u0627\u0644\u062c\u0631\u0633 \u0627\u0644\u062e\u0627\u0645\u0633 (\u0628\u0631\u062c \u0627\u0644\u0633\u0627\u0639\u0629)' }
    ];
    const puzzlesHtml = puzzleDefs.map((pz) =>
      `<span style="display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;border:1px solid ${pz.ok ? 'rgba(127,230,168,.55)' : 'rgba(217,178,106,.28)'};background:${pz.ok ? 'rgba(40,95,65,.35)' : 'rgba(255,255,255,.04)'};color:${pz.ok ? '#9cf5be' : '#c8d4e3'};">${pz.ok ? '\u2713 ' : '\u2022 '}${pz.name}</span>`
    ).join('');

    const trust = j.trust || {};
    const trustDefs = [
      { key: 'rayan', name: '\u0631\u064a\u0627\u0646' },
      { key: 'lian', name: '\u0644\u064a\u0627\u0646' },
      { key: 'murad', name: '\u0645\u0631\u0627\u062f' },
      { key: 'silence', name: '\u0627\u0644\u0635\u0645\u062a' }
    ];
    const trustHtml = trustDefs.map((tr) => {
      const val = Number(trust[tr.key] || 0);
      return `<span style="display:inline-block;padding:4px 10px;border-radius:8px;font-size:12px;background:rgba(127,230,255,.10);border:1px solid rgba(127,230,255,.28);color:#cbeeff;">${tr.name}: <strong style="color:#f2d79f;">${val}</strong></span>`;
    }).join('');

    const completed = j.completed.length
      ? j.completed.map((n) => `<li>\u2713 ${n}</li>`).join('')
      : `<li class="kbs-muted">${t('filter_completed')}: 0</li>`;
    const echoes = j.echoes.length
      ? j.echoes.map((e) => `<li><strong>${e.title || t(e.titleKey)}</strong><div class="kbs-muted">${e.note || t(e.noteKey)}</div></li>`).join('')
      : `<li class="kbs-muted">${t('journal_no_echoes')}</li>`;

    modalCard.innerHTML = `
      <div style="max-height:76vh;overflow-y:auto;padding-left:6px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">
          <div class="kbs-title" style="font-size:26px;margin:0;">${t('journal_title')}</div>
          <div class="kbs-muted" style="font-size:12px;">\u0627\u0644\u0642\u0635\u0629: ${j.doneQuests || 0}/${j.totalQuests || 0} \u00b7 \u0627\u0644\u0634\u0638\u0627\u064a\u0627: ${foundShards}/5</div>
        </div>
        <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:rgba(242,215,159,.08);border:1px solid rgba(242,215,159,.28);">
          <strong style="color:#f2d79f;">${t('journal_active')}</strong>
          <div style="margin-top:4px;line-height:1.8;">${j.activeTitle ? `${j.activeTitle}<br><span class="kbs-muted">${j.activeObj}</span>` : '<span style="color:#9cf5be;">\u0623\u0643\u0645\u0644\u062a \u0627\u0644\u0642\u0635\u0629 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629 \u2014 \u062a\u0627\u0628\u0639 \u062c\u0645\u0639 \u0627\u0644\u0634\u0638\u0627\u064a\u0627 \u0648\u062d\u0644 \u0627\u0644\u0623\u0644\u063a\u0627\u0632!</span>'}</div>
        </div>
        <div style="margin-top:14px;"><strong style="color:#8cecff;">\u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633 (${foundShards} / 5)</strong><ul class="kbs-list" style="margin-top:6px;">${shardsHtml}</ul></div>
        <div style="margin-top:14px;"><strong style="color:#f2d79f;">\u0627\u0644\u0623\u0644\u063a\u0627\u0632 \u0648\u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062a</strong><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${puzzlesHtml}</div></div>
        <div style="margin-top:14px;"><strong style="color:#f2d79f;">\u0627\u0644\u0631\u0641\u0642\u0627\u0621 \u0648\u0627\u0644\u062b\u0642\u0629</strong><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">${trustHtml}</div></div>
        <div style="margin-top:14px;"><strong style="color:#f2d79f;">${t('journal_completed')}</strong><ul class="kbs-list">${completed}</ul></div>
        <div style="margin-top:14px;"><strong style="color:#f2d79f;">${t('journal_codex')}</strong><ul class="kbs-list">${echoes}</ul></div>
      </div>
      <div style="margin-top:14px;display:flex;gap:8px;">
        <button class="kbs-btn small" id="journal-resume">\u0639\u0648\u062f\u0629 \u0644\u0644\u0639\u0628</button>
        <button class="kbs-btn small" id="journal-back">${t('settings_back')}</button>
      </div>`;
    modalCard.querySelector('#journal-resume').onclick = () => { audio.playUi(); resumePlay(); };
    modalCard.querySelector('#journal-back').onclick = () => { audio.playUi(); setMode('pause'); };
  }

  function renderControls(compact = false) {
    let groupsHtml = '';
    for (let g = 0; g < CONTROL_GROUPS.length; g++) {
      const group = CONTROL_GROUPS[g];
      let rowsHtml = '';
      for (let r = 0; r < group.rows.length; r++) {
        const row = group.rows[r];
        rowsHtml += `<div class="kbs-ctrl-row"><span class="kbs-ctrl-name">${t(row.labelKey)}</span>` +
          `<span class="kbs-ctrl-keys">${formatRowKeys(row, compact)}</span></div>`;
      }
      groupsHtml += `<div class="kbs-ctrl-group"><div class="kbs-ctrl-cat">${t(group.cat)}</div>${rowsHtml}</div>`;
    }
    const notes = compact
      ? [/* KBS_BATCH2_CONTROLS_NOTE */ t('controls_note_heavy'), t('controls_note_ui'), '\u062a\u0642\u0631\u064a\u0628 \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627: \u0639\u062c\u0644\u0629 \u0627\u0644\u0641\u0623\u0631\u0629']
      : [
        t('controls_note_heavy'), t('controls_note_interact'),
        t('controls_note_sprint'), t('controls_note_gadget'), t('controls_note_ui'), '\u062a\u0642\u0631\u064a\u0628 \u0627\u0644\u0643\u0627\u0645\u064a\u0631\u0627: \u0639\u062c\u0644\u0629 \u0627\u0644\u0641\u0623\u0631\u0629'
      ];
    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${compact ? t('controls_quick_title') : t('controls_title')}</div>
      <div class="${compact ? 'kbs-ctrl-compact' : ''}">${groupsHtml}</div>
      <div class="kbs-ctrl-note">${notes.join('<br>')}</div>
      <div style="margin-top:14px;"><button class="kbs-btn small" id="controls-close">${t('controls_close')}</button></div>`;
    modalCard.querySelector('#controls-close').onclick = () => {
      audio.playUi();
      if (state.controlsFrom === 'playing') resumePlay();
      else setMode('pause');
    };
  }

  function renderMap() {
    const px = engine.player.pos.x;
    const pz = engine.player.pos.z;
    // world bounds -2000..2000 map to 0..100%
    const toPct = (x, z) => ({ left: ((x + 2000) / 4000) * 100, top: ((z + 2000) / 4000) * 100 });
    const player = toPct(px, pz);
    const yawDeg = (engine.player.yaw * 180 / Math.PI).toFixed(1);
    const questTarget = engine.wayfinding ? engine.wayfinding.getTarget() : null;
    const kingdoms = [
      { name: t('kingdom_elora'), x: -1000, z: -300 },
      { name: t('kingdom_varion'), x: 600, z: -1250 },
      { name: t('kingdom_zahir'), x: 1100, z: 600 },
      { name: t('kingdom_miravel'), x: -850, z: 1275 },
      { name: t('kingdom_arcadia'), x: 0, z: -50 }
    ];
    const destinations = (engine.getFastTravelDestinations ? engine.getFastTravelDestinations() : []) || [];
    const kHtml = kingdoms.map(k => {
      const p = toPct(k.x, k.z);
      return `<div class="king" style="left:${p.left}%;top:${p.top}%;">${k.name}</div>`;
    }).join('');
    const mHtml = destinations.map(m => {
      const mx = Number.isFinite(m.mapX) ? m.mapX : m.x;
      const mz = Number.isFinite(m.mapZ) ? m.mapZ : m.z;
      const p = toPct(mx, mz);
      const dist = Math.round(Math.hypot(px - m.x, pz - m.z));
      const name = t(m.nameKey);
      const tipText = `${name} | ${t('map_distance_m', { dist })} | ${t('map_fast_travel_action')}`;
      const posClass = (p.top < 28 ? ' is-below' : '') + (p.left < 22 ? ' tip-start' : p.left > 78 ? ' tip-end' : '');
      return `<button type="button" class="kbs-map-mark${posClass}" data-ft="${m.id}" ` +
        `aria-label="${tipText}" title="${tipText}" style="left:${p.left}%;top:${p.top}%;" dir="rtl">` +
          `<span class="dot"></span>` +
          `<span class="label">${name}</span>` +
          `<span class="kbs-map-tip">${name}<br>${t('map_distance_m', { dist })}<br>` +
            `<span class="kbs-map-tip-action">${t('map_fast_travel_action')}</span></span>` +
        `</button>`;
    }).join('');
    const qHtml = questTarget ? (() => {
      const p = toPct(questTarget.x, questTarget.z);
      return `<div class="quest" title="${t('map_quest_marker')}" style="left:${p.left}%;top:${p.top}%;"></div>` +
        `<div class="quest-label" style="left:${p.left}%;top:${p.top}%;"><strong>${questTarget.name}</strong></div>`;
    })() : '';

    const listHtml = destinations.map(m => {
      const dist = Math.round(Math.hypot(px - m.x, pz - m.z));
      const here = dist < 45;
      const name = t(m.nameKey);
      const action = here ? t('map_fast_travel_here') : t('map_fast_travel_action');
      const label = `${name} | ${t('map_distance_m', { dist })} | ${action}`;
      return `<button type="button" class="kbs-travel-item${here ? ' is-here' : ''}" ` +
        `data-ft="${m.id}" title="${label}" aria-label="${label}" dir="rtl">` +
          `<span class="kbs-travel-name">${name}</span>` +
          `<span class="kbs-travel-dist">${t('map_distance_m', { dist })}</span>` +
        `</button>`;
    }).join('');

    modalCard.innerHTML = `
      <div class="kbs-title" style="font-size:28px;">${t('map_title')}</div>
      <div class="kbs-muted" style="margin-bottom:8px;">${t('map_fast_travel_hint')}</div>
      <div class="kbs-map-layout" dir="rtl">
        <div class="kbs-map" id="kbs-mapbox">
          <div style="position:absolute;inset:0;background:
            radial-gradient(circle at 25% 35%, rgba(60,110,70,.25), transparent 30%),
            radial-gradient(circle at 65% 20%, rgba(120,170,220,.18), transparent 28%),
            radial-gradient(circle at 75% 65%, rgba(217,178,106,.18), transparent 30%),
            radial-gradient(circle at 25% 75%, rgba(70,130,180,.18), transparent 28%),
            radial-gradient(circle at 50% 45%, rgba(160,150,210,.16), transparent 18%);"></div>
          <div class="north">? ${t('map_north')}</div>
          ${kHtml}
          ${mHtml}
          ${qHtml}
          <div class="arrow" title="${t('map_legend_player')}" style="left:${player.left}%;top:${player.top}%;transform:translate(-50%,-72%) rotate(${yawDeg}deg);"></div>
        </div>
        <div class="kbs-travel-list" aria-label="${t('map_fast_travel_list')}">
          <div class="kbs-travel-head">${t('map_fast_travel_list')}</div>
          ${listHtml}
        </div>
      </div>
      <div style="margin-top:10px;" class="kbs-muted">${t('map_legend_player')} ? ? ${t('map_legend_landmark')} ? ? ${t('map_quest_marker')} ?</div>
      <div style="margin-top:6px;" class="kbs-muted">${t('hud_active_quest')}: ${quests.getJournalData().activeTitle || '?'}</div>
      <div style="margin-top:12px;"><button class="kbs-btn small" id="map-back">${t('settings_back')}</button></div>`;

    modalCard.querySelector('#map-back').onclick = () => { audio.playUi(); setMode('pause'); };

    const doTravel = (id) => {
      if (!id || !engine.fastTravelTo) return;
      audio.playUi();
      const ok = engine.fastTravelTo(id);
      if (ok) {
        // Close the map and restore gameplay input / pointer lock immediately.
        resumePlay();
      }
    };
    const ftButtons = modalCard.querySelectorAll('[data-ft]');
    for (let i = 0; i < ftButtons.length; i++) {
      const btn = ftButtons[i];
      btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); doTravel(btn.getAttribute('data-ft')); };
      btn.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doTravel(btn.getAttribute('data-ft')); }
      };
    }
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
      } else if (state.mode === 'controls') {
        audio.playUi();
        if (state.controlsFrom === 'playing') resumePlay(); else setMode('pause');
        e.preventDefault();
      } else if (state.mode === 'settings' || state.mode === 'journal' || state.mode === 'map') {
        audio.playUi(); setMode(state.wasTitleSettings && state.mode === 'settings' ? 'title' : 'pause'); e.preventDefault();
      }
    }
    if (e.code === 'KeyH' && !quests.isActive()) {
      if (state.mode === 'playing') {
        audio.playUi();
        state.compactControls = true;
        state.controlsFrom = 'playing';
        setMode('controls');
        e.preventDefault();
      } else if (state.mode === 'controls') {
        audio.playUi();
        if (state.controlsFrom === 'playing') resumePlay(); else setMode('pause');
        e.preventDefault();
      } else if (state.mode === 'pause') {
        audio.playUi();
        state.compactControls = false;
        state.controlsFrom = 'pause';
        setMode('controls');
        e.preventDefault();
      }
    }
    if (state.mode === 'playing' && !quests.isActive()) {
      if (e.code === 'KeyJ') { audio.playUi(); setMode('journal'); e.preventDefault(); }
      if (e.code === 'KeyM') { audio.playUi(); setMode('map'); e.preventDefault(); }
    }
    // Dialogue inputs
    if (state.mode === 'playing' && quests.isActive()) {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') { quests.handleAction('advance'); e.preventDefault(); }
      if (e.code === 'ArrowUp' || e.code === 'KeyW') { quests.handleAction('up'); e.preventDefault(); }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') { quests.handleAction('down'); e.preventDefault(); }
      if (e.code === 'Digit1') { quests.handleAction('choice:1'); e.preventDefault(); }
      if (e.code === 'Digit2') { quests.handleAction('choice:2'); e.preventDefault(); }
      if (e.code === 'Digit3') { quests.handleAction('choice:3'); e.preventDefault(); }
      if (e.code === 'Digit4') { quests.handleAction('choice:4'); e.preventDefault(); }
    }
  }, { passive: false });

  // resume audio & reclaim pointer lock on canvas gesture
  const resumeOnce = async () => { await audio.resume(); };
  window.addEventListener('pointerdown', resumeOnce);
  window.addEventListener('keydown', resumeOnce);
  canvas.addEventListener('click', () => { if (state.mode === 'playing') requestLock(); });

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
