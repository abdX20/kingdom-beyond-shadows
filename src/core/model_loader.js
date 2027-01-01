// ============================================================================
// src/core/model_loader.js — Drop-in GLB/GLTF Model & Animation Loader
// Exact Quaternius clip matching, combo alternation, speed sync, safe fallback.
// Zero per-frame allocations.
// ============================================================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const gltfLoader = new GLTFLoader();
const TEMPLATE_PROMISES = Object.create(null);

// KBS_BATCH2_MODELS_V1: Keep bespoke procedural rigs for Rayan & Lian; elder GLTF for Abu Salim; towering Boss
const RIG_MODEL_CONFIG = {
  nader:          { key: 'hero',  height: 1.85, rotationY: 0 },
  abu_salim:      { key: 'npc',   height: 1.80, rotationY: 0 },
  guardian:       { key: 'enemy', height: 2.45, rotationY: 0 },
  shadow_stalker: { key: 'enemy', height: 1.82, rotationY: 0 }
};

async function resolveModelUrl(key) {
  const base = (import.meta.env && import.meta.env.BASE_URL) || './';
  const candidates = [`${base}models/${key}.gltf`, `${base}models/${key}.glb`];
  for (let i = 0; i < candidates.length; i++) {
    const url = candidates[i];
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) return url;
    } catch (_) {
      // Safe fallback
    }
  }
  return null;
}

export function loadModelTemplate(key) {
  if (TEMPLATE_PROMISES[key]) return TEMPLATE_PROMISES[key];

  TEMPLATE_PROMISES[key] = (async () => {
    const url = await resolveModelUrl(key);
    if (!url) return null;
    try {
      const gltf = await gltfLoader.loadAsync(url);
      if (!gltf || !gltf.scene) return null;
      return {
        scene: gltf.scene,
        animations: Array.isArray(gltf.animations) ? gltf.animations : [],
        url
      };
    } catch (_) {
      return null;
    }
  })();

  return TEMPLATE_PROMISES[key];
}

// Pass 1: exact case-insensitive match. Pass 2: substring match with optional exclusions.
function findClip(clips, patterns, exclude = null) {
  if (!clips || clips.length === 0) return null;
  for (let p = 0; p < patterns.length; p++) {
    const pat = patterns[p];
    for (let i = 0; i < clips.length; i++) {
      if ((clips[i].name || '').toLowerCase() === pat) return clips[i];
    }
  }
  for (let p = 0; p < patterns.length; p++) {
    const pat = patterns[p];
    for (let i = 0; i < clips.length; i++) {
      const name = (clips[i].name || '').toLowerCase();
      if (exclude && name.includes(exclude)) continue;
      if (name.includes(pat)) return clips[i];
    }
  }
  return null;
}

function clampVal(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function buildActionMap(mixer, clips, roleKey) {
  const bind = (clip, oneShot = false, targetDuration = 0, minScale = 0.85, maxScale = 2.2) => {
    if (!clip) return null;
    const action = mixer.clipAction(clip);
    if (oneShot) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    if (targetDuration > 0 && clip.duration > 0.05) {
      action.timeScale = clampVal(clip.duration / targetDuration, minScale, maxScale);
    }
    return action;
  };

  const idlePatterns = roleKey === 'hero'
    ? ['idle_weapon', 'idle']
    : roleKey === 'enemy'
      ? ['attacking_idle', 'idle_attacking', 'idle']
      : ['idle', 'idle_weapon'];

  const runPatterns = roleKey === 'hero'
    ? ['run_weapon', 'run', 'sprint', 'walk']
    : ['run', 'sprint', 'run_weapon', 'walk'];

  const idleClip   = findClip(clips, idlePatterns) || clips[0] || null;
  const walkClip   = findClip(clips, ['walk', 'run']) || idleClip;
  const runClip    = findClip(clips, runPatterns) || walkClip;
  const atk1Clip   = findClip(clips, ['sword_attack', 'dagger_attack', 'attack', 'slash', 'punch'], 'idle') || idleClip;
  const atk2Clip   = findClip(clips, ['sword_attack2', 'dagger_attack2', 'attack2', 'sword_attack', 'dagger_attack', 'attack'], 'idle') || atk1Clip;
  const parryClip  = findClip(clips, ['idle_attacking', 'attacking_idle', 'block', 'parry', 'guard']) || idleClip;
  const dodgeClip  = findClip(clips, ['roll', 'dodge', 'dash']) || runClip;
  const hit1Clip   = findClip(clips, ['recievehit', 'receivehit', 'hit', 'hurt']) || idleClip;
  const hit2Clip   = findClip(clips, ['recievehit_2', 'receivehit_2', 'recievehit', 'hit']) || hit1Clip;
  const pickClip   = findClip(clips, ['pickup', 'interact', 'pick']) || idleClip;
  const jumpClip   = findClip(clips, ['jump', 'fall']) || runClip;
  const deathClip  = findClip(clips, ['death', 'die']) || null;

  const jumpAction = bind(jumpClip, false);
return {
    idle:           bind(idleClip, false),
    walk:           bind(walkClip, false),
    sprint:         bind(runClip, false),
    jump:           jumpAction,
    dodge:          bind(dodgeClip, true, 0.42, 1.15, 2.0),
    attack_light:   bind(atk1Clip, true, 0.42, 1.2, 2.3),
    attack_light_2: bind(atk2Clip, true, 0.42, 1.2, 2.3),
    attack_heavy:   bind(atk2Clip, true, 0.72, 0.85, 1.55),
    parry:          bind(parryClip, false),
    hit:            bind(hit1Clip, true, 0.34, 1.0, 1.8),
    hit_2:          bind(hit2Clip, true, 0.34, 1.0, 1.8),
    interact:       bind(pickClip, true, 0.45, 1.0, 1.8),
    // LoopOnce + clampWhenFinished holds the final collapsed death frame.
    death:          bind(deathClip, true, 1.8, 0.8, 1.3)
  };
}

function buildNormalizedModel(template, targetHeight, rotationY = 0) {
  const model = SkeletonUtils.clone(template.scene);
  model.rotation.y = rotationY;
  model.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);

  if (size.y > 0.05 && size.y < 100) {
    const scale = targetHeight / size.y;
    model.scale.multiplyScalar(scale);
    model.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(model);
    model.position.y -= scaledBox.min.y;
  }

  model.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.isSkinnedMesh) {
        child.frustumCulled = false;
      }
    }
  });

  return model;
}

