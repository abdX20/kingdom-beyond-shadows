// ============================================================================
// src/ui/combat_feedback.js — Camera-Facing Enemy Health Bars & Floating Damage
// Pooled, pre-allocated geometry/materials/canvases. Zero per-frame allocations.
// ============================================================================

import * as THREE from 'three';
import { clamp } from '../core/math_noise.js';

const MAX_BARS = 16;
const MAX_NUMBERS = 24;
const BAR_WIDTH = 1.5;

export function createCombatFeedback({ scene, camera }) {
  const root = new THREE.Group();
  root.name = 'KBS_CombatFeedback';
  scene.add(root);

  // --- Camera-facing enemy health bars ---
  const bgGeo = new THREE.PlaneGeometry(BAR_WIDTH, 0.16);
  const fillGeo = new THREE.PlaneGeometry(BAR_WIDTH - 0.08, 0.10);
  // Pivot at left edge so scale.x shrinks the bar from the right.
  fillGeo.translate((BAR_WIDTH - 0.08) * 0.5, 0, 0);

  const bgMat = new THREE.MeshBasicMaterial({
    color: 0x0b101a, transparent: true, opacity: 0.78,
    depthTest: false, depthWrite: false, toneMapped: false
  });
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xe05555, transparent: true, opacity: 0.96,
    depthTest: false, depthWrite: false, toneMapped: false
  });
  const bossFillMat = new THREE.MeshBasicMaterial({
    color: 0xf2d79f, transparent: true, opacity: 0.96,
    depthTest: false, depthWrite: false, toneMapped: false
  });

  const bars = [];
  for (let i = 0; i < MAX_BARS; i++) {
    const group = new THREE.Group();
    const bg = new THREE.Mesh(bgGeo, bgMat);
    bg.renderOrder = 20;
    group.add(bg);
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.position.x = -(BAR_WIDTH - 0.08) * 0.5;
    fill.renderOrder = 21;
    group.add(fill);
    group.visible = false;
    root.add(group);
    bars.push({ group, fill, enemy: null });
  }

  // --- Pooled floating damage numbers ---
  const numbers = [];
  for (let i = 0; i < MAX_NUMBERS; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({
      map: texture, transparent: true, opacity: 0,
      depthTest: false, depthWrite: false, toneMapped: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.renderOrder = 25;
    sprite.visible = false;
    root.add(sprite);
    numbers.push({
      canvas, ctx, texture, material, sprite,
      timer: 0, life: 1, rise: 2, driftX: 0
    });
  }

  // KBS_BATCH1_FEEDBACK_V1: Pooled telegraph warning rings + 3D Lock-On reticle
  const MAX_TELE_RINGS = 8;
  const teleRingGeo = new THREE.RingGeometry(0.88, 1.18, 28);
  const teleRings = [];
  for (let i = 0; i < MAX_TELE_RINGS; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff5a36, transparent: true, opacity: 0,
      side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    });
    const mesh = new THREE.Mesh(teleRingGeo, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.visible = false;
    mesh.renderOrder = 22;
    root.add(mesh);
    teleRings.push({ mesh, mat });
  }

  const lockReticle = new THREE.Group();
  const lockOuterGeo = new THREE.RingGeometry(0.30, 0.39, 4);
  const lockInnerGeo = new THREE.RingGeometry(0.11, 0.17, 16);
  const lockOuterMat = new THREE.MeshBasicMaterial({
    color: 0xf2d79f, transparent: true, opacity: 0.92,
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false
  });
  const lockInnerMat = new THREE.MeshBasicMaterial({
    color: 0x7fe6ff, transparent: true, opacity: 0.95,
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false
  });
  const lockOuter = new THREE.Mesh(lockOuterGeo, lockOuterMat);
  const lockInner = new THREE.Mesh(lockInnerGeo, lockInnerMat);
  lockOuter.renderOrder = 24;
  lockInner.renderOrder = 24;
  lockReticle.add(lockOuter, lockInner);
  lockReticle.visible = false;
  root.add(lockReticle);
  let reticleSpin = 0;

  function updateTelegraphsAndLock(dt, enemies, player) {
    let used = 0;
    if (enemies) {
      for (let i = 0; i < enemies.length && used < MAX_TELE_RINGS; i++) {
        const e = enemies[i];
        if (!e || !e.alive || e.dead || e.state !== 'telegraph') continue;
        const ep = e.position || e.pos;
        if (!ep) continue;
        const slot = teleRings[used++];
        const dur = Math.max(e.telegraphDuration || 0.55, 0.05);
        const prog = clamp(1 - (e.stateTimer || 0) / dur, 0, 1);
        const baseScale = e.isBoss ? 1.85 : 1.15;
        slot.mesh.visible = true;
        slot.mesh.position.set(ep.x, ep.y + 0.14, ep.z);
        slot.mesh.scale.setScalar(baseScale * (1.28 - prog * 0.42));
        slot.mat.color.setHex(prog > 0.68 ? 0xff2e2e : 0xffaa3b);
        slot.mat.opacity = 0.45 + prog * 0.50;
      }
    }
    for (let i = used; i < MAX_TELE_RINGS; i++) teleRings[i].mesh.visible = false;

    const lt = player && player.lockOn ? player.lockTarget : null;
    const ltp = lt && lt.alive && !lt.dead ? (lt.position || lt.pos) : null;
    if (ltp) {
      reticleSpin += dt * 2.4;
      lockReticle.visible = true;
      lockReticle.position.set(ltp.x, ltp.y + (lt.isBoss ? 1.85 : 1.32), ltp.z);
      lockReticle.quaternion.copy(camera.quaternion);
      lockOuter.rotation.z = reticleSpin;
      const pulse = 1.0 + Math.sin(reticleSpin * 2.5) * 0.09;
      lockOuter.scale.setScalar(pulse * (lt.isBoss ? 1.25 : 1.0));
      lockInner.scale.setScalar(lt.isBoss ? 1.2 : 1.0);
    } else {
      lockReticle.visible = false;
    }
  }

  let numberCursor = 0;
  const unassigned = [];

  function updateBars(enemies) {
    if (!enemies) {
      for (let i = 0; i < bars.length; i++) {
        bars[i].enemy = null;
        bars[i].group.visible = false;
      }
      return;
    }

    // Release assignments for enemies that are full HP, dead, or gone.
    unassigned.length = 0;
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const e = bar.enemy;
      if (!e || e.alive === false || e.dead || !(e.health < e.maxHealth) || e.health <= 0) {
        bar.enemy = null;
        bar.group.visible = false;
      }
    }

    const count = Math.min(enemies.length, MAX_BARS);
    for (let i = 0; i < count; i++) {
      const e = enemies[i];
      if (!e || e.alive === false || e.dead || !(e.health < e.maxHealth) || e.health <= 0) continue;
      let found = false;
      for (let j = 0; j < bars.length; j++) {
        if (bars[j].enemy === e) { found = true; break; }
      }
      if (!found) unassigned.push(e);
    }

    for (let i = 0; i < unassigned.length; i++) {
      for (let j = 0; j < bars.length; j++) {
        if (bars[j].enemy === null) {
          bars[j].enemy = unassigned[i];
          break;
        }
      }
    }

    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const e = bar.enemy;
      if (!e || e.alive === false || e.dead || !(e.health < e.maxHealth) || e.health <= 0) {
        bar.enemy = null;
        bar.group.visible = false;
        continue;
      }
      const p = e.position || e.pos;
      if (!p) continue;
      const ratio = clamp(e.health / Math.max(1, e.maxHealth), 0, 1);
      bar.group.visible = true;
      bar.group.position.set(p.x, p.y + (e.isBoss ? 2.9 : 2.35), p.z);
      bar.group.quaternion.copy(camera.quaternion);
      bar.group.scale.setScalar(e.isBoss ? 1.35 : 1.0);
      bar.fill.scale.x = Math.max(0.001, ratio);
      bar.fill.material = e.isBoss ? bossFillMat : fillMat;
    }
  }

  function updateNumbers(dt) {
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[i];
      if (n.timer <= 0) continue;
      n.timer -= dt;
      if (n.timer <= 0) {
        n.timer = 0;
        n.sprite.visible = false;
        continue;
      }
      n.sprite.position.y += n.rise * dt;
      n.sprite.position.x += n.driftX * dt;
      n.material.opacity = clamp(n.timer / n.life, 0, 1);
    }
  }

  function update(dt, enemies, player = null) {
    const safeDt = clamp(dt || 0, 0, 0.1);
    updateBars(enemies);
    updateNumbers(safeDt);
    updateTelegraphsAndLock(safeDt, enemies, player);
  }

  // kind: 'light' | 'heavy' | 'finisher'
  function showDamage(x, y, z, amount, kind = 'light') {
    const heavy = kind === 'heavy' || kind === 'finisher';
    let n = numbers[numberCursor];
    numberCursor = (numberCursor + 1) % numbers.length;
    // Prefer a free slot; otherwise recycle the chosen slot (oldest in ring order).
    for (let i = 0; i < numbers.length; i++) {
      const candidate = numbers[(numberCursor + i) % numbers.length];
      if (candidate.timer <= 0) {
        n = candidate;
        numberCursor = (numberCursor + i + 1) % numbers.length;
        break;
      }
    }

    const ctx = n.ctx;
    ctx.clearRect(0, 0, n.canvas.width, n.canvas.height);
    const label = String(Math.max(1, Math.round(amount)));
    ctx.font = heavy ? 'bold 60px Cairo, Tahoma, sans-serif' : 'bold 44px Cairo, Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(8, 12, 22, 0.85)';
    ctx.strokeText(label, 80, 40);
    ctx.fillStyle = heavy ? '#ffdf8a' : '#8cecff';
    ctx.shadowColor = heavy ? '#ffb84d' : '#7fe6ff';
    ctx.shadowBlur = heavy ? 14 : 8;
    ctx.fillText(label, 80, 40);
    ctx.shadowBlur = 0;
    n.texture.needsUpdate = true;

    n.life = heavy ? 1.25 : 0.95;
    n.timer = n.life;
    n.rise = heavy ? 2.3 : 1.75;
    n.driftX = (Math.random() - 0.5) * 0.9;
    n.sprite.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
    n.sprite.scale.set(heavy ? 1.65 : 1.05, heavy ? 0.83 : 0.53, 1);
    n.material.opacity = 1;
    n.sprite.visible = true;
  }

  function dispose() {
    scene.remove(root);
    bgGeo.dispose();
    fillGeo.dispose();
    bgMat.dispose();
    fillMat.dispose();
    bossFillMat.dispose();
    teleRingGeo.dispose();
    for (let i = 0; i < teleRings.length; i++) teleRings[i].mat.dispose();
    lockOuterGeo.dispose();
    lockInnerGeo.dispose();
    lockOuterMat.dispose();
    lockInnerMat.dispose();
    for (let i = 0; i < numbers.length; i++) {
      numbers[i].texture.dispose();
      numbers[i].material.dispose();
    }
  }

  return { update, showDamage, dispose };
}
