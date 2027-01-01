// ============================================================================
// src/main.js — Kingdom Beyond Shadows: Core Bootstrap & Engine Loop
// WebGL2 HDR EffectComposer, Auto-DRS, fixed 60Hz physics accumulator,
// Keyboard/Mouse + Web Gamepad input, async staged boot, clean disposal.
// ============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import {
  ACTIONS,
  ACTION_LIST,
  BOOT_STAGES,
  CAMERA,
  COMBAT,
  DEFAULT_PRESET,
  DRS,
  GAMEPAD_MAP,
  GRAPHICS_PRESETS,
  KEYBINDINGS,
  PALETTE,
  PHYSICS,
  WORLD,
  getKingdomAt,
  getPreset
} from './core/config.js';

import {
  SimplexNoise, SpatialHash2D, SpatialHash3D, clamp, fbm2D, smoothstep, worley2D
} from './core/math_noise.js';
import { generatePBRTextures } from './core/textures_pbr.js';
import { createWorldUniforms } from './core/shaders_world.js';
import {
  LUT_MOODS,
  bindEchoPass,
  createEchoVisionShader,
  createFilmicLUTShader
} from './core/shaders_echo_fx.js';
import { createTerrainSystem } from './world/terrain_foliage.js';
import { createArchitectureSystem } from './world/architecture_puzzles.js';
import { createCharacterRig } from './gameplay/character_rigs.js';
import { createPlayerController } from './gameplay/player_controller.js';
import { createCombatAndGadgets } from './gameplay/combat_gadgets.js';
import { createCombatFeedback } from './ui/combat_feedback.js';
import { createAIDirector } from './ai/npc_enemy_ai.js';
import { t, LOCALE_AR } from './data/locale_ar.js';
import { createProceduralAudio } from './audio/procedural_audio.js';
import { createQuestDialogueSystem } from './systems/quests_dialogue.js';
import { createWayfindingSystem } from './systems/wayfinding.js';
import { createMenusAndHud } from './ui/menus_hud.js';
import { FAST_TRAVEL_DESTINATIONS, FAST_TRAVEL_BY_ID, resolveFastTravelLanding } from './core/fast_travel.js';

// Module-scope scratch objects: never allocate inside requestAnimationFrame.
const SCRATCH_MOUSE_DELTA = new THREE.Vector2();
const SCRATCH_ECHO = new THREE.Vector3();
const SCRATCH_INTERACT = new THREE.Vector3();
const BURST_HIT_OPTS = Object.freeze({ stagger: 0.8 });
// Module-scope scratch vectors for texel-snapped directional shadow following.
const SHADOW_WORLD_UP = new THREE.Vector3(0, 1, 0);
const SHADOW_RIGHT = new THREE.Vector3();
const SHADOW_UP = new THREE.Vector3();
const SHADOW_TARGET = new THREE.Vector3();
const SHADOW_FRUSTUM_HALF = 55;
const SHADOW_LIGHT_DISTANCE = 420;
const HEAVY_HOLD_SECONDS = 0.25;
const PROFILER_INTERVAL = 0.25;
// Perpetual twilight grading: keep HDR highlights on lanterns/Heart only.
const TWILIGHT_EXPOSURE_SCALE = 0.92;
const TWILIGHT_BLOOM_STRENGTH_SCALE = 0.22;
const TWILIGHT_BLOOM_THRESHOLD = 1.28;
const INTERACT_NAMES = Object.freeze({
  rayan_workshop: 'char_rayan',
  abu_salim: 'char_abu_salim',
  sage_idris: 'char_idris',
  burhan: 'char_burhan',
  karim_observatory: 'char_karim',
  captain_tariq: 'char_tariq',
  dana_loft: 'char_dana',
  nader_cottage: 'char_nader',
  oren_chamber: 'char_silence'
});

// Returns a translated string only when the key exists in the frozen locale.
function safeT(key, vars = null) {
  return key && LOCALE_AR[key] ? t(key, vars) : null;
}

function yieldToBrowser() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Rolling 30-frame frame-time monitor with hysteresis-driven render-scale changes.
export class AutoDRS {
  constructor() {
    this.samples = new Float32Array(DRS.windowFrames);
    this.cursor = 0;
    this.filled = 0;
    this.sum = 0;
    this.averageMs = 1000 / 60;
    this.scale = 1.0;
    this.enabled = true;
    this.lastAdjustMs = 0;
    this.onScaleChange = null;
  }

  reset(scale = 1.0, enabled = true) {
    this.samples.fill(0);
    this.cursor = 0;
    this.filled = 0;
    this.sum = 0;
    this.averageMs = 1000 / 60;
    this.scale = clamp(scale, DRS.minScale, DRS.maxScale);
    this.enabled = enabled;
    this.lastAdjustMs = 0;
    if (this.onScaleChange !== null) this.onScaleChange(this.scale);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.lastAdjustMs = 0;
  }

  setScale(scale) {
    const next = clamp(scale, DRS.minScale, DRS.maxScale);
    if (next === this.scale) return;
    this.scale = next;
    this.filled = 0;
    this.sum = 0;
    this.cursor = 0;
    if (this.onScaleChange !== null) this.onScaleChange(this.scale);
  }

  record(frameMs) {
    if (frameMs <= 0 || frameMs > 500) return;
    if (this.filled === DRS.windowFrames) {
      this.sum -= this.samples[this.cursor];
    } else {
      this.filled++;
    }
    this.samples[this.cursor] = frameMs;
    this.sum += frameMs;
    this.cursor = (this.cursor + 1) % DRS.windowFrames;
    this.averageMs = this.sum / this.filled;
  }

  update(nowMs) {
    if (!this.enabled || this.filled < DRS.windowFrames) return;
    if (nowMs - this.lastAdjustMs < DRS.minCooldownMs) return;

    let nextScale = this.scale;
    if (this.averageMs > DRS.highThresholdMs) {
      nextScale = Math.max(DRS.minScale, this.scale - DRS.step);
    } else if (this.averageMs < DRS.lowThresholdMs) {
      nextScale = Math.min(DRS.maxScale, this.scale + DRS.step);
    }
    if (nextScale !== this.scale) {
      this.setScale(nextScale);
      this.lastAdjustMs = nowMs;
    }
  }
}