export function attachCharacterModel(rig, rigType) {
  const cfg = RIG_MODEL_CONFIG[rigType];
  if (!cfg || !rig || !rig.root || rig._skipExternalModel) return;

  loadModelTemplate(cfg.key).then((template) => {
    if (!template || rig._disposed || !rig.root || rig._skipExternalModel) return;

    const model = buildNormalizedModel(template, cfg.height, cfg.rotationY);
    rig.root.add(model);

    if (rig.hips) rig.hips.visible = false;

    const mixer = template.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
    const actions = mixer ? buildActionMap(mixer, template.animations, cfg.key) : null;

    let currentAction = null;
    if (actions && actions.idle) {
      actions.idle.play();
      currentAction = actions.idle;
    }

    rig.externalModel = {
      model,
      mixer,
      actions,
      currentKey: 'idle',
      currentAction,
      lastAttackPhase: 0,
      swingToggle: 0,
      hitToggle: 0
    };
  });
}

export function updateCharacterModel(rig, dt, state) {
  const ext = rig.externalModel;
  if (!ext || !ext.mixer || !ext.actions) return;

  const safeDt = (Number.isFinite(dt) && dt > 0) ? (dt > 0.1 ? 0.1 : dt) : 0;
  const pose = state.pose || 'idle';
  const speed = Number.isFinite(state.moveSpeed) ? state.moveSpeed : 0;
  const grounded = state.grounded !== false;
  const attackPhase = Number.isFinite(state.attackPhase) ? state.attackPhase : 0;

  // Debounce brief downhill airborne flickers so locomotion never resets to frame 0
  if (!grounded || pose === 'jump' || pose === 'fall') {
    ext.airTime = (ext.airTime || 0) + safeDt;
  } else {
    ext.airTime = 0;
  }

  let nextKey = 'idle';
  let forceRestart = false;
  let isOneShot = false;

  if (pose === 'death') {
    nextKey = 'death';
    forceRestart = ext.currentKey !== 'death';
    isOneShot = true;
  } else if (pose === 'attack_light') {
    const newSwing = (ext.currentKey !== 'attack_light' && ext.currentKey !== 'attack_light_2')
      || attackPhase < ext.lastAttackPhase - 0.15;
    if (newSwing) {
      ext.swingToggle = (typeof rig._comboStep === 'number') ? (rig._comboStep & 1) : (ext.swingToggle ^ 1);
      forceRestart = true;
    }
    nextKey = ext.swingToggle === 1 ? 'attack_light_2' : 'attack_light';
    isOneShot = true;
  } else if (pose === 'attack_heavy' || pose === 'telegraph') {
    if (ext.currentKey !== 'attack_heavy' || attackPhase < ext.lastAttackPhase - 0.15) {
      forceRestart = true;
    }
    nextKey = 'attack_heavy';
    isOneShot = true;
  } else if (pose === 'dodge') {
    nextKey = 'dodge';
    forceRestart = ext.currentKey !== 'dodge';
    isOneShot = true;
  } else if (pose === 'parry') {
    nextKey = 'parry';
  } else if (pose === 'hit' || pose === 'stagger') {
    if (ext.currentKey !== 'hit' && ext.currentKey !== 'hit_2') {
      ext.hitToggle ^= 1;
      forceRestart = true;
    }
    nextKey = ext.hitToggle === 1 ? 'hit_2' : 'hit';
    isOneShot = true;
  } else if (pose === 'interact') {
    nextKey = 'interact';
    forceRestart = ext.currentKey !== 'interact';
    isOneShot = true;
  } else if (ext.airTime > 0.14) {
    nextKey = 'jump';
  } else {
    // Hysteresis well above walkSpeed (4.6) so walking never flickers into sprint
    const wasSprinting = ext.currentKey === 'sprint';
    const wasWalking = ext.currentKey === 'walk' || wasSprinting;
    if (pose === 'sprint' || speed > (wasSprinting ? 5.1 : 5.6)) {
      nextKey = 'sprint';
    } else if (pose === 'walk' || pose === 'swim' || speed > (wasWalking ? 0.18 : 0.35)) {
      nextKey = 'walk';
    } else {
      nextKey = 'idle';
    }
  }

  ext.lastAttackPhase = attackPhase;

  const nextAction = ext.actions[nextKey] ||
    (nextKey === 'death' ? (ext.actions.hit || ext.actions.idle) : ext.actions.idle);

  if (nextAction && (nextKey !== ext.currentKey || forceRestart)) {
    const sameClip = ext.currentAction === nextAction;
    if (!sameClip || forceRestart) {
      const fade = (isOneShot || nextKey === 'parry') ? 0.08 : 0.15;
      nextAction.stopFading();
      nextAction.enabled = true;
      nextAction.paused = false;
      if (isOneShot || forceRestart || !nextAction.isRunning()) {
        nextAction.reset();
      }
      nextAction.setEffectiveWeight(1);
      if (ext.currentAction && ext.currentAction !== nextAction) {
        ext.currentAction.crossFadeTo(nextAction, fade, false);
      }
      nextAction.play();
      ext.currentAction = nextAction;
    }
    ext.currentKey = nextKey;
  }

  if (ext.currentAction) {
    if (ext.currentKey === 'walk') {
      ext.currentAction.timeScale = Math.max(0.8, Math.min(1.4, speed / 3.6));
    } else if (ext.currentKey === 'sprint') {
      ext.currentAction.timeScale = Math.max(0.95, Math.min(1.45, speed / 6.2));
    } else if (ext.currentKey === 'jump') {
      ext.currentAction.timeScale = 0.5;
    } else if (ext.currentKey === 'idle' || ext.currentKey === 'parry') {
      ext.currentAction.timeScale = 1.0;
    }
  }

  ext.mixer.update(safeDt);
}

