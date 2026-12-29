// ============================================================================
// src/ai/npc_enemy_ai.js — Companions, Landmark NPCs, Enemies & Boss AI
// Formation-following companions, grounded interactive NPCs, patrolling Shadow
// Stalkers, the Guardian of Silence boss, and the AI director.
// 100% procedural rigs/animation; zero per-frame allocations in update loops.
// ============================================================================

import * as THREE from 'three';
import { clamp, lerp } from '../core/math_noise.js';
import { animateRig, createCharacterRig, disposeRig, setRigFacing } from '../gameplay/character_rigs.js';
import { t } from '../data/locale_ar.js';

const TMP_A = new THREE.Vector3();
const TMP_B = new THREE.Vector3();
const TMP_C = new THREE.Vector3();
const TMP_D = new THREE.Vector3();
const SCRATCH_NPC = new THREE.Vector3();
const ANIM_STATE = {
  time: 0, pose: 'idle', moveSpeed: 0,
  grounded: true, inWater: false, attackPhase: 0, stealth: false
};

const NPC_NAME_KEYS = Object.freeze({
  rayan_workshop: 'char_rayan',
  abu_salim: 'char_abu_salim',
  sage_idris: 'char_idris',
  burhan: 'char_burhan',
  karim_observatory: 'char_karim',
  captain_tariq: 'char_tariq',
  dana_loft: 'char_dana',
  oren_chamber: 'char_oren',
  nader_cottage: 'char_nader',
  char_rayan: 'char_rayan',
  char_abu_salim: 'char_abu_salim',
  char_idris: 'char_idris',
  char_burhan: 'char_burhan',
  char_karim: 'char_karim',
  char_tariq: 'char_tariq',
  char_dana: 'char_dana',
  char_silence: 'char_silence'
});

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function moveTowards(pos, target, speed, dt) {
  TMP_A.copy(target).sub(pos);
  TMP_A.y = 0;
  const d = TMP_A.length();
  if (d < 0.0001) return 0;
  TMP_A.multiplyScalar(1 / d);
  const step = Math.min(d, speed * dt);
  pos.x += TMP_A.x * step;
  pos.z += TMP_A.z * step;
  return d - step;
}

function faceTowards(rig, targetPos, dt, turnSpeed = 8) {
  if (!rig || !rig.root) return;
  const dx = targetPos.x - rig.root.position.x;
  const dz = targetPos.z - rig.root.position.z;
  if (dx * dx + dz * dz < 0.0001) return;
  setRigFacing(rig, Math.atan2(dx, dz), dt, turnSpeed);
}

function groundSnap(pos, terrain) {
  const g = terrain.heightAt(pos.x, pos.z);
  pos.y = g;
  return g;
}

function setAnimState(time, pose, moveSpeed, attackPhase = 0) {
  ANIM_STATE.time = time;
  ANIM_STATE.pose = pose;
  ANIM_STATE.moveSpeed = moveSpeed;
  ANIM_STATE.attackPhase = attackPhase;
  ANIM_STATE.grounded = true;
  ANIM_STATE.inWater = false;
  ANIM_STATE.stealth = false;
  return ANIM_STATE;
}