// Keyboard + Mouse + Web Gamepad API input manager with zero per-frame garbage.
export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keysDown = new Set();
    this.mouseDown = [false, false, false];
    this.mouseHeld = new Float32Array(3);
    this.held = new Uint8Array(ACTION_LIST.length);
    this.pressed = new Uint8Array(ACTION_LIST.length);
    this.released = new Uint8Array(ACTION_LIST.length);
    this.prevHeld = new Uint8Array(ACTION_LIST.length);
    this.prevPadButtons = new Uint8Array(18);
    this.mouseDelta = new THREE.Vector2();
    this.moveX = 0;
    this.moveY = 0;
    this.padCameraX = 0;
    this.padCameraY = 0;
    this.pointerLocked = false;
    this.gamepadConnected = false;

    this._onKeyDown = (event) => this._handleKeyDown(event);
    this._onKeyUp = (event) => this._handleKeyUp(event);
    this._onMouseDown = (event) => this._handleMouseDown(event);
    this._onMouseUp = (event) => this._handleMouseUp(event);
    this._onMouseMove = (event) => this._handleMouseMove(event);
    this._onContextMenu = (event) => event.preventDefault();
    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    };
    this._onBlur = () => this.clear();
    this._onVisibility = () => { if (document.hidden) this.clear(); };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('contextmenu', this._onContextMenu);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
  }

  _isEditableTarget(event) {
    const target = event.target;
    if (target === null || target === undefined) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
  }

  _handleKeyDown(event) {
    if (this._isEditableTarget(event)) return;
    if (event.code === 'Space' || event.code === 'Tab' || event.code === 'F3' ||
        event.code.startsWith('Arrow')) {
      event.preventDefault();
    }
    if (!event.repeat) this.keysDown.add(event.code);
  }

  _handleKeyUp(event) {
    this.keysDown.delete(event.code);
  }

  _handleMouseDown(event) {
    if (event.button >= 0 && event.button < 3) {
      this.mouseDown[event.button] = true;
      this.mouseHeld[event.button] = 0;
    }
    if (!this.pointerLocked && this.canvas.requestPointerLock) {
      try {
        const result = this.canvas.requestPointerLock();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (_) {
        // Pointer lock may be unavailable in embedded/headless contexts.
      }
    }
  }

  _handleMouseUp(event) {
    if (event.button >= 0 && event.button < 3) {
      this.mouseDown[event.button] = false;
      this.mouseHeld[event.button] = 0;
    }
  }

  _handleMouseMove(event) {
    if (!this.pointerLocked && !this.mouseDown[0] && !this.mouseDown[1] && !this.mouseDown[2]) {
      return;
    }
    this.mouseDelta.x += event.movementX || 0;
    this.mouseDelta.y += event.movementY || 0;
  }

  clear() {
    this.keysDown.clear();
    this.mouseDown[0] = false;
    this.mouseDown[1] = false;
    this.mouseDown[2] = false;
    this.mouseHeld.fill(0);
    this.held.fill(0);
    this.pressed.fill(0);
    this.released.fill(0);
    this.mouseDelta.set(0, 0);
    this.moveX = 0;
    this.moveY = 0;
    this.padCameraX = 0;
    this.padCameraY = 0;
  }

  _codeIsDown(code) {
    if (code === 'Mouse0Hold') {
      return this.mouseDown[0] && this.mouseHeld[0] >= HEAVY_HOLD_SECONDS;
    }
    if (code.startsWith('Mouse')) {
      const button = Number(code.slice(5));
      return button >= 0 && button < 3 && this.mouseDown[button];
    }
    return this.keysDown.has(code);
  }

  _applyDeadzone(value) {
    if (value > GAMEPAD_MAP.deadzone) {
      return (value - GAMEPAD_MAP.deadzone) / (1 - GAMEPAD_MAP.deadzone);
    }
    if (value < -GAMEPAD_MAP.deadzone) {
      return (value + GAMEPAD_MAP.deadzone) / (1 - GAMEPAD_MAP.deadzone);
    }
    return 0;
  }

  _pollGamepad(dt) {
    this.gamepadConnected = false;
    this.padCameraX = 0;
    this.padCameraY = 0;
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;

    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { pad = pads[i]; break; }
    }
    if (pad === null) {
      this.prevPadButtons.fill(0);
      return null;
    }
    this.gamepadConnected = true;
    this.padCameraX = this._applyDeadzone(pad.axes[GAMEPAD_MAP.axes.cameraX] || 0) *
      CAMERA.gamepadSensitivity * dt;
    this.padCameraY = this._applyDeadzone(pad.axes[GAMEPAD_MAP.axes.cameraY] || 0) *
      CAMERA.gamepadSensitivity * dt;
    return pad;
  }

  _padButton(pad, index) {
    const btn = pad.buttons[index];
    if (!btn) return false;
    return btn.pressed || btn.value > 0.5;
  }

  _padButtonPressed(pad, index) {
    return this._padButton(pad, index) && this.prevPadButtons[index] === 0;
  }

  _actionDownFromPad(action, pad) {
    const b = GAMEPAD_MAP.buttons;
    const chord = GAMEPAD_MAP.memoryBurstChord;
    switch (action) {
      case ACTIONS.moveForward:
      case ACTIONS.moveBackward:
      case ACTIONS.moveLeft:
      case ACTIONS.moveRight:
        return false; // Axis-driven; folded into moveX/moveY below.
      case ACTIONS.sprint: return this._padButton(pad, b.sprint);
      case ACTIONS.dodge: return this._padButtonPressed(pad, b.dodge);
      case ACTIONS.jump: return this._padButtonPressed(pad, b.jump);
      case ACTIONS.crouch: return this._padButton(pad, b.crouch);
      case ACTIONS.lightAttack: return this._padButtonPressed(pad, b.lightAttack);
      case ACTIONS.heavyAttack: return this._padButton(pad, b.heavyAttack);
      case ACTIONS.parry: return this._padButtonPressed(pad, b.parry);
      case ACTIONS.echoVision: return this._padButtonPressed(pad, b.echoVision);
      case ACTIONS.memoryBurst:
        return this._padButton(pad, chord[0]) && this._padButtonPressed(pad, chord[1]);
      case ACTIONS.interact: return this._padButtonPressed(pad, b.interact);
      case ACTIONS.gadget1: return this._padButtonPressed(pad, b.gadget1);
      case ACTIONS.gadget2: return this._padButtonPressed(pad, b.gadget2);
      case ACTIONS.gadget3: return this._padButtonPressed(pad, b.gadget3);
      case ACTIONS.gadget4: return this._padButtonPressed(pad, b.gadget4);
      case ACTIONS.useGadget: return this._padButtonPressed(pad, b.useGadget);
      case ACTIONS.lockOn: return this._padButtonPressed(pad, b.lockOn);
      case ACTIONS.heal: return this._padButtonPressed(pad, b.heal);
      case ACTIONS.focusTonic: return this._padButtonPressed(pad, b.focusTonic);
      case ACTIONS.pause: return this._padButtonPressed(pad, b.pause);
      default: return false;
    }
  }

  update(dt) {
    this.prevHeld.set(this.held);
    for (let i = 0; i < 3; i++) {
      if (this.mouseDown[i]) this.mouseHeld[i] += dt;
    }

    const pad = this._pollGamepad(dt);
    if (pad !== null) {
      for (let i = 0; i < this.prevPadButtons.length; i++) {
        this.prevPadButtons[i] = this._padButton(pad, i) ? 1 : 0;
      }
    }

    for (let i = 0; i < ACTION_LIST.length; i++) {
      const codes = KEYBINDINGS[ACTION_LIST[i]];
      let down = false;
      for (let c = 0; c < codes.length; c++) {
        if (this._codeIsDown(codes[c])) { down = true; break; }
      }
      if (!down && pad !== null) down = this._actionDownFromPad(i, pad);
      this.held[i] = down ? 1 : 0;
      this.pressed[i] = down && this.prevHeld[i] === 0 ? 1 : 0;
      this.released[i] = !down && this.prevHeld[i] === 1 ? 1 : 0;
    }

    let kbX = (this.held[ACTIONS.moveRight] ? 1 : 0) - (this.held[ACTIONS.moveLeft] ? 1 : 0);
    let kbY = (this.held[ACTIONS.moveForward] ? 1 : 0) - (this.held[ACTIONS.moveBackward] ? 1 : 0);
    if (pad !== null) {
      kbX += this._applyDeadzone(pad.axes[GAMEPAD_MAP.axes.moveX] || 0);
      kbY -= this._applyDeadzone(pad.axes[GAMEPAD_MAP.axes.moveY] || 0);
    }
    const length = Math.hypot(kbX, kbY);
    if (length > 1) { kbX /= length; kbY /= length; }
    this.moveX = kbX;
    this.moveY = kbY;
  }

  consumeMouseDelta(out = SCRATCH_MOUSE_DELTA) {
    out.copy(this.mouseDelta);
    return out;
  }

  endFrame() {
    this.mouseDelta.set(0, 0);
  }

  heldAction(action) { return this.held[action] === 1; }
  pressedAction(action) { return this.pressed[action] === 1; }
  releasedAction(action) { return this.released[action] === 1; }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.clear();
  }
}
export class Engine {
  constructor(canvas, profilerEl = null, hudRoot = null) {
    this.canvas = canvas;
    this.profilerEl = profilerEl;
    this.hudRoot = hudRoot;
    this.presetName = DEFAULT_PRESET;
    this.preset = getPreset(DEFAULT_PRESET);
    this.running = false;
    this.disposed = false;
    this.contextLost = false;
    this.worldReady = false;
    this.paused = false;
    this.rafId = 0;
    this.lastTime = 0;
    this.accumulator = 0;
    this.simTime = 0;
    this.fixedSteps = 0;
    this.frameCount = 0;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.fps = 0;
    this.echoPulse = 0;
    this.echoTimer = 0;
    this.echoElapsed = 0;
    this.echoCooldown = 0;
    this.echoActiveRadius = COMBAT.echoRadius;
    this.lutMood = 0;
    this.finaleCompleted = false;
    this.introSeen = false;
    this._carpetToggleFrame = -1;
    this._finaleTimer = 0;
    this._finaleClock = 0;
    this.memoryBurstDamageScaled = COMBAT.memoryBurstDamage;
    this.echoFocusCostScaled = COMBAT.echoFocusCost;
    this.echoCooldownScaled = COMBAT.echoCooldown;
    this.hudUpdateAccum = 0;
    this.lastToast = '';
    this.audio = null;
    this.quests = null;
    this.menus = null;
    this._footstepAccum = 0;
    this._lastFootX = 0;
    this._lastFootZ = 0;

    this.input = new InputManager(canvas);
    this.drs = new AutoDRS();
    this.drs.onScaleChange = () => { if (!this.disposed) this.resize(); };

    this._onResize = () => this.resize();
    this._onPageHide = () => this.dispose();
    this._onContextLost = (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.stop();
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      this.rebuildComposer();
      this.resize();
      if (this.worldReady) this.start();
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('pagehide', this._onPageHide);
    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

    this.shared = createWorldUniforms();
    this.chromaticPulse = { value: 0 };
    this.spatialHash3D = new SpatialHash3D(16, 16);
    this.spatialHash2D = new SpatialHash2D(16);
    this.colliderScratch = [];
    this.player = {
      pos: new THREE.Vector3(-1180, 40, -350),
      vel: new THREE.Vector3(),
      yaw: 1.9,
      pitch: 0.14,
      onGround: true,
      inWater: false,
      feetY: 38
    };
    this.playerController = null;
    this.combat = null;
    this.ai = null;
    this.hudMeters = null;

    this._initRenderer();
    this._initScene();
    this.rebuildComposer();
    this.drs.reset(this.preset.renderScale, this.preset.autoDRS);
    this.resize();
  }

  _initRenderer() {
    const context = this.canvas.getContext('webgl2', {
      antialias: this.preset.msaaSamples > 0,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    if (context === null) {
      throw new Error('WebGL2 is required to run Kingdom Beyond Shadows.');
    }
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // ACES filmic tone mapping + sRGB conversion happen inside the final LUT pass.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Manual reset once per rendered frame so profiler counts reflection + composer passes.
    this.renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.twilightDeep);
    // Distance haze for standard PBR architecture/rigs, synced with the custom
    // shader fog in terrain_foliage.update().
    this.scene.fog = new THREE.FogExp2(
      this.shared.uFogColor.value.getHex(),
      this.shared.uFogDensity.value
    );

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fov, 1, CAMERA.near, CAMERA.far
    );
    this.camera.position.set(-1186, 42, -356);
  }

  _shadowMapSize() {
    return this.preset.shadows ? Math.min(this.preset.shadowMapSize, 2048) : 512;
  }

  _initScene() {
    // Procedural IBL baked once at startup; generator + temp scene are disposed.
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    // KBS_BATCH5_ATMOS_V1: Lifted twilight readability & softer PCF shadows
    this.scene.environmentIntensity = 0.52;
    envScene.dispose();
    pmremGenerator.dispose();

    // Sun direction matches the twilight sky dome's Mie halo.
    const sunDir = this.shared.uSunDir.value;
    const hemi = new THREE.HemisphereLight(0x9ab8e6, 0x5c4f42, 0.86);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const key = new THREE.DirectionalLight(0xf0c98e, 1.15);
    key.position.copy(sunDir).multiplyScalar(SHADOW_LIGHT_DISTANCE);
    key.target.position.set(this.player.pos.x, this.player.feetY, this.player.pos.z);
    key.position.add(key.target.position);
    key.castShadow = this.preset.shadows;
    const shadowSize = this._shadowMapSize();
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 950;
    key.shadow.camera.left = -SHADOW_FRUSTUM_HALF;
    key.shadow.camera.right = SHADOW_FRUSTUM_HALF;
    key.shadow.camera.top = SHADOW_FRUSTUM_HALF;
    key.shadow.camera.bottom = -SHADOW_FRUSTUM_HALF;
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 2.4;
    this.scene.add(key);
    this.scene.add(key.target);
    this.keyLight = key;

    // Constant-visibility warm fill light keeps hero & NPC silhouettes readable at twilight.
    // Never toggled on/off so material shader programs are never recompiled.
    const fill = new THREE.PointLight(0xffb070, 1.8, 7.5, 2);
    fill.position.set(this.player.pos.x, this.player.feetY + 2.15, this.player.pos.z);
    this.scene.add(fill);
    this.playerFillLight = fill;

    if (this.hudRoot) {
      this.hudTop = this.hudRoot.querySelector('#hud-top');
      this.hudToasts = this.hudRoot.querySelector('#hud-toasts');
      if (this.hudTop) {
        this.hudTop.innerHTML = '';
        this.hudKingdomChip = document.createElement('div');
        this.hudKingdomChip.className = 'hud-chip hud-panel';
        this.hudKingdomChip.dir = 'rtl';
        this.hudTop.appendChild(this.hudKingdomChip);
      }
    }
  }

  async loadTextures(onProgress = () => {}) {
    this.textures = await generatePBRTextures({
      size: 256,
      anisotropy: this.preset.anisotropy,
      onProgress: (fraction, label) => onProgress(fraction, label)
    });
  }

  async loadWorld(onProgress = () => {}) {
    if (!this.textures) throw new Error('Procedural PBR textures must be generated first.');
    this.terrain = createTerrainSystem({
      scene: this.scene,
      renderer: this.renderer,
      preset: this.preset,
      textures: this.textures,
      shared: this.shared
    });
    await this.terrain.initialize((fraction) => onProgress(fraction * 0.82));

    this.architecture = createArchitectureSystem({
      scene: this.scene,
      textures: this.textures,
      terrain: this.terrain,
      shared: this.shared,
      preset: this.preset,
      spatialHash3D: this.spatialHash3D,
      spatialHash2D: this.spatialHash2D
    });
    this.architecture.applyPreset(this.preset);
    onProgress(1.0);

    // Milestone 3: articulated procedural rigs + third-person controller,
    // combat/gadgets, companions, landmark NPCs, enemies and boss AI.
    this.playerController = createPlayerController({
      terrain: this.terrain,
      spatialHash3D: this.spatialHash3D,
      camera: this.camera,
      scene: this.scene
    });
    this.player = this.playerController.player;
    const naderRig = createCharacterRig('nader', this.textures);
    this.playerController.setRig(naderRig);
    this.player.pendant = naderRig.pendant.pendant;

    this.combatFeedback = createCombatFeedback({ scene: this.scene, camera: this.camera });
    this.combat = createCombatAndGadgets({
      scene: this.scene,
      shared: this.shared,
      playerController: this.playerController,
      world: { terrain: this.terrain },
      architecture: this.architecture,
      audio: this.audio,
      feedback: this.combatFeedback,
      onToast: (msg) => this.showToast(msg),
      onEcho: (origin, radius, opts) => {
        if (opts && opts.kind === 'bell') {
          SCRATCH_ECHO.copy(origin);
          this.chromaticPulse.value = 0.45;
          this.architecture.onEchoPulse(SCRATCH_ECHO, radius);
        } else {
          this.triggerEcho(origin, radius);
        }
      },
      onCompassPing: () => (this.wayfinding ? this.wayfinding.ping() : null)
    });
    this.ai = createAIDirector({
      scene: this.scene,
      terrain: this.terrain,
      textures: this.textures,
      architecture: this.architecture,
      combat: this.combat,
      onToast: (msg) => this.showToast(msg),
      onLianHeal: () => {
        if (typeof this.triggerHealFlash === 'function') this.triggerHealFlash();
        if (this.audio && typeof this.audio.playResonantChime === 'function') this.audio.playResonantChime();
        if (this.banterBox) {
          this.banterBox.who.textContent = 'ليان';
          this.banterBox.txt.textContent = '«لا تستسلم يا نادر، خذ من نور الذاكرة!»';
          this.banterBox.el.style.opacity = '1';
          this.banterBox.el.style.transform = 'translateY(0)';
          if (this.banterBox.timer) clearTimeout(this.banterBox.timer);
          this.banterBox.timer = setTimeout(() => {
            if (!this.banterBox) return;
            this.banterBox.el.style.opacity = '0';
            this.banterBox.el.style.transform = 'translateY(8px)';
          }, 5200);
        }
      },
      onSupportSfx: (kind) => {
        if (!this.audio) return;
        if (kind === 'rayanHit' && typeof this.audio.playImpact === 'function') this.audio.playImpact(false);
        else if (kind === 'rayanShot' && typeof this.audio.playUi === 'function') this.audio.playUi();
      }
    });

    this._initHudMeters();

    // Start beside Nader's cottage in Ash Village (Elora).
    const startX = -1180, startZ = -350;
    this.playerController.snapToTerrain(startX, startZ);
    this._lastFootX = this.player.pos.x;
    this._lastFootZ = this.player.pos.z;
    this.player.yaw = 1.9;
    this.player.pitch = 0.16;
    this.shared.uPlayerPos.value.copy(this.player.pos);
    this.shared.uEchoOrigin.value.copy(this.player.pos);
    this.playerController.updateCamera(PHYSICS.fixedDt, this.camera, this.terrain);
    this.applyShardPassives();
    this.worldReady = true;
    this.applyPreset(this.presetName);
    this.resize();
  }

  _initHudMeters() {
    if (!this.hudRoot) return;
    let bar = this.hudRoot.querySelector('#hud-meters');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'hud-meters';
      bar.className = 'hud-panel';
      bar.dir = 'rtl';
      bar.style.cssText = 'position:fixed;bottom:18px;right:18px;min-width:210px;padding:10px 14px;font:12px Cairo,Tahoma,sans-serif;color:#f2d79f;background:rgba(12,18,30,.72);border:1px solid rgba(217,178,106,.35);border-radius:10px;display:flex;flex-direction:column;gap:5px;pointer-events:none;';
      this.hudRoot.appendChild(bar);
    }
    this.hudMeters = bar;
    const row = (labelKey, color) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;gap:8px;direction:rtl;';
      const label = document.createElement('span');
      label.textContent = t(labelKey);
      label.style.cssText = 'width:86px;text-align:right;';
      const track = document.createElement('div');
      track.style.cssText = 'flex:1;height:7px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden;';
      const fill = document.createElement('div');
      fill.style.cssText = 'height:100%;width:100%;background:' + color + ';border-radius:4px;transition:width .08s linear;';
      track.appendChild(fill);
      wrap.appendChild(label);
      wrap.appendChild(track);
      this.hudMeters.appendChild(wrap);
      return fill;
    };
    this.meterHealth = row('hud_health', 'linear-gradient(90deg,#a63b3b,#e06b5a)');
    this.meterStamina = row('hud_stamina', 'linear-gradient(90deg,#b28a3a,#e6c678)');
    this.meterFocus = row('hud_focus', 'linear-gradient(90deg,#3d7fb0,#7fe6ff)');
    this.meterGadget = document.createElement('div');
    this.meterGadget.style.cssText = 'margin-top:3px;font-size:11px;color:#d9b26a;text-align:right;';
    this.hudMeters.appendChild(this.meterGadget);
    this.meterPrompt = document.createElement('div');
    this.meterPrompt.style.cssText = 'margin-top:2px;font-size:11px;color:#7fe6ff;text-align:right;';
    this.hudMeters.appendChild(this.meterPrompt);
    // KBS_BATCH3_MAIN_V1: Sixth World Clues counter, Discovery Banner & Campfire Heal Flash
    this.meterClues = document.createElement('div');
    this.meterClues.style.cssText = 'margin-top:2px;font-size:11px;color:#9ed8ff;text-align:right;';
    this.meterClues.textContent = '\u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633: 0 / 5';
    this.hudMeters.appendChild(this.meterClues);