export function disposeCharacterModel(rig) {
  if (!rig) return;
  rig._disposed = true;
  const ext = rig.externalModel;
  if (!ext) return;
  if (ext.mixer) {
    ext.mixer.stopAllAction();
    ext.mixer.uncacheRoot(ext.model);
  }
  if (ext.model && ext.model.parent) {
    ext.model.parent.remove(ext.model);
  }
  rig.externalModel = null;
}
let TREE_PARTS_PROMISE = null;

// Optional drop-in tree.gltf / tree.glb converted into GPU-instanced mesh parts.
export function loadTreeInstancedParts(targetHeight = 7.4) {
  if (TREE_PARTS_PROMISE) return TREE_PARTS_PROMISE;
  TREE_PARTS_PROMISE = (async () => {
    const template = await loadModelTemplate('tree');
    if (!template) return null;

    const clone = template.scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (size.y > 0.05 && size.y < 100) {
      const s = targetHeight / size.y;
      clone.scale.multiplyScalar(s);
      clone.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(clone);
      clone.position.y -= scaledBox.min.y;
      clone.updateMatrixWorld(true);
    }

    const parts = [];
    clone.traverse((child) => {
      if (child.isMesh && child.geometry) {
        const geo = child.geometry.clone();
        geo.applyMatrix4(child.matrixWorld);
        parts.push({ geometry: geo, material: child.material });
      }
    });
    return parts.length > 0 ? parts : null;
  })();
  return TREE_PARTS_PROMISE;
}

// Optional drop-in static model (e.g. house.gltf / house.glb) aligned to footprint & ground.
export function attachStaticModel(parentGroup, key, targetHeight = 6.5, rotationY = 0, onLoaded = null) {
  if (!parentGroup) return;
  loadModelTemplate(key).then((template) => {
    if (!template) return;
    const model = template.scene.clone(true);
    model.rotation.y = rotationY;
    model.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);

    if (size.y > 0.05 && size.y < 100) {
      const s = targetHeight / size.y;
      model.scale.multiplyScalar(s);
      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);
      scaledBox.getCenter(center);
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= scaledBox.min.y;
    }

    model.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    parentGroup.add(model);
    if (typeof onLoaded === 'function') onLoaded(model);
  });
}