// ============================================================================
// src/systems/wayfinding.js — Milestone 5 Wayfinding & Quest Guidance
// Arabic RTL compass strip, through-fog golden 3D waypoint beacon, and a
// guiding echo-mote trail toward the active quest objective.
// All player-facing strings come from locale_ar.js; zero per-frame allocations.
// ============================================================================

import * as THREE from 'three';
import { t, LOCALE_AR } from '../data/locale_ar.js';

const COMPASS_SPAN = Math.PI * 0.66; // visible half-window (~119 degrees)
const COMPASS_INTERVAL = 0.08;
const TARGET_REFRESH = 0.8;
const PING_DURATION = 6.0;
const BEACON_HEIGHT = 120;
const TRAIL_COUNT = 12;
const TRAIL_STEP = 15;

const CARDINALS = Object.freeze([
  Object.freeze({ angle: 0, key: 'compass_cardinal_n' }),
  Object.freeze({ angle: Math.PI * 0.25, key: 'compass_cardinal_ne' }),
  Object.freeze({ angle: Math.PI * 0.5, key: 'compass_cardinal_e' }),
  Object.freeze({ angle: Math.PI * 0.75, key: 'compass_cardinal_se' }),
  Object.freeze({ angle: Math.PI, key: 'compass_cardinal_s' }),
  Object.freeze({ angle: Math.PI * 1.25, key: 'compass_cardinal_sw' }),
  Object.freeze({ angle: Math.PI * 1.5, key: 'compass_cardinal_w' }),
  Object.freeze({ angle: Math.PI * 1.75, key: 'compass_cardinal_nw' })
]);

function wrapPi(angle) {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function safeT(key, vars = null) {
  return key && LOCALE_AR[key] ? t(key, vars) : '';
}

function findById(list, id) {
  if (!list || !id) return null;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return list[i];
  }
  return null;
}

