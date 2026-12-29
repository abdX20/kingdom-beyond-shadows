// ============================================================================
// src/core/model_loader.js — Drop-in GLB/GLTF Model & Animation Loader
// Supports .gltf and .glb with safe procedural fallback & zero per-frame allocs.
// ============================================================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const gltfLoader = new GLTFLoader();
const TEMPLATE_PROMISES = Object.create(null);

// Map internal rig types to drop-in filenames in public/models/
const RIG_MODEL_CONFIG = {
  nader:          { key: 'hero',  height: 1.85, rotationY: 0 },
  rayan:          { key: 'npc',   height: 1.82, rotationY: 0 },
  lian:           { key: 'npc',   height: 1.76, rotationY: 0 },
  abu_salim:      { key: 'npc',   height: 1.80, rotationY: 0 },
  guardian:       { key: 'enemy', height: 1.88, rotationY: 0 },
  shadow_stalker: { key: 'enemy', height: 1.82, rotationY: 0 }
};

async function resolveModelUrl(key) {
  const candidates = [`./models/${key}.gltf`, `./models/${key}.glb`];
  for (let i = 0; i < candidates.length; i++) {
    const url = candidates[i];
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) return url;
    } catch (_) {
      // Safe fallback: ignore missing file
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

function findClip(clips, patterns) {
  if (!clips || clips.length === 0) return null;
  for (let p = 0; p < patterns.length; p++) {
    const pat = patterns[p];
    for (let i = 0; i < clips.length; i++) {
      const name = (clips[i].name || '').toLowerCase();
      if (name.includes(pat)) return clips[i];
    }
  }
  return null;
}

function buildActionMap(mixer, clips) {
  const bind = (patterns, fallbackClip = null, oneShot = false) => {
    const clip = findClip(clips, patterns) || fallbackClip;
    if (!clip) return null;
    const action = mixer.clipAction(clip);
    if (oneShot) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    return action;
  };

  const idleClip = findClip(clips, ['idle_weapon', 'idle_sword', 'idle']) || clips[0] || null;
  const walkClip = findClip(clips, ['walk', 'run']) || idleClip;
  const runClip  = findClip(clips, ['run', 'sprint', 'walk']) || walkClip;

  return {
    idle:         bind(['idle_weapon', 'idle_sword', 'idle'], idleClip, false),
    walk:         bind(['walk'], walkClip, false),
    sprint:       bind(['run', 'sprint'], runClip, false),
    jump:         bind(['jump', 'fall', 'air'], idleClip, true),
    dodge:        bind(['roll', 'dodge', 'dash'], runClip, true),
    attack_light: bind(['sword_slash', 'slash', 'attack', 'punch', 'shoot', 'spell', 'cast'], idleClip, true),
    attack_heavy: bind(['heavy', 'attack2', 'slash', 'sword', 'attack', 'spell'], idleClip, true),
    parry:        bind(['block', 'parry', 'guard', 'defend'], idleClip, false),
    hit:          bind(['hitrecieve', 'hitreceive', 'hit', 'hurt', 'damage', 'death'], idleClip, true),
    interact:     bind(['interact', 'pickup', 'pick', 'wave'], idleClip, true)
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
  if (!cfg || !rig || !rig.root) return;

  loadModelTemplate(cfg.key).then((template) => {
    if (!template || rig._disposed || !rig.root) return;

    const model = buildNormalizedModel(template, cfg.height, cfg.rotationY);
    rig.root.add(model);

    // Hide procedural placeholder body while preserving references (pendant, weapon, etc.)
    if (rig.hips) rig.hips.visible = false;

    const mixer = template.animations.length > 0 ? new THREE.AnimationMixer(model) : null;
    const actions = mixer ? buildActionMap(mixer, template.animations) : null;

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
      currentAction
    };
  });
}

export function updateCharacterModel(rig, dt, state) {
  const ext = rig.externalModel;
  if (!ext || !ext.mixer || !ext.actions) return;

  const pose = state.pose || 'idle';
  const speed = state.moveSpeed || 0;
  const grounded = state.grounded !== false;

  let nextKey = 'idle';
  if (pose === 'attack_light') nextKey = 'attack_light';
  else if (pose === 'attack_heavy' || pose === 'telegraph') nextKey = 'attack_heavy';
  else if (pose === 'dodge') nextKey = 'dodge';
  else if (pose === 'parry') nextKey = 'parry';
  else if (pose === 'hit' || pose === 'stagger') nextKey = 'hit';
  else if (pose === 'interact') nextKey = 'interact';
  else if (pose === 'jump' || pose === 'fall' || !grounded) nextKey = 'jump';
  else if (speed > 4.6) nextKey = 'sprint';
  else if (speed > 0.25) nextKey = 'walk';

  if (nextKey !== ext.currentKey) {
    const nextAction = ext.actions[nextKey] || ext.actions.idle;
    if (nextAction && nextAction !== ext.currentAction) {
      nextAction.reset();
      if (ext.currentAction) {
        ext.currentAction.crossFadeTo(nextAction, 0.16, false);
      }
      nextAction.play();
      ext.currentAction = nextAction;
    }
    ext.currentKey = nextKey;
  }

  ext.mixer.update(dt > 0.1 ? 0.1 : dt);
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