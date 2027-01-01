// ============================================================================
// src/gameplay/player_controller.js ??? Third-Person Player Controller
// Fixed-60Hz locomotion, capsule-vs-AABB sliding with step-up and slope limits,
// buoyancy, spring-arm camera with AABB pull-in, and procedural skiff sailing.
// Zero per-frame allocations in update loops.
// Convention: camera/control yaw uses forward = (sin yaw, 0, -cos yaw);
// rig heading = atan2(dirX, dirZ) (local +Z forward).
// ============================================================================

import * as THREE from 'three';
import { CAMERA, COMBAT, PHYSICS, WORLD, ACTIONS } from '../core/config.js';
import { clamp, lerp } from '../core/math_noise.js';
import { animateRig, disposeRig, setRigFacing } from './character_rigs.js';

const SCRATCH_FWD = new THREE.Vector3();
const SCRATCH_RIGHT = new THREE.Vector3();
const SCRATCH_MOVE = new THREE.Vector3();
const SCRATCH_CAM_POS = new THREE.Vector3();
const SCRATCH_CAM_PIVOT = new THREE.Vector3();
const SCRATCH_LOOK = new THREE.Vector3();
const PUSH_RESULT = { x: 0, z: 0, hit: false };
const ANIM_STATE = {
  time: 0, pose: 'idle', moveSpeed: 0,
  grounded: true, inWater: false, attackPhase: 0, stealth: false
};
const COLLIDER_SCRATCH = [];
const SLOPE_MIN_COS = Math.cos((PHYSICS.maxSlopeDegrees * Math.PI) / 180);
const SLOPE_SCRATCH = { gx: 0, gz: 0, cos: 1 };

