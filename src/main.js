// ============================================================================
// src/main.js — Kingdom Beyond Shadows: Core Bootstrap & Engine Loop
// WebGL2 HDR EffectComposer, Auto-DRS, fixed 60Hz physics accumulator,
// Keyboard/Mouse + Web Gamepad input, async staged boot, clean disposal.
// ============================================================================

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  ACTIONS,
  ACTION_LIST,
  CAMERA,
  DEFAULT_PRESET,
  DRS,
  GAMEPAD_MAP,
  GRAPHICS_PRESETS,
  KEYBINDINGS,
  PALETTE,
  PHYSICS,
  getPreset
} from './core/config.js';

import { SimplexNoise, clamp, fbm2D, worley2D } from './core/math_noise.js';
import { t } from './data/locale_ar.js';

// Module-scope scratch objects: never allocate inside requestAnimationFrame.
const SCRATCH_MOUSE_DELTA = new THREE.Vector2();
const HEAVY_HOLD_SECONDS = 0.25;
const PROFILER_INTERVAL = 0.25;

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
  constructor(canvas, profilerEl = null) {
    this.canvas = canvas;
    this.profilerEl = profilerEl;
    this.presetName = DEFAULT_PRESET;
    this.preset = getPreset(DEFAULT_PRESET);
    this.running = false;
    this.disposed = false;
    this.contextLost = false;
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
      this.start();
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('pagehide', this._onPageHide);
    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.preset.exposure;
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.twilightDeep);
    this.scene.fog = new THREE.FogExp2(0x121c2d, 0.022);

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fov, 1, CAMERA.near, CAMERA.far
    );
    this.camera.position.set(0, 1.15, 6.8);
    this.camera.lookAt(0, -0.2, 0);
  }

  _initScene() {
    const hemi = new THREE.HemisphereLight(0x96beff, 0x2a1d14, 1.15);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const key = new THREE.DirectionalLight(0xffd9a0, 2.35);
    key.position.set(6.5, 11, 7.5);
    key.castShadow = this.preset.shadows;
    key.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 40;
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    this.keyLight = key;

    const cyanLight = new THREE.PointLight(PALETTE.echoCyan, 26, 18, 2);
    cyanLight.position.set(0, 0.25, 0);
    this.scene.add(cyanLight);
    this.crystalLight = cyanLight;

    const warmRim = new THREE.PointLight(PALETTE.antiqueGold, 12, 16, 2);
    warmRim.position.set(-3.6, 2.4, -2.4);
    this.scene.add(warmRim);

    // Temporary lit twilight test crystal: verifies PBR, HDR bloom & fixed-step motion.
    const crystalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x3a6ea5,
      emissive: 0x2a9ec9,
      emissiveIntensity: 1.35,
      metalness: 0.28,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      ior: 1.45,
      reflectivity: 0.9
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.08, 0), crystalMaterial);
    crystal.scale.set(0.78, 1.48, 0.78);
    crystal.position.set(0, 0.15, 0);
    crystal.castShadow = true;
    crystal.receiveShadow = true;
    this.scene.add(crystal);
    this.crystal = crystal;

    const coreColor = new THREE.Color().setRGB(1.35, 2.15, 2.75);
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42, 1),
      new THREE.MeshBasicMaterial({ color: coreColor, toneMapped: false })
    );
    core.position.copy(crystal.position);
    this.scene.add(core);
    this.crystalCore = core;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.032, 8, 72),
      new THREE.MeshStandardMaterial({
        color: PALETTE.antiqueGold,
        metalness: 0.92,
        roughness: 0.22,
        emissive: 0x543711,
        emissiveIntensity: 0.5
      })
    );
    ring.position.set(0, 0.15, 0);
    ring.rotation.set(Math.PI * 0.42, 0, 0.2);
    ring.castShadow = true;
    this.scene.add(ring);
    this.crystalRing = ring;

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.05, 0.46, 8),
      new THREE.MeshStandardMaterial({
        color: 0x172033,
        metalness: 0.48,
        roughness: 0.64
      })
    );
    pedestal.position.set(0, -2.05, 0);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.scene.add(pedestal);
    this.pedestal = pedestal;

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.045, 8, 8),
      new THREE.MeshStandardMaterial({
        color: PALETTE.antiqueGold,
        metalness: 0.85,
        roughness: 0.3
      })
    );
    rim.position.set(0, -1.81, 0);
    rim.rotation.x = Math.PI * 0.5;
    this.scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(11, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0d1422,
        metalness: 0.62,
        roughness: 0.38
      })
    );
    floor.position.set(0, -2.29, 0);
    floor.rotation.x = -Math.PI * 0.5;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.testFloor = floor;
  }

  disposeComposer() {
    if (this.composer !== null && this.composer !== undefined) {
      this.composer.dispose();
      this.composer = null;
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
    this.outputPass = null;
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
    this.composer = new EffectComposer(this.renderer, this.hdrTarget);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.preset.bloomStrength,
      this.preset.bloomRadius,
      this.preset.bloomThreshold
    );
    this.bloomPass.enabled = this.preset.bloom;
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  applyPreset(name) {
    if (!GRAPHICS_PRESETS[name]) return false;
    this.presetName = name;
    this.preset = getPreset(name);

    this.renderer.toneMappingExposure = this.preset.exposure;
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.keyLight.castShadow = this.preset.shadows;
    this.keyLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }

    this.drs.setEnabled(this.preset.autoDRS);
    this.drs.setScale(this.preset.renderScale);
    this.rebuildComposer();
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
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  fixedUpdate(dt) {
    this.simTime += dt;
    const t = this.simTime;

    this.crystal.rotation.y += dt * 0.72;
    this.crystal.rotation.z = Math.sin(t * 0.65) * 0.14;
    this.crystal.position.y = 0.15 + Math.sin(t * 1.15) * 0.14;
    this.crystalCore.position.y = this.crystal.position.y;
    this.crystalCore.rotation.y -= dt * 0.95;

    this.crystalRing.rotation.z += dt * 0.45;
    this.crystalRing.rotation.y = Math.sin(t * 0.4) * 0.25;

    if (this.echoPulse > 0) this.echoPulse = Math.max(0, this.echoPulse - dt * 1.8);
    const glow = 1.35 + Math.sin(t * 2.1) * 0.22 + this.echoPulse * 2.6;
    this.crystal.material.emissiveIntensity = glow;
    this.crystalLight.intensity = 24 + Math.sin(t * 2.1) * 3 + this.echoPulse * 18;

    // Demonstrate wired input actions on the temporary test scene.
    if (this.input.pressedAction(ACTIONS.echoVision)) {
      this.echoPulse = 1.0;
    }
    if (this.input.pressedAction(ACTIONS.profiler) && this.profilerEl !== null) {
      this.profilerEl.hidden = !this.profilerEl.hidden;
      if (!this.profilerEl.hidden) this.fpsAccum = PROFILER_INTERVAL;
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
    this.profilerEl.textContent =
      `KBS M1 | FPS: ${this.fps.toFixed(1)} | Frame: ${this.drs.averageMs.toFixed(2)} ms\n` +
      `DRS: ${this.drs.scale.toFixed(2)}x (${this.preset.autoDRS ? 'AUTO' : 'MANUAL'}) | ` +
      `Ratio: ${this.getEffectivePixelRatio().toFixed(2)} | Preset: ${this.presetName}\n` +
      `Calls: ${info.calls} | Tris: ${info.triangles} | Steps/f: ${this.fixedSteps}\n` +
      `Sim: ${this.simTime.toFixed(1)}s | Input: ${this.input.gamepadConnected ? 'Gamepad' : 'KB/M'}`;
  }

  render(frameDt) {
    if (this.contextLost || this.disposed) return;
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
    if (this.running || this.disposed) return;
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
  setBootStage(bootTrack, bootFill, bootStatus, 0.06, 'boot_loading');

  let engine;
  try {
    engine = new Engine(canvas, profilerEl);
  } catch (error) {
    bootStatus.textContent = String(error && error.message ? error.message : error);
    console.error('[KBS] Engine initialization failed:', error);
    return;
  }

  window.__KBS__ = {
    engine,
    setPreset: (name) => engine.applyPreset(name),
    getStats: () => ({
      fps: engine.fps,
      averageMs: engine.drs.averageMs,
      drsScale: engine.drs.scale,
      pixelRatio: engine.getEffectivePixelRatio(),
      preset: engine.presetName,
      fixedSteps: engine.fixedSteps,
      simTime: engine.simTime,
      drawCalls: engine.renderer.info.render.calls,
      triangles: engine.renderer.info.render.triangles
    }),
    dispose: () => engine.dispose()
  };

  await yieldToBrowser();
  // Verify deterministic noise primitives before heavier world stages arrive.
  const noise = new SimplexNoise(0x5eed1234);
  const sampleA = fbm2D(12.5, -4.25, 4, 2, 0.5, noise);
  const sampleB = fbm2D(12.5, -4.25, 4, 2, 0.5, noise);
  if (sampleA !== sampleB) throw new Error('Deterministic noise verification failed.');
  worley2D(3.2, -1.7, 17);
  setBootStage(bootTrack, bootFill, bootStatus, 0.34, 'boot_textures');

  await yieldToBrowser();
  setBootStage(bootTrack, bootFill, bootStatus, 0.62, 'boot_world');
  engine.renderer.compile(engine.scene, engine.camera);

  await yieldToBrowser();
  setBootStage(bootTrack, bootFill, bootStatus, 0.84, 'boot_audio');
  engine.resize();
  engine.start();

  await yieldToBrowser();
  setBootStage(bootTrack, bootFill, bootStatus, 1.0, 'btn_start_journey');
  startButton.disabled = false;
  startButton.focus();

  const launch = () => {
    bootScreen.classList.add('is-hidden');
    canvas.focus();
    hudRoot.setAttribute('data-booted', 'true');
    startButton.removeEventListener('click', launch);
  };
  startButton.addEventListener('click', launch);
}

boot();