    if (!this.hudRoot.querySelector('#kbs-discovery-banner')) {
      const ban = document.createElement('div');
      ban.id = 'kbs-discovery-banner';
      ban.dir = 'rtl';
      ban.style.cssText = 'position:fixed;top:128px;left:50%;transform:translateX(-50%) translateY(-8px);min-width:260px;max-width:74vw;padding:10px 26px;text-align:center;background:linear-gradient(90deg,rgba(10,14,24,0),rgba(10,15,26,.86) 18%,rgba(10,15,26,.86) 82%,rgba(10,14,24,0));border-top:1px solid rgba(242,215,159,.48);border-bottom:1px solid rgba(242,215,159,.48);font-family:Cairo,Tahoma,sans-serif;pointer-events:none;opacity:0;transition:opacity .35s ease,transform .35s ease;z-index:15;';
      ban.innerHTML = '<div class="kbs-db-sub" style="font-size:11px;letter-spacing:.6px;color:#8cecff;margin-bottom:2px;"></div><div class="kbs-db-title" style="font-size:21px;font-weight:800;color:#f5dca4;text-shadow:0 2px 12px rgba(0,0,0,.65);"></div>';
      this.hudRoot.appendChild(ban);
      this.discoveryBanner = {
        el: ban,
        sub: ban.querySelector('.kbs-db-sub'),
        title: ban.querySelector('.kbs-db-title'),
        timer: null
      };
    }