// ---------------- Companion AI ----------------
export function createCompanion({ type, textures, terrain, scene, offset = new THREE.Vector3(-1.4, 0, 1.2) }) {
  const rig = createCharacterRig(type, textures);
  scene.add(rig.root);
  const actor = {
    type,
    rig,
    position: rig.root.position,
    velocity: new THREE.Vector3(),
    alive: true,
    radius: 0.5,
    state: 'follow',
    animTime: Math.random() * 10,
    pose: 'idle',
    moveSpeed: 0,
    groundY: 0,
    offset: offset.clone(),
    talkCooldown: 0
  };
  groundSnap(actor.position, terrain);

  function update(dt, playerPos, playerYaw, playerMoveSpeed) {
    dt = clamp(dt || 0, 0, 0.05);
    actor.animTime += dt;
    actor.talkCooldown = Math.max(0, actor.talkCooldown - dt);
    // Rotate formation offset into world space around the player's heading.
    const c = Math.cos(playerYaw), s = Math.sin(playerYaw);
    const ox = actor.offset.x * c - actor.offset.z * s;
    const oz = actor.offset.x * s + actor.offset.z * c;
    TMP_D.set(playerPos.x + ox, 0, playerPos.z + oz);

    const d = dist2D(actor.position, TMP_D);
    let speed = 0;
    if (d > 2.2) {
      speed = clamp(d * 1.8, 2.0, playerMoveSpeed > 6 ? 8.4 : 5.2);
      moveTowards(actor.position, TMP_D, speed, dt);
      faceTowards(rig, TMP_D, dt, 9);
      actor.pose = speed > 6.2 ? 'sprint' : 'walk';
    } else if (d > 0.8) {
      speed = 1.5;
      moveTowards(actor.position, TMP_D, speed, dt);
      faceTowards(rig, TMP_D, dt, 8);
      actor.pose = 'walk';
    } else {
      TMP_D.set(
        playerPos.x + Math.sin(playerYaw) * 2,
        0,
        playerPos.z - Math.cos(playerYaw) * 2
      );
      faceTowards(rig, TMP_D, dt, 4);
      actor.pose = 'idle';
    }
    // Teleport silently if stranded far behind (Section 7.1).
    if (d > 35) {
      actor.position.set(TMP_D.x, 0, TMP_D.z);
    }
    groundSnap(actor.position, terrain);
    actor.moveSpeed = speed;
    animateRig(rig, dt, setAnimState(actor.animTime, actor.pose, speed));
  }

  actor.update = update;
  return actor;
}

// ---------------- Interactive NPC ----------------
export function createNpc({ id, nameKey, rigType, textures, terrain, scene, pos, yaw = 0, radius = 1.6, idlePose = 'idle' }) {
  const rig = createCharacterRig(rigType, textures);
  rig.root.position.copy(pos);
  rig.root.rotation.y = yaw;
  scene.add(rig.root);
  groundSnap(rig.root.position, terrain);
  return {
    id, nameKey, rig, type: rigType,
    position: rig.root.position,
    alive: true,
    radius,
    yaw,
    animTime: Math.random() * 10,
    pose: idlePose,
    moveSpeed: 0,
    interactRadius: radius + 1.2,
    update(dt, playerPos) {
      dt = clamp(dt || 0, 0, 0.05);
      this.animTime += dt;
      if (dist2D(this.position, playerPos) < 4.5) faceTowards(rig, playerPos, dt, 2.5);
      animateRig(rig, dt, setAnimState(this.animTime, this.pose, 0));
    }
  };
}

function pickPatrolPoint(out, origin, radius, terrain) {
  const a = Math.random() * Math.PI * 2;
  const r = radius * (0.3 + Math.random() * 0.7);
  const x = origin.x + Math.cos(a) * r;
  const z = origin.z + Math.sin(a) * r;
  out.set(x, terrain.heightAt(x, z), z);
}

