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
    color: 0xf2d79f, transparent: true, opacity: 0.11,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffe6ae, transparent: true, opacity: 0.26,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf2d79f, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, toneMapped: true, fog: false
  });
  const diamondMat = new THREE.MeshBasicMaterial({
    color: 0xffe0a0, transparent: true, opacity: 0.62,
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

  // KBS_BATCH2_WAYFINDING_V1: Refined subtle beacon & soft glowing trail orbs
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), diamondMat);
  diamond.position.y = 6.2;
  diamond.renderOrder = 903;
  beacon.add(diamond);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.055, 6, 28), haloMat);
  ring.position.y = 6.2;
  ring.renderOrder = 903;
  beacon.add(ring);
  scene.add(beacon);

  // --- Guiding echo-mote trail from player toward the objective ---
  const trailGroup = new THREE.Group();
  trailGroup.name = 'KBS_GuidingEchoTrail';
  trailGroup.visible = false;
  const trailGeo = new THREE.SphereGeometry(0.15, 10, 8);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0x7fe6ff, transparent: true, opacity: 0.42,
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
  let hasPlayerPos = false;

  // KBS_FREE_ROAM_TRACKER_V1: After main story quests finish, automatically guide compass to nearest uncollected shard / unsolved gate
  function pickFreeRoamTarget() {
    if (!architecture) return null;
    const px = hasPlayerPos ? trailPlayerX : 0;
    const pz = hasPlayerPos ? trailPlayerZ : 0;
    const clues = Array.isArray(architecture.clues) ? architecture.clues : [];
    const inters = Array.isArray(architecture.interactables) ? architecture.interactables : [];

    let best = null;
    let bestD2 = Infinity;

    for (let i = 0; i < clues.length; i++) {
      const c = clues[i];
      if (!c || c.collected) continue;
      let targetId = c.id;
      let label = '\u0634\u0638\u064a\u0629 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633';
      // If Elora shard is still gated behind the 5th clocktower bell, guide to bell_5 first
      if (c.id === 'sixth_elora' && architecture.state && !architecture.state.bellRung) {
        targetId = 'bell_5';
        label = '\u0627\u0644\u062c\u0631\u0633 \u0627\u0644\u062e\u0627\u0645\u0633 (\u0644\u0641\u062a\u062d \u0634\u0638\u064a\u0629 \u0625\u064a\u0644\u0648\u0631\u0627)';
      }
      const inter = findById(inters, targetId);
      const x = inter && inter.position ? inter.position.x : (c.position ? c.position.x : c.x);
      const z = inter && inter.position ? inter.position.z : (c.position ? c.position.z : c.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { id: targetId, name: label, nameKey: 'item_sixth_shard', x, z };
      }
    }
    if (best) return best;

    // All five Sixth World shards found: guide free-roam compass to the Fifth Gate in Arcadia.
    const swc = architecture.state && architecture.state.sixthWorldClues;
    const finaleDone = !!(architecture.state && architecture.state.finaleCompleted);
    if (!finaleDone && swc && swc.elora && swc.varion && swc.zahir && swc.miravel && swc.arcadia) {
      const gateInter = findById(inters, 'fifth_gate');
      if (gateInter && gateInter.position) {
        return {
          id: 'fifth_gate',
          name: 'البوابة الخامسة — بوابة أورنور',
          nameKey: '',
          x: gateInter.position.x,
          z: gateInter.position.z
        };
      }
    }

    // Fallback: guide to nearest unsolved kingdom gate key puzzle
    const gk = architecture.state && architecture.state.gateKeys ? architecture.state.gateKeys : null;
    const fallbacks = [
      { done: gk && gk.second, id: 'citadel_chime_2', name: '\u0623\u062c\u0631\u0627\u0633 \u0642\u0644\u0639\u0629 \u0641\u0627\u0631\u064a\u0648\u0646' },
      { done: gk && gk.third, id: 'prism_mirror_0', name: '\u0645\u0631\u0627\u064a\u0627 \u0627\u0644\u0645\u062f\u064a\u0646\u0629 \u0627\u0644\u063a\u0627\u0631\u0642\u0629' },
      { done: gk && gk.fourth, id: 'fourth_gate', name: '\u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0631\u0627\u0628\u0639\u0629 (\u0627\u0644\u0633\u0641\u064a\u0646\u0629)' }
    ];
    for (let i = 0; i < fallbacks.length; i++) {
      if (fallbacks[i].done) continue;
      const inter = findById(inters, fallbacks[i].id);
      if (!inter || !inter.position) continue;
      const d2 = (inter.position.x - px) * (inter.position.x - px) + (inter.position.z - pz) * (inter.position.z - pz);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { id: fallbacks[i].id, name: fallbacks[i].name, nameKey: '', x: inter.position.x, z: inter.position.z };
      }
    }
    return best;
  }

  function refreshTarget(force = false) {
    const raw = quests && typeof quests.getTarget === 'function' ? quests.getTarget() : null;
    const resolvedRaw = raw || pickFreeRoamTarget();
    // KBS_COMPASS_FIX_V1: Clear stale objective label & keep compass rotating freely
    if (!resolvedRaw) {
      target.active = false;
      target.id = '';
      target.name = '';
      beacon.visible = false;
      trailGroup.visible = false;
      if (compassEl) compassEl.classList.remove('has-target');
      if (targetMarkerEl) targetMarkerEl.style.visibility = 'hidden';
      if (targetTextEl) targetTextEl.textContent = '';
      if (targetDistEl) targetDistEl.textContent = '\u0627\u0633\u062a\u0643\u0634\u0627\u0641 \u062d\u0631';
      return;
    }
    if (!force && target.active && target.id === resolvedRaw.id && target.nameKey === resolvedRaw.nameKey) return;

    let x = resolvedRaw.x;
    let z = resolvedRaw.z;
    const inter = findById(architecture && architecture.interactables, resolvedRaw.id);
    if (inter && inter.position) {
      x = inter.position.x;
      z = inter.position.z;
    } else {
      const npc = findById(ai && ai.npcs, resolvedRaw.id);
      if (npc && npc.position && npc.rig && npc.rig.root.visible) {
        x = npc.position.x;
        z = npc.position.z;
      } else {
        const lm = findById(architecture && architecture.landmarks, resolvedRaw.id);
        if (lm && lm.position) {
          x = lm.position.x;
          z = lm.position.z;
        }
      }
    }
    target.active = true;
    target.id = resolvedRaw.id;
    target.nameKey = resolvedRaw.nameKey || 'hud_active_quest';
    target.name = resolvedRaw.name || safeT(target.nameKey) || t('hud_active_quest');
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
    if (!target.active) {
      if (targetTextEl) targetTextEl.textContent = '';
      if (targetDistEl) targetDistEl.textContent = '\u0627\u0633\u062a\u0643\u0634\u0627\u0641 \u062d\u0631';
      if (targetMarkerEl) targetMarkerEl.style.visibility = 'hidden';
      return;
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
    if (!target.active) {
      compassAccum += dt;
      if (compassAccum >= COMPASS_INTERVAL) {
        compassAccum = 0;
        updateCompassDOM(yaw);
      }
      return;
    }
    const dx = target.x - player.pos.x;
    const dz = target.z - player.pos.z;
    const dist = Math.hypot(dx, dz);
    beacon.visible = target.active && dist > 14;
    if (dist < 14) {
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
    trailPlayerX = player.pos.x;
    trailPlayerZ = player.pos.z;
    hasPlayerPos = true;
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