    if (!this.hudRoot.querySelector('#kbs-heal-flash')) {
      const hf = document.createElement('div');
      hf.id = 'kbs-heal-flash';
      hf.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at center,transparent 48%,rgba(242,205,112,.48) 100%);transition:opacity .45s ease-out;z-index:10;';
      this.hudRoot.appendChild(hf);
      this.healFlash = hf;
    // KBS_BATCH4_MAIN_V1: Companion banter speech card (bottom-left)
    if (!this.hudRoot.querySelector('#kbs-banter-box')) {
      const bx = document.createElement('div');
      bx.id = 'kbs-banter-box';
      bx.dir = 'rtl';
      bx.style.cssText = 'position:fixed;bottom:22px;left:20px;max-width:min(360px,44vw);padding:10px 14px;border-radius:12px;background:rgba(10,16,28,.84);border:1px solid rgba(127,230,255,.42);box-shadow:0 8px 24px rgba(0,0,0,.45);font-family:Cairo,Tahoma,sans-serif;pointer-events:none;opacity:0;transform:translateY(8px);transition:opacity .28s ease,transform .28s ease;z-index:14;';
      bx.innerHTML = '<div class="kbs-bt-who" style="font-size:12px;font-weight:800;color:#f2d79f;margin-bottom:3px;"></div><div class="kbs-bt-txt" style="font-size:13px;line-height:1.65;color:#e7f2ff;"></div>';
      this.hudRoot.appendChild(bx);
      this.banterBox = {
        el: bx,
        who: bx.querySelector('.kbs-bt-who'),
        txt: bx.querySelector('.kbs-bt-txt'),
        timer: null
      };
    }
    }
    this._lastKingdomId = null;
    this._discoveredBannerIds = new Set();

    // KBS_BATCH1_MAIN_V1: Boss Health Bar, Combo Counter, Damage Vignette & Mouse Wheel Zoom
    if (!this.hudRoot.querySelector('#kbs-boss-bar')) {
      const bossBox = document.createElement('div');
      bossBox.id = 'kbs-boss-bar';
      bossBox.dir = 'rtl';
      bossBox.style.cssText = 'position:fixed;top:74px;left:50%;transform:translateX(-50%);width:min(440px,78vw);padding:9px 14px 10px;background:rgba(10,14,24,.82);border:1px solid rgba(242,215,159,.55);border-radius:10px;box-shadow:0 8px 26px rgba(0,0,0,.45);font:13px Cairo,Tahoma,sans-serif;color:#f2d79f;pointer-events:none;opacity:0;transition:opacity .25s ease;z-index:14;display:none;';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-weight:700;letter-spacing:.3px;';
      const bName = document.createElement('span');
      bName.textContent = '\u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a';
      const bHpTxt = document.createElement('span');
      bHpTxt.style.cssText = 'font-size:11px;color:#cbd6e6;font-weight:600;';
      head.appendChild(bName);
      head.appendChild(bHpTxt);
      const track = document.createElement('div');
      track.style.cssText = 'position:relative;height:11px;background:rgba(255,255,255,.12);border-radius:6px;overflow:hidden;border:1px solid rgba(255,255,255,.14);';
      const trail = document.createElement('div');
      trail.style.cssText = 'position:absolute;inset:0;width:100%;background:rgba(242,215,159,.55);transition:width .48s ease-out;';
      const fill = document.createElement('div');
      fill.style.cssText = 'position:relative;height:100%;width:100%;background:linear-gradient(90deg,#9c2727,#e05848,#f2c06b);transition:width .10s linear;';
      track.appendChild(trail);
      track.appendChild(fill);
      bossBox.appendChild(head);
      bossBox.appendChild(track);
      this.hudRoot.appendChild(bossBox);
      this.bossBar = { box: bossBox, name: bName, hpText: bHpTxt, trail, fill };
    }

    if (!this.hudRoot.querySelector('#kbs-combo-badge')) {
      const cb = document.createElement('div');
      cb.id = 'kbs-combo-badge';
      cb.dir = 'rtl';
      cb.style.cssText = 'position:fixed;bottom:140px;right:18px;padding:5px 12px;border-radius:999px;background:rgba(12,20,34,.82);border:1px solid rgba(127,230,255,.55);color:#8cecff;font:700 13px Cairo,Tahoma,sans-serif;pointer-events:none;opacity:0;transform:scale(.9);transition:opacity .15s ease,transform .15s ease;z-index:13;';
      this.hudRoot.appendChild(cb);
      this.comboBadge = cb;
    }

    if (!this.hudRoot.querySelector('#kbs-damage-vignette')) {
      const vig = document.createElement('div');
      vig.id = 'kbs-damage-vignette';
      vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at center,transparent 54%,rgba(170,22,22,.62) 100%);transition:opacity .12s linear;z-index:9;';
      this.hudRoot.appendChild(vig);
      this.damageVignette = vig;
    if (!this.hudRoot.querySelector('#kbs-interact-pill')) {
      const pill = document.createElement('div');
      pill.id = 'kbs-interact-pill';
      pill.dir = 'rtl';
      pill.style.cssText = 'position:fixed;bottom:78px;left:50%;transform:translateX(-50%) translateY(6px);padding:8px 18px;border-radius:999px;background:rgba(10,16,28,.86);border:1px solid rgba(127,230,255,.55);box-shadow:0 8px 24px rgba(0,0,0,.45);font:700 14px Cairo,Tahoma,sans-serif;color:#eef6ff;display:flex;align-items:center;gap:10px;pointer-events:none;opacity:0;transition:opacity .15s ease,transform .15s ease;z-index:14;';
      pill.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;border-radius:6px;background:linear-gradient(180deg,#f2d79f,#c99f52);color:#0b111c;font-weight:800;font-size:13px;box-shadow:0 2px 6px rgba(0,0,0,.35);">E</span><span class="kbs-pill-txt"></span>';
      this.hudRoot.appendChild(pill);
      this.interactPill = pill;
      this.interactPillText = pill.querySelector('.kbs-pill-txt');
      this.interactPillKey = pill.querySelector('span');
    }
    }

    this._respawnTimer = 0;
    this._defeatedBosses = new Set();
    if (!this._wheelZoomBound) {
      this._wheelZoomBound = true;
      window.addEventListener('wheel', (e) => {
        if (!this.worldReady || this.paused || !this.playerController) return;
        if (this.quests && this.quests.isActive()) return;
        if (e.target && e.target.closest && e.target.closest('.hud-modal, .menu-panel, #journal, #world-map, textarea, select')) return;
        this.playerController.adjustZoom(e.deltaY);
      }, { passive: true });
    }
  }

  formatInteractLabel(interact) {
    if (!interact) return '';
    if (interact.id === 'fifth_gate' && !this.finaleCompleted && this.getShardCount() >= 5) {
      return 'عبور بوابة أورنور — البوابة الخامسة';
    }
    if (!interact.labelKey) return '';
    const nameKey = INTERACT_NAMES[interact.id];
    const label = nameKey
      ? safeT(interact.labelKey, { name: t(nameKey) })
      : safeT(interact.labelKey, { count: 5 }) || safeT(interact.labelKey);
    if (!label) return '';
    return label.includes('{') ? t('hud_interact') : label;
  }

  updateMeterDOM(prompt) {
    if (!this.meterHealth || !this.player || !this.combat) return;
    this.meterHealth.style.width = (clamp(this.player.health / this.player.maxHealth, 0, 1) * 100).toFixed(1) + '%';
    this.meterStamina.style.width = (clamp(this.player.stamina / this.player.maxStamina, 0, 1) * 100).toFixed(1) + '%';
    this.meterFocus.style.width = (clamp(this.player.focus / this.player.maxFocus, 0, 1) * 100).toFixed(1) + '%';
    const g = this.combat.getEquipped();
    const cd = this.combat.state.cooldowns[this.combat.state.equipped];
    this.meterGadget.textContent = t(g.nameKey) + (cd > 0.05 ? ' [' + cd.toFixed(1) + 's]' : '');
    this.meterPrompt.textContent = '';
    if (this.interactPill && this.interactPillText) {
      if (this.interactPillKey) {
        this.interactPillKey.style.display = (this.playerController && this.playerController.player.ridingCarpet) ? 'none' : '';
      }
      if (prompt) {
        this.interactPillText.textContent = String(prompt).replace(/^\s*\[?E\]?\s*[-—:]?\s*/i, '');
        this.interactPill.style.opacity = '1';
        this.interactPill.style.transform = 'translateX(-50%) translateY(0)';
      } else {
        this.interactPill.style.opacity = '0';
        this.interactPill.style.transform = 'translateX(-50%) translateY(6px)';
      }
    }
  }

  // KBS_KINGDOM_ATMOS_V2: Dynamic per-kingdom sun/fog/IBL + weather particles
  _updateKingdomAtmosphere(dt) {
    if (!this.player || !this.shared || !this.shared.uFogColor) return;
    const step = Math.min(Math.max(dt || 0.016, 0.001), 0.05);
    if (!this._atmColors) {
      this._atmColors = {
        elora:   { fog: new THREE.Color(0x2c485e), dens: 0.00058, sky: new THREE.Color(0xb8def7), gnd: new THREE.Color(0x435e40), sun: new THREE.Color(0xf5d298), sunI: 1.22, pCol: new THREE.Color(0xffe082), vx: 0.4,  vy: 0.35,  vz: 0.3 },
        varion:  { fog: new THREE.Color(0x749ac2), dens: 0.00066, sky: new THREE.Color(0xebf6ff), gnd: new THREE.Color(0x637e99), sun: new THREE.Color(0xe2f3ff), sunI: 1.18, pCol: new THREE.Color(0xffffff), vx: -1.8, vy: -4.2,  vz: 1.2 },
        zahir:   { fog: new THREE.Color(0xc49762), dens: 0.00054, sky: new THREE.Color(0xffebc2), gnd: new THREE.Color(0x966b40), sun: new THREE.Color(0xffdc96), sunI: 1.32, pCol: new THREE.Color(0xffdfa3), vx: 3.4,  vy: -0.35, vz: 1.1 },
        miravel: { fog: new THREE.Color(0x3a7a96), dens: 0.00056, sky: new THREE.Color(0xcaf5ff), gnd: new THREE.Color(0x336378), sun: new THREE.Color(0xfff3da), sunI: 1.18, pCol: new THREE.Color(0x9beeff), vx: 1.4,  vy: 0.25,  vz: -1.2 },
        arcadia: { fog: new THREE.Color(0x554885), dens: 0.00048, sky: new THREE.Color(0xf5e8ff), gnd: new THREE.Color(0x6f638f), sun: new THREE.Color(0xffedd0), sunI: 1.26, pCol: new THREE.Color(0xa6f6ff), vx: 0.2,  vy: 1.55,  vz: -0.2 }
      };
    }
    const k = getKingdomAt(this.player.pos.x, this.player.pos.z);
    if (this.audio && typeof this.audio.setKingdom === 'function') {
      this.audio.setKingdom(k ? k.id : 'elora');
    }
    const pal = this._atmColors[k ? k.id : 'elora'] || this._atmColors.elora;
    const tLerp = 1 - Math.exp(-2.8 * step);

    this.shared.uFogColor.value.lerp(pal.fog, tLerp);
    if (this.shared.uFogDensity) {
      this.shared.uFogDensity.value += (pal.dens - this.shared.uFogDensity.value) * tLerp;
    }
    if (this.scene && this.scene.fog) {
      this.scene.fog.color.copy(this.shared.uFogColor.value);
      if (this.shared.uFogDensity) this.scene.fog.density = this.shared.uFogDensity.value;
    }
    if (this.hemiLight) {
      this.hemiLight.color.lerp(pal.sky, tLerp);
      this.hemiLight.groundColor.lerp(pal.gnd, tLerp);
    }
    if (this.keyLight) {
      this.keyLight.color.lerp(pal.sun, tLerp);
      this.keyLight.intensity += (pal.sunI - this.keyLight.intensity) * tLerp;
    }

    if (!this._kbsAtmosPts && this.scene) {
      const N = 420;
      const arr = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        arr[i * 3]     = (Math.random() - 0.5) * 76;
        arr[i * 3 + 1] = (Math.random() - 0.2) * 32;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 76;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      pGeo.setDrawRange(0, Math.max(80, Math.round(N * (this.preset ? this.preset.particleDensity : 0.8))));
      const pMat = new THREE.PointsMaterial({
        color: 0xffffff, size: 0.42, transparent: true, opacity: 0.72,
        depthWrite: false, blending: THREE.AdditiveBlending
      });
      // KBS_BATCH2_SOFT_POINTS_V1: Soft radial glow sprite so floating motes are round, never harsh squares
      if (!this._softParticleTex) {
        const sc = document.createElement('canvas');
        sc.width = 64; sc.height = 64;
        const sctx = sc.getContext('2d');
        const g = sctx.createRadialGradient(32, 32, 1, 32, 32, 30);
        g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
        g.addColorStop(0.32, 'rgba(255,250,235,0.72)');
        g.addColorStop(0.70, 'rgba(220,240,255,0.18)');
        g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 64, 64);
        this._softParticleTex = new THREE.CanvasTexture(sc);
        this._softParticleTex.needsUpdate = true;
      }
      pMat.map = this._softParticleTex;
      pMat.transparent = true;
      pMat.depthWrite = false;
      pMat.alphaTest = 0.01;
      pMat.blending = THREE.AdditiveBlending;
      pMat.size = Math.min(Math.max((pMat.size || 0.8) * 0.72, 0.32), 0.95);
      pMat.opacity = Math.min(pMat.opacity || 0.65, 0.58);
      pMat.needsUpdate = true;
      const pts = new THREE.Points(pGeo, pMat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this._kbsAtmosPts = { pts, arr, attr: pGeo.attributes.position, mat: pMat, count: N };
    }
    if (this._kbsAtmosPts) {
      const P = this._kbsAtmosPts;
      P.mat.color.lerp(pal.pCol, tLerp);
      const px = this.player.pos.x, py = this.player.feetY + 8, pz = this.player.pos.z;
      const a = P.arr;
      const dvx = pal.vx * step, dvy = pal.vy * step, dvz = pal.vz * step;
      for (let i = 0; i < P.count; i++) {
        const i3 = i * 3;
        let x = a[i3] + dvx, y = a[i3 + 1] + dvy, z = a[i3 + 2] + dvz;
        if (x < px - 38) x += 76; else if (x > px + 38) x -= 76;
        if (z < pz - 38) z += 76; else if (z > pz + 38) z -= 76;
        if (y < py - 14) y += 30; else if (y > py + 16) y -= 30;
        a[i3] = x; a[i3 + 1] = y; a[i3 + 2] = z;
      }
      P.attr.needsUpdate = true;
    }
  }

  disposeComposer() {
    if (this.composer !== null && this.composer !== undefined) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.depthTextures) {
      for (const depth of this.depthTextures) depth.dispose();
      this.depthTextures = null;
    }
    if (this.bloomPass !== null && this.bloomPass !== undefined) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.hdrTarget !== null && this.hdrTarget !== undefined) {
      this.hdrTarget.dispose();
      this.hdrTarget = null;
    }
    this.renderPass = null;
    this.echoPass = null;
    this.lutPass = null;
  }

  static createDepthTexture(width, height) {
    const depth = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depth.format = THREE.DepthFormat;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    return depth;
  }

  rebuildComposer() {
    this.disposeComposer();
    const width = Math.max(1, Math.floor(window.innerWidth));
    const height = Math.max(1, Math.floor(window.innerHeight));

    this.hdrTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.LinearSRGBColorSpace,
      depthBuffer: true,
      stencilBuffer: false,
      samples: this.preset.msaaSamples
    });
    // Distinct depth attachments so EchoVision can reconstruct world positions
    // from whichever ping-pong target RenderPass just wrote.
    this.hdrTarget.depthTexture = Engine.createDepthTexture(width, height);
    this.composer = new EffectComposer(this.renderer, this.hdrTarget);
    this.composer.renderTarget2.depthTexture = Engine.createDepthTexture(width, height);
    this.depthTextures = [this.hdrTarget.depthTexture, this.composer.renderTarget2.depthTexture];

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.echoPass = bindEchoPass(
      new ShaderPass(createEchoVisionShader()),
      this.shared,
      { uChromaticPulse: this.chromaticPulse }
    );
    this.composer.addPass(this.echoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.preset.bloomStrength * TWILIGHT_BLOOM_STRENGTH_SCALE,
      this.preset.bloomRadius,
      Math.max(this.preset.bloomThreshold, TWILIGHT_BLOOM_THRESHOLD)
    );
    this.bloomPass.enabled = this.preset.bloom;
    this.composer.addPass(this.bloomPass);

    this.lutPass = new ShaderPass(createFilmicLUTShader());
    this.lutPass.uniforms.uChromaticPulse = this.chromaticPulse;
    this.lutPass.uniforms.uExposure.value = this.preset.exposure * TWILIGHT_EXPOSURE_SCALE;
    this.lutPass.uniforms.uLutMood.value = this.lutMood;
    this.composer.addPass(this.lutPass);
  }

  setLutMood(index) {
    const mood = clamp(Math.floor(index), 0, LUT_MOODS.length - 1);
    this.lutMood = mood;
    if (this.lutPass) this.lutPass.uniforms.uLutMood.value = mood;
    return LUT_MOODS[mood].id;
  }

  applyPreset(name) {
    if (!GRAPHICS_PRESETS[name]) return false;
    const prevMsaa = this.preset.msaaSamples;
    this.presetName = name;
    this.preset = getPreset(name);

    this.renderer.shadowMap.enabled = true;
    this.keyLight.castShadow = this.preset.shadows;
    const shadowSize = this._shadowMapSize();
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    if (this.bloomPass) {
      this.bloomPass.enabled = this.preset.bloom;
      this.bloomPass.strength = this.preset.bloomStrength * TWILIGHT_BLOOM_STRENGTH_SCALE;
      this.bloomPass.radius = this.preset.bloomRadius;
      this.bloomPass.threshold = Math.max(this.preset.bloomThreshold, TWILIGHT_BLOOM_THRESHOLD);
    }
    if (this.lutPass) {
      this.lutPass.uniforms.uExposure.value = this.preset.exposure * TWILIGHT_EXPOSURE_SCALE;
    }
    if (this.terrain) this.terrain.applyPreset(this.preset);
    if (this.architecture) this.architecture.applyPreset(this.preset);

    this.drs.setEnabled(this.preset.autoDRS);
    this.drs.setScale(this.preset.renderScale);
    if (prevMsaa !== this.preset.msaaSamples) this.rebuildComposer();
    this.resize();
    return true;
  }

  getEffectivePixelRatio() {
    const device = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio);
    return clamp(device * this.drs.scale, 0.25, DRS.maxScale * this.preset.maxPixelRatio);
  }

  resize() {
    if (this.disposed || this.contextLost) return;
    const width = Math.max(1, Math.floor(window.innerWidth));
    const height = Math.max(1, Math.floor(window.innerHeight));
    const pixelRatio = this.getEffectivePixelRatio();

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(width, height);
    }
    const bufferWidth = Math.max(1, Math.floor(width * pixelRatio));
    const bufferHeight = Math.max(1, Math.floor(height * pixelRatio));
    if (this.echoPass) this.echoPass.uniforms.uResolution.value.set(bufferWidth, bufferHeight);
    if (this.lutPass) this.lutPass.uniforms.uResolution.value.set(bufferWidth, bufferHeight);
  }

  showDiscoveryBanner(title, subtitle = '') {
    const db = this.discoveryBanner;
    if (!db || !title) return;
    db.sub.textContent = subtitle || '';
    db.title.textContent = title;
    db.el.style.opacity = '1';
    db.el.style.transform = 'translateX(-50%) translateY(0)';
    if (db.timer) clearTimeout(db.timer);
    db.timer = setTimeout(() => {
      db.el.style.opacity = '0';
      db.el.style.transform = 'translateX(-50%) translateY(-8px)';
    }, 3400);
  }

  triggerCompanionBanter(topicKey) {
    if (!this.ai || typeof this.ai.pickBanter !== 'function' || !this.banterBox) return;
    const line = this.ai.pickBanter(topicKey);
    if (!line) return;
    this.banterBox.who.textContent = line.speaker;
    this.banterBox.txt.textContent = '\u00ab' + line.text + '\u00bb';
    this.banterBox.el.style.opacity = '1';
    this.banterBox.el.style.transform = 'translateY(0)';
    if (this.banterBox.timer) clearTimeout(this.banterBox.timer);
    this.banterBox.timer = setTimeout(() => {
      if (!this.banterBox) return;
      this.banterBox.el.style.opacity = '0';
      this.banterBox.el.style.transform = 'translateY(8px)';
    }, 5200);
  }

  triggerHealFlash() {
    if (!this.healFlash) return;
    this.healFlash.style.opacity = '0.92';
    setTimeout(() => { if (this.healFlash) this.healFlash.style.opacity = '0'; }, 140);
  }

  // KBS_SHARD_PASSIVES_V1: Idempotent shard passives & shard/trust-scaled abilities (zero per-frame allocs)
  getShardCount() {
    const c = this.architecture && this.architecture.state ? this.architecture.state.sixthWorldClues : null;
    if (!c) return 0;
    let n = 0;
    if (c.elora) n++;
    if (c.varion) n++;
    if (c.zahir) n++;
    if (c.miravel) n++;
    if (c.arcadia) n++;
    return n;
  }

  applyShardPassives() {
    const p = this.player;
    if (!p) return 0;
    const shards = this.getShardCount();
    const rayanTrust = this.quests && typeof this.quests.getTrustValue === 'function'
      ? this.quests.getTrustValue('rayan') : 0;
    const lianTrust = this.quests && typeof this.quests.getTrustValue === 'function'
      ? this.quests.getTrustValue('lian') : 0;

    const prevMaxHealth = Number.isFinite(p.maxHealth) ? p.maxHealth : COMBAT.maxHealth;
    const nextMaxHealth = COMBAT.maxHealth + 8 * shards;
    const nextMaxFocus = COMBAT.maxFocus + 5 * shards;

    p.maxHealth = nextMaxHealth;
    if (nextMaxHealth > prevMaxHealth) {
      p.health = Math.min(nextMaxHealth, p.health + (nextMaxHealth - prevMaxHealth));
    } else if (p.health > nextMaxHealth) {
      p.health = nextMaxHealth;
    }
    p.maxFocus = nextMaxFocus;
    p.focus = clamp(p.focus, 0, nextMaxFocus);
    p.staminaRegenMultiplier = 1 + 0.05 * shards;
    p.parryWindowScale = 1 + 0.06 * shards + 0.03 * rayanTrust;

    this.memoryBurstDamageScaled = COMBAT.memoryBurstDamage * (1 + 0.06 * shards) + 2 * lianTrust;
    this.echoFocusCostScaled = Math.max(8, COMBAT.echoFocusCost - 1.2 * shards - lianTrust);
    this.echoCooldownScaled = COMBAT.echoCooldown * Math.max(0.55, 1 - 0.05 * shards - 0.015 * lianTrust);
    this.shardPassiveCount = shards;
    return shards;
  }

  // Snapshot for the Skills modal (called only when modal opens/renders, never per-frame).
  getAbilitySnapshot() {
    this.applyShardPassives();
    const trust = this.quests && typeof this.quests.getTrustValue === 'function'
      ? { rayan: this.quests.getTrustValue('rayan'), lian: this.quests.getTrustValue('lian') }
      : { rayan: 0, lian: 0 };
    return {
      shards: this.getShardCount(),
      trust,
      maxHealth: this.player ? this.player.maxHealth : COMBAT.maxHealth,
      baseMaxHealth: COMBAT.maxHealth,
      maxFocus: this.player ? this.player.maxFocus : COMBAT.maxFocus,
      baseMaxFocus: COMBAT.maxFocus,
      staminaRegenMult: this.player ? (this.player.staminaRegenMultiplier || 1) : 1,
      parryWindow: COMBAT.parryWindow * (this.player ? (this.player.parryWindowScale || 1) : 1),
      baseParryWindow: COMBAT.parryWindow,
      burstDamage: this.memoryBurstDamageScaled,
      baseBurstDamage: COMBAT.memoryBurstDamage,
      burstRadius: COMBAT.memoryBurstRadius,
      burstFocusCost: COMBAT.memoryBurstFocusCost,
      echoFocusCost: this.echoFocusCostScaled,
      baseEchoFocusCost: COMBAT.echoFocusCost,
      echoCooldown: this.echoCooldownScaled,
      baseEchoCooldown: COMBAT.echoCooldown,
      echoRadius: COMBAT.echoRadius,
      companion: this.ai && typeof this.ai.getCompanionSupportState === 'function'
        ? this.ai.getCompanionSupportState() : null
    };
  }

  openFinaleSequence() {
    if (!this.menus) return;
    if (this.menus.getMode() === 'finale') return;
    if (this.quests && typeof this.quests.tryAdvance === 'function') {
      this.quests.tryAdvance('q_fifth_gate');
    }
    this.finaleCompleted = true;
    if (this.architecture && this.architecture.state) this.architecture.state.finaleCompleted = true;
    this._finaleTimer = 4.5;
    this._finaleClock = 0;
    this.chromaticPulse.value = 1.0;
    if (typeof this.triggerHealFlash === 'function') this.triggerHealFlash();
    if (this.audio && typeof this.audio.playQuest === 'function') this.audio.playQuest();
    if (typeof this.showDiscoveryBanner === 'function') {
      this.showDiscoveryBanner('عبور بوابة أورنور', 'اكتملت شظايا العالم السادس — نهاية الرحلة');
    }
    this.menus.setMode('finale');
    if (this.wayfinding && typeof this.wayfinding.ping === 'function') this.wayfinding.ping();
    if (typeof this.menus.saveGame === 'function') this.menus.saveGame(false);
  }

  showToast(message) {
    if (!this.hudToasts || !message) return;
    const now = performance.now();
    if (message === this.lastToast && (now - (this.lastToastAt || 0)) < 450) return;
    this.lastToast = message;
    this.lastToastAt = now;
    const el = document.createElement('div');
    el.className = 'hud-toast hud-panel';
    el.dir = 'rtl';
    el.textContent = message;
    this.hudToasts.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
      if (this.lastToast === message) this.lastToast = '';
    }, 4200);
  }

  triggerFastTravelFlash() {
    let el = this.fastTravelFlashEl;
    if (!el) {
      el = document.getElementById('fast-travel-flash');
      if (!el) {
        el = document.createElement('div');
        el.id = 'fast-travel-flash';
        el.className = 'fast-travel-flash';
        el.setAttribute('aria-hidden', 'true');
        document.body.appendChild(el);
      }
      this.fastTravelFlashEl = el;
    }
    // Replay the CSS-only cyan flash/fade without per-frame JS allocations.
    el.classList.remove('is-active');
    void el.offsetWidth;
    el.classList.add('is-active');
  }

  getFastTravelDestinations() {
    return FAST_TRAVEL_DESTINATIONS;
  }

  fastTravelTo(destinationId) {
    const dest = FAST_TRAVEL_BY_ID[destinationId];
    if (!dest || !this.worldReady || !this.playerController || !this.terrain) return false;
    if (this.quests && typeof this.quests.isActive === 'function' && this.quests.isActive()) return false;

    // Resolve to a validated, open, walkable landing (nudges away from colliders/water).
    const landing = resolveFastTravelLanding(dest, this.terrain, this.spatialHash3D);
    const yaw = Number.isFinite(landing.yaw) ? landing.yaw : this.player.yaw;

    // Teleport player (pre-warms chunks, exits sailing, cancels combat/motion,
    // snaps player/avatar/spring-arm camera to solid ground).
    this.playerController.teleportTo(landing.x, landing.z, yaw);

    // Move active companions to safe ground beside Nader.
    if (this.ai && typeof this.ai.warpCompanionsTo === 'function') {
      this.ai.warpCompanionsTo(landing.x, landing.z, yaw);
    }

    // Keep shared player position, shadow frustum and physics accumulator in sync.
    this.shared.uPlayerPos.value.copy(this.player.pos);
    if (typeof this.updateShadowFrustum === 'function') this.updateShadowFrustum();
    this.accumulator = 0;

    // Arrival feedback: cyan flash, Arabic toast, subtle resonant chime.
    this.triggerFastTravelFlash();
    this.showToast(t('map_fast_travel_arrived', { name: t(dest.nameKey) }));
    if (this.audio && typeof this.audio.playFastTravel === 'function') {
      try { this.audio.playFastTravel(); } catch (_) { /* AudioContext may be suspended */ }
    }
    return true;
  }

  triggerEcho(origin, radius = COMBAT.echoRadius) {
    this.echoTimer = COMBAT.echoDuration;
    this.echoElapsed = 0;
    this.echoActiveRadius = radius;
    this.echoCooldown = this.echoCooldownScaled || COMBAT.echoCooldown;
    this.echoPulse = 1.0;
    this.chromaticPulse.value = 1.0;
    this.shared.uEchoOrigin.value.copy(origin);
    this.shared.uImpulsePos.value.copy(origin);
    this.shared.uImpulseStrength.value = 1.0;
    this.shared.uEchoRadius.value = 0.5;
    this.shared.uEchoStrength.value = 0.0;
    this.shared.uEchoPulse.value = 1.0;
    if (this.architecture) this.architecture.onEchoPulse(origin, radius);
    this.showToast(t('hud_echo_active'));
    if (this.audio) this.audio.playEcho();
    if (this.quests) this.quests.notifyEchoUsed(origin);
    // KBS_ECHO_WAVE_V1: Reusable self-cleaning 3D cyan pulse ring (plus gate resonance wave)
    if (this.scene && origin) {
      if (!this._echoWaveRings) {
        const ringGeo = new THREE.RingGeometry(0.82, 1.0, 48);
        const mkRing = (hex) => {
          const mat = new THREE.MeshBasicMaterial({
            color: hex, transparent: true, opacity: 0, side: THREE.DoubleSide,
            depthWrite: false, blending: THREE.AdditiveBlending
          });
          const mesh = new THREE.Mesh(ringGeo, mat);
          mesh.visible = false;
          mesh.frustumCulled = false;
          this.scene.add(mesh);
          return mesh;
        };
        this._echoWaveRings = { player: mkRing(0x7fe6ff), gate: mkRing(0xf2d79f), raf: 0 };
      }
      const ew = this._echoWaveRings;
      if (ew.raf) cancelAnimationFrame(ew.raf);
      ew.player.position.set(origin.x, (origin.y || 0) + 0.35, origin.z);
      ew.player.rotation.set(-Math.PI * 0.5, 0, 0);
      ew.player.visible = true;
      const gDist = Math.hypot(origin.x - (-610), origin.z - (-150));
      const nearGate = gDist < 42;
      if (nearGate) {
        const gy = this.terrain ? this.terrain.heightAt(-610, -150) : origin.y;
        ew.gate.position.set(-610, gy + 6.8, -147.2);
        ew.gate.rotation.set(0, 0, 0);
        ew.gate.visible = true;
      } else {
        ew.gate.visible = false;
      }
      const startMs = performance.now();
      const maxR = Math.min(Math.max(radius || 28, 12), 45);
      const step = (now) => {
        const k = Math.min(1, (now - startMs) / 950);
        const ease = 1 - Math.pow(1 - k, 2);
        ew.player.scale.setScalar(1 + ease * maxR);
        ew.player.material.opacity = (1 - k) * 0.72;
        if (nearGate) {
          ew.gate.scale.setScalar(2.6 + ease * 9.5);
          ew.gate.material.opacity = (1 - k) * 0.85;
        }
        if (k < 1) {
          ew.raf = requestAnimationFrame(step);
        } else {
          ew.player.visible = false;
          ew.gate.visible = false;
          ew.player.material.opacity = 0;
          ew.gate.material.opacity = 0;
          ew.raf = 0;
        }
      };
      ew.raf = requestAnimationFrame(step);
    }
  }

  updateCameraLook() {
    const delta = this.input.consumeMouseDelta(SCRATCH_MOUSE_DELTA);
    const sens = this.menus ? this.menus.getSensitivity() : 1;
    if (sens !== 1) {
      SCRATCH_MOUSE_DELTA.x = delta.x * sens;
      SCRATCH_MOUSE_DELTA.y = delta.y * sens;
      this.playerController.setLookDelta(SCRATCH_MOUSE_DELTA.x, SCRATCH_MOUSE_DELTA.y);
    } else {
      this.playerController.setLookDelta(delta.x, delta.y);
    }
    this.playerController.setLookFromPad(this.input.padCameraX, this.input.padCameraY);
  }

  setPaused(paused) {
    const next = !!paused;
    // Swallow keys pressed inside menus / Story Intro so closing never triggers jump/attack.
    if (this.paused && !next && this.input) this.input.clear();
    this.paused = next;
    if (this.paused) this.accumulator = 0;
  }

  // KBS_MAGIC_CARPET_V1: Toggle summon / land-only dismount for the Magic Carpet (C).
  toggleCarpet() {
    if (!this.worldReady || this.paused || (this.quests && this.quests.isActive())) return false;
    const pc = this.playerController;
    const p = this.player;
    if (!pc || !p || typeof pc.setCarpetRiding !== 'function') return false;

    if (!p.ridingCarpet) {
      // Summon cancels skiff sailing, combat and lock-on and lifts smoothly above ground/sea.
      if (p.sailing) pc.setSailing(false);
      p.lockOn = false;
      p.lockTarget = null;
      pc.setCarpetRiding(true);
      if (this.ai && typeof this.ai.warpCompanionsTo === 'function') {
        this.ai.warpCompanionsTo(p.pos.x, p.pos.z, p.yaw);
      }
      this.showToast('تم استدعاء البساط السحري');
      if (this.audio) {
        if (typeof this.audio.playCarpet === 'function') this.audio.playCarpet(true);
        else if (typeof this.audio.playResonantChime === 'function') this.audio.playResonantChime();
        else if (typeof this.audio.playUi === 'function') this.audio.playUi();
      }
      this.hudUpdateAccum = 0.35;
      return true;
    }

    // Dismount allowed only above solid land (never over deep/open water).
    const groundY = this.terrain ? this.terrain.heightAt(p.pos.x, p.pos.z) : -1;
    if (!(groundY > WORLD.seaLevel + 0.5)) {
      this.showToast('لا يمكن النزول فوق الماء العميق — توجّه نحو اليابسة');
      if (this.audio && typeof this.audio.playUi === 'function') this.audio.playUi();
      return false;
    }
    pc.setCarpetRiding(false);
    pc.snapToTerrain(p.pos.x, p.pos.z);
    p.onGround = true;
    p.inWater = false;
    if (this.ai && typeof this.ai.warpCompanionsTo === 'function') {
      this.ai.warpCompanionsTo(p.pos.x, p.pos.z, p.yaw);
    }
    if (this.audio) {
      if (typeof this.audio.playCarpet === 'function') this.audio.playCarpet(false);
      else if (typeof this.audio.playUi === 'function') this.audio.playUi();
    }
    this.hudUpdateAccum = 0.35;
    return true;
  }

  // Stride-driven surface footsteps (zero per-frame allocations).
  _updateFootsteps() {
    const p = this.player;
    if (!p || !this.audio) return;
    const moving = p.onGround && !p.inWater && !p.sailing && !p.ridingCarpet && p.moveSpeed > 0.6;
    if (!moving) {
      this._footstepAccum = 0;
      this._lastFootX = p.pos.x;
      this._lastFootZ = p.pos.z;
      return;
    }
    this._footstepAccum += Math.hypot(p.pos.x - this._lastFootX, p.pos.z - this._lastFootZ);
    this._lastFootX = p.pos.x;
    this._lastFootZ = p.pos.z;
    const sprinting = p.moveSpeed > 5.2;
    const stride = sprinting ? 2.35 : 1.85;
    if (this._footstepAccum >= stride) {
      this._footstepAccum = 0;
      if (typeof this.audio.playFootstep === 'function') {
        this.audio.playFootstep(p.surface || 'grass', sprinting);
      }
    }
  }

  handleInteract() {
    if (this.playerController.player.ridingCarpet) return null;
    if (!this.playerController.canInteract()) return null;
    // Disembark / board the Miravel skiff via Captain Tariq or Dana.
    if (this.playerController.player.sailing) {
      this.playerController.setSailing(false);
      this.playerController.consumeInteract();
      this.showToast('\u063a\u0627\u062f\u0631\u062a \u0627\u0644\u0642\u0627\u0631\u0628 \u0625\u0644\u0649 \u0627\u0644\u064a\u0627\u0628\u0633\u0629');
      return { type: 'disembark' };
    }
    // NPC interaction takes priority over environmental interactables.
    if (this.ai) {
      const npc = this.ai.nearestNpc(this.player.pos, this.player.feetY + 1.2, COMBAT.interactRange);
      if (npc) {
        this.playerController.consumeInteract();
        if (npc.id === 'captain_tariq') {
          this.playerController.setSailing(true);
          this.showToast(t('hud_sail'));
        } else {
          this.ai.interactNpc(npc);
          if (this.quests) this.quests.notifyInteract({ type: 'npc', id: npc.id }, this.player.pos);
        }
        if (this.audio) this.audio.playUi();
        return npc;
      }
    }
    if (!this.architecture) return null;
    const p = SCRATCH_INTERACT.set(
      this.player.pos.x,
      this.player.feetY + PHYSICS.eyeHeight * 0.75,
      this.player.pos.z
    );
    const result = this.architecture.interactNearest(p, COMBAT.interactRange);
    if (!result) {
      if (this.ai && typeof this.ai.findFacedCompanion === 'function') {
        const comp = this.ai.findFacedCompanion(this.player.pos, this.player.yaw);
        if (comp && this.quests) {
          this.playerController.consumeInteract();
          this.quests.openDialogue(comp.id);
          return { type: 'companion', id: comp.id };
        }
      }
      return null;
    }
    this.playerController.consumeInteract();
    if (typeof result === 'string') {
      this.showToast(result);
      if (this.audio) this.audio.playUi();
      return result;
    }
    if (result.type === 'echoPulse' && result.origin) {
      this.triggerEcho(result.origin);
    } else if (result.type === 'sixthClue') {
      this.chromaticPulse.value = 1.0;
      this.applyShardPassives();
      if (result.count >= 5) {
        this.showToast('اكتملت الشظايا الخمس (5 / 5)! عُد إلى البوابة الخامسة في أركاديا لعبور بوابة أورنور.');
        this.showDiscoveryBanner('شظايا العالم السادس: 5 / 5', 'عُد إلى البوابة الخامسة في أركاديا');
        if (this.wayfinding && typeof this.wayfinding.ping === 'function') this.wayfinding.ping();
      } else {
        this.showToast(result.message || t('hud_sixth_clue', { count: result.count }));
        this.showDiscoveryBanner(`\u0634\u0638\u064a\u0629 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633 (${result.count} / 5)`, '\u0627\u0643\u062a\u0634\u0627\u0641 \u0623\u062b\u0631\u064a');
      }
      this.triggerCompanionBanter('shard');
    } else if (result.type === 'fifthBell') {
      this.chromaticPulse.value = 0.7;
      this.showToast(result.message || t('q_sq001_obj2'));
    } else if (result.type === 'fifthGate') {
      const shardCount = Number.isFinite(result.shards) ? result.shards : this.getShardCount();
      if (shardCount >= 5) {
        this.openFinaleSequence();
        return result;
      } else {
        this.chromaticPulse.value = 0.85;
        this.showToast(result.unlocked ? t('realm_ornoor') : t('q_mq39_title'));
        if (this.quests) this.quests.notifyInteract({ type: 'npc', id: 'fifth_gate' }, this.player.pos);
      }
    } else if (result.type === 'puzzleSolved') {
      this.showToast(result.message || t('hud_quest_updated', { objective: safeT(result.id) || t('hud_active_quest') }));
      if (this.quests) this.quests.notifyInteract(result, this.player.pos);
    } else if (result.type === 'secretReveal') {
      this.chromaticPulse.value = 0.8;
      this.showToast(t('hud_codex_unlocked', { title: safeT(result.id) || t('hud_active_quest') }));
    } else if (result.type === 'shipBoard' && result.dest) {
      this.playerController.teleportTo(result.dest.x, result.dest.z, result.dest.yaw, result.dest.y);
      if (this.ai && typeof this.ai.warpCompanionsTo === 'function') {
        this.ai.warpCompanionsTo(result.dest.x, result.dest.z, result.dest.yaw, result.dest.y);
      }
      this.showToast(t(result.labelKey || 'ship_board_prompt'));
    } else if (result.type === 'codex') {
      this.showToast(t('hud_codex_unlocked', { title: safeT(result.id) || t('hud_active_quest') }));
    } else if (result.type === 'npc') {
      if (result.sail || result.id === 'captain_tariq') {
        this.playerController.setSailing(true);
        this.showToast(t('hud_sail'));
      } else if (this.ai) {
        this.ai.speak(result.id);
      }
      if (this.quests) this.quests.notifyInteract(result, this.player.pos);
    } else if (result.light || (typeof result.id === 'string' && result.id.startsWith('campfire_'))) {
      this.player.health = this.player.maxHealth;
      this.player.stamina = this.player.maxStamina;
      this.player.focus = this.player.maxFocus;
      this.triggerHealFlash();
      this.triggerCompanionBanter('campfire');
      this.showToast('\u0627\u0633\u062a\u0631\u062d\u062a \u0639\u0646\u062f \u0646\u0627\u0631 \u0627\u0644\u0645\u062e\u064a\u0651\u0645 \u2014 \u0627\u0633\u062a\u0639\u062f\u062a \u0642\u0648\u0627\u0643 \u0628\u0627\u0644\u0643\u0627\u0645\u0644 \u0648\u062a\u0645 \u0627\u0644\u062d\u0641\u0638');
      if (this.audio && typeof this.audio.playQuest === 'function') this.audio.playQuest();
      if (this.menus) this.menus.saveGame(false);
    } else if (result.type === 'story') {
      this.showToast(t('hud_codex_unlocked', { title: t('poi_ash_village') }));
      if (this.quests) this.quests.notifyInteract(result, this.player.pos);
    } else if (result.type === 'gate') {
      this.showToast(result.message || t('hud_quest_updated', { objective: t('hud_active_quest') }));
    } else if (result.type === 'bell' || result.type === 'chime' || result.type === 'puzzle') {
      this.showToast(result.message || t('hud_quest_updated', { objective: t('hud_active_quest') }));
    } else {
      const label = this.formatInteractLabel(result);
      if (label) this.showToast(label);
    }
    if (this.audio && result.type !== 'echoPulse') this.audio.playUi();
    return result;
  }

  toggleLockOn() {
    if (!this.ai || !this.playerController) return;
    const p = this.player;
    if (p.ridingCarpet) return;
    const enemies = this.ai.enemies;
    if (p.lockOn) {
      p.lockOn = false;
      p.lockTarget = null;
      this.showToast('\u062a\u0645 \u0625\u0644\u063a\u0627\u0621 \u0642\u0641\u0644 \u0627\u0644\u0647\u062f\u0641');
      return;
    }
    const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let best = null, bestScore = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || !e.alive || e.dead) continue;
      const dx = e.position.x - p.pos.x;
      const dz = e.position.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > COMBAT.lockOnRange || d < 0.01) continue;
      const dot = (dx * fx + dz * fz) / d;
      // Favor enemies in front of the camera + slight priority for bosses
      const score = d * (1.45 - dot * 0.55) * (e.isBoss ? 0.85 : 1.0);
      if (score < bestScore) { bestScore = score; best = e; }
    }
    p.lockTarget = best;
    p.lockOn = best !== null;
    if (best) {
      const lbl = (best.nameKey && safeT(best.nameKey)) || (best.isBoss ? '\u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a' : '\u0637\u064a\u0641 \u0627\u0644\u0638\u0644');
      this.showToast(lbl);
    }
  }

  _updateBatch1Combat(dt) {
    const p = this.player;
    if (!p) return;

    // 1. Boss Health Bar
    if (this.bossBar && this.ai && Array.isArray(this.ai.enemies)) {
      let activeBoss = null;
      for (let i = 0; i < this.ai.enemies.length; i++) {
        const e = this.ai.enemies[i];
        if (!e || !e.isBoss) continue;
        if (!e.alive || e.dead || e.health <= 0) {
          if (this._defeatedBosses && !this._defeatedBosses.has(e)) {
            this._defeatedBosses.add(e);
            this.showToast('\u062a\u0645 \u062f\u062d\u0631 \u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a!');
            this.triggerCompanionBanter('boss_defeated');
            if (this.audio && typeof this.audio.playQuest === 'function') this.audio.playQuest();
          }
          continue;
        }
        const d = e.position.distanceTo(p.pos);
        if (d < 44 || (e.health < e.maxHealth && d < 75)) {
          activeBoss = e;
          break;
        }
      }
      if (activeBoss) {
        const pct = Math.max(0, Math.min(100, (activeBoss.health / Math.max(1, activeBoss.maxHealth)) * 100));
        this.bossBar.box.style.display = 'block';
        this.bossBar.box.style.opacity = '1';
        this.bossBar.name.textContent = (activeBoss.nameKey && safeT(activeBoss.nameKey)) || '\u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a';
        this.bossBar.hpText.textContent = `${Math.ceil(activeBoss.health)} / ${Math.round(activeBoss.maxHealth)}`;
        this.bossBar.fill.style.width = pct.toFixed(1) + '%';
        this.bossBar.trail.style.width = pct.toFixed(1) + '%';
      } else {
        this.bossBar.box.style.opacity = '0';
        this.bossBar.box.style.display = 'none';
      }
    }

    // 2. Combo Counter Badge
    if (this.comboBadge && this.combat && typeof this.combat.getCombo === 'function') {
      const c = this.combat.getCombo();
      if (c && c.count >= 2 && c.timer > 0) {
        this.comboBadge.textContent = `\u0633\u0644\u0633\u0644\u0629 \u0627\u0644\u0636\u0631\u0628\u0627\u062a \u00d7${c.count}`;
        this.comboBadge.style.opacity = '1';
        this.comboBadge.style.transform = 'scale(1)';
      } else {
        this.comboBadge.style.opacity = '0';
        this.comboBadge.style.transform = 'scale(.9)';
      }
    }

    // 3. Damage Vignette (hit flash + low-health pulse)
    if (this.damageVignette) {
      const hpRatio = p.health / Math.max(1, p.maxHealth);
      const hurtAlpha = p.hurtTimer > 0 ? Math.min(1, p.hurtTimer * 3.4) * 0.85 : 0;
      const lowAlpha = hpRatio < 0.30 && hpRatio > 0
        ? (0.28 + Math.sin(this.simTime * 5.2) * 0.14) * ((0.30 - hpRatio) / 0.30 + 0.35)
        : 0;
      this.damageVignette.style.opacity = Math.min(0.95, Math.max(hurtAlpha, lowAlpha)).toFixed(2);
    }

    // 4. Graceful Player Death -> Respawn at nearest campfire
    if (p.health <= 0) {
      if (this._respawnTimer <= 0) {
        this._respawnTimer = 1.5;
        p.lockOn = false;
        p.lockTarget = null;
        this.showToast('\u0633\u0642\u0637 \u0646\u0627\u062f\u0631 \u2014 \u0627\u0644\u0639\u0648\u062f\u0629 \u0644\u0623\u0642\u0631\u0628 \u0646\u0627\u0631 \u0645\u062e\u064a\u0651\u0645...');
      } else {
        this._respawnTimer -= dt;
        if (this._respawnTimer <= 0) {
          let rx = -1180, rz = -350, bestD2 = Infinity;
          const camps = this.architecture && Array.isArray(this.architecture.campfires) ? this.architecture.campfires : [];
          for (let i = 0; i < camps.length; i++) {
            const c = camps[i];
            const cx = c && c.position ? c.position.x : (c ? c.x : NaN);
            const cz = c && c.position ? c.position.z : (c ? c.z : NaN);
            if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
            const d2 = (cx - p.pos.x) * (cx - p.pos.x) + (cz - p.pos.z) * (cz - p.pos.z);
            if (d2 < bestD2) { bestD2 = d2; rx = cx + 3.2; rz = cz + 3.2; }
          }
          p.health = p.maxHealth;
          p.stamina = p.maxStamina;
          p.focus = p.maxFocus;
          this.applyShardPassives();
          p.health = p.maxHealth;
          this.playerController.teleportTo(rx, rz, p.yaw);
          p.invulnTimer = 2.2;
          if (this.ai && typeof this.ai.warpCompanionsTo === 'function') {
            this.ai.warpCompanionsTo(rx, rz, p.yaw);
          }
          if (this.ai && typeof this.ai.resetCompanionCooldowns === 'function') {
            this.ai.resetCompanionCooldowns();
          }
          this.showToast('\u0639\u062f\u062a \u0625\u0644\u0649 \u0646\u0627\u0631 \u0627\u0644\u0645\u062e\u064a\u0651\u0645 \u0628\u0643\u0627\u0645\u0644 \u0642\u0648\u0627\u0643');
        }
      }
    }
  }

  fixedUpdate(dt) {
    this.simTime += dt;
    this.shared.uTime.value = this.simTime;
    if (!this.worldReady) return;
    if (this.paused || (this.quests && this.quests.isActive())) {
      // Keep HUD/objective responsive but freeze simulation.
      if (this.quests) this.quests.update(dt, this.player ? this.player.pos : null);
      return;
    }
    // KBS_QUEST_TICK_V1: Keep proximity quests (reach/visit) updating during active gameplay
    if (this.quests) this.quests.update(dt, this.player ? this.player.pos : null);
    this.applyShardPassives();

    // q_silence: completing the oren_chamber dialogue OR defeating the Guardian of Silence advances the quest.
    if (this.quests && this.ai && typeof this.quests.getTarget === 'function') {
      const qTarget = this.quests.getTarget();
      if (qTarget && qTarget.id === 'oren_chamber') {
        const stats = typeof this.ai.getStats === 'function' ? this.ai.getStats() : null;
        if (stats && !stats.bossActive && !this._silenceBossRewarded) {
          this._silenceBossRewarded = true;
          if (typeof this.quests.tryAdvance === 'function') {
            this.quests.tryAdvance('q_silence');
          }
          this.showToast('تم إسكات حارس الصمت. الحقيقة تقترب.');
          if (this.audio) this.audio.playQuest();
        }
      }
    }

    this.echoCooldown = Math.max(0, this.echoCooldown - dt);
    const interactResult = this.input.pressedAction(ACTIONS.interact) ? this.handleInteract() : null;
    // E doubles as Memory-Burst and contextual Interact: burst only when nothing was interacted with.
    const echoPressed = this.input.pressedAction(ACTIONS.echoVision);
    const burstPressed = this.input.pressedAction(ACTIONS.memoryBurst) && !interactResult && !this.playerController.player.ridingCarpet;
    if (echoPressed || burstPressed) {
      const cost = burstPressed ? COMBAT.memoryBurstFocusCost : this.echoFocusCostScaled;
      if (this.echoCooldown > 0 || this.player.focus < cost) {
        this.showToast(t('hud_echo_ready'));
      } else {
        this.player.focus = Math.max(0, this.player.focus - cost);
        SCRATCH_ECHO.set(this.player.pos.x, this.player.feetY + 1.15, this.player.pos.z);
        this.triggerEcho(SCRATCH_ECHO, burstPressed ? COMBAT.memoryBurstRadius : COMBAT.echoRadius);
        if (burstPressed && this.ai) {
          for (let i = 0; i < this.ai.enemies.length; i++) {
            const e = this.ai.enemies[i];
            if (e.alive && e.position.distanceTo(this.player.pos) <= COMBAT.memoryBurstRadius) {
              e.takeDamage(this.memoryBurstDamageScaled, this.player.pos, BURST_HIT_OPTS);
            }
          }
        }
      }
    }
    // Right-click is also mapped to Heavy Cleave / Use Gadget in config; Tab alone cycles lock-on.
    if (this.input.pressedAction(ACTIONS.lockOn) && !this.input.pressedAction(ACTIONS.useGadget)) {
      this.toggleLockOn();
    }
    if (this.input.pressedAction(ACTIONS.heal)) {
      this.player.health = Math.min(this.player.maxHealth, this.player.health + 30);
      this.showToast(t('hud_health'));
    }
    if (this.input.pressedAction(ACTIONS.focusTonic)) {
      this.player.focus = Math.min(this.player.maxFocus, this.player.focus + 35);
      this.showToast(t('hud_focus'));
    }
    if (this.input.pressedAction(ACTIONS.profiler) && this.profilerEl !== null) {
      this.profilerEl.hidden = !this.profilerEl.hidden;
      if (!this.profilerEl.hidden) this.fpsAccum = PROFILER_INTERVAL;
    }
    // Debug-only LUT mood presets live on F6-F9. Keys 1-4 are reserved for gadgets only.
    for (let i = 0; i < 4; i++) {
      if (this.input.pressedAction(ACTIONS['lutMood' + (i + 1)])) this.setLutMood(i);
    }
    // Gadget activation SFX (1-4 only switch gadgets)
    if (!this.playerController.player.ridingCarpet) {
      for (let i = 0; i < 4; i++) {
        if (this.input.pressedAction(ACTIONS['gadget' + (i + 1)])) {
          if (this.audio) this.audio.playGadget(i);
        }
      }
    }

    // Magic Carpet summon/dismount (C) — at most once per rendered frame across fixed substeps.
    if (this.input.pressedAction(ACTIONS.carpet) && this._carpetToggleFrame !== this.frameCount) {
      this._carpetToggleFrame = this.frameCount;
      this.toggleCarpet();
    }

    // Echo Vision spherical wave + interactive grass impulse envelope.
    if (this.echoTimer > 0) {
      this.echoTimer = Math.max(0, this.echoTimer - dt);
      this.echoElapsed += dt;
      const expand = clamp(this.echoElapsed / 1.15, 0, 1);
      const fade = clamp(this.echoTimer / 1.25, 0, 1);
      this.shared.uEchoRadius.value = Math.max(0.5, this.echoActiveRadius * expand);
      this.shared.uEchoStrength.value = smoothstep(0, 0.32, this.echoElapsed) * fade;
      this.shared.uEchoPulse.value = (1 - expand) * 0.9;
    } else {
      this.shared.uEchoStrength.value = 0;
      this.shared.uEchoPulse.value = 0;
    }
    this.echoPulse = Math.max(0, this.echoPulse - dt * 1.8);
    this.chromaticPulse.value = Math.max(0, this.chromaticPulse.value - dt * 2.2);
    this.shared.uImpulseStrength.value = Math.max(0, this.shared.uImpulseStrength.value - dt * 1.4);

    const slowFactor = this.combat.getSlowMoFactor();
    const simDt = dt * slowFactor;
    this.playerController.update(simDt, this.input, this.colliderScratch);
    this._updateFootsteps();
    this.combat.update(simDt, this.input, this.ai ? this.ai.enemies : [], this.simTime);
    if (this.ai) this.ai.update(simDt, this.player, this.input);

    this.shared.uPlayerPos.value.copy(this.player.pos);
    if (this.player.pendant && this.player.pendant.rotation) {
      this.player.pendant.rotation.y = this.simTime * 1.7;
    }
  }

  updateCamera() {
    this.playerController.updateCamera(PHYSICS.fixedDt, this.camera, this.terrain);
  }

  updateShadowFrustum() {
    const p = this.player.pos;
    const sunDir = this.shared.uSunDir.value;
    // Snap the shadow camera target in light-space to exact shadow-map texels
    // so the ±55m frustum follows Nader without shimmering shadow edges.
    const texelSize = (SHADOW_FRUSTUM_HALF * 2) / this.keyLight.shadow.mapSize.x;
    SHADOW_RIGHT.copy(SHADOW_WORLD_UP).cross(sunDir);
    if (SHADOW_RIGHT.lengthSq() < 1e-6) SHADOW_RIGHT.set(1, 0, 0);
    else SHADOW_RIGHT.normalize();
    SHADOW_UP.copy(sunDir).cross(SHADOW_RIGHT).normalize();
    const baseY = Number.isFinite(this.player.feetY) ? this.player.feetY : p.y;
    SHADOW_TARGET.set(p.x, baseY, p.z);
    const projR = SHADOW_TARGET.dot(SHADOW_RIGHT);
    const projU = SHADOW_TARGET.dot(SHADOW_UP);
    SHADOW_TARGET
      .addScaledVector(SHADOW_RIGHT, Math.round(projR / texelSize) * texelSize - projR)
      .addScaledVector(SHADOW_UP, Math.round(projU / texelSize) * texelSize - projU);
    this.keyLight.target.position.copy(SHADOW_TARGET);
    this.keyLight.position.copy(sunDir).multiplyScalar(SHADOW_LIGHT_DISTANCE).add(SHADOW_TARGET);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.updateMatrixWorld();
    if (this.playerFillLight) {
      this.playerFillLight.position.set(p.x, baseY + 2.15, p.z);
    }
  }

  updateHUD(frameDt) {
    if (!this.hudKingdomChip) return;
    this.hudUpdateAccum += frameDt;
    if (this.hudUpdateAccum < 0.35) return;
    this.hudUpdateAccum = 0;
    const k = getKingdomAt(this.player.pos.x, this.player.pos.z);
    const echo = this.shared.uEchoStrength.value > 0.01
      ? t('hud_echo_active') : t('hud_echo_ready');
    this.hudKingdomChip.textContent = `${k ? k.nameAr : t('map_title')}  ·  ${echo}`;
    if (k && k.id && k.id !== this._lastKingdomId) {
      if (this._lastKingdomId !== null) {
        this.showDiscoveryBanner(k.nameAr, '\u062f\u062e\u0648\u0644 \u0645\u0645\u0644\u0643\u0629');
        this.triggerCompanionBanter('kingdom_' + k.id);
        if (this.audio && typeof this.audio.playUi === 'function') this.audio.playUi();
      }
      this._lastKingdomId = k.id;
    }
    if (this.architecture && Array.isArray(this.architecture.landmarks) && this._discoveredBannerIds) {
      for (let i = 0; i < this.architecture.landmarks.length; i++) {
        const lm = this.architecture.landmarks[i];
        if (!lm || !lm.position || this._discoveredBannerIds.has(lm.id)) continue;
        const dx = lm.position.x - this.player.pos.x;
        const dz = lm.position.z - this.player.pos.z;
        if (dx * dx + dz * dz < 42 * 42) {
          this._discoveredBannerIds.add(lm.id);
          const lmName = safeT(lm.nameKey);
          if (lmName) this.showDiscoveryBanner(lmName, '\u0627\u0643\u062a\u0634\u0627\u0641 \u0645\u0639\u0644\u0645');
          break;
        }
      }
    }
    if (this.meterClues && this.architecture && typeof this.architecture.getStats === 'function') {
      const cCount = this.architecture.getStats().clues || 0;
      this.meterClues.textContent = `\u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633: ${cCount} / 5`;
    }

    const onCarpet = !!(this.playerController && this.playerController.player.ridingCarpet);
    let prompt = (!onCarpet && this.ai) ? this.ai.currentPrompt : '';
    if (!prompt && this.architecture && !this.playerController.player.sailing && !onCarpet) {
      const interact = this.architecture.peekNearest(
        SCRATCH_INTERACT.set(this.player.pos.x, this.player.feetY + 1.2, this.player.pos.z),
        COMBAT.interactRange
      );
      prompt = this.formatInteractLabel(interact);
    }
    if (!prompt && this.ai && typeof this.ai.findFacedCompanion === 'function' && !this.playerController.player.sailing && !onCarpet) {
      const comp = this.ai.findFacedCompanion(this.player.pos, this.player.yaw);
      if (comp) prompt = '\u062a\u062d\u062f\u0651\u062b \u0645\u0639 ' + comp.name;
    }
    if (this.playerController && this.playerController.player.sailing) prompt = '\u0625\u0628\u062d\u0627\u0631 [W/S] \u00b7 \u062a\u0648\u062c\u064a\u0647 [A/D] \u00b7 \u0646\u0632\u0648\u0644 [E]';
    if (onCarpet) prompt = 'البساط السحري: [W/S] حركة · [A/D] توجيه · [Space/Shift] ارتفاع/هبوط · [C] نزول';
    this.updateMeterDOM(prompt);
  }

  updateProfiler(frameDt) {
    if (this.profilerEl === null || this.profilerEl.hidden) return;
    this.fpsAccum += frameDt;
    this.fpsFrames++;
    if (this.fpsAccum < PROFILER_INTERVAL) return;
    this.fps = this.fpsFrames / this.fpsAccum;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    const info = this.renderer.info.render;
    const worldStats = this.terrain ? this.terrain.getStats() : null;
    const archStats = this.architecture ? this.architecture.getStats() : null;
    const k = getKingdomAt(this.player.pos.x, this.player.pos.z);
    this.profilerEl.textContent =
      `KBS M3 | FPS: ${this.fps.toFixed(1)} | Frame: ${this.drs.averageMs.toFixed(2)} ms\n` +
      `DRS: ${this.drs.scale.toFixed(2)}x (${this.preset.autoDRS ? 'AUTO' : 'MANUAL'}) | ` +
      `Ratio: ${this.getEffectivePixelRatio().toFixed(2)} | Preset: ${this.presetName}\n` +
      `Calls: ${info.calls} | Tris: ${info.triangles} | Steps/f: ${this.fixedSteps}\n` +
      `Chunks: ${worldStats ? worldStats.activeChunks : 0} | Blades: ${worldStats ? worldStats.grassBlades : 0} | ` +
      `Refl: ${worldStats ? worldStats.reflectionSize : 0}\n` +
      `Colliders: ${archStats ? archStats.colliders : 0} | Puzzles: ${archStats ? archStats.puzzles : 0} | ` +
      `Clues: ${archStats ? archStats.clues : 0}/5\n` +
      `Realm: ${k ? k.nameEn : 'Open Sea'} | LUT: ${LUT_MOODS[this.lutMood].id} | ` +
      `Input: ${this.input.gamepadConnected ? 'Gamepad' : 'KB/M'}`;
  }

  render(frameDt) {
    if (this.contextLost || this.disposed || !this.worldReady) return;
    this.updateCamera();
    this.terrain.update(frameDt, this.camera, this.player.pos, this.architecture.state.subRealm);
    this.architecture.update(frameDt, this.shared.uTime.value);
    if (this.combatFeedback) {
      this.combatFeedback.update(frameDt, this.ai ? this.ai.enemies : null, this.player); this._updateBatch1Combat(frameDt);
    }
    if (this.wayfinding) {
      this.wayfinding.update(frameDt, this.player, this.player.yaw, this.shared.uTime.value);
    }
    this.updateShadowFrustum();
    this.updateHUD(frameDt);

    this.renderer.info.reset();
    if (this.preset.oceanReflections > 0) {
      this.terrain.ocean.renderReflection(this.camera);
    }
    this.echoPass.uniforms.tDepth.value = this.composer.readBuffer.depthTexture;
    this.echoPass.uniforms.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    this.echoPass.uniforms.uCameraWorld.value.copy(this.camera.matrixWorld);
    this._updateKingdomAtmosphere(frameDt);
    if (this._finaleTimer > 0) {
      this._finaleTimer = Math.max(0, this._finaleTimer - frameDt);
      this._finaleClock += frameDt;
      const k = this._finaleTimer / 4.5;
      this.chromaticPulse.value = Math.max(0, (0.42 + 0.3 * Math.sin(this._finaleClock * 6.5)) * k + 0.08 * k);
      if (this._finaleTimer <= 0) this.chromaticPulse.value = 0;
    }
    this.composer.render(frameDt);
  }

  frame = (nowMs) => {
    if (!this.running || this.disposed) return;
    this.rafId = requestAnimationFrame(this.frame);

    let frameDt = (nowMs - this.lastTime) * 0.001;
    this.lastTime = nowMs;
    if (frameDt > PHYSICS.maxDt) frameDt = PHYSICS.maxDt;
    if (frameDt < 0) frameDt = 0;
    if (document.hidden) return;

    this.frameCount++;
    this.drs.record(frameDt * 1000);
    this.drs.update(nowMs);

    this.input.update(frameDt);
    const gameplayBlocked = this.paused || (this.quests && this.quests.isActive()) || (this.menus && this.menus.getMode() !== 'playing');
    if (!gameplayBlocked) this.updateCameraLook();
    this.fixedSteps = 0;
    if (!gameplayBlocked) {
      this.accumulator += frameDt;
      while (this.accumulator >= PHYSICS.fixedDt && this.fixedSteps < PHYSICS.maxSubSteps) {
        this.fixedUpdate(PHYSICS.fixedDt);
        this.accumulator -= PHYSICS.fixedDt;
        this.fixedSteps++;
      }
      if (this.fixedSteps === PHYSICS.maxSubSteps) this.accumulator = 0;
    } else {
      this.accumulator = 0;
      if (this.quests) this.quests.update(frameDt, this.player ? this.player.pos : null);
      if (this.menus) this.menus.update(frameDt);
    }
    if (!gameplayBlocked) {
      if (this.menus) this.menus.update(frameDt);
    }

    this.updateProfiler(frameDt);
    this.render(frameDt);
    this.input.endFrame();
  };

  start() {
    if (this.running || this.disposed || !this.worldReady) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    if (this.audio && typeof this.audio.dispose === 'function') this.audio.dispose();
    this.input.dispose();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pagehide', this._onPageHide);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);

    this.disposeComposer();
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.combat) this.combat.dispose();
    if (this.combatFeedback) this.combatFeedback.dispose();
    if (this.wayfinding) this.wayfinding.dispose();
    if (this.ai) this.ai.dispose();
    if (this.playerController) this.playerController.dispose();
    if (this.terrain) this.terrain.dispose();
    if (this.architecture) this.architecture.dispose();
    if (this.textures) this.textures.dispose();
    this.scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (let i = 0; i < materials.length; i++) materials[i].dispose();
      }
    });
    this.renderer.dispose();
  }
}