export function createEnemy({ type = 'shadow_stalker', textures, terrain, scene, pos, patrolRadius = 10 }) {
  const rig = createCharacterRig(type === 'guardian' ? 'guardian' : 'shadow_stalker', textures);
  rig.root.position.copy(pos);
  groundSnap(rig.root.position, terrain);
  scene.add(rig.root);

  const isBoss = type === 'guardian';
  const actor = {
    type,
    rig,
    position: rig.root.position,
    velocity: new THREE.Vector3(),
    alive: true,
    dead: false,
    radius: isBoss ? 0.8 : 0.65,
    health: isBoss ? 260 : 70,
    maxHealth: isBoss ? 260 : 70,
    damage: isBoss ? 18 : 10,
    state: 'patrol',
    stateTimer: 0,
    animTime: Math.random() * 10,
    pose: 'idle',
    moveSpeed: 0,
    home: pos.clone(),
    patrolTarget: new THREE.Vector3(),
    patrolRadius,
    aggroRange: isBoss ? 14 : 12,
    attackRange: isBoss ? 2.6 : 1.9,
    strikeCooldown: 0,
    staggerTimer: 0,
    telegraphDuration: isBoss ? 0.7 : 0.55,
    strikeDuration: isBoss ? 0.35 : 0.28,
    recoverDuration: isBoss ? 0.8 : 0.7,
    didStrike: false,
    flashTimer: 0,
    nameKey: isBoss ? 'char_silence' : null,
    isBoss
  };
  pickPatrolPoint(actor.patrolTarget, pos, patrolRadius, terrain);

  function setState(s, timer = 0) { actor.state = s; actor.stateTimer = timer; }

  function takeDamage(amount, sourcePos, opts) {
    if (!actor.alive || actor.dead) return;
    actor.health = Math.max(0, actor.health - amount);
    actor.flashTimer = 0.12;
    if (sourcePos) {
      TMP_A.copy(actor.position).sub(sourcePos).setY(0);
      if (TMP_A.lengthSq() > 0.0001) {
        TMP_A.normalize();
        const push = opts && opts.stagger ? 0.8 : 0.35;
        actor.position.x += TMP_A.x * push;
        actor.position.z += TMP_A.z * push;
      }
    }
    if (actor.health <= 0) {
      actor.alive = false;
      actor.dead = true;
      setState('dead', 2.0);
      actor.pose = 'death';
      return;
    }
    if ((opts && opts.stagger) || actor.state === 'telegraph') {
      setState('stagger', (opts && opts.stagger) || 0.35);
      actor.pose = 'hit';
    }
  }

  function onParried() {
    if (!actor.alive) return;
    setState('stagger', 1.0);
    actor.pose = 'hit';
  }

  actor.takeDamage = takeDamage;
  actor.onParried = onParried;
  actor.update = update;

  function update(dt, player, combat) {
    dt = clamp(dt || 0, 0, 0.05);
    actor.animTime += dt;
    actor.strikeCooldown = Math.max(0, actor.strikeCooldown - dt);
    actor.flashTimer = Math.max(0, actor.flashTimer - dt);
    let attackPhase = 0;

    if (actor.dead) {
      actor.stateTimer -= dt;
      actor.pose = 'death';
      // GLTF rigs play the bound Death clip in place: never tip rig.root or sink
      // external meshes. Only hide once the one-shot death animation has finished.
      rig.root.position.y = groundSnap(actor.position, terrain);
      animateRig(rig, dt, setAnimState(actor.animTime, 'death', 0));
      if (actor.stateTimer <= 0) rig.root.visible = false;
      return;
    }

    const px = player.pos.x, pz = player.pos.z;
    const ax = actor.position.x, az = actor.position.z;
    const dist = Math.sqrt((px - ax) * (px - ax) + (pz - az) * (pz - az));
    const playerAlive = (player.health || 0) > 0;

    if (actor.state === 'stagger') {
      actor.stateTimer -= dt;
      actor.pose = 'hit';
      actor.moveSpeed = 0;
      if (actor.stateTimer <= 0) setState('chase', 0);
    } else if (actor.state === 'telegraph') {
      actor.stateTimer -= dt;
      attackPhase = clamp(1 - actor.stateTimer / actor.telegraphDuration, 0, 0.42);
      faceTowards(rig, player.pos, dt, 6);
      actor.pose = 'attack_heavy';
      actor.moveSpeed = 0;
      if (actor.stateTimer <= 0) {
        setState('strike', actor.strikeDuration);
        actor.didStrike = false;
        actor.pose = 'attack_light';
      }
    } else if (actor.state === 'strike') {
      actor.stateTimer -= dt;
      attackPhase = clamp(0.42 + (1 - actor.stateTimer / actor.strikeDuration) * 0.58, 0.42, 1);
      faceTowards(rig, player.pos, dt, 4);
      TMP_D.copy(player.pos).sub(actor.position).setY(0);
      if (TMP_D.lengthSq() > 0.001) {
        TMP_D.normalize();
        actor.position.x += TMP_D.x * dt * (isBoss ? 2.8 : 2.2);
        actor.position.z += TMP_D.z * dt * (isBoss ? 2.8 : 2.2);
      }
      actor.pose = 'attack_light';
      actor.moveSpeed = 2.2;
      const strikeProgress = 1 - (actor.stateTimer / Math.max(actor.strikeDuration, 0.001));
      if (!actor.didStrike && strikeProgress > 0.35 && strikeProgress < 0.8 && dist < actor.attackRange + 0.7) {
        actor.didStrike = true;
        if (combat && combat.onEnemyAttack) combat.onEnemyAttack(actor, actor.damage);
      }
      if (actor.stateTimer <= 0) setState('recover', actor.recoverDuration);
    } else if (actor.state === 'recover') {
      actor.stateTimer -= dt;
      actor.pose = 'idle';
      actor.moveSpeed = 0;
      faceTowards(rig, player.pos, dt, 2);
      if (actor.stateTimer <= 0) setState(dist < actor.aggroRange * 1.3 ? 'chase' : 'patrol', 0);
    } else if (playerAlive && dist < actor.aggroRange) {
      setState('chase', 0);
      if (dist > actor.attackRange) {
        TMP_D.copy(player.pos);
        moveTowards(actor.position, TMP_D, isBoss ? 4.2 : 3.6, dt);
        faceTowards(rig, player.pos, dt, 8);
        actor.pose = 'walk';
        actor.moveSpeed = isBoss ? 4.2 : 3.6;
      } else {
        actor.moveSpeed = 0;
        faceTowards(rig, player.pos, dt, 8);
        if (actor.strikeCooldown <= 0) {
          setState('telegraph', actor.telegraphDuration);
          actor.strikeCooldown = isBoss ? 1.4 : 1.8;
          actor.pose = 'attack_heavy';
        } else {
          actor.pose = 'idle';
        }
      }
    } else {
      actor.state = 'patrol';
      const dPatrol = dist2D(actor.position, actor.patrolTarget);
      if (dPatrol < 0.8) {
        pickPatrolPoint(actor.patrolTarget, actor.home, actor.patrolRadius, terrain);
      } else {
        moveTowards(actor.position, actor.patrolTarget, 1.4, dt);
        faceTowards(rig, actor.patrolTarget, dt, 3);
        actor.pose = 'walk';
        actor.moveSpeed = 1.4;
      }
    }

    groundSnap(actor.position, terrain);
    const s = rig.stealthMaterials;
    if (s) {
      const p = actor.state === 'patrol' ? 0.28 : 1.0;
      for (let i = 0; i < s.length; i++) s[i].emissiveIntensity = p;
    }
    ANIM_STATE.stealth = actor.state === 'patrol';
    animateRig(rig, dt, setAnimState(actor.animTime, actor.pose, actor.moveSpeed, attackPhase));
  }

  return actor;
}