export function createPlayerController({ terrain, spatialHash3D, camera, scene }) {
  const player = {
    pos: new THREE.Vector3(-1180, 40, -350),
    vel: new THREE.Vector3(),
    yaw: 1.9,
    pitch: 0.16,
    onGround: true,
    inWater: false,
    feetY: 38,
    radius: PHYSICS.playerRadius,
    height: PHYSICS.playerHeight,
    // meters
    health: COMBAT.maxHealth,
    stamina: COMBAT.maxStamina,
    focus: COMBAT.maxFocus,
    maxHealth: COMBAT.maxHealth,
    maxStamina: COMBAT.maxStamina,
    maxFocus: COMBAT.maxFocus,
    staminaRegenDelay: 0,
    staminaRegenMultiplier: 1,
    parryWindowScale: 1,
    timeSinceDamage: 10,
    // state
    pose: 'idle',
    moveSpeed: 0,
    lockOn: false,
    lockTarget: null,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDir: new THREE.Vector3(0, 0, 1),
    attack: null,
    parryTimer: 0,
    parryWindow: 0,
    invulnTimer: 0,
    hitStop: 0,
    hurtTimer: 0,
    interactCooldown: 0,
    wasOnGround: true,
    lastMoveDir: new THREE.Vector3(Math.sin(1.9), 0, -Math.cos(1.9)),
    // camera
    camDistance: CAMERA.distance,
    desiredCamDist: CAMERA.distance,
    camYaw: 1.9,
    camPitch: 0.16,
    camShake: 0,
    // Miravel skiff
    sailing: false,
    skiff: null,
    // rig
    rig: null,
    avatar: null,
    animTime: 0
  };

  // Procedural sailing skiff (hidden until Nader boards at Miravel).
  const skiffGroup = new THREE.Group();
  skiffGroup.name = 'KBS_Skiff';
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.82, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb58a45, roughness: 0.38, metalness: 0.72 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb0, roughness: 0.88, metalness: 0.02,
    emissive: 0x2b3d55, emissiveIntensity: 0.15, side: THREE.DoubleSide
  });
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.72, 4.4, 10, 1, false, 0, Math.PI), hullMat);
  hull.rotation.z = Math.PI * 0.5;
  hull.rotation.y = Math.PI * 0.5;
  hull.position.y = 0.28;
  hull.castShadow = true;
  skiffGroup.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 3.7), hullMat);
  deck.position.y = 0.22;
  skiffGroup.add(deck);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), trimMat);
  mast.position.set(0, 2.0, -0.4);
  skiffGroup.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.5, 4, 4), sailMat);
  sail.position.set(0, 2.2, -0.35);
  sail.rotation.y = Math.PI * 0.5;
  skiffGroup.add(sail);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 8), trimMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.position.set(0, 0.32, -2.35);
  skiffGroup.add(bow);
  skiffGroup.visible = false;
  scene.add(skiffGroup);
  player.skiff = skiffGroup;

  function setRig(rig) {
    player.rig = rig;
    player.avatar = rig.root;
    scene.add(rig.root);
  }

  // KBS_BATCH3_SKIFF_WAKE_V1: Glowing sea-wake foam ribbons trailing behind the Miravel skiff
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xa6f2ff, transparent: true, opacity: 0.45,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const wakeL = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2), wakeMat);
  wakeL.rotation.x = -Math.PI * 0.5;
  wakeL.position.set(-0.85, 0.08, 3.6);
  wakeL.rotation.z = 0.22;
  const wakeR = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2), wakeMat);
  wakeR.rotation.x = -Math.PI * 0.5;
  wakeR.position.set(0.85, 0.08, 3.6);
  wakeR.rotation.z = -0.22;
  skiffGroup.add(wakeL, wakeR);

    function setSailing(active) {
    player.sailing = Boolean(active);
    skiffGroup.visible = player.sailing;
    if (player.sailing) { wakeMat.opacity = 0.35; }
    if (player.sailing) {
      player.vel.set(0, 0, 0);
      player.onGround = false;
      player.inWater = false;
      const h = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
      player.feetY = h + 0.32;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
    }
    return player.sailing;
  }

  function snapToTerrain(x, z) {
    const g = terrain.heightAt(x, z);
    player.pos.set(x, g + PHYSICS.eyeHeight, z);
    player.feetY = g;
    player.vel.set(0, 0, 0);
    player.onGround = true;
  }

  // Instant, safe fast-travel: pre-warms chunks, cancels sailing/combat/motion,
  // and snaps player, avatar and spring-arm camera to solid ground at (x, z, yaw).
  function teleportTo(x, z, yaw, overrideY) {
    if (terrain && typeof terrain.prewarmAt === 'function') terrain.prewarmAt(x, z);
    if (player.sailing) setSailing(false);

    // Cancel transient combat / movement state before landing.
    player.attack = null;
    player.dodgeTimer = 0;
    player.dodgeCooldown = 0;
    player.parryTimer = 0;
    player.parryWindow = 0;
    player.invulnTimer = 0;
    player.hitStop = 0;
    player.hurtTimer = 0;
    player.interactCooldown = 0;
    player.lockOn = false;
    player.lockTarget = null;
    player.camShake = 0;
    player.vel.set(0, 0, 0);
    player.moveSpeed = 0;
    player.pose = 'idle';

    const ground = Number.isFinite(overrideY) ? overrideY : terrain.heightAt(x, z);
    player.pos.x = x;
    player.pos.z = z;
    player.feetY = ground;
    player.pos.y = player.feetY + PHYSICS.eyeHeight;
    player.onGround = true;
    player.inWater = false;
    player.wasOnGround = true;

    if (Number.isFinite(yaw)) {
      player.yaw = yaw;
      player.camYaw = yaw;
      player.lastMoveDir.set(Math.sin(yaw), 0, -Math.cos(yaw));
    }
    player.pitch = 0;
    player.camPitch = 0;

    if (player.avatar) {
      player.avatar.position.set(player.pos.x, player.feetY, player.pos.z);
      if (player.rig) {
        setRigFacing(player.rig, Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)), 1, 999);
      }
    }
    if (player.skiff) {
      player.skiff.visible = false;
      player.skiff.position.set(player.pos.x, WORLD.seaLevel, player.pos.z);
    }
    resetCameraToPlayer();
  }

  // Snap the spring-arm camera directly to the player (no cross-map spring whip).
  function resetCameraToPlayer() {
    player.camYaw = player.yaw;
    player.camPitch = player.pitch;
    player.camDistance = CAMERA.distance;
    player.camShake = 0;
    const cp = Math.cos(player.pitch);
    const sp = Math.sin(player.pitch);
    SCRATCH_FWD.set(Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp).normalize();
    SCRATCH_RIGHT.set(Math.cos(player.yaw), 0, Math.sin(player.yaw));
    SCRATCH_CAM_PIVOT.set(player.pos.x, (player.feetY + CAMERA.height - (player.crouchBlend || 0) * 0.68), player.pos.z);
    SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT)
      .addScaledVector(SCRATCH_FWD, -player.camDistance)
      .addScaledVector(SCRATCH_RIGHT, CAMERA.shoulderOffset);
    SCRATCH_CAM_POS.y += 0.35;
    const minY = terrain.heightAt(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_PIVOT.z) + 1.1;
    if (SCRATCH_CAM_POS.y < minY) SCRATCH_CAM_POS.y = minY;
    camera.position.copy(SCRATCH_CAM_POS);
    SCRATCH_LOOK.copy(SCRATCH_CAM_PIVOT).addScaledVector(SCRATCH_FWD, 18);
    camera.lookAt(SCRATCH_LOOK);
  }

  function canOccupy(x, feetY, z, colliderScratch) {
    const r = player.radius;
    const h = player.height;
    const ground = terrain.heightAt(x, z);
    if (ground > feetY + PHYSICS.stepHeight + 1.45 && player.onGround) return false;
    if (!spatialHash3D) return true;
    const list = spatialHash3D.queryBox(
      x - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, z - r - 0.5,
      x + r + 0.5, feetY + h, z + r + 0.5, colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.active === false) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  }

  // Footprint-averaged gradient: smooths chunk seams, ridges and steep hillsides.
  // Returns shared scratch data (zero allocations).
  function sampleSlope(x, z) {
    const e = 1.05;
    const r = player.radius * 0.8;
    let gx = terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z);
    let gz = terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e);
    gx += terrain.heightAt(x + e + r, z + r) - terrain.heightAt(x - e + r, z + r);
    gz += terrain.heightAt(x + r, z + e + r) - terrain.heightAt(x + r, z - e + r);
    gx += terrain.heightAt(x + e - r, z - r) - terrain.heightAt(x - e - r, z - r);
    gz += terrain.heightAt(x - r, z + e - r) - terrain.heightAt(x - r, z - e - r);
    gx /= 3;
    gz /= 3;
    const run = 2 * e;
    SLOPE_SCRATCH.gx = gx / run;
    SLOPE_SCRATCH.gz = gz / run;
    SLOPE_SCRATCH.cos = run / Math.sqrt(gx * gx + gz * gz + run * run);
    return SLOPE_SCRATCH;
  }

  function isWalkableSlope(x, z) {
    return sampleSlope(x, z).cos >= SLOPE_MIN_COS;
  }

  function resolveColliders(x, feetY, z, colliderScratch) {
    const r = player.radius;
    const h = player.height;
    let px = x, pz = z;
    PUSH_RESULT.hit = false;
    if (!spatialHash3D) {
      PUSH_RESULT.x = px;
      PUSH_RESULT.z = pz;
      return PUSH_RESULT;
    }
    const list = spatialHash3D.queryBox(
      px - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, pz - r - 0.5,
      px + r + 0.5, feetY + h, pz + r + 0.5, colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.active === false) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(px, c.minX, c.maxX);
      const cz = clamp(pz, c.minZ, c.maxZ);
      const dx = px - cx;
      const dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      PUSH_RESULT.hit = true;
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
        const minPen = Math.min(left, right, front, back);
        if (minPen === left) px = c.minX - r;
        else if (minPen === right) px = c.maxX + r;
        else if (minPen === front) pz = c.minZ - r;
        else pz = c.maxZ + r;
      }
    }
    PUSH_RESULT.x = px;
    PUSH_RESULT.z = pz;
    return PUSH_RESULT;
  }

  function tryAutoStep(nx, nz, colliderScratch) {
    if (!player.onGround) return null;
    const step = PHYSICS.stepHeight;
    for (let i = 1; i <= 3; i++) {
      const y = player.feetY + step * (i / 3);
      if (canOccupy(nx, y, nz, colliderScratch)) {
        const ground = terrain.heightAt(nx, nz);
        if (y >= ground - 0.1 && y <= ground + step + 0.1) return y;
      }
    }
    return null;
  }

  function getMoveBasis(outFwd, outRight) {
    outFwd.set(Math.sin(player.camYaw), 0, -Math.cos(player.camYaw));
    outRight.set(Math.cos(player.camYaw), 0, Math.sin(player.camYaw));
  }

  function setLookDelta(dx, dy) {
    player.yaw += dx * CAMERA.mouseSensitivity;
    player.pitch = clamp(player.pitch - dy * CAMERA.mouseSensitivity, -0.82, 0.86);
  }

  function setLookFromPad(padX, padY) {
    player.yaw += padX;
    player.pitch = clamp(player.pitch - padY, -0.82, 0.86);
  }

  function getForward(out) {
    const cp = Math.cos(player.pitch);
    return out.set(Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp).normalize();
  }

  function getPlanarForward(out) {
    return out.set(Math.sin(player.yaw), 0, -Math.cos(player.yaw)).normalize();
  }

  function beginDodge(inputX, inputY) {
    if (player.dodgeTimer > 0 || player.dodgeCooldown > 0 || player.stamina < COMBAT.dodgeCost) return false;
    // KBS_BATCH1_PC_V1: Allow defensive dodge cancel during startup or recovery
    if (player.attack) {
      if (player.attack.timer >= player.attack.hitEnd || player.attack.timer < player.attack.hitStart) {
        player.attack = null;
      } else {
        return false;
      }
    }
    player.stamina = Math.max(0, player.stamina - COMBAT.dodgeCost);
    player.staminaRegenDelay = COMBAT.staminaRegenDelay;
    player.dodgeTimer = COMBAT.dodgeDuration;
    player.dodgeCooldown = 0.55;
    player.invulnTimer = Math.max(player.invulnTimer, COMBAT.perfectEvadeWindow);
    getMoveBasis(SCRATCH_FWD, SCRATCH_RIGHT);
    SCRATCH_MOVE.set(0, 0, 0)
      .addScaledVector(SCRATCH_FWD, inputY)
      .addScaledVector(SCRATCH_RIGHT, inputX);
    if (SCRATCH_MOVE.lengthSq() < 0.001) SCRATCH_MOVE.copy(SCRATCH_FWD).multiplyScalar(-1);
    SCRATCH_MOVE.normalize();
    player.dodgeDir.copy(SCRATCH_MOVE);
    player.pose = 'dodge';
    return true;
  }

  function beginAttack(type) {
    if (player.attack || player.dodgeTimer > 0 || player.sailing) return false;
    const heavy = type === 'heavy';
    const cost = heavy ? 28 : 14;
    if (player.stamina < cost) return false;
    player.stamina = Math.max(0, player.stamina - cost);
    player.staminaRegenDelay = COMBAT.staminaRegenDelay;
    player.attack = {
      type,
      timer: 0,
      duration: heavy ? 0.72 : 0.42,
      hitStart: heavy ? 0.28 : 0.12,
      hitEnd: heavy ? 0.52 : 0.28,
      didHit: false,
      phase: 0,
      damage: heavy ? COMBAT.heavyDamage : COMBAT.lightDamage,
      range: heavy ? 2.6 : 2.1,
      radius: heavy ? 1.4 : 1.1
    };
    player.pose = heavy ? 'attack_heavy' : 'attack_light';
    return true;
  }

  function beginParry() {
    if (player.parryTimer > 0 || player.dodgeTimer > 0 || player.sailing) return false;
    if (player.attack) {
      if (player.attack.timer >= player.attack.hitEnd || player.attack.timer < player.attack.hitStart) {
        player.attack = null;
      } else {
        return false;
      }
    }
    player.parryTimer = COMBAT.parryCooldown;
    player.parryWindow = COMBAT.parryWindow * (player.parryWindowScale || 1);
    player.pose = 'parry';
    return true;
  }

  function applyDamage(amount, sourcePos = null) {
    if (player.invulnTimer > 0) return { hit: false, reason: 'invuln' };
    player.health = clamp(player.health - amount, 0, player.maxHealth);
    player.timeSinceDamage = 0;
    player.hurtTimer = 0.25;
    player.pose = 'hit';
    if (sourcePos) {
      SCRATCH_MOVE.copy(player.pos).sub(sourcePos).setY(0);
      if (SCRATCH_MOVE.lengthSq() > 0.0001) {
        SCRATCH_MOVE.normalize().multiplyScalar(4.5);
        player.vel.x += SCRATCH_MOVE.x;
        player.vel.z += SCRATCH_MOVE.z;
      }
    }
    return { hit: true, health: player.health };
  }

  function canInteract() { return player.interactCooldown <= 0 && !player.attack; }

  function consumeInteract() { player.interactCooldown = 0.25; player.pose = 'interact'; }

  function update(dt, input, colliderScratch) {
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    const scratchColliders = colliderScratch || COLLIDER_SCRATCH;
    player.animTime += dt;
    player.camYaw = player.yaw;
    player.camPitch = player.pitch;
    if (player.hitStop > 0) {
      player.hitStop = Math.max(0, player.hitStop - dt);
      updateAvatar(dt * 0.15);
      return;
    }

    // Timers & resource regeneration
    if (player.staminaRegenDelay > 0) player.staminaRegenDelay = Math.max(0, player.staminaRegenDelay - dt);
    else player.stamina = clamp(player.stamina + COMBAT.staminaRegen * (player.staminaRegenMultiplier || 1) * dt, 0, player.maxStamina);
    player.focus = clamp(player.focus + COMBAT.focusRegen * dt * 0.25, 0, player.maxFocus);
    player.timeSinceDamage += dt;
    if (player.timeSinceDamage > 6 && player.health < player.maxHealth) {
      player.health = Math.min(player.maxHealth, player.health + COMBAT.healthRegenOutOfCombat * dt);
    }
    if (player.dodgeTimer > 0) player.dodgeTimer = Math.max(0, player.dodgeTimer - dt);
    if (player.dodgeCooldown > 0) player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);
    if (player.parryWindow > 0) player.parryWindow = Math.max(0, player.parryWindow - dt);
    if (player.parryTimer > 0) player.parryTimer = Math.max(0, player.parryTimer - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.hurtTimer > 0) player.hurtTimer = Math.max(0, player.hurtTimer - dt);
    if (player.interactCooldown > 0) player.interactCooldown = Math.max(0, player.interactCooldown - dt);

    const moveX = input.moveX !== undefined ? input.moveX
      : ((input.heldAction?.(ACTIONS.moveRight) ? 1 : 0) - (input.heldAction?.(ACTIONS.moveLeft) ? 1 : 0));
    const moveY = input.moveY !== undefined ? input.moveY
      : ((input.heldAction?.(ACTIONS.moveForward) ? 1 : 0) - (input.heldAction?.(ACTIONS.moveBackward) ? 1 : 0));
    const sprintHeld = input.heldAction ? input.heldAction(ACTIONS.sprint) : !!input.sprint;
    const crouchInput = input.heldAction ? input.heldAction(ACTIONS.crouch) : !!input.crouch;
    const jumpPressed = input.pressedAction ? input.pressedAction(ACTIONS.jump) : !!input.jumpPressed;
    // KBS_CROUCH_V1: quick tap toggles crouch (C), hold keeps crouch (Ctrl/C), with ceiling check
    if (player._kbsCrouchInit === undefined) {
      player._kbsCrouchInit = true;
      player.crouchToggled = false;
      player._crouchPrev = false;
      player._crouchHoldTime = 0;
      player.crouching = false;
      player.crouchBlend = 0;
    }
    if (crouchInput) {
      if (!player._crouchPrev) player._crouchHoldTime = 0;
      player._crouchHoldTime += dt;
    } else if (player._crouchPrev) {
      if (player._crouchHoldTime < 0.30) player.crouchToggled = !player.crouchToggled;
      else player.crouchToggled = false;
      player._crouchHoldTime = 0;
    }
    player._crouchPrev = crouchInput;
    if (player.crouchToggled && !player.inWater && (jumpPressed || (sprintHeld && (moveX !== 0 || moveY !== 0)))) {
      player.crouchToggled = false;
    }
    let crouchHeld = (crouchInput || player.crouchToggled) && !player.sailing && !player.inWater;
    let _kbsCeilingBlocked = false;
    if (!crouchHeld && player.crouching && spatialHash3D && !player.inWater) {
      const standH = PHYSICS.playerHeight;
      const cr = player.radius * 0.85;
      const ceilList = spatialHash3D.queryBox(
        player.pos.x - cr, player.feetY + standH * 0.52, player.pos.z - cr,
        player.pos.x + cr, player.feetY + standH - 0.05, player.pos.z + cr,
        scratchColliders
      );
      for (let i = 0; i < ceilList.length; i++) {
        const c = ceilList[i];
        if (!c || c.active === false) continue;
        if (player.feetY + standH * 0.52 < c.maxY && player.feetY + standH > c.minY &&
            c.minY > player.feetY + PHYSICS.stepHeight) {
          crouchHeld = true;
          _kbsCeilingBlocked = true;
          break;
        }
      }
    }
    player.crouching = crouchHeld;
    player.crouchBlend = lerp(player.crouchBlend, crouchHeld ? 1 : 0, clamp(dt * 12, 0, 1));
    player.height = lerp(PHYSICS.playerHeight, PHYSICS.playerHeight * 0.56, player.crouchBlend);

    // Lock-on camera orbit
    if (player.lockOn && player.lockTarget && player.lockTarget.alive !== false) {
      SCRATCH_LOOK.copy(player.lockTarget.position || player.lockTarget.pos).sub(player.pos);
      SCRATCH_LOOK.y = 0;
      if (SCRATCH_LOOK.lengthSq() > 0.001) {
        const desiredYaw = Math.atan2(SCRATCH_LOOK.x, -SCRATCH_LOOK.z);
        let dy = desiredYaw - player.yaw;
        dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        player.yaw += clamp(dy, -dt * 2.8, dt * 2.8);
        player.pitch = lerp(player.pitch, 0.08, clamp(dt * 3, 0, 1));
      }
    }

    if (player.attack) {
      const a = player.attack;
      a.timer += dt;
      a.phase = clamp(a.timer / a.duration, 0, 1);
      if (a.timer >= a.duration) player.attack = null;
    }

    getMoveBasis(SCRATCH_FWD, SCRATCH_RIGHT);
    if (player.sailing) {
      const spdN = clamp(Math.hypot(player.vel.x, player.vel.z) / Math.max(1, PHYSICS.skiffMaxSpeed), 0, 1);
      wakeMat.opacity = 0.14 + spdN * 0.55;
      const wScale = 0.55 + spdN * 1.15;
      wakeL.scale.set(1, wScale, 1); wakeR.scale.set(1, wScale, 1);
      SCRATCH_MOVE.set(0, 0, 0)
        .addScaledVector(SCRATCH_FWD, moveY)
        .addScaledVector(SCRATCH_RIGHT, moveX);
      if (SCRATCH_MOVE.lengthSq() > 1) SCRATCH_MOVE.normalize();
      player.vel.x = lerp(player.vel.x, SCRATCH_MOVE.x * PHYSICS.skiffMaxSpeed, clamp(dt * 3, 0, 1));
      player.vel.z = lerp(player.vel.z, SCRATCH_MOVE.z * PHYSICS.skiffMaxSpeed, clamp(dt * 3, 0, 1));
      player.pos.x = clamp(player.pos.x + player.vel.x * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);
      player.pos.z = clamp(player.pos.z + player.vel.z * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);
      const wave = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
      player.feetY = wave + 0.32;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
      player.moveSpeed = Math.hypot(player.vel.x, player.vel.z);
      if (player.moveSpeed > 0.4) {
        player.lastMoveDir.set(player.vel.x / player.moveSpeed, 0, player.vel.z / player.moveSpeed);
      }
      skiffGroup.position.set(player.pos.x, wave, player.pos.z);
      skiffGroup.rotation.set(0, Math.atan2(player.lastMoveDir.x, -player.lastMoveDir.z), 0);
      const slopeX = terrain.gerstnerHeight(player.pos.x + 2, player.pos.z, player.animTime) -
        terrain.gerstnerHeight(player.pos.x - 2, player.pos.z, player.animTime);
      const slopeZ = terrain.gerstnerHeight(player.pos.x, player.pos.z + 2, player.animTime) -
        terrain.gerstnerHeight(player.pos.x, player.pos.z - 2, player.animTime);
      skiffGroup.rotation.z = clamp(-slopeX * 0.09, -0.18, 0.18);
      skiffGroup.rotation.x = clamp(slopeZ * 0.09, -0.18, 0.18);
      resolvePose();
      updateAvatar(dt);
      return;
    }

    const groundHere = terrain.heightAt(player.pos.x, player.pos.z);
    const waterHere = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
    player.inWater = waterHere > groundHere + 0.9 && player.feetY < waterHere - 0.1;

    if (player.dodgeTimer > 0) {
      const dodgeSpeed = 10.5;
      player.vel.x = player.dodgeDir.x * dodgeSpeed;
      player.vel.z = player.dodgeDir.z * dodgeSpeed;
    } else {
      SCRATCH_MOVE.set(0, 0, 0)
        .addScaledVector(SCRATCH_FWD, moveY)
        .addScaledVector(SCRATCH_RIGHT, moveX);
      const hasMove = SCRATCH_MOVE.lengthSq() > 0.0001;
      if (hasMove) {
        SCRATCH_MOVE.normalize();
        player.lastMoveDir.copy(SCRATCH_MOVE);
      }
      const sprinting = sprintHeld && !crouchHeld && !player.inWater && player.stamina > 2 && hasMove && !player.attack;
      if (sprinting) {
        player.stamina = Math.max(0, player.stamina - 10 * dt);
        player.staminaRegenDelay = 0.35;
      }
      const maxSpeed = player.inWater ? PHYSICS.swimSpeed
        : (crouchHeld ? PHYSICS.crouchSpeed : (sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed));
      const accel = (player.onGround || player.inWater) ? PHYSICS.acceleration
        : PHYSICS.acceleration * PHYSICS.airControl;
      const desiredX = hasMove ? SCRATCH_MOVE.x * maxSpeed : 0;
      const desiredZ = hasMove ? SCRATCH_MOVE.z * maxSpeed : 0;
      player.vel.x += clamp(desiredX - player.vel.x, -accel * dt, accel * dt);
      player.vel.z += clamp(desiredZ - player.vel.z, -accel * dt, accel * dt);
      if (!hasMove && (player.onGround || player.inWater)) {
        const friction = Math.max(0, 1 - PHYSICS.groundFriction * dt);
        player.vel.x *= friction;
        player.vel.z *= friction;
      }
      if (jumpPressed && player.onGround && !player.inWater && !player.attack && !_kbsCeilingBlocked) {
        player.vel.y = PHYSICS.jumpVelocity;
        player.onGround = false;
      }
    }

    // Horizontal integration with generous slope limit, contour sliding & step-up.
    // Sub-step long moves (sprint/dodge) to avoid tunneling through steep walls.
    const totalDx = player.vel.x * dt;
    const totalDz = player.vel.z * dt;
    const moveDist = Math.hypot(totalDx, totalDz);
    const maxStep = 0.55;
    const steps = Math.max(1, Math.ceil(moveDist / maxStep));
    const stepDt = dt / steps;
    for (let si = 0; si < steps; si++) {
      const nx = player.pos.x + totalDx / steps;
      const nz = player.pos.z + totalDz / steps;
      const slope = sampleSlope(nx, nz);
      const stepDx = nx - player.pos.x;
      const stepDz = nz - player.pos.z;
      const uphillDot = stepDx * slope.gx + stepDz * slope.gz;
      const slopeOk = !player.onGround || player.inWater || uphillDot <= 0.0001 || slope.cos >= SLOPE_MIN_COS;
      if (slopeOk && canOccupy(nx, player.feetY, nz, scratchColliders)) {
        player.pos.x = nx; player.pos.z = nz;
      } else {
        const stepped = slopeOk ? tryAutoStep(nx, nz, scratchColliders) : null;
        if (stepped !== null && canOccupy(nx, stepped, nz, scratchColliders)) {
          player.pos.x = nx; player.pos.z = nz; player.feetY = stepped; player.pos.y = player.feetY + PHYSICS.eyeHeight;
        } else if (slopeOk && canOccupy(nx, player.feetY, player.pos.z, scratchColliders)) {
          player.pos.x = nx; player.vel.z = 0;
        } else if (slopeOk && canOccupy(player.pos.x, player.feetY, nz, scratchColliders)) {
          player.pos.z = nz; player.vel.x = 0;
        } else if (!slopeOk && (player.onGround || player.inWater)) {
          const len = Math.hypot(slope.gx, slope.gz);
          if (len > 1e-4) {
            const ux = slope.gx / len, uz = slope.gz / len;
            const into = player.vel.x * ux + player.vel.z * uz;
            if (into > 0) { player.vel.x -= ux * into; player.vel.z -= uz * into; player.vel.x *= 0.45; player.vel.z *= 0.45; }
            player.vel.x -= ux * 2.4 * stepDt; player.vel.z -= uz * 2.4 * stepDt;
          } else { player.vel.x = 0; player.vel.z = 0; }
        } else { player.vel.x = 0; player.vel.z = 0; break; }
      }
    }
    const pushed = resolveColliders(player.pos.x, player.feetY, player.pos.z, scratchColliders);
    player.pos.x = pushed.x;
    player.pos.z = pushed.z;
    if (pushed.hit) {
      player.vel.x *= 0.85;
      player.vel.z *= 0.85;
    }

    // Vertical / buoyancy ??? include walkable bridge/ramp collider tops as floor.
    let ground = terrain.heightAt(player.pos.x, player.pos.z);
    if (spatialHash3D) {
      const rFloor = player.radius * 0.7;
      const floorList = spatialHash3D.queryBox(
        player.pos.x - rFloor, player.feetY - 1.8, player.pos.z - rFloor,
        player.pos.x + rFloor, player.feetY + PHYSICS.stepHeight + 0.4, player.pos.z + rFloor,
        scratchColliders
      );
      for (let i = 0; i < floorList.length; i++) {
        const c = floorList[i];
        if (!c || c.active === false || !c.walkable) continue;
        if (c.maxY <= ground || c.maxY > player.feetY + PHYSICS.stepHeight + 0.35) continue;
        const cx = clamp(player.pos.x, c.minX, c.maxX);
        const cz = clamp(player.pos.z, c.minZ, c.maxZ);
        const dx = player.pos.x - cx;
        const dz = player.pos.z - cz;
        if (dx * dx + dz * dz <= rFloor * rFloor) ground = c.maxY;
      }
    }
    const waterH = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
    const inWaterNow = waterH > ground + 0.9 && player.feetY < waterH - 0.1;
    player.inWater = inWaterNow;
    if (inWaterNow) {
      player.vel.y += PHYSICS.buoyancy * dt * 1.6;
      if (input.heldAction?.(ACTIONS.jump)) player.vel.y += PHYSICS.buoyancy * dt * 2.4;
      if (input.heldAction?.(ACTIONS.crouch)) player.vel.y -= PHYSICS.buoyancy * dt * 1.2;
      player.vel.y *= Math.max(0, 1 - PHYSICS.waterDrag * dt);
      player.vel.y = clamp(player.vel.y, -8, 6);
      player.feetY += player.vel.y * dt;
      const buoyantFloor = Math.max(ground, waterH - 1.35);
      if (player.feetY < buoyantFloor) {
        player.feetY = buoyantFloor;
        player.vel.y = Math.max(0, player.vel.y);
      }
      if (player.feetY > waterH - 0.95) {
        player.feetY = waterH - 0.95;
        player.vel.y = Math.min(0, player.vel.y);
      }
      player.onGround = false;
    } else {
      player.vel.y = Math.max(PHYSICS.terminalVelocity, player.vel.y + PHYSICS.gravity * dt);
      player.feetY += player.vel.y * dt;
      if (player.feetY <= ground) {
        if (!player.onGround && player.vel.y < -10) {
          player.camShake = Math.min(0.6, (-player.vel.y - 10) * 0.03);
        }
        player.feetY = ground;
        player.vel.y = 0;
        player.onGround = true;
        // Never stick on a steep landing: slide smoothly downhill off the face.
        const landSlope = sampleSlope(player.pos.x, player.pos.z);
        if (landSlope.cos < SLOPE_MIN_COS) {
          const len = Math.hypot(landSlope.gx, landSlope.gz);
          if (len > 1e-4) {
            player.vel.x -= (landSlope.gx / len) * 3.2 * dt;
            player.vel.z -= (landSlope.gz / len) * 3.2 * dt;
          }
        }
      } else {
        player.onGround = false;
      }
    }
    // Hard clamp to exact rendered surface (never sink into slopes/roads).
    const exactGround = (typeof terrain.heightAtExact === 'function')
      ? terrain.heightAtExact(player.pos.x, player.pos.z)
      : ground;
    const finalGround = exactGround > ground ? exactGround : ground;
    if (player.feetY < finalGround) {
      player.feetY = finalGround;
      if (player.vel.y < 0) player.vel.y = 0;
      player.onGround = true;
    }
    player.pos.y = player.feetY + lerp(PHYSICS.eyeHeight, PHYSICS.playerHeight * 0.56, player.crouchBlend);
    player.moveSpeed = Math.hypot(player.vel.x, player.vel.z);
    resolvePose();
    updateAvatar(dt);
  }

  function resolvePose() {
    if (player.hurtTimer > 0) { player.pose = 'hit'; return; }
    if (player.attack) { player.pose = player.attack.type === 'heavy' ? 'attack_heavy' : 'attack_light'; return; }
    if (player.dodgeTimer > 0) { player.pose = 'dodge'; return; }
    if (player.parryWindow > 0) { player.pose = 'parry'; return; }
    if (player.inWater) { player.pose = 'swim'; return; }
    if (player.sailing) { player.pose = 'idle'; return; }
    if (!player.onGround) { player.pose = player.vel.y > 0.5 ? 'jump' : 'fall'; return; }
    if (player.moveSpeed > 5.2) { player.pose = 'sprint'; return; }
    if (player.moveSpeed > 0.25) { player.pose = 'walk'; return; }
    if (player.interactCooldown > 0.05) { player.pose = 'interact'; return; }
    player.pose = 'idle';
  }

  function updateAvatar(dt) {
    if (!player.avatar || !player.rig) return;
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    player.avatar.position.set(player.pos.x, player.feetY, player.pos.z);
    let faceYaw;
    if (player.lockOn && player.lockTarget) {
      const tp = player.lockTarget.position || player.lockTarget.pos;
      faceYaw = Math.atan2(tp.x - player.pos.x, tp.z - player.pos.z);
    } else if (player.moveSpeed > 0.4) {
      faceYaw = Math.atan2(player.lastMoveDir.x, player.lastMoveDir.z);
    } else {
      faceYaw = Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw));
    }
    setRigFacing(player.rig, faceYaw, dt, 10);
    ANIM_STATE.time = player.animTime;
    ANIM_STATE.pose = player.pose;
    ANIM_STATE.moveSpeed = player.moveSpeed;
    ANIM_STATE.grounded = player.onGround || player.sailing;
    ANIM_STATE.inWater = player.inWater;
    ANIM_STATE.attackPhase = player.attack ? player.attack.phase : 0;
    animateRig(player.rig, dt, ANIM_STATE);
    if (player.avatar._kbsBaseScaleX === undefined) {
      player.avatar._kbsBaseScaleX = player.avatar.scale.x;
      player.avatar._kbsBaseScaleY = player.avatar.scale.y;
      player.avatar._kbsBaseScaleZ = player.avatar.scale.z;
    }
    const _cb = player.crouchBlend || 0;
    player.avatar.scale.set(
      player.avatar._kbsBaseScaleX * (1 + _cb * 0.08),
      player.avatar._kbsBaseScaleY * (1 - _cb * 0.34),
      player.avatar._kbsBaseScaleZ * (1 + _cb * 0.08)
    );
  }

  // Segment-vs-AABB slab test: returns entry t in [0,1] or -1.
  function segmentBoxT(ox, oy, oz, dx, dy, dz, c) {
    let tMin = 0;
    let tMax = 1;
    const invX = dx !== 0 ? 1 / dx : 0;
    let t1 = (c.minX - ox) * invX;
    let t2 = (c.maxX - ox) * invX;
    if (invX === 0) {
      if (ox < c.minX || ox > c.maxX) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    const invY = dy !== 0 ? 1 / dy : 0;
    t1 = (c.minY - oy) * invY;
    t2 = (c.maxY - oy) * invY;
    if (invY === 0) {
      if (oy < c.minY || oy > c.maxY) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    const invZ = dz !== 0 ? 1 / dz : 0;
    t1 = (c.minZ - oz) * invZ;
    t2 = (c.maxZ - oz) * invZ;
    if (invZ === 0) {
      if (oz < c.minZ || oz > c.maxZ) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    return tMin;
  }

  function adjustZoom(deltaY) {
    if (!Number.isFinite(deltaY)) return;
    player.desiredCamDist = clamp(
      (player.desiredCamDist || CAMERA.distance) + deltaY * CAMERA.zoomSpeed,
      CAMERA.minDistance,
      CAMERA.maxDistance
    );
  }

  function updateCamera(dt, cameraRef, terrainRef) {
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    const terrainNow = terrainRef || terrain;

    // Auto-clear invalid/out-of-range lock target & smoothly steer camera toward locked enemy
    if (player.lockOn) {
      const lt = player.lockTarget;
      const tp = lt && (lt.position || lt.pos);
      if (!lt || lt.alive === false || lt.dead || !tp || tp.distanceTo(player.pos) > COMBAT.lockOnRange * 1.35) {
        player.lockOn = false;
        player.lockTarget = null;
      } else {
        const ldx = tp.x - player.pos.x;
        const ldz = tp.z - player.pos.z;
        if (ldx * ldx + ldz * ldz > 0.25) {
          const desiredYaw = Math.atan2(ldx, -ldz);
          let diff = desiredYaw - player.yaw;
          diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          player.yaw += diff * clamp(dt * 7.5, 0, 1);
        }
        const horiz = Math.max(2.2, Math.hypot(ldx, ldz));
        const desiredPitch = clamp(Math.atan2((tp.y + 1.25) - (player.feetY + CAMERA.height), horiz) - 0.14, -0.55, 0.35);
        player.pitch = lerp(player.pitch, desiredPitch, clamp(dt * 5.0, 0, 1));
      }
    }

    const baseDist = player.desiredCamDist || CAMERA.distance;
    const targetDist = player.lockOn ? Math.max(CAMERA.minDistance, baseDist * 0.90) : baseDist;
    player.camDistance = lerp(player.camDistance, targetDist, clamp(dt * 6, 0, 1));

    const cp = Math.cos(player.pitch);
    const sp = Math.sin(player.pitch);
    SCRATCH_FWD.set(Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp).normalize();
    SCRATCH_RIGHT.set(Math.cos(player.yaw), 0, Math.sin(player.yaw));
    SCRATCH_CAM_PIVOT.set(player.pos.x, (player.feetY + CAMERA.height - (player.crouchBlend || 0) * 0.68), player.pos.z);
    if (player.lockOn && player.lockTarget) {
      const tp = player.lockTarget.position || player.lockTarget.pos;
      SCRATCH_CAM_PIVOT.y = lerp(
        SCRATCH_CAM_PIVOT.y,
        (player.feetY + (tp.y || player.feetY + 1.2)) * 0.5 + 0.85,
        0.25
      );
    }

    SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT)
      .addScaledVector(SCRATCH_FWD, -player.camDistance)
      .addScaledVector(SCRATCH_RIGHT, CAMERA.shoulderOffset);
    SCRATCH_CAM_POS.y += 0.35;

    const minY = terrainNow.heightAt(SCRATCH_CAM_POS.x, SCRATCH_CAM_POS.z) + 1.1;
    if (SCRATCH_CAM_POS.y < minY) SCRATCH_CAM_POS.y = minY;

    // Pull the spring arm in immediately when a static collider blocks the pivot->camera line.
    let wallBlocked = false;
    if (spatialHash3D) {
      const dx = SCRATCH_CAM_POS.x - SCRATCH_CAM_PIVOT.x;
      const dy = SCRATCH_CAM_POS.y - SCRATCH_CAM_PIVOT.y;
      const dz = SCRATCH_CAM_POS.z - SCRATCH_CAM_PIVOT.z;
      const minX = Math.min(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_POS.x) - 0.5;
      const maxX = Math.max(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_POS.x) + 0.5;
      const minYBox = Math.min(SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_POS.y) - 0.5;
      const maxYBox = Math.max(SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_POS.y) + 0.5;
      const minZ = Math.min(SCRATCH_CAM_PIVOT.z, SCRATCH_CAM_POS.z) - 0.5;
      const maxZ = Math.max(SCRATCH_CAM_PIVOT.z, SCRATCH_CAM_POS.z) + 0.5;
      const list = spatialHash3D.queryBox(minX, minYBox, minZ, maxX, maxYBox, maxZ, COLLIDER_SCRATCH);
      let bestT = 1;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c.active === false) continue;
        const t = segmentBoxT(
          SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_PIVOT.z,
          dx, dy, dz, c
        );
        if (t > 0.04 && t < bestT) bestT = t;
      }
      if (bestT < 1) {
        wallBlocked = true;
        SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT).addScaledVector(
          SCRATCH_MOVE.set(dx, dy, dz), Math.max(0.14, bestT - 0.12)
        );
        const camMinY = terrainNow.heightAt(SCRATCH_CAM_POS.x, SCRATCH_CAM_POS.z) + 1.0;
        if (SCRATCH_CAM_POS.y < camMinY) SCRATCH_CAM_POS.y = camMinY;
      }
    }

    if (player.camShake > 0) {
      player.camShake = Math.max(0, player.camShake - dt * 1.8);
      const s = player.camShake * 0.12;
      SCRATCH_CAM_POS.x += Math.sin(player.animTime * 40) * s;
      SCRATCH_CAM_POS.y += Math.cos(player.animTime * 35) * s;
    }

    // Fast snap inward on wall hit (prevents clipping), smooth ease back outward
    cameraRef.position.lerp(SCRATCH_CAM_POS, wallBlocked ? clamp(dt * 30, 0, 1) : clamp(dt * 10, 0, 1));
    SCRATCH_LOOK.copy(SCRATCH_CAM_PIVOT).addScaledVector(SCRATCH_FWD, 18);
    cameraRef.lookAt(SCRATCH_LOOK);
  }

  function getAttackHitbox(outPos, outRadius) {
    if (!player.attack) return null;
    const a = player.attack;
    if (a.timer < a.hitStart || a.timer > a.hitEnd || a.didHit) return null;
    getPlanarForward(SCRATCH_FWD);
    outPos.copy(player.pos).addScaledVector(SCRATCH_FWD, a.range * 0.55);
    outPos.y = player.feetY + 1.1;
    outRadius.value = a.radius;
    return a;
  }

  function markAttackHit() { if (player.attack) player.attack.didHit = true; }

  function dispose() {
    if (player.rig) disposeRig(player.rig);
    scene.remove(skiffGroup);
    hull.geometry.dispose();
    deck.geometry.dispose();
    mast.geometry.dispose();
    sail.geometry.dispose();
    bow.geometry.dispose();
    hullMat.dispose();
    trimMat.dispose();
    sailMat.dispose();
  }

  return {
    player,
    setRig,
    setSailing,
    snapToTerrain,
    teleportTo,
    update,
    updateCamera,
    adjustZoom,
    setLookDelta,
    setLookFromPad,
    beginDodge,
    beginAttack,
    beginParry,
    applyDamage,
    canInteract,
    consumeInteract,
    getForward,
    getPlanarForward,
    getAttackHitbox,
    markAttackHit,
    dispose
  };
}
