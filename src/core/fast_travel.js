// ============================================================================
// src/core/fast_travel.js — Safe Fast-Travel Destinations for World Map (M)
// Every landmark shown on the map has a verified solid, open landing spot.
// Landing validation runs only on teleport (never inside per-frame update loops).
// ============================================================================

import { PHYSICS, WORLD } from './config.js';

// mapX/mapZ are the canonical World Map marker positions; x/z/yaw are the safe
// approach landing (on flat pads, courtyards or roads, clear of architecture).
export const FAST_TRAVEL_DESTINATIONS = Object.freeze([
  Object.freeze({
    id: 'ash_village', nameKey: 'poi_ash_village',
    x: -1220, z: -340, yaw: 1.9, mapX: -1220, mapZ: -340, kingdom: 'elora'
  }),
  Object.freeze({
    id: 'eastern_cave', nameKey: 'poi_eastern_cave',
    // Western causeway approach just before the stone bridge, above sea level.
    x: -645, z: -150, yaw: Math.PI * 0.5, mapX: -610, mapZ: -150, kingdom: 'elora'
  }),
  Object.freeze({
    id: 'clocktower', nameKey: 'poi_clocktower',
    x: -1040, z: 140, yaw: 0, mapX: -1040, mapZ: 120, kingdom: 'elora'
  }),
  Object.freeze({
    id: 'memory_library', nameKey: 'poi_memory_library',
    x: -860, z: 414, yaw: 0, mapX: -860, mapZ: 390, kingdom: 'elora'
  }),
  Object.freeze({
    id: 'guardian_citadel', nameKey: 'poi_guardian_citadel',
    // South of the gate platform (top is 1.2m above terrain), facing the gate.
    x: 640, z: -1242, yaw: 0, mapX: 640, mapZ: -1280, kingdom: 'varion'
  }),
  Object.freeze({
    id: 'sunken_city', nameKey: 'poi_sunken_city',
    // South edge of the Zahir pad, clear of the sunken platform/columns.
    x: 1280, z: 652, yaw: Math.PI, mapX: 1280, mapZ: 620, kingdom: 'zahir'
  }),
  Object.freeze({
    id: 'unsinkable_ship', nameKey: 'poi_unsinkable_ship',
    // Blue-Flame Harbor solid pier pad; the ship itself floats in deep water.
    x: -1065, z: 1140, yaw: -2.58, mapX: -1450, mapZ: 1750, kingdom: 'miravel'
  }),
  Object.freeze({
    id: 'heart_spire', nameKey: 'poi_heart_spire',
    x: 0, z: -60, yaw: 1.03, mapX: 0, mapZ: -60, kingdom: 'arcadia'
  })
]);

export const FAST_TRAVEL_BY_ID = Object.freeze(
  FAST_TRAVEL_DESTINATIONS.reduce((acc, d) => { acc[d.id] = d; return acc; }, {})
);

const NUDGE_ANGLES = 8;
const NUDGE_RADII = [2.5, 5, 8, 12, 18];
const PROBE_BOX = [];

function landingClear(terrain, spatialHash3D, x, z) {
  const gy = terrain.heightAt(x, z);
  if (!(gy > WORLD.seaLevel + 0.6)) return false;

  // Generous walkable slope check matching the player controller's footprint.
  const e = 1.05;
  const gx = terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z);
  const gz = terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e);
  const run = 2 * e;
  const maxRise = run * Math.tan((PHYSICS.maxSlopeDegrees * Math.PI) / 180);
  if (Math.abs(gx) > maxRise || Math.abs(gz) > maxRise) return false;

  // Never drop the player underneath a raised walkable bridge/platform deck.
  if (spatialHash3D) {
    const r = PHYSICS.playerRadius;
    const floorList = spatialHash3D.queryBox(
      x - r, gy - 0.5, z - r,
      x + r, gy + PHYSICS.stepHeight + 0.4, z + r,
      PROBE_BOX
    );
    for (let i = 0; i < floorList.length; i++) {
      const c = floorList[i];
      if (c && c.walkable && c.maxY > gy + PHYSICS.stepHeight * 0.5 &&
          c.maxY <= gy + PHYSICS.stepHeight + 0.4) {
        const cx = Math.max(c.minX, Math.min(x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
        const dx = x - cx, dz = z - cz;
        if (dx * dx + dz * dz <= r * r) return false;
      }
    }
  }

  // Same capsule-vs-AABB test as player_controller.canOccupy, with a little margin.
  if (spatialHash3D) {
    const r = PHYSICS.playerRadius + 0.12;
    const h = PHYSICS.playerHeight;
    const list = spatialHash3D.queryBox(
      x - r - 0.5, gy + PHYSICS.stepHeight * 0.6, z - r - 0.5,
      x + r + 0.5, gy + h, z + r + 0.5,
      PROBE_BOX
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.active === false) continue;
      if (gy >= c.maxY - PHYSICS.stepHeight || gy + h <= c.minY) continue;
      const cx = Math.max(c.minX, Math.min(x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < r * r) return false;
    }
  }
  return true;
}

// Validates a destination and nudges outward if anything obstructs the landing.
// Returns a plain reusable-friendly result { x, z, y, yaw } (called on teleport only).
export function resolveFastTravelLanding(dest, terrain, spatialHash3D) {
  const baseYaw = Number.isFinite(dest.yaw) ? dest.yaw : 0;
  if (landingClear(terrain, spatialHash3D, dest.x, dest.z)) {
    return { x: dest.x, z: dest.z, y: terrain.heightAt(dest.x, dest.z), yaw: baseYaw };
  }
  for (let ri = 0; ri < NUDGE_RADII.length; ri++) {
    const rad = NUDGE_RADII[ri];
    for (let ai = 0; ai < NUDGE_ANGLES; ai++) {
      const a = (ai / NUDGE_ANGLES) * Math.PI * 2;
      const x = dest.x + Math.cos(a) * rad;
      const z = dest.z + Math.sin(a) * rad;
      if (landingClear(terrain, spatialHash3D, x, z)) {
        return { x, z, y: terrain.heightAt(x, z), yaw: baseYaw };
      }
    }
  }
  // Fallback to the canonical pad even if no nudge passed (terrain still solid).
  return { x: dest.x, z: dest.z, y: terrain.heightAt(dest.x, dest.z), yaw: baseYaw };
}