export function createAIDirector({ scene, terrain, textures, architecture, combat, onToast }) {
  const companions = [];
  const npcs = [];
  const enemies = [];
  let currentPrompt = '';
  let promptNpc = null;
  let promptTimer = 0;
  let rayanActive = false;
  let lianActive = false;
  void architecture;

  // Landmark NPCs positioned beside their architecture interactables.
  const rayanNpc = createNpc({
    id: 'rayan_workshop', nameKey: 'char_rayan', rigType: 'rayan',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1263.8, 0, -297.9), yaw: -0.6, radius: 1.8
  });
  npcs.push(rayanNpc);
  npcs.push(createNpc({
    id: 'abu_salim', nameKey: 'char_abu_salim', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1148, 0, -254.6), yaw: -0.2, radius: 2.0
  }));
  npcs.push(createNpc({
    id: 'sage_idris', nameKey: 'char_idris', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(-860, 0, 392.6), yaw: 2.8, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'burhan', nameKey: 'char_burhan', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(231, 0, -974), yaw: 1.1, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'karim_observatory', nameKey: 'char_karim', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(1146, 0, 302), yaw: -1.4, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'captain_tariq', nameKey: 'char_tariq', rigType: 'rayan',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1012, 0, 1168), yaw: 2.2, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'dana_loft', nameKey: 'char_dana', rigType: 'lian',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1110, 0, 1119.2), yaw: -2.4, radius: 1.8
  }));

  // Companions: Rayan & Lian follow Nader once met.
  const rayan = createCompanion({
    type: 'rayan', textures, terrain, scene,
    offset: new THREE.Vector3(-1.6, 0, 1.4)
  });
  const lian = createCompanion({
    type: 'lian', textures, terrain, scene,
    offset: new THREE.Vector3(1.6, 0, 1.8)
  });
  rayan.rig.root.visible = false;
  lian.rig.root.visible = false;
  companions.push(rayan, lian);

  // Enemies & boss at Act 1/3 landmarks.
  const stalkerSpawns = [
    { x: -700, z: -180 }, { x: -560, z: -130 }, { x: -940, z: -110 },
    { x: -1160, z: 100 }, { x: -180, z: -1240 }, { x: 610, z: -1250 },
    // Two eastern Ash Village scouts, clear of cottages and fixed NPC spots.
    { x: -1105, z: -315 }, { x: -1055, z: -285 }
  ];
  for (let i = 0; i < stalkerSpawns.length; i++) {
    const s = stalkerSpawns[i];
    enemies.push(createEnemy({
      type: 'shadow_stalker', textures, terrain, scene,
      pos: new THREE.Vector3(s.x, terrain.heightAt(s.x, s.z), s.z), patrolRadius: 9
    }));
  }
  const gx = -610, gz = -168;
  enemies.push(createEnemy({
    type: 'guardian', textures, terrain, scene,
    pos: new THREE.Vector3(gx, terrain.heightAt(gx, gz), gz), patrolRadius: 6
  }));

  function nearestNpc(playerPos, eyeY, range) {
    SCRATCH_NPC.set(playerPos.x, eyeY, playerPos.z);
    let best = null;
    let bestD = range;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || !n.rig.root.visible) continue;
      const d = n.position.distanceTo(SCRATCH_NPC);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  function speak(id) {
    const key = NPC_NAME_KEYS[id];
    if (key && onToast) onToast(t(key));
  }

  function interactNpc(npc) {
    if (!npc) return;
    if (npc.id === 'rayan_workshop' && !rayanActive) {
      rayanActive = true;
      rayan.rig.root.visible = true;
      npc.rig.root.visible = false;
    }
    if (onToast) onToast(t(npc.nameKey));
  }

  function update(dt, player, input) {
    void input;
    dt = clamp(dt || 0, 0, 0.05);
    promptTimer -= dt;
    const playerYaw = player.yaw;
    const playerSpeed = player.moveSpeed || 0;

    // Companions join after meeting Rayan / reaching Library of Memories.
    if (rayanActive && rayan && typeof rayan.update === 'function') rayan.update(dt, player.pos, playerYaw, playerSpeed);
    const ldx = player.pos.x - (-860);
    const ldz = player.pos.z - 390;
    if (!lianActive && ldx * ldx + ldz * ldz < 35 * 35) {
      lianActive = true;
      if (onToast) onToast(t('char_lian'));
    }
    if (lian && lian.rig && lian.rig.root) lian.rig.root.visible = lianActive;
    if (lianActive && lian && typeof lian.update === 'function') lian.update(dt, player.pos, playerYaw, playerSpeed);

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc && npc.rig && npc.rig.root && npc.rig.root.visible && typeof npc.update === 'function') {
        npc.update(dt, player.pos);
      }
    }
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (enemy && typeof enemy.update === 'function') {
        enemy.update(dt, player, combat);
      }
    }

    // Phase-Anchor Bell lures nearby enemies toward Nader's position briefly.
    if (combat && combat.state && combat.state.bell && combat.state.bell.active) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || e.state === 'stagger' || e.state === 'telegraph' || e.state === 'strike') continue;
        if (e.position.distanceTo(player.pos) < 35) {
          e.patrolTarget.copy(player.pos);
          e.state = 'chase';
        }
      }
    }

    // Interactive prompt text (cached; all Arabic via t()).
    const npc = nearestNpc(player.pos, player.feetY + 1.2, 3.4);
    if (npc !== promptNpc || promptTimer <= 0) {
      promptNpc = npc;
      promptTimer = 0.25;
      currentPrompt = npc ? t('hud_talk', { name: t(npc.nameKey) }) : '';
    }
  }

  function getStats() {
    let alive = 0;
    for (let i = 0; i < enemies.length; i++) if (enemies[i].alive) alive++;
    return {
      companions: companions.length,
      npcs: npcs.length,
      enemies: alive,
      bossActive: enemies[enemies.length - 1].alive
    };
  }

  function dispose() {
    for (let i = 0; i < companions.length; i++) disposeRig(companions[i].rig);
    for (let i = 0; i < npcs.length; i++) disposeRig(npcs[i].rig);
    for (let i = 0; i < enemies.length; i++) disposeRig(enemies[i].rig);
    companions.length = 0;
    npcs.length = 0;
    enemies.length = 0;
  }

  return {
    companions, npcs, enemies,
    nearestNpc, interactNpc, speak, update, getStats, dispose,
    get currentPrompt() { return currentPrompt; }
  };
}
