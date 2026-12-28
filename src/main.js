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
import { t } from './data/locale_ar.js';

// Module-scope scratch objects: never allocate inside requestAnimationFrame.
const SCRATCH_MOUSE_DELTA = new THREE.Vector2();
const SCRATCH_FORWARD = new THREE.Vector3();
const SCRATCH_RIGHT = new THREE.Vector3();
const SCRATCH_MOVE = new THREE.Vector3();
const SCRATCH_ECHO = new THREE.Vector3();
const SCRATCH_INTERACT = new THREE.Vector3();
const SCRATCH_CAM_DIR = new THREE.Vector3();
const SCRATCH_CAM_TARGET = new THREE.Vector3();
const SCRATCH_CAM_LOOK = new THREE.Vector3();
const HEAVY_HOLD_SECONDS = 0.25;
const PROFILER_INTERVAL = 0.25;
// Perpetual twilight grading: keep HDR highlights on lanterns/Heart only.
const TWILIGHT_EXPOSURE_SCALE = 0.82;
const TWILIGHT_BLOOM_STRENGTH_SCALE = 0.62;
const TWILIGHT_BLOOM_THRESHOLD = 1.02;
const INTERACT_NAMES = Object.freeze({
  rayan_workshop: 'char_rayan',
  abu_salim: 'char_abu_salim',
  sage_idris: 'char_idris',
  burhan: 'char_burhan',
  karim_observatory: 'char_karim',
  captain_tariq: 'char_tariq',
  dana_loft: 'char_dana'
});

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
    this.lutMood = 0;
    this.hudUpdateAccum = 0;
    this.lastToast = '';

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
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Manual reset once per rendered frame so profiler counts reflection + composer passes.
    this.renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.twilightDeep);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fov, 1, CAMERA.near, CAMERA.far
    );
    this.camera.position.set(-1186, 42, -356);
  }

  _initScene() {
    // Sun direction matches the twilight sky dome's Mie halo.
    const sunDir = this.shared.uSunDir.value;
    const hemi = new THREE.HemisphereLight(0x4a6a9c, 0x1b1612, 0.52);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const key = new THREE.DirectionalLight(0xd9a86c, 0.92);
    key.position.copy(sunDir).multiplyScalar(420);
    key.castShadow = this.preset.shadows;
    key.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 950;
    key.shadow.camera.left = -150;
    key.shadow.camera.right = 150;
    key.shadow.camera.top = 150;
    key.shadow.camera.bottom = -150;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.04;
    this.scene.add(key);
    this.scene.add(key.target);
    this.keyLight = key;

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

    // Nader's procedural hero avatar with PBR cloak & Five-Eyed Pendant.
    const avatar = new THREE.Group();
    avatar.name = 'KBS_Nader';
    const cloak = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.34, 0.98, 4, 10),
      this.textures.materials.nader_cloak
    );
    cloak.position.y = 0.88;
    cloak.castShadow = true;
    avatar.add(cloak);
    const hood = new THREE.Mesh(
      new THREE.SphereGeometry(0.29, 10, 8),
      this.textures.materials.nader_cloak
    );
    hood.position.y = 1.62;
    hood.castShadow = true;
    avatar.add(hood);
    const pendant = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      this.textures.materials.five_eyed_pendant
    );
    pendant.position.set(-0.2, 1.32, -0.22);
    avatar.add(pendant);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.95, 0.14),
      this.textures.materials.twilight_blade
    );
    blade.position.set(0.38, 0.9, -0.14);
    blade.rotation.z = -0.2;
    avatar.add(blade);
    this.player.avatar = avatar;
    this.player.pendant = pendant;
    this.scene.add(avatar);

    // Start beside Nader's cottage in Ash Village (Elora).
    const startX = -1180, startZ = -350;
    const ground = this.terrain.heightAt(startX, startZ);
    this.player.pos.set(startX, ground + PHYSICS.eyeHeight, startZ);
    this.player.feetY = ground;
    this.player.vel.set(0, 0, 0);
    this.player.onGround = true;
    this.player.yaw = 1.9;
    this.player.pitch = 0.14;
    this.shared.uPlayerPos.value.copy(this.player.pos);
    this.shared.uEchoOrigin.value.copy(this.player.pos);
    this.updateCamera();
    this.worldReady = true;
    this.applyPreset(this.presetName);
    this.resize();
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

    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.keyLight.castShadow = this.preset.shadows;
    this.keyLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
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

  showToast(message) {
    if (!this.hudToasts || !message) return;
    if (message === this.lastToast) return;
    this.lastToast = message;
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

  triggerEcho(origin, radius = COMBAT.echoRadius) {
    this.echoTimer = COMBAT.echoDuration;
    this.echoElapsed = 0;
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
  }

  updateCameraLook() {
    const delta = this.input.consumeMouseDelta(SCRATCH_MOUSE_DELTA);
    this.player.yaw += delta.x * CAMERA.mouseSensitivity + this.input.padCameraX;
    this.player.pitch = clamp(
      this.player.pitch - delta.y * CAMERA.mouseSensitivity - this.input.padCameraY,
      -0.82, 0.85
    );
  }

  _canOccupy(x, feetY, z) {
    const r = PHYSICS.playerRadius;
    const h = PHYSICS.playerHeight;
    if (this.terrain.heightAt(x, z) > feetY + PHYSICS.stepHeight + 0.35 &&
        this.player.onGround) {
      return false;
    }
    const list = this.spatialHash3D.queryBox(
      x - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, z - r - 0.5,
      x + r + 0.5, feetY + h, z + r + 0.5, this.colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.active) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  }

  _resolveColliders(x, feetY, z) {
    const r = PHYSICS.playerRadius;
    const h = PHYSICS.playerHeight;
    let px = x, pz = z;
    const list = this.spatialHash3D.queryBox(
      px - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, pz - r - 0.5,
      px + r + 0.5, feetY + h, pz + r + 0.5, this.colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.active) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(px, c.minX, c.maxX);
      const cz = clamp(pz, c.minZ, c.maxZ);
      const dx = px - cx;
      const dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        px += dx * push;
        pz += dz * push;
      } else {
        const left = Math.abs(px - c.minX);
        const right = Math.abs(c.maxX - px);
        const front = Math.abs(pz - c.minZ);
        const back = Math.abs(c.maxZ - pz);
        const min = Math.min(left, right, front, back);
        if (min === left) px = c.minX - r;
        else if (min === right) px = c.maxX + r;
        else if (min === front) pz = c.minZ - r;
        else pz = c.maxZ + r;
      }
    }
    return { x: px, z: pz };
  }

  handleInteract() {
    if (!this.architecture) return null;
    const p = SCRATCH_INTERACT.set(
      this.player.pos.x,
      this.player.feetY + PHYSICS.eyeHeight * 0.75,
      this.player.pos.z
    );
    const result = this.architecture.interactNearest(p, COMBAT.interactRange);
    if (!result) return null;
    if (typeof result === 'string') {
      this.showToast(result);
      return result;
    }
    if (result.type === 'echoPulse' && result.origin) {
      this.triggerEcho(result.origin);
    } else if (result.type === 'sixthClue') {
      this.chromaticPulse.value = 1.0;
      this.showToast(result.message || t('hud_sixth_clue', { count: result.count }));
    } else if (result.type === 'fifthBell') {
      this.chromaticPulse.value = 0.7;
      this.showToast(result.message);
    } else if (result.type === 'fifthGate') {
      this.showToast(result.unlocked ? t('realm_ornoor') : t('q_mq39_title'));
    } else if (result.type === 'puzzleSolved' || result.type === 'gate') {
      this.showToast(result.message || t('hud_quest_updated', { objective: result.id }));
    } else if (result.type === 'codex') {
      this.showToast(t('hud_codex_unlocked', { title: t(result.id) }));
    }
    return result;
  }

  fixedUpdate(dt) {
    this.simTime += dt;
    this.shared.uTime.value = this.simTime;
    if (!this.worldReady) return;

    if (this.input.pressedAction(ACTIONS.echoVision) ||
        this.input.pressedAction(ACTIONS.memoryBurst)) {
      SCRATCH_ECHO.set(
        this.player.pos.x,
        this.player.feetY + 1.15,
        this.player.pos.z
      );
      this.triggerEcho(SCRATCH_ECHO,
        this.input.pressedAction(ACTIONS.memoryBurst)
          ? COMBAT.memoryBurstRadius : COMBAT.echoRadius);
    }
    if (this.input.pressedAction(ACTIONS.interact)) this.handleInteract();
    if (this.input.pressedAction(ACTIONS.profiler) && this.profilerEl !== null) {
      this.profilerEl.hidden = !this.profilerEl.hidden;
      if (!this.profilerEl.hidden) this.fpsAccum = PROFILER_INTERVAL;
    }
    for (let i = 0; i < 4; i++) {
      if (this.input.pressedAction(ACTIONS[`gadget${i + 1}`])) this.setLutMood(i);
    }

    // Echo Vision spherical wave + interactive grass impulse envelope.
    if (this.echoTimer > 0) {
      this.echoTimer = Math.max(0, this.echoTimer - dt);
      this.echoElapsed += dt;
      const expand = clamp(this.echoElapsed / 1.15, 0, 1);
      const fade = clamp(this.echoTimer / 1.25, 0, 1);
      this.shared.uEchoRadius.value = Math.max(0.5, COMBAT.echoRadius * expand);
      this.shared.uEchoStrength.value = smoothstep(0, 0.32, this.echoElapsed) * fade;
      this.shared.uEchoPulse.value = (1 - expand) * 0.9;
    } else {
      this.shared.uEchoStrength.value = 0;
      this.shared.uEchoPulse.value = 0;
    }
    this.echoPulse = Math.max(0, this.echoPulse - dt * 1.8);
    this.chromaticPulse.value = Math.max(0, this.chromaticPulse.value - dt * 2.2);
    this.shared.uImpulseStrength.value = Math.max(0, this.shared.uImpulseStrength.value - dt * 1.4);

    // Horizontal locomotion relative to camera yaw.
    const p = this.player;
    const yaw = p.yaw;
    SCRATCH_FORWARD.set(Math.sin(yaw), 0, -Math.cos(yaw));
    SCRATCH_RIGHT.set(Math.cos(yaw), 0, Math.sin(yaw));
    const move = SCRATCH_MOVE.set(0, 0, 0)
      .addScaledVector(SCRATCH_FORWARD, this.input.moveY)
      .addScaledVector(SCRATCH_RIGHT, this.input.moveX);
    if (move.lengthSq() > 1) move.normalize();

    const feetBefore = p.feetY;
    const groundBefore = this.terrain.heightAt(p.pos.x, p.pos.z);
    const waterHere = WORLD.seaLevel +
      this.terrain.gerstnerHeight(p.pos.x, p.pos.z, this.simTime);
    p.inWater = waterHere > groundBefore + 0.9 && feetBefore < waterHere - 0.1;

    const crouching = this.input.heldAction(ACTIONS.crouch);
    const sprinting = this.input.heldAction(ACTIONS.sprint) && !crouching && !p.inWater;
    const maxSpeed = p.inWater ? PHYSICS.swimSpeed
      : (crouching ? PHYSICS.crouchSpeed : (sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed));
    const accel = p.onGround || p.inWater ? PHYSICS.acceleration
      : PHYSICS.acceleration * PHYSICS.airControl;
    const desiredX = move.x * maxSpeed;
    const desiredZ = move.z * maxSpeed;
    p.vel.x += clamp(desiredX - p.vel.x, -accel * dt, accel * dt);
    p.vel.z += clamp(desiredZ - p.vel.z, -accel * dt, accel * dt);
    if (move.lengthSq() < 0.001 && (p.onGround || p.inWater)) {
      const friction = Math.max(0, 1 - PHYSICS.groundFriction * dt);
      p.vel.x *= friction;
      p.vel.z *= friction;
    }

    const nx = p.pos.x + p.vel.x * dt;
    const nz = p.pos.z + p.vel.z * dt;
    if (this._canOccupy(nx, p.feetY, nz)) {
      p.pos.x = nx;
      p.pos.z = nz;
    } else if (this._canOccupy(nx, p.feetY, p.pos.z)) {
      p.pos.x = nx;
      p.vel.z = 0;
    } else if (this._canOccupy(p.pos.x, p.feetY, nz)) {
      p.pos.z = nz;
      p.vel.x = 0;
    } else {
      p.vel.x = 0;
      p.vel.z = 0;
    }

    const pushed = this._resolveColliders(p.pos.x, p.feetY, p.pos.z);
    p.pos.x = pushed.x;
    p.pos.z = pushed.z;

    const ground = this.terrain.heightAt(p.pos.x, p.pos.z);
    const water = WORLD.seaLevel +
      this.terrain.gerstnerHeight(p.pos.x, p.pos.z, this.simTime);
    p.inWater = water > ground + 0.9 && p.feetY < water - 0.1;

    if (p.inWater) {
      p.vel.y += PHYSICS.buoyancy * dt * 1.6;
      if (this.input.heldAction(ACTIONS.jump)) p.vel.y += PHYSICS.buoyancy * dt * 2.4;
      p.vel.y *= Math.max(0, 1 - PHYSICS.waterDrag * dt);
      p.vel.y = clamp(p.vel.y, -8, 6);
      p.feetY += p.vel.y * dt;
      const buoyantFloor = Math.max(ground, water - 1.35);
      if (p.feetY < buoyantFloor) {
        p.feetY = buoyantFloor;
        p.vel.y = Math.max(0, p.vel.y);
      }
      if (p.feetY > water - 0.95) {
        p.feetY = water - 0.95;
        p.vel.y = Math.min(0, p.vel.y);
      }
      p.onGround = false;
    } else {
      if (p.onGround && this.input.pressedAction(ACTIONS.jump)) {
        p.vel.y = PHYSICS.jumpVelocity;
        p.onGround = false;
      }
      p.vel.y = Math.max(PHYSICS.terminalVelocity, p.vel.y + PHYSICS.gravity * dt);
      p.feetY += p.vel.y * dt;
      if (p.feetY <= ground) {
        p.feetY = ground;
        p.vel.y = 0;
        p.onGround = true;
      } else if (p.feetY > ground + 0.15) {
        p.onGround = false;
      }
    }

    p.pos.y = p.feetY + (crouching ? PHYSICS.playerHeight * 0.62 : PHYSICS.eyeHeight);
    this.shared.uPlayerPos.value.copy(p.pos);
    this.player.avatar.position.set(p.pos.x, p.feetY, p.pos.z);
    this.player.avatar.rotation.y = -yaw;
    this.player.pendant.rotation.y = this.simTime * 1.7;
  }

  updateCamera() {
    const p = this.player;
    const cp = Math.cos(p.pitch);
    SCRATCH_CAM_DIR.set(
      Math.sin(p.yaw) * cp,
      Math.sin(p.pitch) + 0.10,
      -Math.cos(p.yaw) * cp
    ).normalize();
    SCRATCH_CAM_TARGET.set(p.pos.x, p.feetY + PHYSICS.eyeHeight + 0.18, p.pos.z);
    this.camera.position.copy(SCRATCH_CAM_TARGET)
      .addScaledVector(SCRATCH_CAM_DIR, -CAMERA.distance);
    this.camera.position.addScaledVector(SCRATCH_RIGHT.set(Math.cos(p.yaw), 0, Math.sin(p.yaw)),
      CAMERA.shoulderOffset);
    const minY = this.terrain.heightAt(this.camera.position.x, this.camera.position.z) + 1.1;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    SCRATCH_CAM_LOOK.copy(SCRATCH_CAM_TARGET).addScaledVector(SCRATCH_CAM_DIR, 20);
    this.camera.lookAt(SCRATCH_CAM_LOOK);
    this.camera.updateMatrixWorld(true);
  }

  updateShadowFrustum() {
    const p = this.player.pos;
    this.keyLight.target.position.set(p.x, 0, p.z);
    this.keyLight.position.copy(this.shared.uSunDir.value).multiplyScalar(420).add(this.keyLight.target.position);
    this.keyLight.target.updateMatrixWorld();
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

    if (this.architecture) {
      const interact = this.architecture.peekNearest(
        SCRATCH_INTERACT.set(this.player.pos.x, this.player.feetY + 1.2, this.player.pos.z),
        COMBAT.interactRange
      );
      if (interact && interact.labelKey) {
        const nameKey = INTERACT_NAMES[interact.id];
        const label = nameKey
          ? t(interact.labelKey, { name: t(nameKey) })
          : t(interact.labelKey, { count: 5 });
        this.showToast(label.includes('{') ? t('hud_interact') : label);
      }
    }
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
      `KBS M2 | FPS: ${this.fps.toFixed(1)} | Frame: ${this.drs.averageMs.toFixed(2)} ms\n` +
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
    this.updateShadowFrustum();
    this.updateHUD(frameDt);

    this.renderer.info.reset();
    if (this.preset.oceanReflections > 0) {
      this.terrain.ocean.renderReflection(this.camera);
    }
    this.echoPass.uniforms.tDepth.value = this.composer.readBuffer.depthTexture;
    this.echoPass.uniforms.uInvProjection.value.copy(this.camera.projectionMatrixInverse);
    this.echoPass.uniforms.uCameraWorld.value.copy(this.camera.matrixWorld);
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
    this.updateCameraLook();
    this.fixedSteps = 0;
    this.accumulator += frameDt;
    while (this.accumulator >= PHYSICS.fixedDt && this.fixedSteps < PHYSICS.maxSubSteps) {
      this.fixedUpdate(PHYSICS.fixedDt);
      this.accumulator -= PHYSICS.fixedDt;
      this.fixedSteps++;
    }
    if (this.fixedSteps === PHYSICS.maxSubSteps) this.accumulator = 0;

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
    this.input.dispose();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pagehide', this._onPageHide);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);

    this.disposeComposer();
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

    await yieldToBrowser();
    setBootStage(bootTrack, bootFill, bootStatus, BOOT_STAGES[4].progress, BOOT_STAGES[4].statusKey);
    startButton.disabled = false;
    startButton.focus();
  } catch (error) {
    bootStatus.textContent = String(error && error.message ? error.message : error);
    console.error('[KBS] World boot failed:', error);
    return;
  }

  const launch = () => {
    bootScreen.classList.add('is-hidden');
    canvas.focus();
    hudRoot.setAttribute('data-booted', 'true');
    startButton.removeEventListener('click', launch);
  };
  startButton.addEventListener('click', launch);
}

boot();
