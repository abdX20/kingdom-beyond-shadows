// ============================================================================
// src/core/config.js — Central tuning contract for Kingdom Beyond Shadows
// Graphics presets, 5-kingdom macro world bounds (Section 5.1), physics,
// combat, camera, audio, and canonical keyboard/mouse/gamepad bindings.
// ============================================================================

export const WORLD = Object.freeze({
  size: 4000,
  halfSize: 2000,
  chunkSize: 250,
  chunksPerAxis: 16,
  chunkCount: 256,
  seaLevel: 0,
  streamingRadiusChunks: 4,
  subRealms: Object.freeze({
    undergroundCity: Object.freeze({ id: 'under_city', entry: 'Elora Eastern Cave' }),
    orNoor: Object.freeze({ id: 'or_noor', entry: 'Fifth Gate' })
  })
});

export const KINGDOMS = Object.freeze([
  Object.freeze({
    id: 'elora',
    nameAr: 'إيلورا',
    nameEn: 'Elora',
    quadrant: 'Northwest / Center-West',
    bounds: Object.freeze({ minX: -1800, maxX: -200, minZ: -1200, maxZ: 600 }),
    elevation: Object.freeze({ min: 5, max: 140, cavern: -60 }),
    entryMode: 'Starting zone (On-foot / Fast Travel)',
    biome: 'twilight_forest',
    fogColor: 0x1b2738,
    accentColor: 0x6fa8dc
  }),
  Object.freeze({
    id: 'varion',
    nameAr: 'فاريون',
    nameEn: 'Varion',
    quadrant: 'North / Northeast',
    bounds: Object.freeze({ minX: -400, maxX: 1600, minZ: -1900, maxZ: -600 }),
    elevation: Object.freeze({ min: 120, max: 480 }),
    entryMode: 'Mountain Pass Gate (Unlocked Ch. 2-3)',
    biome: 'glacial_ridges',
    fogColor: 0x2a3b54,
    accentColor: 0xa8d8f0
  }),
  Object.freeze({
    id: 'zahir',
    nameAr: 'زاهير',
    nameEn: 'Zahir',
    quadrant: 'Southeast',
    bounds: Object.freeze({ minX: 300, maxX: 1900, minZ: -400, maxZ: 1600 }),
    elevation: Object.freeze({ min: 10, max: 180, canyon: -85 }),
    entryMode: 'Canyon Crossing (Unlocked Ch. 3-4)',
    biome: 'sunlit_dunes',
    fogColor: 0x4a3a2e,
    accentColor: 0xd9b26a
  }),
  Object.freeze({
    id: 'miravel',
    nameAr: 'ميرافيل',
    nameEn: 'Miravel',
    quadrant: 'Southwest',
    bounds: Object.freeze({ minX: -1900, maxX: 200, minZ: 600, maxZ: 1950 }),
    elevation: Object.freeze({ min: -35, max: 90 }),
    entryMode: 'Coastal Harbor & Sailing Skiff (Ch. 4-5)',
    biome: 'coastal_islands',
    fogColor: 0x1d3442,
    accentColor: 0x7fe6ff
  }),
  Object.freeze({
    id: 'arcadia',
    nameAr: 'أركاديا',
    nameEn: 'Arcadia',
    quadrant: 'Central Plateau',
    bounds: Object.freeze({ minX: -350, maxX: 350, minZ: -450, maxZ: 350 }),
    elevation: Object.freeze({ min: 160, max: 420, catacombs: -50 }),
    entryMode: 'Grand Bridge & Catacomb Sewers (Ch. 5-6)',
    biome: 'marble_spire',
    fogColor: 0x2b2740,
    accentColor: 0xf2d79f
  })
]);

export const KINGDOM_BY_ID = Object.freeze(
  KINGDOMS.reduce((acc, kingdom) => {
    acc[kingdom.id] = kingdom;
    return acc;
  }, {})
);

// Returns the kingdom whose 2D bounds contain (x, z), or null outside all five.
// Arcadia is checked first because its central plateau overlaps the outer zones.
export function getKingdomAt(x, z) {
  const arcadia = KINGDOM_BY_ID.arcadia;
  if (x >= arcadia.bounds.minX && x <= arcadia.bounds.maxX &&
      z >= arcadia.bounds.minZ && z <= arcadia.bounds.maxZ) {
    return arcadia;
  }
  for (let i = 0; i < KINGDOMS.length; i++) {
    const k = KINGDOMS[i];
    if (k.id === 'arcadia') continue;
    if (x >= k.bounds.minX && x <= k.bounds.maxX &&
        z >= k.bounds.minZ && z <= k.bounds.maxZ) {
      return k;
    }
  }
  return null;
}

export const RESOLUTION_SCALE = Object.freeze({
  min: 0.5,
  max: 2.0,
  default: 1.0
});

