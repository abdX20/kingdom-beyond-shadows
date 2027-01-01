// ============================================================================
// src/gameplay/combat_gadgets.js — Action-Adventure Combat & Rayan's Gadgets
// Light/heavy combo, resonance parry, perfect evade, aim-assisted melee hits,
// sword slash VFX, impact sparks, and 4 procedural relic gadgets.
// All player-facing text via t(); zero per-frame allocations.
// ============================================================================

import * as THREE from 'three';
import { ACTIONS, COMBAT } from '../core/config.js';
import { clamp } from '../core/math_noise.js';
import { t } from '../data/locale_ar.js';

const SCRATCH_A = new THREE.Vector3();
const SCRATCH_B = new THREE.Vector3();
const SCRATCH_C = new THREE.Vector3();
const HIT_RADIUS = { value: 1 };
const BELL_ECHO_OPTS = Object.freeze({ kind: 'bell' });
const SPARK_DIRS = Object.freeze([
  new THREE.Vector3( 0.92,  0.48,  0.22).normalize(),
  new THREE.Vector3(-0.88,  0.52,  0.30).normalize(),
  new THREE.Vector3( 0.35,  0.78, -0.62).normalize(),
  new THREE.Vector3(-0.42,  0.65, -0.74).normalize(),
  new THREE.Vector3( 0.72, -0.15, -0.68).normalize(),
  new THREE.Vector3(-0.66,  0.25,  0.71).normalize()
]);

export const GADGETS = Object.freeze([
  { id: 'lantern', slot: 0, nameKey: 'gadget_1_name', descKey: 'gadget_1_desc' },
  { id: 'grapple', slot: 1, nameKey: 'gadget_2_name', descKey: 'gadget_2_desc' },
  { id: 'compass', slot: 2, nameKey: 'gadget_3_name', descKey: 'gadget_3_desc' },
  { id: 'bell', slot: 3, nameKey: 'gadget_4_name', descKey: 'gadget_4_desc' }
]);