export function createWayfindingSystem({ scene, hudRoot, terrain, quests, architecture, ai, onToast, audio }) {
  // --- 3D golden beacon (rendered through fog & terrain for clear guidance) ---
  const beacon = new THREE.Group();
  beacon.name = 'KBS_QuestWaypointBeacon';
  beacon.visible = false;

  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0xf2d79f, transparent: true, opacity: 0.2,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffe6ae, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf2d79f, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const diamondMat = new THREE.MeshBasicMaterial({
    color: 0xffe0a0, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    toneMapped: true, fog: false
  });

  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.28, BEACON_HEIGHT, 12, 1, true), pillarMat
  );
  pillar.position.y = BEACON_HEIGHT * 0.5;
  pillar.renderOrder = 900;
  beacon.add(pillar);

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.08, BEACON_HEIGHT, 8, 1, true), coreMat
  );
  core.position.y = BEACON_HEIGHT * 0.5;
  core.renderOrder = 901;
  beacon.add(core);

  const groundHalo = new THREE.Mesh(new THREE.RingGeometry(2.0, 3.6, 32), haloMat);
  groundHalo.rotation.x = -Math.PI * 0.5;
  groundHalo.position.y = 0.25;
  groundHalo.renderOrder = 902;
  groundHalo.visible = false; beacon.add(groundHalo);

  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), diamondMat);
  diamond.position.y = 9;
  diamond.renderOrder = 903;
  beacon.add(diamond);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 6, 28), haloMat);
  ring.position.y = 9;
  ring.renderOrder = 903;
  beacon.add(ring);
  scene.add(beacon);

  // --- Guiding echo-mote trail from player toward the objective ---
  const trailGroup = new THREE.Group();
  trailGroup.name = 'KBS_GuidingEchoTrail';
  trailGroup.visible = false;
  const trailGeo = new THREE.OctahedronGeometry(0.34, 0);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0x7fe6ff, transparent: true, opacity: 0.62,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    toneMapped: true, fog: false
  });
  const trail = [];
  for (let i = 0; i < TRAIL_COUNT; i++) {
    const mote = new THREE.Mesh(trailGeo, trailMat);
    mote.renderOrder = 890;
    trailGroup.add(mote);
    trail.push(mote);
  }
  scene.add(trailGroup);

  // --- Arabic RTL compass HUD ---
  let compassEl = null;
  let targetMarkerEl = null;
  let targetTextEl = null;
  let targetDistEl = null;
  const tickEls = [];
  if (hudRoot) {
    compassEl = document.createElement('div');
    compassEl.id = 'kbs-compass';
    compassEl.dir = 'rtl';
    compassEl.setAttribute('aria-label', t('compass_title'));
    compassEl.innerHTML = `
      <div class="kbs-compass__strip">
        <div class="kbs-compass__ticks"></div>
        <div class="kbs-compass__needle"></div>
        <div class="kbs-compass__target"><span class="kbs-compass__diamond"></span></div>
      </div>
      <div class="kbs-compass__info">
        <span class="kbs-compass__label">${t('compass_target')}</span>
        <span class="kbs-compass__name"></span>
        <span class="kbs-compass__dist"></span>
      </div>`;
    hudRoot.appendChild(compassEl);
    const ticksHost = compassEl.querySelector('.kbs-compass__ticks');
    for (let i = 0; i < CARDINALS.length; i++) {
      const el = document.createElement('span');
      el.className = 'kbs-compass__tick';
      el.textContent = t(CARDINALS[i].key);
      ticksHost.appendChild(el);
      tickEls.push(el);
    }
    targetMarkerEl = compassEl.querySelector('.kbs-compass__target');
    targetTextEl = compassEl.querySelector('.kbs-compass__name');
    targetDistEl = compassEl.querySelector('.kbs-compass__dist');
  }

  const target = {
    active: false,
    id: '',
    nameKey: '',
    name: '',
    x: 0,
    y: 0,
    z: 0,
    dist: 0,
    bearing: 0
  };

  let compassAccum = 0;
  let refreshAccum = TARGET_REFRESH;
  let trailAccum = 0;
  let pingBoost = 0;
  let trailDirX = 0;
  let trailDirZ = -1;
  let trailPlayerX = 0;
  let trailPlayerZ = 0;

  function refreshTarget(force = false) {
    const raw = quests && typeof quests.getTarget === 'function' ? quests.getTarget() : null;
    if (!raw) {
      target.active = false;
      target.id = '';
      target.name = '';
      beacon.visible = false;
      trailGroup.visible = false;
      if (compassEl) compassEl.classList.remove('has-target');
      return;
    }
    if (!force && target.active && target.id === raw.id && target.nameKey === raw.nameKey) return;

    let x = raw.x;
    let z = raw.z;
    const inter = findById(architecture && architecture.interactables, raw.id);
    if (inter && inter.position) {
      x = inter.position.x;
      z = inter.position.z;
    } else {
      const npc = findById(ai && ai.npcs, raw.id);
      if (npc && npc.position && npc.rig && npc.rig.root.visible) {
        x = npc.position.x;
        z = npc.position.z;
      } else {
        const lm = findById(architecture && architecture.landmarks, raw.id);
        if (lm && lm.position) {
          x = lm.position.x;
          z = lm.position.z;
        }
      }
    }
    target.active = true;
    target.id = raw.id;
    target.nameKey = raw.nameKey || 'hud_active_quest';
    target.name = safeT(target.nameKey) || t('hud_active_quest');
    target.x = x;
    target.z = z;
    target.y = terrain ? terrain.heightAt(x, z) : 0;
    beacon.visible = true;
    beacon.position.set(x, target.y, z);
    trailGroup.visible = true;
    if (compassEl) compassEl.classList.add('has-target');
    if (targetTextEl) targetTextEl.textContent = target.name;
  }

  function updateCompassDOM(yaw) {
    if (!compassEl) return;
    if (!target.active) {
      if (targetDistEl) targetDistEl.textContent = t('wayfinding_no_target');
      targetMarkerEl.style.visibility = 'hidden';
      return;
    }
    for (let i = 0; i < CARDINALS.length; i++) {
      const rel = wrapPi(CARDINALS[i].angle - yaw);
      const el = tickEls[i];
      if (Math.abs(rel) > COMPASS_SPAN) {
        el.style.visibility = 'hidden';
      } else {
        el.style.visibility = 'visible';
        el.style.left = (50 + (rel / COMPASS_SPAN) * 48).toFixed(1) + '%';
      }
    }
    const relTarget = wrapPi(target.bearing - yaw);
    const clamped = relTarget < -COMPASS_SPAN ? -COMPASS_SPAN
      : (relTarget > COMPASS_SPAN ? COMPASS_SPAN : relTarget);
    targetMarkerEl.style.visibility = 'visible';
    targetMarkerEl.style.left = (50 + (clamped / COMPASS_SPAN) * 48).toFixed(1) + '%';
    targetMarkerEl.classList.toggle('is-offscreen', Math.abs(relTarget) > COMPASS_SPAN);
    targetMarkerEl.classList.toggle('is-left', relTarget < -COMPASS_SPAN);
    if (targetDistEl) {
      targetDistEl.textContent = t('hud_dist_m', { dist: Math.round(target.dist) });
    }
  }

  function updateTrail(player, time) {
    if (!target.active) return;
    const dx = target.x - player.pos.x;
    const dz = target.z - player.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 8) {
      trailGroup.visible = false;
      return;
    }
    trailGroup.visible = true;
    trailDirX = dx / dist;
    trailDirZ = dz / dist;
    trailPlayerX = player.pos.x;
    trailPlayerZ = player.pos.z;
    const maxSpan = Math.min(dist - 4, TRAIL_COUNT * TRAIL_STEP);
    const now = time;
    for (let i = 0; i < TRAIL_COUNT; i++) {
      const mote = trail[i];
      const along = 10 + (i / TRAIL_COUNT) * maxSpan;
      if (along > dist - 2) {
        mote.visible = false;
        continue;
      }
      const mx = trailPlayerX + trailDirX * along;
      const mz = trailPlayerZ + trailDirZ * along;
      const my = (terrain ? terrain.heightAt(mx, mz) : player.feetY) + 1.8 + Math.sin(now * 2.6 + i * 0.7) * 0.35;
      mote.position.set(mx, my, mz);
      mote.rotation.y = now * 1.4 + i * 0.5;
      const pulse = 0.75 + Math.sin(now * 3.4 - i * 0.55) * 0.25;
      mote.scale.setScalar(pulse * (1 - i / (TRAIL_COUNT * 1.6)));
      mote.visible = true;
    }
  }

  function update(dt, player, yaw, time) {
    if (!player) return;
    pingBoost = Math.max(0, pingBoost - dt);
    refreshAccum += dt;
    if (refreshAccum >= TARGET_REFRESH) {
      refreshAccum = 0;
      refreshTarget();
    }
    if (!target.active) return;

    const dx = target.x - player.pos.x;
    const dz = target.z - player.pos.z;
    target.dist = Math.hypot(dx, dz);
    target.bearing = Math.atan2(dx, -dz);

    // Beacon shimmer & ping boost; all material numbers, no object allocations.
    const boost = pingBoost > 0 ? 1 + pingBoost / PING_DURATION : 1;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.4);
    const nearFade = Math.max(0, Math.min(1, (target.dist - 12) / 18));
    beacon.visible = nearFade > 0.02;
    pillarMat.opacity = (0.07 + pulse * 0.04) * boost * nearFade;
    coreMat.opacity = (0.15 + pulse * 0.07) * boost * nearFade;
    haloMat.opacity = (0.20 + pulse * 0.10) * boost * nearFade;
    diamondMat.opacity = (0.65 + pulse * 0.18) * nearFade;
    diamond.position.y = 9 + Math.sin(time * 2.1) * 1.1;
    diamond.rotation.y = time * 1.15;
    diamond.rotation.x = Math.sin(time * 0.7) * 0.25;
    ring.position.y = diamond.position.y;
    ring.rotation.x = Math.PI * 0.36 + Math.sin(time * 0.9) * 0.16;
    ring.rotation.z = time * 0.85;
    const groundScale = 1 + pulse * 0.18;
    groundHalo.scale.set(groundScale, groundScale, 1);
    beacon.scale.set(1, boost, 1);

    trailAccum += dt;
    if (trailAccum >= 0.3) {
      trailAccum = 0;
      updateTrail(player, time);
    }

    compassAccum += dt;
    if (compassAccum >= COMPASS_INTERVAL) {
      compassAccum = 0;
      updateCompassDOM(yaw);
    }
  }

  function ping() {
    refreshTarget(true);
    if (!target.active) return null;
    pingBoost = PING_DURATION;
    trailAccum = 1;
    const message = t('wayfinding_ping', {
      name: target.name,
      dist: t('hud_dist_m', { dist: Math.round(target.dist) })
    });
    if (onToast) onToast(message);
    if (audio) audio.playUi();
    return { x: target.x, z: target.z, name: target.name, dist: target.dist };
  }

  function getTarget() {
    refreshTarget();
    if (!target.active) return null;
    return { x: target.x, z: target.z, y: target.y, name: target.name, dist: target.dist };
  }

  function dispose() {
    if (compassEl && compassEl.parentNode) compassEl.parentNode.removeChild(compassEl);
    scene.remove(beacon);
    scene.remove(trailGroup);
    pillar.geometry.dispose();
    core.geometry.dispose();
    groundHalo.geometry.dispose();
    diamond.geometry.dispose();
    ring.geometry.dispose();
    pillarMat.dispose();
    coreMat.dispose();
    haloMat.dispose();
    diamondMat.dispose();
    trailGeo.dispose();
    trailMat.dispose();
  }

  refreshTarget(true);

  return { update, ping, getTarget, dispose, target };
}