// Preset fields are normalized so applyPreset() can wire every subsystem uniformly.
export const GRAPHICS_PRESETS = Object.freeze({
  ultra: Object.freeze({
    name: 'ultra',
    labelAr: 'فائق',
    renderScale: 1.0,
    // KBS_BATCH5_PERF_V1: Balanced HiDPI & reflection budgets for smooth 60+ FPS
    maxPixelRatio: 1.75,
    autoDRS: true,
    msaaSamples: 4,
    shadows: true,
    shadowMapSize: 4096,
    bloom: true,
    bloomStrength: 0.72,
    bloomRadius: 0.48,
    bloomThreshold: 0.85,
    terrainLOD: 3,
    grassDensity: 1.0,
    oceanReflections: 512,
    volumetricQuality: 3,
    ssao: true,
    particleDensity: 1.0,
    anisotropy: 16,
    exposure: 1.05
  }),
  high: Object.freeze({
    name: 'high',
    labelAr: 'عالي',
    renderScale: 1.0,
    maxPixelRatio: 1.5,
    autoDRS: true,
    msaaSamples: 2,
    shadows: true,
    shadowMapSize: 2048,
    bloom: true,
    bloomStrength: 0.68,
    bloomRadius: 0.45,
    bloomThreshold: 0.88,
    terrainLOD: 2,
    grassDensity: 0.75,
    oceanReflections: 384,
    volumetricQuality: 2,
    ssao: true,
    particleDensity: 0.8,
    anisotropy: 8,
    exposure: 1.05
  }),
  medium: Object.freeze({
    name: 'medium',
    labelAr: 'متوسط',
    renderScale: 0.9,
    maxPixelRatio: 1.5,
    autoDRS: true,
    msaaSamples: 0,
    shadows: true,
    shadowMapSize: 1024,
    bloom: true,
    bloomStrength: 0.6,
    bloomRadius: 0.4,
    bloomThreshold: 0.95,
    terrainLOD: 2,
    grassDensity: 0.45,
    oceanReflections: 256,
    volumetricQuality: 1,
    ssao: false,
    particleDensity: 0.5,
    anisotropy: 4,
    exposure: 1.0
  }),
  low: Object.freeze({
    name: 'low',
    labelAr: 'منخفض',
    renderScale: 0.8,
    maxPixelRatio: 1.25,
    autoDRS: false,
    msaaSamples: 0,
    shadows: false,
    shadowMapSize: 512,
    bloom: true,
    bloomStrength: 0.45,
    bloomRadius: 0.3,
    bloomThreshold: 1.05,
    terrainLOD: 1,
    grassDensity: 0.2,
    oceanReflections: 0,
    volumetricQuality: 0,
    ssao: false,
    particleDensity: 0.25,
    anisotropy: 2,
    exposure: 1.0
  }),
  potato: Object.freeze({
    name: 'potato',
    labelAr: 'أداء أقصى',
    renderScale: 0.65,
    maxPixelRatio: 1.0,
    autoDRS: false,
    msaaSamples: 0,
    shadows: false,
    shadowMapSize: 256,
    bloom: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.0,
    terrainLOD: 0,
    grassDensity: 0.05,
    oceanReflections: 0,
    volumetricQuality: 0,
    ssao: false,
    particleDensity: 0.1,
    anisotropy: 1,
    exposure: 1.0
  })
});

export const DEFAULT_PRESET = 'high';

export function getPreset(name) {
  return GRAPHICS_PRESETS[name] || GRAPHICS_PRESETS[DEFAULT_PRESET];
}

export const DRS = Object.freeze({
  windowFrames: 30,
  targetFrameMs: 1000 / 60,
  highThresholdMs: 18.5,
  lowThresholdMs: 13.2,
  step: 0.05,
  minCooldownMs: 1400,
  minScale: RESOLUTION_SCALE.min,
  maxScale: RESOLUTION_SCALE.max
});

export const PHYSICS = Object.freeze({
  fixedHz: 60,
  fixedDt: 1 / 60,
  maxDt: 0.05,
  maxSubSteps: 5,
  gravity: -24.0,
  terminalVelocity: -55.0,
  playerRadius: 0.42,
  playerHeight: 1.78,
  eyeHeight: 1.62,
  walkSpeed: 4.6,
  sprintSpeed: 8.2,
  crouchSpeed: 2.2,
  swimSpeed: 3.1,
  acceleration: 32.0,
  groundFriction: 12.0,
  airControl: 0.35,
  jumpVelocity: 8.6,
  stepHeight: 1.2,
  maxSlopeDegrees: 68,
  buoyancy: 9.8,
  waterDrag: 3.2,
  skiffMaxSpeed: 14.0
});

export const COMBAT = Object.freeze({
  maxHealth: 100,
  maxStamina: 100,
  maxFocus: 100,
  staminaRegen: 18.0,
  staminaRegenDelay: 0.65,
  focusRegen: 6.5,
  healthRegenOutOfCombat: 2.5,
  lightDamage: 18,
  heavyDamage: 38,
  comboWindow: 0.9,
  parryWindow: 0.22,
  parryCooldown: 0.5,
  perfectEvadeWindow: 0.18,
  hitStopDuration: 0.055,
  dodgeCost: 22,
  dodgeDuration: 0.36,
  echoRadius: 45,
  echoDuration: 4.5,
  echoCooldown: 9.0,
  echoFocusCost: 20,
  echoBridgeDuration: 12.0,
  memoryBurstFocusCost: 45,
  memoryBurstRadius: 14,
  memoryBurstDamage: 65,
  lockOnRange: 28,
  interactRange: 3.4,
  gadgetCooldowns: Object.freeze({ lantern: 0, grapple: 4.5, compass: 0, bell: 12.0 }),
  grappleRange: 18,
  bellLureRadius: 35
});