export function createCombatAndGadgets({
  scene, shared, playerController, world, architecture,
  onToast, onEcho, onCompassPing, audio = null, feedback = null
}) {
  const player = playerController.player;
  const state = {
    equipped: 0,
    cooldowns: [0, 0, 0, 0],
    lanternOn: false,
    grapple: { active: false, timer: 0, anchor: new THREE.Vector3(), line: null },
    compass: { active: false, pingTimer: 0, target: new THREE.Vector3() },
    bell: { active: false, timer: 0, pulse: 0 },
    parryFlash: 0,
    hitStop: 0,
    slowMo: 0,
    comboCount: 0,
    comboTimer: 0,
    lastAttackType: null,
    aimAssist: true
  };
  void shared;

  // Track enemies hit during the current swing (reused array, zero per-frame allocs)
  const hitThisSwing = [];
  let trackedAttackRef = null;

  // Resonant Lantern visual
  const lanternLight = new THREE.PointLight(0xffd58a, 0, 26, 2);
  lanternLight.castShadow = false;
  scene.add(lanternLight);
  const lanternMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffd58a, emissive: 0xffc86a, emissiveIntensity: 2.2,
      roughness: 0.3, metalness: 0.2, toneMapped: false
    })
  );
  lanternMesh.visible = false;
  scene.add(lanternMesh);

  // Grapple line
  const grappleLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const grappleLineMat = new THREE.LineBasicMaterial({ color: 0xd8c08a, transparent: true, opacity: 0.9 });
  const grappleLine = new THREE.Line(grappleLineGeo, grappleLineMat);
  grappleLine.visible = false;
  scene.add(grappleLine);
  state.grapple.line = grappleLine;

  // Compass ghost marker
  const compassMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.72, 24),
    new THREE.MeshBasicMaterial({
      color: 0x7fe6ff, transparent: true, opacity: 0,
      side: THREE.DoubleSide, depthWrite: false, toneMapped: false
    })
  );
  compassMarker.rotation.x = -Math.PI * 0.5;
  compassMarker.visible = false;
  scene.add(compassMarker);

  // Bell pulse ring
  const bellRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1.0, 40),
    new THREE.MeshBasicMaterial({
      color: 0xf2d79f, transparent: true, opacity: 0,
      side: THREE.DoubleSide, depthWrite: false, toneMapped: false
    })
  );
  bellRing.rotation.x = -Math.PI * 0.5;
  bellRing.visible = false;
  scene.add(bellRing);

  // --- Combat VFX (pre-allocated, zero per-frame allocations) ---
  // 1. Sword Slash Arc
  const slashPivot = new THREE.Group();
  slashPivot.visible = false;
  const slashArcGeo = new THREE.RingGeometry(0.75, 1.85, 22, 1, -Math.PI * 0.38, Math.PI * 0.76);
  const slashArcMat = new THREE.MeshBasicMaterial({
    color: 0x8cecff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const slashArcMesh = new THREE.Mesh(slashArcGeo, slashArcMat);
  slashArcMesh.rotation.x = -Math.PI * 0.5;
  slashPivot.add(slashArcMesh);
  scene.add(slashPivot);

  // 2. Hit Impact Ring + Flash Light + Sparks
  const impactOrigin = new THREE.Vector3();
  let impactTimer = 0;
  let impactMaxTime = 0.22;
  const impactRingGeo = new THREE.RingGeometry(0.18, 0.42, 20);
  const impactRingMat = new THREE.MeshBasicMaterial({
    color: 0xbff5ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const impactRing = new THREE.Mesh(impactRingGeo, impactRingMat);
  impactRing.visible = false;
  scene.add(impactRing);

  const impactLight = new THREE.PointLight(0x9eeeff, 0, 7, 2);
  impactLight.castShadow = false;
  scene.add(impactLight);

  const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffe49a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const sparkMeshes = [];
  for (let i = 0; i < SPARK_DIRS.length; i++) {
    const s = new THREE.Mesh(sparkGeo, sparkMat);
    s.visible = false;
    scene.add(s);
    sparkMeshes.push(s);
  }

  // 3. Perfect Parry Shockwave Ring
  let parryRingTimer = 0;
  const parryRingGeo = new THREE.RingGeometry(0.55, 0.85, 28);
  const parryRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe08a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const parryRing = new THREE.Mesh(parryRingGeo, parryRingMat);
  parryRing.rotation.x = -Math.PI * 0.5;
  parryRing.visible = false;
  scene.add(parryRing);

  function triggerImpactFx(x, y, z, isHeavyOrParry) {
    impactOrigin.set(x, y, z);
    impactMaxTime = isHeavyOrParry ? 0.28 : 0.20;
    impactTimer = impactMaxTime;
    impactRingMat.color.setHex(isHeavyOrParry ? 0xffdf8a : 0x9ef0ff);
    impactLight.color.setHex(isHeavyOrParry ? 0xffd57a : 0x8ae8ff);
    impactLight.position.copy(impactOrigin);
    impactRing.position.copy(impactOrigin);
    impactRing.rotation.set(Math.PI * 0.15, player.rig ? player.rig.root.rotation.y : 0, 0);
    impactRing.visible = true;
    for (let i = 0; i < sparkMeshes.length; i++) {
      sparkMeshes[i].position.copy(impactOrigin);
      sparkMeshes[i].visible = true;
    }
  }

  function applyAimAssistAndLunge(enemies, isHeavy) {
    if (!state.aimAssist) return;
    playerController.getPlanarForward(SCRATCH_B);
    let bestEnemy = null;
    let bestScore = Infinity;

    if (enemies && enemies.length > 0) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e || e.alive === false || e.dead) continue;
        const ep = e.position || e.pos;
        if (!ep) continue;
        const dx = ep.x - player.pos.x;
        const dz = ep.z - player.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 5.0 || dist < 0.05) continue;
        const dot = (dx * SCRATCH_B.x + dz * SCRATCH_B.z) / dist;
        if (dist > 2.4 && dot < 0.15) continue;
        const score = dist - dot * 2.0;
        if (score < bestScore) {
          bestScore = score;
          bestEnemy = e;
        }
      }
    }

    let dirX = SCRATCH_B.x;
    let dirZ = SCRATCH_B.z;
    let lungeSpeed = isHeavy ? 3.8 : 2.6;

    if (bestEnemy) {
      const ep = bestEnemy.position || bestEnemy.pos;
      const dx = ep.x - player.pos.x;
      const dz = ep.z - player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        dirX = dx / dist;
        dirZ = dz / dist;
        if (player.rig && player.rig.root) {
          player.rig.root.rotation.y = Math.atan2(dirX, dirZ);
        }
        // Step into melee range without sliding past the enemy
        lungeSpeed = dist > 1.55 ? clamp((dist - 1.25) * 3.2, 2.0, isHeavy ? 5.2 : 4.2) : 0.6;
      }
    }

    player.vel.x += dirX * lungeSpeed;
    player.vel.z += dirZ * lungeSpeed;
  }

  function toastKey(key, vars) {
    if (onToast) onToast(t(key, vars));
  }

  function equip(slot) {
    state.equipped = clamp(slot, 0, 3);
    toastKey(GADGETS[state.equipped].nameKey);
    return state.equipped;
  }

  function findGrappleAnchor(out) {
    SCRATCH_A.copy(player.pos);
    SCRATCH_A.y = player.feetY + 1.4;
    playerController.getPlanarForward(SCRATCH_B);
    let bestScore = Infinity;
    let found = false;
    const candidates = architecture && architecture.landmarks ? architecture.landmarks : null;
    if (candidates) {
      for (let i = 0; i < candidates.length; i++) {
        const p = candidates[i].position;
        const vx = p.x - SCRATCH_A.x;
        const vy = p.y - SCRATCH_A.y;
        const vz = p.z - SCRATCH_A.z;
        const dist = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (dist < 6 || dist > COMBAT.grappleRange) continue;
        const dot = (vx * SCRATCH_B.x + vz * SCRATCH_B.z) / dist;
        if (dot < 0.45) continue;
        const heightBonus = clamp((p.y - player.feetY) * 0.08, -1, 2);
        const score = dist - dot * 6 - heightBonus * 2;
        if (score < bestScore) {
          bestScore = score;
          out.copy(p);
          found = true;
        }
      }
    }
    if (!found) {
      for (let d = 6; d <= COMBAT.grappleRange; d += 2) {
        const x = SCRATCH_A.x + SCRATCH_B.x * d;
        const z = SCRATCH_A.z + SCRATCH_B.z * d;
        const h = world.terrain.heightAt(x, z);
        if (h > player.feetY + 3.5) {
          out.set(x, h + 1.5, z);
          found = true;
          break;
        }
      }
    }
    return found;
  }

  function useLantern() {
    state.lanternOn = !state.lanternOn;
    lanternMesh.visible = state.lanternOn;
    toastKey('gadget_1_name');
    return state.lanternOn;
  }

  function useGrapple() {
    if (state.cooldowns[1] > 0 || state.grapple.active) return false;
    if (!findGrappleAnchor(state.grapple.anchor)) {
      toastKey('hud_interact');
      return false;
    }
    state.grapple.active = true;
    state.grapple.timer = 0.45;
    state.cooldowns[1] = COMBAT.gadgetCooldowns.grapple;
    grappleLine.visible = true;
    toastKey('gadget_2_name');
    return true;
  }

  function useCompass() {
    if (typeof onCompassPing === 'function') {
      const guided = onCompassPing();
      if (guided) {
        state.compass.active = true;
        state.compass.pingTimer = 6.0;
        state.compass.target.set(guided.x, player.feetY + 1.0, guided.z);
        compassMarker.visible = true;
        compassMarker.material.opacity = 0.9;
        return true;
      }
    }
    const src = player.pos;
    let best = null;
    let bestD = Infinity;
    const puzzles = architecture && architecture.puzzles ? architecture.puzzles : null;
    if (puzzles) {
      for (let i = 0; i < puzzles.length; i++) {
        const p = puzzles[i];
        if (p.solved && p.solved()) continue;
        if (!p.position) continue;
        const d = p.position.distanceTo(src);
        if (d < bestD) { bestD = d; best = p.position; }
      }
    }
    const clues = architecture && architecture.clues ? architecture.clues : null;
    if (clues) {
      for (let i = 0; i < clues.length; i++) {
        const c = clues[i];
        if (c.collected || !c.position) continue;
        const d = c.position.distanceTo(src);
        if (d < bestD) { bestD = d; best = c.position; }
      }
    }
    if (best) {
      state.compass.active = true;
      state.compass.pingTimer = 6.0;
      state.compass.target.copy(best);
      compassMarker.visible = true;
      compassMarker.material.opacity = 0.9;
      toastKey('gadget_3_name');
      return true;
    }
    toastKey('hud_echo_ready');
    return false;
  }

  function useBell() {
    if (state.cooldowns[3] > 0) return false;
    state.cooldowns[3] = COMBAT.gadgetCooldowns.bell;
    state.bell.active = true;
    state.bell.timer = 1.2;
    state.bell.pulse = 0;
    bellRing.visible = true;
    bellRing.material.opacity = 0.9;
    if (onEcho) onEcho(SCRATCH_A.copy(player.pos), 8, BELL_ECHO_OPTS);
    toastKey('gadget_4_name');
    return true;
  }

  function useEquipped() {
    if (player.ridingCarpet) return false;
    switch (state.equipped) {
      case 0: return useLantern();
      case 1: return useGrapple();
      case 2: return useCompass();
      case 3: return useBell();
      default: return false;
    }
  }

  function tryLightAttack(enemies = null) {
    if (!playerController.beginAttack('light')) return false;
    state.comboCount = (state.comboTimer > 0 && state.lastAttackType === 'light')
      ? (state.comboCount + 1) % 3 : 0;
    state.comboTimer = COMBAT.comboWindow;
    state.lastAttackType = 'light';

    if (player.attack) {
      player.attack.comboStep = state.comboCount;
      player.attack.range = state.comboCount === 2 ? 2.6 : 2.35;
      player.attack.radius = state.comboCount === 2 ? 1.55 : 1.3;
      if (state.comboCount === 2) {
        player.attack.damage = Math.round(player.attack.damage * 1.35);
      }
    }
    if (player.rig) player.rig._comboStep = state.comboCount;
    applyAimAssistAndLunge(enemies, false);
    if (audio) audio.playLightWhoosh();
    return true;
  }

  function tryHeavyAttack(enemies = null) {
    if (!playerController.beginAttack('heavy')) return false;
    state.comboCount = 0;
    state.comboTimer = COMBAT.comboWindow;
    state.lastAttackType = 'heavy';

    if (player.attack) {
      player.attack.comboStep = 2;
      player.attack.range = 2.95;
      player.attack.radius = 1.75;
    }
    if (player.rig) player.rig._comboStep = 1;
    applyAimAssistAndLunge(enemies, true);
    if (audio) audio.playHeavyWhoosh();
    return true;
  }

  function tryParry() { return playerController.beginParry(); }

  function tryDodge(input) {
    const ok = playerController.beginDodge(input.moveX || 0, input.moveY || 0);
    if (ok && audio) audio.playDodge();
    return ok;
  }

  function onEnemyAttack(enemy, damage) {
    if (player.invulnTimer > 0 && player.dodgeTimer > 0) {
      state.slowMo = 0.35;
      player.focus = clamp(player.focus + 12, 0, player.maxFocus);
      toastKey('hud_evade_perfect');
      if (audio) audio.playResonantChime();
      return { parried: false, evaded: true, damage: 0 };
    }
    if (player.parryWindow > 0) {
      state.parryFlash = 0.25;
      parryRingTimer = 0.30;
      parryRing.visible = true;
      parryRing.position.set(player.pos.x, player.feetY + 1.05, player.pos.z);
      triggerImpactFx(player.pos.x, player.feetY + 1.15, player.pos.z, true);
      player.hitStop = COMBAT.hitStopDuration;
      player.focus = clamp(player.focus + 10, 0, player.maxFocus);
      if (enemy && typeof enemy.onParried === 'function') enemy.onParried();
      toastKey('hud_parry_perfect');
      if (audio) audio.playResonantChime();
      return { parried: true, evaded: false, damage: 0 };
    }
    const res = playerController.applyDamage(damage, enemy ? (enemy.position || enemy.pos || null) : null);
    if (res.hit && audio) audio.playImpact(true);
    return { parried: false, evaded: false, damage: res.hit ? damage : 0 };
  }

  function updateAttackHits(enemies) {
    if (!player.attack) {
      trackedAttackRef = null;
      hitThisSwing.length = 0;
      return;
    }
    if (player.attack !== trackedAttackRef) {
      trackedAttackRef = player.attack;
      hitThisSwing.length = 0;
    }
    const hitPos = SCRATCH_A;
    const attack = playerController.getAttackHitbox(hitPos, HIT_RADIUS);
    if (!attack || !enemies) return;

    const isHeavy = attack.type === 'heavy';
    const isFinisher = attack.comboStep === 2;
    const maxTargets = isHeavy ? 8 : (isFinisher ? 3 : 2);
    let landedAny = false;

    for (let i = 0; i < enemies.length; i++) {
      if (hitThisSwing.length >= maxTargets) break;
      const e = enemies[i];
      if (!e || e.alive === false || e.dead) continue;
      if (hitThisSwing.indexOf(e) !== -1) continue;

      const ep = e.position || e.pos;
      if (!ep) continue;
      const dx = ep.x - hitPos.x;
      const dz = ep.z - hitPos.z;
      const dy = Math.abs((ep.y || 0) - hitPos.y);
      const reach = HIT_RADIUS.value + (e.radius || 0.65);

      if (dx * dx + dz * dz <= reach * reach && dy < 2.35) {
        hitThisSwing.push(e);
        landedAny = true;
        if (typeof e.takeDamage === 'function') {
          e.takeDamage(attack.damage, player.pos, { stagger: isHeavy ? 0.55 : (isFinisher ? 0.40 : 0.25) });
        } else {
          e.health = Math.max(0, (e.health || 30) - attack.damage);
          if (e.health <= 0) e.alive = false;
        }
        player.focus = clamp(player.focus + (isHeavy ? 10 : 6), 0, player.maxFocus);
        const hitY = (ep.y || player.feetY) + 1.1;
        triggerImpactFx(ep.x, hitY, ep.z, isHeavy || isFinisher);
        if (audio) audio.playImpact(isHeavy || isFinisher);
        if (feedback) {
          feedback.showDamage(ep.x, hitY + 0.85, ep.z, attack.damage,
            isHeavy ? 'heavy' : (isFinisher ? 'finisher' : 'light'));
        }
      }
    }

    if (landedAny) {
      player.hitStop = isHeavy ? 0.065 : (isFinisher ? 0.05 : COMBAT.hitStopDuration);
      state.parryFlash = isHeavy ? 0.12 : 0.08;
      if (!isHeavy && hitThisSwing.length >= maxTargets) {
        playerController.markAttackHit();
      }
    }
  }

  function updateCombatVfx(dt) {
    // 1. Sword Slash Arc aligned to attack phase
    const atk = player.attack;
    if (atk && atk.phase >= 0.08 && atk.phase <= 0.84) {
      const p = clamp((atk.phase - 0.08) / 0.76, 0, 1);
      const isHeavy = atk.type === 'heavy';
      const step = atk.comboStep || 0;
      const dir = (step === 1 && !isHeavy) ? -1 : 1;

      slashPivot.visible = true;
      slashPivot.position.set(player.pos.x, player.feetY + 1.12, player.pos.z);

      const yaw = (player.rig && player.rig.root) ? player.rig.root.rotation.y : 0;
      slashPivot.rotation.set(0, yaw, isHeavy ? -0.10 : (dir > 0 ? 0.22 : -0.24));

      // RingGeometry default faces +X/+Y; rotate around Y so arc sweeps in front (+Z)
      const sweep = (-0.85 + p * 1.70) * dir;
      slashArcMesh.rotation.z = -Math.PI * 0.5 + sweep;

      const scale = isHeavy ? 1.45 : (step === 2 ? 1.24 : 1.0);
      slashPivot.scale.setScalar(scale * (0.88 + p * 0.22));

      slashArcMat.color.setHex(isHeavy ? 0xffd98a : (step === 2 ? 0xdbfaff : 0x8cecff));
      slashArcMat.opacity = Math.sin(p * Math.PI) * (isHeavy ? 0.82 : 0.68);
    } else if (slashPivot.visible) {
      slashPivot.visible = false;
      slashArcMat.opacity = 0;
    }

    // 2. Impact Ring, Light & Sparks
    if (impactTimer > 0) {
      impactTimer = Math.max(0, impactTimer - dt);
      const tNorm = 1 - (impactTimer / impactMaxTime);
      const fade = 1 - tNorm;
      impactRing.scale.setScalar(0.6 + tNorm * 2.8);
      impactRingMat.opacity = fade * 0.85;
      impactLight.intensity = fade * 10;

      sparkMat.opacity = fade * 0.95;
      const dist = 0.22 + tNorm * 1.35;
      for (let i = 0; i < sparkMeshes.length; i++) {
        const d = SPARK_DIRS[i];
        SCRATCH_C.copy(impactOrigin).addScaledVector(d, dist);
        SCRATCH_C.y -= tNorm * tNorm * 0.45;
        sparkMeshes[i].position.copy(SCRATCH_C);
        sparkMeshes[i].scale.setScalar(Math.max(0.15, fade * 1.1));
      }
      if (impactTimer <= 0) {
        impactRing.visible = false;
        impactLight.intensity = 0;
        for (let i = 0; i < sparkMeshes.length; i++) sparkMeshes[i].visible = false;
      }
    }

    // 3. Perfect Parry Ring
    if (parryRingTimer > 0) {
      parryRingTimer = Math.max(0, parryRingTimer - dt);
      const tNorm = 1 - (parryRingTimer / 0.30);
      parryRing.position.set(player.pos.x, player.feetY + 1.05, player.pos.z);
      parryRing.scale.setScalar(0.9 + tNorm * 3.4);
      parryRingMat.opacity = (1 - tNorm) * 0.9;
      if (parryRingTimer <= 0) parryRing.visible = false;
    }
  }

  function update(dt, input, enemies, time) {
    dt = clamp(dt || 0, 0, 0.05);
    if (state.slowMo > 0) state.slowMo = Math.max(0, state.slowMo - dt);
    if (state.parryFlash > 0) state.parryFlash = Math.max(0, state.parryFlash - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.comboCount = 0; state.lastAttackType = null; }
    }
    for (let i = 0; i < state.cooldowns.length; i++) {
      state.cooldowns[i] = Math.max(0, state.cooldowns[i] - dt);
    }

    // Gadget hotkeys & combat inputs are disabled while riding the Magic Carpet.
    if (player.ridingCarpet) {
      if (state.grapple.active) {
        state.grapple.active = false;
        grappleLine.visible = false;
      }
    } else {
      if (input.pressedAction?.(ACTIONS.gadget1)) equip(0);
      if (input.pressedAction?.(ACTIONS.gadget2)) equip(1);
      if (input.pressedAction?.(ACTIONS.gadget3)) equip(2);
      if (input.pressedAction?.(ACTIONS.gadget4)) equip(3);
      const heavyPressed = input.pressedAction?.(ACTIONS.heavyAttack) || false;
      if (input.pressedAction?.(ACTIONS.useGadget) && !heavyPressed) useEquipped();

      // Combat inputs
      if (input.pressedAction?.(ACTIONS.lightAttack)) tryLightAttack(enemies);
      if (heavyPressed) tryHeavyAttack(enemies);
      if (input.pressedAction?.(ACTIONS.parry)) tryParry();
      // Dedicated Dodge key (F); ShiftLeft/ShiftRight are strictly smooth sprint.
      if (input.pressedAction?.(ACTIONS.dodge)) tryDodge(input);
    }

    // Grapple pull
    if (state.grapple.active) {
      state.grapple.timer -= dt;
      const anchor = state.grapple.anchor;
      SCRATCH_B.copy(anchor).sub(player.pos);
      const dist = SCRATCH_B.length();
      if (dist > 1.2) {
        SCRATCH_B.multiplyScalar(1 / Math.max(dist, 0.001));
        player.vel.addScaledVector(SCRATCH_B, 38 * dt);
        player.vel.y = Math.max(player.vel.y, 4.5 * dt * 60 * 0.06);
        player.onGround = false;
      }
      const arr = grappleLine.geometry.attributes.position.array;
      arr[0] = player.pos.x; arr[1] = player.feetY + 1.2; arr[2] = player.pos.z;
      arr[3] = anchor.x; arr[4] = anchor.y; arr[5] = anchor.z;
      grappleLine.geometry.attributes.position.needsUpdate = true;
      if (state.grapple.timer <= 0 || dist < 1.6) {
        state.grapple.active = false;
        grappleLine.visible = false;
      }
    }

    // Lantern follow
    if (state.lanternOn) {
      lanternLight.intensity = 26;
      SCRATCH_A.copy(player.pos);
      SCRATCH_A.y = player.feetY + 2.2;
      playerController.getPlanarForward(SCRATCH_B);
      SCRATCH_A.addScaledVector(SCRATCH_B, 0.9);
      lanternLight.position.copy(SCRATCH_A);
      lanternMesh.position.copy(SCRATCH_A);
    } else {
      lanternLight.intensity = 0;
    }

    // Compass marker
    if (state.compass.active) {
      state.compass.pingTimer -= dt;
      const tPos = state.compass.target;
      compassMarker.visible = true;
      compassMarker.position.set(
        tPos.x,
        world.terrain.heightAt(tPos.x, tPos.z) + 0.4,
        tPos.z
      );
      compassMarker.scale.setScalar(0.8 + Math.sin(time * 4) * 0.2);
      compassMarker.material.opacity = clamp(state.compass.pingTimer / 6, 0, 0.9);
      if (state.compass.pingTimer <= 0 || player.pos.distanceTo(tPos) < 4) {
        state.compass.active = false;
        compassMarker.visible = false;
      }
    }

    // Bell pulse ring
    if (state.bell.active) {
      state.bell.timer -= dt;
      state.bell.pulse += dt * 18;
      bellRing.visible = true;
      bellRing.position.set(player.pos.x, player.feetY + 0.2, player.pos.z);
      bellRing.scale.setScalar(1 + state.bell.pulse);
      bellRing.material.opacity = clamp(state.bell.timer / 1.2, 0, 0.8);
      if (state.bell.timer <= 0) {
        state.bell.active = false;
        bellRing.visible = false;
      }
    }

    updateAttackHits(enemies);
    updateCombatVfx(dt);
  }

  function getEquipped() { return GADGETS[state.equipped]; }
  function isLanternOn() { return state.lanternOn; }
  function getSlowMoFactor() { return state.slowMo > 0 ? 0.35 : 1.0; }

  function dispose() {
    scene.remove(lanternLight);
    scene.remove(lanternMesh);
    lanternMesh.geometry.dispose();
    lanternMesh.material.dispose();
    scene.remove(grappleLine);
    grappleLine.geometry.dispose();
    grappleLine.material.dispose();
    scene.remove(compassMarker);
    compassMarker.geometry.dispose();
    compassMarker.material.dispose();
    scene.remove(bellRing);
    bellRing.geometry.dispose();
    bellRing.material.dispose();
    scene.remove(slashPivot);
    slashArcGeo.dispose();
    slashArcMat.dispose();
    scene.remove(impactRing);
    impactRingGeo.dispose();
    impactRingMat.dispose();
    scene.remove(impactLight);
    for (let i = 0; i < sparkMeshes.length; i++) scene.remove(sparkMeshes[i]);
    sparkGeo.dispose();
    sparkMat.dispose();
    scene.remove(parryRing);
    parryRingGeo.dispose();
    parryRingMat.dispose();
  }

  return {
    getCombo: () => ({ count: state.comboCount, timer: state.comboTimer }),
    state,
    GADGETS,
    equip,
    useEquipped,
    tryLightAttack,
    tryHeavyAttack,
    tryParry,
    tryDodge,
    onEnemyAttack,
    update,
    getEquipped,
    isLanternOn,
    getSlowMoFactor,
    dispose
  };
}