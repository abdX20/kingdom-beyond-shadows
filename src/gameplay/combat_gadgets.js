// ============================================================================
// src/gameplay/combat_gadgets.js — Action-Adventure Combat & Rayan's Gadgets
// Light/heavy combo, resonance parry, perfect evade, aim-assisted melee hits,
// and 4 procedural relic gadgets (Lantern, Grapple-Reel, Compass, Phase Bell).
// All player-facing text via t(); zero per-frame allocations.
// ============================================================================

import * as THREE from 'three';
import { ACTIONS, COMBAT } from '../core/config.js';
import { clamp } from '../core/math_noise.js';
import { t } from '../data/locale_ar.js';

const SCRATCH_A = new THREE.Vector3();
const SCRATCH_B = new THREE.Vector3();
const HIT_RADIUS = { value: 1 };
const BELL_ECHO_OPTS = Object.freeze({ kind: 'bell' });

export const GADGETS = Object.freeze([
  { id: 'lantern', slot: 0, nameKey: 'gadget_1_name', descKey: 'gadget_1_desc' },
  { id: 'grapple', slot: 1, nameKey: 'gadget_2_name', descKey: 'gadget_2_desc' },
  { id: 'compass', slot: 2, nameKey: 'gadget_3_name', descKey: 'gadget_3_desc' },
  { id: 'bell', slot: 3, nameKey: 'gadget_4_name', descKey: 'gadget_4_desc' }
]);

export function createCombatAndGadgets({ scene, shared, playerController, world, architecture, onToast, onEcho, onCompassPing }) {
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

  function toastKey(key, vars) {
    if (onToast) onToast(t(key, vars));
  }

  function equip(slot) {
    state.equipped = clamp(slot, 0, 3);
    toastKey(GADGETS[state.equipped].nameKey);
    return state.equipped;
  }

  // Writes the best anchor position into out; returns true when found.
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
    // Prefer the active quest waypoint; fall back to nearest puzzle or clue shard.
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
    // Lure/interact with bell-reactive systems (tide locks / enemies listen in AI).
    if (onEcho) onEcho(SCRATCH_A.copy(player.pos), 8, BELL_ECHO_OPTS);
    toastKey('gadget_4_name');
    return true;
  }

  function useEquipped() {
    switch (state.equipped) {
      case 0: return useLantern();
      case 1: return useGrapple();
      case 2: return useCompass();
      case 3: return useBell();
      default: return false;
    }
  }

  function tryLightAttack() {
    if (!playerController.beginAttack('light')) return false;
    state.comboCount = (state.comboTimer > 0 && state.lastAttackType === 'light')
      ? (state.comboCount + 1) % 3 : 0;
    state.comboTimer = COMBAT.comboWindow;
    state.lastAttackType = 'light';
    return true;
  }

  function tryHeavyAttack() {
    if (!playerController.beginAttack('heavy')) return false;
    state.comboCount = 0;
    state.comboTimer = COMBAT.comboWindow;
    state.lastAttackType = 'heavy';
    return true;
  }

  function tryParry() { return playerController.beginParry(); }

  function tryDodge(input) {
    return playerController.beginDodge(input.moveX || 0, input.moveY || 0);
  }

  function onEnemyAttack(enemy, damage) {
    if (player.invulnTimer > 0 && player.dodgeTimer > 0) {
      state.slowMo = 0.35;
      player.focus = clamp(player.focus + 12, 0, player.maxFocus);
      toastKey('hud_evade_perfect');
      return { parried: false, evaded: true, damage: 0 };
    }
    if (player.parryWindow > 0) {
      state.parryFlash = 0.25;
      player.hitStop = COMBAT.hitStopDuration;
      player.focus = clamp(player.focus + 10, 0, player.maxFocus);
      if (enemy && typeof enemy.onParried === 'function') enemy.onParried();
      toastKey('hud_parry_perfect');
      return { parried: true, evaded: false, damage: 0 };
    }
    const res = playerController.applyDamage(damage, enemy ? (enemy.position || enemy.pos || null) : null);
    return { parried: false, evaded: false, damage: res.hit ? damage : 0 };
  }

  function updateAttackHits(enemies) {
    if (!player.attack) return;
    const hitPos = SCRATCH_A;
    const attack = playerController.getAttackHitbox(hitPos, HIT_RADIUS);
    if (!attack) return;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.alive === false || e.dead) continue;
      const ep = e.position || e.pos;
      if (!ep) continue;
      const dx = ep.x - hitPos.x;
      const dz = ep.z - hitPos.z;
      const dy = Math.abs((ep.y || 0) - hitPos.y);
      const reach = HIT_RADIUS.value + (e.radius || 0.6);
      if (dx * dx + dz * dz <= reach * reach && dy < 2.2) {
        if (typeof e.takeDamage === 'function') {
          e.takeDamage(attack.damage, player.pos, { stagger: attack.type === 'heavy' ? 0.5 : 0.25 });
        } else {
          e.health = Math.max(0, (e.health || 30) - attack.damage);
          if (e.health <= 0) e.alive = false;
        }
        player.focus = clamp(player.focus + 6, 0, player.maxFocus);
        playerController.markAttackHit();
        player.hitStop = attack.type === 'heavy' ? 0.06 : COMBAT.hitStopDuration;
        state.parryFlash = 0.08;
        break;
      }
    }
  }

  function update(dt, input, enemies, time) {
    if (state.slowMo > 0) state.slowMo = Math.max(0, state.slowMo - dt);
    if (state.parryFlash > 0) state.parryFlash = Math.max(0, state.parryFlash - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) { state.comboCount = 0; state.lastAttackType = null; }
    }
    for (let i = 0; i < state.cooldowns.length; i++) {
      state.cooldowns[i] = Math.max(0, state.cooldowns[i] - dt);
    }

    // Gadget hotkeys
    if (input.pressedAction?.(ACTIONS.gadget1)) equip(0);
    if (input.pressedAction?.(ACTIONS.gadget2)) equip(1);
    if (input.pressedAction?.(ACTIONS.gadget3)) equip(2);
    if (input.pressedAction?.(ACTIONS.gadget4)) equip(3);
    // Right-click is also mapped to Heavy Cleave in config; only KeyG / Middle-Click uses the gadget.
    const heavyPressed = input.pressedAction?.(ACTIONS.heavyAttack) || false;
    if (input.pressedAction?.(ACTIONS.useGadget) && !heavyPressed) useEquipped();

    // Combat inputs
    if (input.pressedAction?.(ACTIONS.lightAttack)) tryLightAttack();
    if (heavyPressed) tryHeavyAttack();
    if (input.pressedAction?.(ACTIONS.parry)) tryParry();
    if (input.pressedAction?.(ACTIONS.sprint) &&
        (Math.abs(input.moveX || 0) + Math.abs(input.moveY || 0) > 0.15)) {
      tryDodge(input);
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
  }

  return {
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