export const CAMERA = Object.freeze({
  fov: 62,
  near: 0.12,
  far: 4200,
  distance: 5.2,
  minDistance: 1.8,
  maxDistance: 9.0,
  shoulderOffset: 0.55,
  height: 1.65,
  mouseSensitivity: 0.0022,
  gamepadSensitivity: 2.6,
  pitchMin: -1.15,
  pitchMax: 1.2,
  zoomSpeed: 0.004
});

export const AUDIO = Object.freeze({
  master: 0.8,
  music: 0.55,
  sfx: 0.85,
  ambience: 0.7,
  crossfadeSeconds: 2.5
});

export const PALETTE = Object.freeze({
  obsidian: 0x080b12,
  obsidianSoft: 0x111827,
  antiqueGold: 0xd9b26a,
  goldBright: 0xf2d79f,
  twilightBlue: 0x4b7bb5,
  twilightDeep: 0x101a2a,
  echoCyan: 0x7fe6ff,
  duskViolet: 0x39274d
});

export const BOOT_STAGES = Object.freeze([
  Object.freeze({ progress: 0.12, statusKey: 'boot_loading' }),
  Object.freeze({ progress: 0.34, statusKey: 'boot_textures' }),
  Object.freeze({ progress: 0.62, statusKey: 'boot_world' }),
  Object.freeze({ progress: 0.84, statusKey: 'boot_audio' }),
  Object.freeze({ progress: 1.0, statusKey: 'btn_start_journey' })
]);

// KeyboardEvent.code / synthetic mouse codes per action (Section 12.3).
export const KEYBINDINGS = Object.freeze({
  moveForward: Object.freeze(['KeyW', 'ArrowUp']),
  moveBackward: Object.freeze(['KeyS', 'ArrowDown']),
  moveLeft: Object.freeze(['KeyA', 'ArrowLeft']),
  moveRight: Object.freeze(['KeyD', 'ArrowRight']),
  sprint: Object.freeze(['ShiftLeft', 'ShiftRight']),
  jump: Object.freeze(['Space']),
  crouch: Object.freeze(['ControlLeft', 'ControlRight']),
  carpet: Object.freeze(['KeyC']),
  lightAttack: Object.freeze(['Mouse0']),
  heavyAttack: Object.freeze(['Mouse0Hold', 'Mouse1']),
  parry: Object.freeze(['KeyQ']),
  echoVision: Object.freeze(['KeyV']),
  memoryBurst: Object.freeze(['KeyE']),
  interact: Object.freeze(['KeyE']),
  gadget1: Object.freeze(['Digit1']),
  gadget2: Object.freeze(['Digit2']),
  gadget3: Object.freeze(['Digit3']),
  gadget4: Object.freeze(['Digit4']),
  useGadget: Object.freeze(['KeyG', 'Mouse2', 'Mouse1']),
  lockOn: Object.freeze(['Tab', 'Mouse2', 'Mouse1']),
  heal: Object.freeze(['KeyR']),
  focusTonic: Object.freeze(['KeyT']),
  map: Object.freeze(['KeyM']),
  journal: Object.freeze(['KeyJ']),
  skills: Object.freeze(['KeyK']),
  inventory: Object.freeze(['KeyI']),
  controlsGuide: Object.freeze(['KeyH']),
  photoMode: Object.freeze(['KeyP']),
  profiler: Object.freeze(['F3']),
  pause: Object.freeze(['Escape']),
  // Debug-only LUT mood presets (moved off 1-4 so gadget keys never affect atmosphere)
  lutMood1: Object.freeze(['F6']),
  lutMood2: Object.freeze(['F7']),
  lutMood3: Object.freeze(['F8']),
  lutMood4: Object.freeze(['F9']),
  dodge: Object.freeze(['KeyF'])
});

export const ACTIONS = Object.freeze(
  Object.keys(KEYBINDINGS).reduce((acc, action, index) => {
    acc[action] = index;
    return acc;
  }, {})
);

export const ACTION_LIST = Object.freeze(Object.keys(KEYBINDINGS));

export const GAMEPAD_MAP = Object.freeze({
  deadzone: 0.18,
  axes: Object.freeze({ moveX: 0, moveY: 1, cameraX: 2, cameraY: 3 }),
  buttons: Object.freeze({
    jump: 0,
    sprint: 1,
    dodge: 5,
    interact: 2,
    lightAttack: 2,
    heavyAttack: 3,
    parry: 4,
    echoVision: 6,
    useGadget: 7,
    pause: 9,
    crouch: 10,
    lockOn: 11,
    gadget1: 14,
    gadget2: 15,
    gadget3: 12,
    gadget4: 13,
    heal: 13,
    focusTonic: 12
  }),
  memoryBurstChord: Object.freeze([4, 3])
});