function setBootStage(track, fill, status, progress, statusKey) {
  const pct = Math.round(progress * 100);
  fill.style.transform = `scaleX(${progress})`;
  track.setAttribute('aria-valuenow', String(pct));
  status.textContent = t(statusKey);
}

async function boot() {
  const canvas = document.getElementById('game-canvas');
  const bootScreen = document.getElementById('boot-screen');
  const bootTitle = document.getElementById('boot-title');
  const bootSubtitle = document.getElementById('boot-subtitle');
  const bootTrack = document.getElementById('boot-progress-track');
  const bootFill = document.getElementById('boot-progress-fill');
  const bootStatus = document.getElementById('boot-status');
  const startButton = document.getElementById('btn-start-journey');
  const profilerEl = document.getElementById('profiler');
  const hudRoot = document.getElementById('hud-root');

  bootTitle.textContent = t('game_title');
  bootSubtitle.textContent = t('game_subtitle');
  startButton.textContent = t('btn_start_journey');
  setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[0].progress, BOOT_STAGES[0].statusKey);

  let engine;
  try {
    engine = new Engine(canvas, profilerEl, hudRoot);
  } catch (error) {
    bootStatus.textContent = String(error && error.message ? error.message : error);
    console.error('[KBS] Engine initialization failed:', error);
    return;
  }

  window.__KBS__ = {
    engine,
    setPreset: (name) => engine.applyPreset(name),
    setLutMood: (index) => engine.setLutMood(index),
    getStats: () => ({
      fps: engine.fps,
      averageMs: engine.drs.averageMs,
      drsScale: engine.drs.scale,
      pixelRatio: engine.getEffectivePixelRatio(),
      preset: engine.presetName,
      fixedSteps: engine.fixedSteps,
      simTime: engine.simTime,
      drawCalls: engine.renderer.info.render.calls,
      triangles: engine.renderer.info.render.triangles,
      world: engine.terrain ? engine.terrain.getStats() : null,
      architecture: engine.architecture ? engine.architecture.getStats() : null
    }),
    dispose: () => engine.dispose()
  };

  try {
    await yieldToBrowser();
    // Verify deterministic noise primitives before heavier world stages arrive.
    const noise = new SimplexNoise(0x5eed1234);
    const sampleA = fbm2D(12.5, -4.25, 4, 2, 0.5, noise);
    const sampleB = fbm2D(12.5, -4.25, 4, 2, 0.5, noise);
    if (sampleA !== sampleB) throw new Error('Deterministic noise verification failed.');
    worley2D(3.2, -1.7, 17);
    setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[1].progress, BOOT_STAGES[1].statusKey);

    // Stage: 100% procedural PBR maps + 5-biome atlas + RTL Arabic signage.
    await engine.loadTextures((fraction) => {
      const p = BOOT_STAGES[1].progress + fraction *
        (BOOT_STAGES[2].progress - BOOT_STAGES[1].progress);
      setBootStage(bootTrack, bootFill, bootStatus, p, BOOT_STAGES[1].statusKey);
    });

    // Unlock procedural WebAudio safely on the very first user gesture.
    engine.audio = createProceduralAudio();
    const unlockAudio = () => { if (engine.audio) engine.audio.unlock(); };
    window.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    window.addEventListener('keydown', unlockAudio, { once: true, passive: true });

    // Stage: 4km heightfield, Gerstner ocean, instanced foliage, 5 kingdoms & puzzles.
    setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[2].progress, BOOT_STAGES[2].statusKey);
    await engine.loadWorld((fraction) => {
      const p = BOOT_STAGES[2].progress + fraction *
        (BOOT_STAGES[3].progress - BOOT_STAGES[2].progress);
      setBootStage(bootTrack, bootFill, bootStatus, p, BOOT_STAGES[2].statusKey);
    });

    await yieldToBrowser();
    setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[3].progress, BOOT_STAGES[3].statusKey);
    engine.renderer.compile(engine.scene, engine.camera);
    engine.resize();
    engine.start();

    // Milestone 4 systems: quests/dialogue, RTL menus + save.
    engine.quests = createQuestDialogueSystem({
      onToast: (msg) => engine.showToast(msg),
      onSaveRequest: () => { if (engine.menus) engine.menus.saveGame(false); },
      audio: engine.audio
    });
    engine.menus = createMenusAndHud({ engine, audio: engine.audio, quests: engine.quests, canvas });
    engine.wayfinding = createWayfindingSystem({
      scene: engine.scene,
      hudRoot,
      terrain: engine.terrain,
      quests: engine.quests,
      architecture: engine.architecture,
      ai: engine.ai,
      onToast: (msg) => engine.showToast(msg),
      audio: engine.audio
    });
    engine.menus.showTitle();

    await yieldToBrowser();
    setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[4].progress, BOOT_STAGES[4].statusKey);
    startButton.disabled = false;
    startButton.focus();
  } catch (error) {
    bootStatus.textContent = String(error && error.message ? error.message : error);
    console.error('[KBS] World boot failed:', error);
    return;
  }

  const launch = async () => {
    bootScreen.classList.add('is-hidden');
    canvas.focus();
    hudRoot.setAttribute('data-booted', 'true');
    startButton.removeEventListener('click', launch);
    if (engine.audio) await engine.audio.resume();
    // Title menu is already visible; keep it as the main entry (New/Continue/Settings).
  };
  startButton.addEventListener('click', launch);
}

boot();
