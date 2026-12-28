// ============================================================================
// src/world/architecture_puzzles.js — Procedural Five-Kingdom Landmarks,
// 5 Puzzle Archetypes, Sanctuary Campfires & 5 Hidden Sixth World Clues
// Every solid collider is registered in the shared SpatialHash grids.
// ============================================================================

import * as THREE from 'three';
import { COMBAT, PALETTE, WORLD } from '../core/config.js';
import { PRNG, clamp } from '../core/math_noise.js';
import { t } from '../data/locale_ar.js';
import { createEchoBridgeMaterial, createVolumetricConeMaterial } from '../core/shaders_echo_fx.js';
import { HEART_OF_LIGHT_POS } from '../core/shaders_world.js';

function makeGlowMaterial(color, intensity = 2.0, metalness = 0.2) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    metalness,
    roughness: 0.25,
    toneMapped: false
  });
}

export function createArchitectureSystem({ scene, textures, terrain, shared, preset, spatialHash3D, spatialHash2D, seed = 0x5eed1234 }) {
  const rng = new PRNG(seed ^ 0xa77c3);
  const group = new THREE.Group();
  group.name = 'KBS_FiveKingdomArchitecture';
  scene.add(group);

  const hash3D = spatialHash3D || null;
  const hash2D = spatialHash2D || null;
  const materials = textures.materials;
  const colliders = [];
  const interactables = [];
  const landmarks = [];
  const campfires = [];
  const clues = [];
  const puzzles = [];
  const volumetrics = [];
  const echoBridges = [];
  const animated = [];
  const dynamicLights = [];

  const glowCyan = makeGlowMaterial(0x7fe6ff, 2.4);
  const glowGold = makeGlowMaterial(0xf2d79f, 2.1, 0.7);
  const glowBlue = makeGlowMaterial(0x4aa8e8, 1.9);
  const glowAmber = makeGlowMaterial(0xff9b45, 2.6);
  const glowViolet = makeGlowMaterial(0x9a6bff, 1.8);
  const glowWater = makeGlowMaterial(0x2a7ea6, 0.9, 0.35);

  const state = {
    bellRung: false,
    gateKeys: { first: false, second: false, third: false, fourth: false },
    sixthWorldClues: { elora: false, varion: false, zahir: false, miravel: false, arcadia: false },
    puzzles: {
      fiveEyed: { rings: [0, 0, 0], solved: false },
      temporalBridge: { active: false, timer: 0 },
      solarPrism: { mirrors: [0, 0, 0], solved: false },
      acousticChimes: { sequence: [], solved: false },
      phaseTide: { presentWeight: 0, memoryWeight: 0, solved: false }
    },
    subRealm: null,
    discovered: new Set()
  };

  // -------------------------------------------------------------------------
  // Collider registration across every overlapped SpatialHash cell
  // -------------------------------------------------------------------------
  function registerCollider(minX, minY, minZ, maxX, maxY, maxZ, meta = {}) {
    const collider = {
      minX, minY, minZ, maxX, maxY, maxZ,
      kind: meta.kind || 'solid',
      id: meta.id || null,
      active: true
    };
    colliders.push(collider);
    insertCollider(collider);
    return collider;
  }

  function insertCollider(c) {
    if (hash3D) {
      const cx0 = Math.floor(c.minX / hash3D.cellSize), cx1 = Math.floor(c.maxX / hash3D.cellSize);
      const cy0 = Math.floor(c.minY / hash3D.cellHeight), cy1 = Math.floor(c.maxY / hash3D.cellHeight);
      const cz0 = Math.floor(c.minZ / hash3D.cellSize), cz1 = Math.floor(c.maxZ / hash3D.cellSize);
      for (let cz = cz0; cz <= Math.min(cz1, cz0 + 12); cz++) {
        for (let cy = cy0; cy <= Math.min(cy1, cy0 + 12); cy++) {
          for (let cx = cx0; cx <= Math.min(cx1, cx0 + 12); cx++) {
            hash3D.insert(c, (cx + 0.5) * hash3D.cellSize, (cy + 0.5) * hash3D.cellHeight, (cz + 0.5) * hash3D.cellSize);
          }
        }
      }
    }
    if (hash2D) {
      const cx0 = Math.floor(c.minX / hash2D.cellSize), cx1 = Math.floor(c.maxX / hash2D.cellSize);
      const cz0 = Math.floor(c.minZ / hash2D.cellSize), cz1 = Math.floor(c.maxZ / hash2D.cellSize);
      for (let cz = cz0; cz <= Math.min(cz1, cz0 + 12); cz++) {
        for (let cx = cx0; cx <= Math.min(cx1, cx0 + 12); cx++) {
          hash2D.insert(c, (cx + 0.5) * hash2D.cellSize, (cz + 0.5) * hash2D.cellSize);
        }
      }
    }
  }

  function addInteractable(id, labelKey, x, y, z, radius, onInteract) {
    const item = {
      id,
      labelKey,
      position: new THREE.Vector3(x, y, z),
      radius,
      onInteract
    };
    interactables.push(item);
    return item;
  }

  function addLandmark(id, nameKey, x, y, z, kingdom) {
    landmarks.push({ id, nameKey, position: new THREE.Vector3(x, y, z), kingdom });
    state.discovered.add(id);
  }

  function addVolumetricCone(x, y, z, radius, height, color, intensity, seed) {
    const material = createVolumetricConeMaterial({
      color, intensity, seed, fadeRange: 90, fogDensity: shared.uFogDensity
    });
    material.userData.baseIntensity = intensity;
    const geo = new THREE.ConeGeometry(radius, height, 20, 1, true);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y + height * 0.5, z);
    mesh.renderOrder = 3;
    group.add(mesh);
    volumetrics.push(material);
    return mesh;
  }

  function addPointLight(x, y, z, color, intensity, distance) {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    group.add(light);
    dynamicLights.push(light);
    return light;
  }

  // Geometry helper: box with optional horizontal rotation & collider.
  function box(x, y, z, w, h, d, mat, options = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    if (options.rotY) mesh.rotation.y = options.rotY;
    if (options.rotX) mesh.rotation.x = options.rotX;
    if (options.rotZ) mesh.rotation.z = options.rotZ;
    mesh.castShadow = options.castShadow !== false;
    mesh.receiveShadow = options.receiveShadow !== false;
    group.add(mesh);
    if (options.collide !== false) {
      const halfW = w * 0.5, halfD = d * 0.5;
      const c = Math.abs(Math.cos(options.rotY || 0));
      const s = Math.abs(Math.sin(options.rotY || 0));
      const ex = halfW * c + halfD * s;
      const ez = halfW * s + halfD * c;
      registerCollider(x - ex, y - h * 0.5, z - ez, x + ex, y + h * 0.5, z + ez,
        { kind: options.kind || 'building', id: options.id || null });
    }
    return mesh;
  }

  function cylinder(x, y, z, rTop, rBot, h, mat, options = {}) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, h, options.segments || 12), mat
    );
    mesh.position.set(x, y, z);
    if (options.rotZ) mesh.rotation.z = options.rotZ;
    if (options.rotX) mesh.rotation.x = options.rotX;
    mesh.castShadow = options.castShadow !== false;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (options.collide) {
      registerCollider(x - rBot, y - h * 0.5, z - rBot, x + rBot, y + h * 0.5, z + rBot,
        { kind: options.kind || 'pillar' });
    }
    return mesh;
  }

  function signPlane(x, y, z, w, h, mat, rotY = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    group.add(mesh);
    return mesh;
  }

  function gableRoof(x, baseY, z, w, h, d, mat) {
    const slope = Math.hypot(w * 0.5, h);
    const angle = Math.atan2(h, w * 0.5);
    box(x - w * 0.25, baseY + h * 0.5, z, slope, 0.32, d, mat, { rotZ: angle, collide: false });
    box(x + w * 0.25, baseY + h * 0.5, z, slope, 0.32, d, mat, { rotZ: -angle, collide: false });
  }

  // -------------------------------------------------------------------------
  // Sanctuary Campfires (fast travel & rest points across all 5 kingdoms)
  // -------------------------------------------------------------------------
  function addCampfire(id, x, z, kingdom) {
    const g = terrain.heightAt(x, z);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), materials.varion_basalt);
      stone.position.set(x + Math.cos(a) * 1.25, g + 0.18, z + Math.sin(a) * 1.25);
      group.add(stone);
    }
    for (let i = 0; i < 4; i++) {
      box(x, g + 0.28, z, 1.7, 0.24, 0.25, materials.elora_timber,
        { rotY: (i / 4) * Math.PI, collide: false });
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.75, 8), glowAmber);
    flame.position.set(x, g + 1.1, z);
    group.add(flame);
    animated.push((time) => {
      flame.scale.set(0.9 + Math.sin(time * 7.3) * 0.12, 0.85 + Math.sin(time * 9.1) * 0.22, 0.9);
    });
    addPointLight(x, g + 2.2, z, 0xffa552, 24, 26);
    addVolumetricCone(x, g + 0.2, z, 3.2, 16, 0xffa552, 0.55, x * 0.01);
    const light = dynamicLights[dynamicLights.length - 2];
    const camp = { id, kingdom, position: new THREE.Vector3(x, g, z), light };
    campfires.push(camp);
    addInteractable(id, 'hud_campfire', x, g + 1.0, z, 3.4, () => camp);
    return camp;
  }

  // -------------------------------------------------------------------------
  // Hidden Sixth World Clue Shards (شظايا العالم السادس) — 5.5
  // -------------------------------------------------------------------------
  function addSixthClue(kingdom, x, y, z, hintKey) {
    const shard = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 0.85, 2.2, 6), glowCyan);
    shard.position.set(x, y + 1.3, z);
    shard.rotation.z = 0.12;
    group.add(shard);
    addVolumetricCone(x, y + 0.3, z, 2.2, 12, 0x7fe6ff, 0.45, x * 0.02);
    const entry = {
      id: `sixth_${kingdom}`,
      kingdom,
      hintKey,
      position: new THREE.Vector3(x, y, z),
      mesh: shard,
      collected: false
    };
    clues.push(entry);
    addInteractable(entry.id, 'item_sixth_shard', x, y + 1.0, z, 3.2, () => {
      if (entry.collected) return null;
      entry.collected = true;
      state.sixthWorldClues[kingdom] = true;
      shard.visible = false;
      const count = Object.values(state.sixthWorldClues).filter(Boolean).length;
      return { type: 'sixthClue', kingdom, count, message: t('hud_sixth_clue', { count }) };
    });
    return entry;
  }

  // -------------------------------------------------------------------------
  // 1. ELORA — Ash Village, Eastern Forest, Five-Eyed Portal, Clocktower, Library
  // -------------------------------------------------------------------------
  function buildAshVillage() {
    const cx = -1220, cz = -340, g = terrain.heightAt(cx, cz);
    addLandmark('ash_village', 'poi_ash_village', cx, g, cz, 'elora');
    addCampfire('campfire_ash', cx + 5, cz - 20, 'elora');

    // Nader's cottage: stone plinth, timber walls, thatched gable roof, hearth.
    const nx = -1180, nz = -350, ng = terrain.heightAt(nx, nz);
    box(nx, ng + 0.45, nz, 10.5, 0.9, 8.5, materials.elora_monolith);
    box(nx, ng + 2.7, nz, 10, 3.7, 8, materials.elora_timber);
    box(nx + 2.6, ng + 1.9, nz + 4.05, 1.6, 2.6, 0.18, materials.elora_timber, { collide: false });
    gableRoof(nx, ng + 4.5, nz, 11.6, 3.3, 9.2, materials.elora_thatch);
    box(nx - 3.2, ng + 5.8, nz - 2.2, 1.1, 3.4, 1.1, materials.elora_monolith, { collide: false });
    box(nx - 3.2, ng + 2.4, nz + 4.1, 1.4, 1.2, 0.12, glowAmber, { collide: false });
    addPointLight(nx - 3.2, ng + 2.5, nz + 4.5, 0xffaa55, 10, 14);
    addInteractable('nader_cottage', 'hud_examine', nx + 2.6, ng + 1.6, nz + 4.3, 3.2,
      () => ({ type: 'story', id: 'SCENE_01_ASH_VILLAGE' }));

    // Rayan's cluttered invention workshop: steam pipes & clockwork contraptions.
    const rx = -1265, rz = -305, rg = terrain.heightAt(rx, rz);
    box(rx, rg + 0.4, rz, 11.5, 0.8, 9.5, materials.elora_monolith);
    box(rx, rg + 2.9, rz, 11, 4.2, 9, materials.elora_timber);
    gableRoof(rx, rg + 5.0, rz, 12.2, 2.8, 10, materials.elora_thatch);
    cylinder(rx - 4.5, rg + 4.6, rz - 3.2, 0.35, 0.35, 6.4, materials.lantern_brass);
    const pipe = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.18, 8, 20, Math.PI), materials.lantern_brass);
    pipe.position.set(rx - 3.2, rg + 4.4, rz - 3.2);
    group.add(pipe);
    const gear = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 8, 16), materials.lantern_brass);
    gear.position.set(rx + 3.5, rg + 2.2, rz + 5.0);
    group.add(gear);
    for (let i = 0; i < 6; i++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.45, 0.2), materials.arcadia_gold);
      const a = (i / 6) * Math.PI * 2;
      tooth.position.set(rx + 3.5 + Math.cos(a) * 1.1, rg + 2.2 + Math.sin(a) * 1.1, rz + 5.0);
      group.add(tooth);
    }
    animated.push((time) => { gear.rotation.z = time * 0.8; });
    box(rx + 1.2, rg + 1.7, rz + 4.7, 1.5, 2.4, 0.18, glowAmber, { collide: false });
    addPointLight(rx, rg + 3.2, rz + 5.2, 0xffb45e, 13, 16);
    addInteractable('rayan_workshop', 'hud_talk', rx + 1.2, rg + 1.6, rz + 5.2, 3.4,
      () => ({ type: 'npc', id: 'char_rayan' }));

    // Abu Salim's Tavern — native RTL Arabic sign حانة أبي سليم via t().
    const tx = -1148, tz = -262, tg = terrain.heightAt(tx, tz);
    box(tx, tg + 0.5, tz, 14, 1.0, 10, materials.elora_monolith);
    box(tx, tg + 3.3, tz, 13.5, 4.6, 9.5, materials.elora_timber);
    gableRoof(tx, tg + 5.6, tz, 15, 3.6, 10.8, materials.elora_thatch);
    box(tx - 4.5, tg + 5.3, tz + 5.2, 0.35, 4.4, 0.35, materials.elora_timber, { collide: false });
    box(tx + 4.5, tg + 5.3, tz + 5.2, 0.35, 4.4, 0.35, materials.elora_timber, { collide: false });
    signPlane(tx, tg + 5.1, tz + 5.65, 6.2, 2.3, materials.tavern);
    // Hanging sign bracket & side sign so it reads from the village square.
    signPlane(tx + 7.15, tg + 4.4, tz, 4.2, 1.6, materials.tavern, Math.PI * 0.5);
    for (let i = 0; i < 4; i++) {
      cylinder(tx - 6.8 + i * 0.9, tg + 0.75, tz + 6.2, 0.42, 0.42, 1.2, materials.elora_timber);
    }
    box(tx, tg + 2.0, tz + 4.9, 1.8, 2.8, 0.18, glowAmber, { collide: false });
    addPointLight(tx, tg + 2.6, tz + 6.2, 0xffa54a, 16, 18);
    addInteractable('abu_salim', 'hud_talk', tx, tg + 1.8, tz + 5.6, 3.6,
      () => ({ type: 'npc', id: 'char_abu_salim' }));

    // Umm Tala's herb garden & village notice board.
    const hx = -1290, hz = -395, hg = terrain.heightAt(hx, hz);
    for (let i = 0; i < 4; i++) {
      box(hx + (i % 2) * 3.2 - 1.6, hg + 0.35, hz + Math.floor(i / 2) * 3.0 - 1.5,
        2.6, 0.7, 2.4, materials.elora_timber);
      for (let j = 0; j < 5; j++) {
        const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), j % 2 ? glowCyan : glowGold);
        flower.position.set(
          hx + (i % 2) * 3.2 - 1.6 + (j - 2) * 0.42,
          hg + 0.9,
          hz + Math.floor(i / 2) * 3.0 - 1.5 + Math.sin(j * 2.1) * 0.6
        );
        group.add(flower);
      }
    }
    const bx = -1202, bz = -315, bg = terrain.heightAt(bx, bz);
    box(bx, bg + 1.5, bz, 0.3, 3.0, 0.3, materials.elora_timber, { collide: false });
    box(bx, bg + 1.5, bz, 3.0, 3.0, 0.3, materials.elora_timber, { collide: false });
    signPlane(bx, bg + 2.1, bz + 0.22, 3.4, 1.9, materials.noticeBoard);
  }

  function buildEasternForestAndCave() {
    const cx = -610, cz = -150, g = terrain.heightAt(cx, cz);
    addLandmark('eastern_cave', 'poi_eastern_cave', cx, g, cz, 'elora');

    // Glowing blue moss trail & waymarkers leading from Ash Village.
    for (let i = 0; i < 22; i++) {
      const f = i / 21;
      const x = -1180 + f * 570;
      const z = -320 + f * 170 + Math.sin(f * Math.PI * 3) * 32;
      const y = terrain.heightAt(x, z);
      const moss = new THREE.Mesh(new THREE.CircleGeometry(1.3 + (i % 3) * 0.4, 8), glowBlue);
      moss.rotation.x = -Math.PI * 0.5;
      moss.position.set(x, y + 0.08, z);
      group.add(moss);
      if (i % 6 === 0) {
        cylinder(x + 3, y + 1.8, z, 0.32, 0.42, 3.6, materials.elora_monolith, { collide: true });
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glowCyan);
        gem.position.set(x + 3, y + 3.9, z);
        group.add(gem);
      }
    }

    // Towering twilight oaks framing the cave entrance.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const ox = cx + Math.cos(a) * rng.range(35, 78);
      const oz = cz + Math.sin(a) * rng.range(35, 78);
      const oy = terrain.heightAt(ox, oz);
      if (oy < 2) continue;
      const h = rng.range(14, 24);
      cylinder(ox, oy + h * 0.5, oz, 0.7, 1.3, h, materials.elora_timber, { collide: true });
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.range(5, 8), 1), materials.elora_moss);
      crown.position.set(ox, oy + h + 2, oz);
      group.add(crown);
    }

    // Black Stone Ruin: broken columns, lintel & monolith.
    const rx = cx - 46, rz = cz + 32, rg = terrain.heightAt(rx, rz);
    for (let i = 0; i < 6; i++) {
      const px = rx + (i % 3) * 5.5;
      const pz = rz + Math.floor(i / 3) * 5.5;
      cylinder(px, rg + rng.range(2.2, 4.5), pz, 0.55, 0.62, rng.range(4.4, 9), materials.five_eyed_stone, { collide: true });
    }
    box(rx + 5.5, rg + 8.4, rz, 12, 0.9, 2.2, materials.five_eyed_stone);
    cylinder(rx - 8, rg + 4, rz + 4, 0.9, 1.3, 8, materials.five_eyed_stone, { collide: true });

    // Five-Eyed Stone Portal + RTL runes + concentric ring resonance puzzle.
    const px = cx, pz = cz, pg = terrain.heightAt(px, pz);
    box(px - 7.5, pg + 7.5, pz, 3.2, 15, 4.0, materials.five_eyed_stone);
    box(px + 7.5, pg + 7.5, pz, 3.2, 15, 4.0, materials.five_eyed_stone);
    box(px, pg + 15.6, pz, 18.2, 3.2, 4.4, materials.five_eyed_stone);
    signPlane(px, pg + 10.2, pz + 2.3, 9.0, 3.4, materials.fiveEyedRunes);
    const eyes = [];
    for (let i = 0; i < 5; i++) {
      const a = -0.7 + i * 0.35;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 8), glowCyan);
      eye.position.set(px + Math.sin(a) * 5.2, pg + 10.5 + Math.cos(a) * 2.2, pz + 2.45);
      group.add(eye);
      eyes.push(eye);
    }
    addPointLight(px, pg + 10, pz + 4, 0x5fd8ff, 35, 42);
    addVolumetricCone(px, pg + 1, pz + 2, 5.5, 22, 0x7fe6ff, 0.75, 3.1);

    const rings = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.4 + i * 1.15, 0.24, 8, 36),
        materials.five_eyed_stone
      );
      ring.position.set(px, pg + 6.8, pz + 2.6);
      group.add(ring);
      rings.push(ring);
    }
    cylinder(px, pg + 0.9, pz + 2.6, 1.4, 1.6, 1.8, materials.five_eyed_stone, { collide: true });
    const puzzleState = state.puzzles.fiveEyed;
    const applyRings = () => {
      for (let i = 0; i < 3; i++) rings[i].rotation.z = puzzleState.rings[i] * (Math.PI / 2);
    };
    applyRings();
    let resonanceStep = 0;
    puzzles.push({
      id: 'five_eyed_resonance',
      archetype: 'Five-Eyed Rune Resonance',
      kingdom: 'elora',
      position: new THREE.Vector3(px, pg, pz),
      solved: () => puzzleState.solved,
      solve() {
        puzzleState.solved = true;
        puzzleState.rings = [0, 0, 0];
        applyRings();
        for (const eye of eyes) eye.material = glowGold;
        state.gateKeys.first = true;
        return t('q_mq02_obj2');
      }
    });
    addInteractable('five_eyed_portal', 'q_mq02_obj1', px, pg + 3, pz + 4.5, 4.0, () => {
      resonanceStep++;
      puzzleState.rings[0] = resonanceStep % 4;
      puzzleState.rings[1] = (resonanceStep + 1) % 4;
      puzzleState.rings[2] = (resonanceStep + 2) % 4;
      applyRings();
      if (resonanceStep >= 3) {
        puzzleState.rings = [0, 0, 0];
        applyRings();
        return puzzles[0].solve();
      }
      return { type: 'puzzle', id: 'five_eyed_resonance', rings: puzzleState.rings.slice() };
    });

    // Subterranean Outpost / Underground City beneath the Eastern Cave (-60m).
    const uy = -60;
    const ux = cx - 40, uz = cz - 20;
    box(ux, uy - 0.8, uz, 68, 1.6, 54, materials.elora_monolith);
    for (let i = 0; i < 5; i++) {
      const ax = ux - 24 + i * 12;
      box(ax, uy + 9, uz - 22, 1.8, 18, 1.8, materials.five_eyed_stone);
      box(ax, uy + 9, uz + 22, 1.8, 18, 1.8, materials.five_eyed_stone);
      box(ax, uy + 18.5, uz, 2.2, 1.4, 46, materials.five_eyed_stone, { collide: false });
    }
    box(ux, uy + 18.6, uz, 68, 1.4, 54, materials.elora_monolith, { collide: false });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(9, 24), glowBlue);
    pool.rotation.x = -Math.PI * 0.5;
    pool.position.set(ux, uy + 0.06, uz);
    group.add(pool);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      cylinder(ux + Math.cos(a) * 13, uy + 2.5, uz + Math.sin(a) * 13, 0.5, 0.8, 5,
        materials.elora_monolith, { collide: true });
      const silhouette = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.4, 4, 8), glowCyan);
      silhouette.position.set(ux + Math.cos(a) * 16, uy + 1.8, uz + Math.sin(a) * 16);
      group.add(silhouette);
    }
    addPointLight(ux, uy + 8, uz, 0x59caff, 40, 60);
    addCampfire('campfire_under_city', ux + 20, uz + 12, 'elora');
    addLandmark('under_city', 'poi_eastern_cave', ux, uy, uz, 'elora');
  }

  function buildClocktowerAndLibrary() {
    const cx = -1040, cz = 120, g = terrain.heightAt(cx, cz);
    addLandmark('clocktower', 'poi_clocktower', cx, g, cz, 'elora');

    // Half-sunken stone belfry in a misty lake.
    cylinder(cx, g + 18, cz, 5.2, 6.4, 48, materials.elora_monolith, { collide: true, segments: 14 });
    cylinder(cx, g + 42.5, cz, 6.2, 5.8, 2.2, materials.elora_monolith, { collide: false, segments: 14 });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 11, 12), materials.elora_thatch);
    roof.position.set(cx, g + 49, cz);
    group.add(roof);
    // Spiral ascent of stone steps & 5 bronze bells.
    const bells = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.15;
      const sy = g + 6 + i * 7.2;
      const sx = cx + Math.cos(a) * 7.4;
      const sz = cz + Math.sin(a) * 7.4;
      box(sx, sy, sz, 3.4, 0.45, 1.5, materials.elora_monolith, { rotY: -a, collide: false });
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 1.8, 10), materials.lantern_brass);
      bell.position.set(sx, sy + 2.1, sz);
      group.add(bell);
      bells.push(bell);
      addInteractable(`bell_${i + 1}`, i === 4 ? 'hud_ring_bell' : 'hud_examine',
        sx, sy + 1.6, sz, 3.4, () => {
          bell.rotation.z = 0.42;
          if (i === 4) {
            state.bellRung = true;
            state.gateKeys.second = true;
            waterfall.material.opacity = 0.22;
            waterfall.material.emissive.setHex(0xf2d79f);
            waterfall.material.emissiveIntensity = 2.2;
            addPointLight(cx - 14, g + 12, cz + 4, 0xf2d79f, 55, 70);
            return { type: 'fifthBell', bellRung: true, message: t('q_sq001_obj2') };
          }
          return { type: 'bell', index: i + 1 };
        });
    }
    signPlane(cx, g + 4.2, cz + 6.5, 5.0, 2.0, materials.clocktower);
    addVolumetricCone(cx, g + 26, cz, 7.5, 46, 0xa8d8f0, 0.5, 7.7);

    // Waterfall hiding Elora's Sixth World Clue (revealed by the Fifth Bell).
    const waterfall = new THREE.Mesh(
      new THREE.PlaneGeometry(6.5, 22, 1, 4),
      new THREE.MeshStandardMaterial({
        color: 0x7fcfe8, emissive: 0x2a80a8, emissiveIntensity: 0.9,
        transparent: true, opacity: 0.72, side: THREE.DoubleSide
      })
    );
    waterfall.position.set(cx - 14, g + 11, cz + 4);
    waterfall.rotation.y = Math.PI * 0.35;
    group.add(waterfall);
    animated.push((time) => {
      if (!state.bellRung) waterfall.material.opacity = 0.58 + Math.sin(time * 2.4) * 0.12;
    });
    addSixthClue('elora', cx - 17, terrain.heightAt(cx - 17, cz + 2), cz + 2, 'q_sq001_obj2');
    clues[clues.length - 1].requiresBell = true;

    // Library of Memories: circular submerged rotunda with tiered bookshelves.
    const lx = -860, lz = 390, lg = terrain.heightAt(lx, lz);
    addLandmark('memory_library', 'poi_memory_library', lx, lg, lz, 'elora');
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 0.9, 24), materials.arcadia_marble);
    floor.position.set(lx, lg + 0.45, lz);
    floor.receiveShadow = true;
    group.add(floor);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const px = lx + Math.cos(a) * 15;
      const pz = lz + Math.sin(a) * 15;
      cylinder(px, lg + 6, pz, 0.55, 0.65, 12, materials.elora_monolith, { collide: true });
      // Tiered stone bookshelves between columns.
      const shelf = box(lx + Math.cos(a + 0.26) * 13.6, lg + 3.2, lz + Math.sin(a + 0.26) * 13.6,
        4.2, 6.2, 1.1, materials.elora_timber, { rotY: -a - 0.26, collide: false });
      shelf.receiveShadow = true;
    }
    const ceiling = new THREE.Mesh(
      new THREE.CylinderGeometry(17.5, 17.5, 0.5, 24),
      new THREE.MeshStandardMaterial({ color: 0x274c63, metalness: 0.92, roughness: 0.08 })
    );
    ceiling.position.set(lx, lg + 12.8, lz);
    group.add(ceiling);
    const altar = cylinder(lx, lg + 1.1, lz, 1.6, 2.0, 2.2, materials.five_eyed_stone, { collide: true });
    void altar;
    const dust = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), glowGold);
    dust.position.set(lx, lg + 3.5, lz);
    group.add(dust);
    animated.push((time) => {
      dust.position.y = lg + 3.5 + Math.sin(time * 0.9) * 0.4;
      dust.rotation.y = time * 0.45;
    });
    addPointLight(lx, lg + 4, lz, 0xf2d79f, 26, 34);
    addInteractable('sage_idris', 'hud_talk', lx, lg + 2.2, lz + 2.6, 3.6,
      () => ({ type: 'npc', id: 'char_idris' }));

    // Temporal Echo-Bridge across the Elora river (Puzzle Archetype 2).
    const bx = -980, bz = -250, bg = terrain.heightAt(bx, bz);
    const bridgeGeo = new THREE.BoxGeometry(24, 0.7, 4.4);
    const bridgeMat = createEchoBridgeMaterial(shared, { solidify: 0, alpha: 0.82 });
    const bridgeMesh = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridgeMesh.position.set(bx, bg + 3.5, bz);
    group.add(bridgeMesh);
    const bridgeCollider = registerCollider(bx - 12, bg + 3.0, bz - 2.2, bx + 12, bg + 3.9, bz + 2.2,
      { kind: 'echo_bridge' });
    bridgeCollider.active = false;
    echoBridges.push({ mesh: bridgeMesh, material: bridgeMat, collider: bridgeCollider, position: bridgeMesh.position.clone() });
    puzzles.push({
      id: 'temporal_echo_bridge',
      archetype: 'Temporal Echo Bridges',
      kingdom: 'elora',
      position: bridgeMesh.position.clone(),
      solved: () => state.puzzles.temporalBridge.active
    });
    addInteractable('echo_bridge_trigger', 'q_mq02_obj1', bx - 13, bg + 2.0, bz, 4.0,
      () => ({ type: 'echoPulse', origin: new THREE.Vector3(bx, bg + 2, bz) }));
  }

  // -------------------------------------------------------------------------
  // 2. VARION — Pass of Silent Winds, Frost-Ember Outpost, Citadel of Guardians
  // -------------------------------------------------------------------------
  function buildVarion() {
    // Pass of Silent Winds: wind-blasted ledge with shelter pillars.
    const px = 120, pz = -1080;
    for (let i = 0; i < 9; i++) {
      const x = px + i * 18;
      const z = pz + Math.sin(i * 0.6) * 22;
      const y = terrain.heightAt(x, z);
      box(x, y + 0.4, z, 14, 0.8, 5.5, materials.varion_basalt);
      if (i % 2 === 0) {
        cylinder(x + 2, y + 4.2, z - 3.2, 0.9, 1.2, 8.4, materials.varion_basalt, { collide: true });
      }
    }
    addLandmark('silent_winds', 'poi_guardian_citadel', px + 80, terrain.heightAt(px + 80, pz), pz, 'varion');

    // Frost-Ember Outpost: Burhan's geothermal forge, tavern & caravan.
    const fx = 240, fz = -980, fg = terrain.heightAt(fx, fz);
    addLandmark('frost_ember', 'poi_guardian_citadel', fx, fg, fz, 'varion');
    addCampfire('campfire_frost_ember', fx + 12, fz + 12, 'varion');
    box(fx - 12, fg + 3.2, fz, 12, 6.4, 10, materials.varion_basalt);
    gableRoof(fx - 12, fg + 6.4, fz, 13, 3.5, 11, materials.varion_snow);
    cylinder(fx - 17, fg + 8, fz - 3, 0.9, 1.1, 10, materials.varion_basalt);
    const forge = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.4, 10), glowAmber);
    forge.position.set(fx - 9, fg + 1.2, fz + 4);
    group.add(forge);
    addPointLight(fx - 9, fg + 2.5, fz + 5, 0xff8336, 28, 24);
    addInteractable('burhan', 'hud_talk', fx - 9, fg + 1.8, fz + 6, 3.6,
      () => ({ type: 'npc', id: 'char_burhan' }));
    box(fx + 14, fg + 2.8, fz - 4, 10, 5.6, 8, materials.elora_timber);
    gableRoof(fx + 14, fg + 5.6, fz - 4, 11, 3, 9, materials.varion_snow);
    box(fx + 2, fg + 1.5, fz + 16, 6.5, 2.2, 3.2, materials.elora_timber);
    for (let i = 0; i < 4; i++) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.18, 6, 12), materials.lantern_brass);
      wheel.position.set(fx + 2 + (i % 2 ? 2.4 : -2.4), fg + 0.9, fz + 16 + (i < 2 ? -1.2 : 1.2));
      wheel.rotation.y = Math.PI * 0.5;
      group.add(wheel);
    }

    // Citadel of the Guardians on the twin peak.
    const cx = 640, cz = -1280, cg = terrain.heightAt(cx, cz);
    addLandmark('guardian_citadel', 'poi_guardian_citadel', cx, cg, cz, 'varion');
    box(cx, cg + 0.6, cz, 64, 1.2, 54, materials.varion_basalt);
    for (let i = 0; i < 4; i++) {
      const wx = cx - 28 + i * 18;
      box(wx, cg + 6.5, cz - 24, 4.5, 13, 2.4, materials.varion_basalt);
      box(wx, cg + 6.5, cz + 24, 4.5, 13, 2.4, materials.varion_basalt);
      for (let c = 0; c < 3; c++) {
        box(wx + (c - 1) * 5.2, cg + 13.5, cz - 24, 2.0, 1.6, 2.4, materials.varion_basalt, { collide: false });
      }
    }
    box(cx - 32, cg + 7, cz, 2.8, 14, 50, materials.varion_basalt);
    box(cx + 32, cg + 7, cz, 2.8, 14, 50, materials.varion_basalt);
    // Twin gate towers, Second Gate (باب القسم) & Sealed Chamber of Oren.
    box(cx - 9, cg + 10, cz + 26, 7, 20, 7, materials.varion_basalt);
    box(cx + 9, cg + 10, cz + 26, 7, 20, 7, materials.varion_basalt);
    box(cx, cg + 19, cz + 26, 25, 3.5, 7, materials.varion_basalt);
    const seal = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 12), glowBlue);
    seal.position.set(cx, cg + 7.5, cz + 26.2);
    group.add(seal);
    addPointLight(cx, cg + 8, cz + 29, 0x7fd8ff, 35, 40);
    addInteractable('second_gate', 'q_mq13_title', cx, cg + 5, cz + 29, 4.2,
      () => ({ type: 'gate', id: 'second', message: t('q_mq14_title') }));
    // Suspension bridge to the second peak.
    for (let i = 0; i < 16; i++) {
      const f = i / 15;
      box(cx + 32 + f * 110, cg + 10 - Math.sin(f * Math.PI) * 5, cz - 30 + f * 60,
        8, 0.45, 3.8, materials.elora_timber, { collide: false });
    }
    // Sealed Chamber of Oren with Oren's stone plaque (RTL Arabic via t()).
    box(cx - 18, cg + 4.5, cz - 12, 12, 9, 12, materials.varion_basalt);
    signPlane(cx - 18, cg + 5.0, cz - 5.8, 6.4, 3.2, materials.orenPlaque);
    addInteractable('oren_chamber', 'codex_oren_message_title', cx - 18, cg + 3, cz - 4.8, 3.8,
      () => ({ type: 'codex', id: 'codex_oren_message_title' }));

    // Acoustic Bell & Chime Sequence (Puzzle Archetype 4) in the Citadel.
    const chimes = [];
    for (let i = 0; i < 5; i++) {
      const chime = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 1.4, 10), materials.lantern_brass);
      chime.position.set(cx - 10 + i * 5, cg + 4.2, cz - 4);
      group.add(chime);
      chimes.push(chime);
      addInteractable(`citadel_chime_${i}`, 'q_mq10_title',
        chime.position.x, chime.position.y, chime.position.z, 3.0, () => {
          const seq = state.puzzles.acousticChimes.sequence;
          seq.push(i);
          if (seq.length > 4) seq.shift();
          if (seq.length === 4 && seq.every((v, idx) => v === [2, 0, 4, 1][idx])) {
            state.puzzles.acousticChimes.solved = true;
            state.gateKeys.second = true;
            return { type: 'puzzleSolved', id: 'acoustic_bell_sequence' };
          }
          return { type: 'chime', index: i, sequence: seq.slice() };
        });
    }
    puzzles.push({
      id: 'acoustic_bell_sequence',
      archetype: 'Acoustic Bell & Chime Sequences',
      kingdom: 'varion',
      position: new THREE.Vector3(cx, cg + 4, cz - 4),
      solved: () => state.puzzles.acousticChimes.solved
    });

    // Varion Secret: Broken Guardian Kamal's ice cavern behind false frozen wall.
    const kx = 430, kz = -1160, kg = terrain.heightAt(kx, kz);
    const falseWall = box(kx, kg + 3.2, kz - 7, 7.5, 6.4, 1.2, materials.varion_snow);
    addInteractable('kamal_ice_cavern', 'q_sq021_title', kx, kg + 2.4, kz - 5.5, 3.6, () => {
      falseWall.visible = false;
      falseWall.material = materials.varion_snow;
      return { type: 'secretReveal', id: 'kamal_ice_cavern' };
    });
    addSixthClue('varion', kx, kg, kz - 12, 'q_sq021_title');
    clues[clues.length - 1].requiresWall = falseWall;
  }

  // -------------------------------------------------------------------------
  // 3. ZAHIR — Oasis of Mirrors, Valley of Missing Stars, Sunken City
  // -------------------------------------------------------------------------
  function buildZahir() {
    const ox = 1120, oz = 320, og = terrain.heightAt(ox, oz);
    addLandmark('oasis_mirrors', 'poi_sunken_city', ox, og, oz, 'zahir');
    addCampfire('campfire_oasis', ox - 18, oz - 12, 'zahir');
    const pool = new THREE.Mesh(new THREE.CircleGeometry(16, 28), glowWater);
    pool.rotation.x = -Math.PI * 0.5;
    pool.position.set(ox, og + 0.08, oz);
    group.add(pool);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const sx = ox + Math.cos(a) * 22;
      const sz = oz + Math.sin(a) * 22;
      box(sx, og + 1.8, sz, 7, 3.6, 5.5, materials.zahir_sandstone, { rotY: -a });
    }
    // Karim's brass rooftop observatory.
    const kx = ox + 26, kz = oz - 18, kg = terrain.heightAt(kx, kz);
    cylinder(kx, kg + 4, kz, 4.2, 4.8, 8, materials.zahir_sandstone, { collide: true });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.3, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), materials.arcadia_gold);
    dome.position.set(kx, kg + 8, kz);
    group.add(dome);
    const telescope = cylinder(kx + 1.5, kg + 9.5, kz + 1.5, 0.45, 0.65, 5.2, materials.lantern_brass,
      { rotZ: 0.7, collide: false });
    void telescope;
    addInteractable('karim_observatory', 'char_karim', kx, kg + 3, kz + 5, 3.8,
      () => ({ type: 'npc', id: 'char_karim' }));
    // Salma's glass-prism kiln.
    cylinder(ox - 26, og + 2.5, oz + 16, 3.0, 3.6, 5, materials.zahir_sandstone, { collide: true, segments: 8 });
    const prism = new THREE.Mesh(new THREE.OctahedronGeometry(1.2, 0), glowGold);
    prism.position.set(ox - 26, og + 6.2, oz + 16);
    group.add(prism);
    // Zaydun's shadowy relic tent.
    const tent = new THREE.Mesh(new THREE.ConeGeometry(6.5, 6.0, 4), materials.zahir_sandstone);
    tent.position.set(ox + 20, og + 3, oz + 22);
    tent.rotation.y = Math.PI * 0.25;
    group.add(tent);

    // Valley of Missing Stars: broken obelisks & geometric shadow vents.
    for (let i = 0; i < 9; i++) {
      const ax = 880 + i * 34;
      const az = 800 + Math.sin(i * 0.8) * 65;
      const ay = terrain.heightAt(ax, az);
      const h = rng.range(14, 28);
      cylinder(ax, ay + h * 0.5, az, 0.9, 1.9, h, materials.zahir_sandstone,
        { collide: true, segments: 4, rotZ: rng.range(-0.12, 0.12) });
      if (i % 3 === 0) {
        const vent = new THREE.Mesh(new THREE.CircleGeometry(3.2, 6), glowGold);
        vent.rotation.x = -Math.PI * 0.5;
        vent.position.set(ax + 8, terrain.heightAt(ax + 8, az) + 0.08, az);
        group.add(vent);
      }
    }

    // Sunken City beneath the sands: sand-clocks, crystal conduits, Third Gate.
    const sx = 1280, sz = 620, sg = terrain.heightAt(sx, sz);
    addLandmark('sunken_city', 'poi_sunken_city', sx, sg, sz, 'zahir');
    box(sx, sg + 0.5, sz, 70, 1.0, 60, materials.zahir_sandstone);
    for (let i = 0; i < 6; i++) {
      const px = sx - 25 + i * 10;
      box(px, sg + 7, sz - 24, 1.8, 14, 1.8, materials.zahir_sandstone);
      box(px, sg + 7, sz + 24, 1.8, 14, 1.8, materials.zahir_sandstone);
      box(px, sg + 14.5, sz, 2.0, 1.2, 48, materials.zahir_sandstone, { collide: false });
    }
    // Giant sand-clocks & crystal power conduits.
    for (let i = 0; i < 3; i++) {
      const gx = sx - 18 + i * 18;
      cylinder(gx, sg + 4.5, sz, 3.2, 3.2, 9, glowWater, { collide: true, segments: 10 });
      cylinder(gx, sg + 9.5, sz, 3.5, 3.5, 0.6, materials.arcadia_gold, { collide: false });
      box(gx, sg + 0.6, sz - 8, 0.45, 0.45, 16, glowCyan, { collide: false });
    }
    box(sx, sg + 9, sz + 27, 14, 18, 2.2, materials.five_eyed_stone);
    signPlane(sx, sg + 10, sz + 28.3, 7.5, 3.0, materials.fiveEyedRunes);
    addPointLight(sx, sg + 8, sz + 6, 0xf2d79f, 36, 44);
    addInteractable('third_gate', 'q_mq19_title', sx, sg + 4, sz + 30, 4.2,
      () => ({ type: 'gate', id: 'third', message: t('q_mq20_title') }));

    // Solar-Prism Mirror Relay (Puzzle Archetype 3) in the Sunken City.
    const mirrors = [];
    const relayTargets = [sg + 3.5, sg + 6.0, sg + 8.5];
    const relayAngles = [1, 2, 3];
    for (let i = 0; i < 3; i++) {
      const mx = sx - 20 + i * 20;
      const mz = sz - 12;
      cylinder(mx, sg + 1.2, mz, 0.8, 1.0, 2.4, materials.zahir_sandstone, { collide: true });
      const mirror = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), glowGold);
      mirror.position.set(mx, relayTargets[i], mz);
      group.add(mirror);
      mirrors.push(mirror);
      addInteractable(`prism_mirror_${i}`, 'q_mq19_title',
        mx, sg + 2.4, mz + 2.5, 3.2, () => {
          state.puzzles.solarPrism.mirrors[i] = (state.puzzles.solarPrism.mirrors[i] + 1) % 4;
          mirror.rotation.y = state.puzzles.solarPrism.mirrors[i] * Math.PI * 0.25;
          if (state.puzzles.solarPrism.mirrors.every((v, k) => v === relayAngles[k])) {
            state.puzzles.solarPrism.solved = true;
            state.gateKeys.third = true;
            return { type: 'puzzleSolved', id: 'solar_prism_relay' };
          }
          return { type: 'puzzle', id: 'solar_prism_relay', mirrors: state.puzzles.solarPrism.mirrors.slice() };
        });
    }
    const relayBeam = addVolumetricCone(sx, sg + 1, sz + 4, 2.4, 18, 0xf2d79f, 0.7, 11.3);
    relayBeam.visible = false;
    puzzles.push({
      id: 'solar_prism_relay',
      archetype: 'Solar-Prism Mirror Relays',
      kingdom: 'zahir',
      position: new THREE.Vector3(sx, sg + 4, sz - 12),
      solved: () => state.puzzles.solarPrism.solved,
      onSolve: () => { relayBeam.visible = true; }
    });

    // Zahir Secret: sinkhole aligned with the empty constellation.
    const zx = 1480, zz = 1010, zg = terrain.heightAt(zx, zz);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), materials.zahir_sandstone);
      rock.position.set(zx + Math.cos(a) * 9, terrain.heightAt(zx + Math.cos(a) * 9, zz + Math.sin(a) * 9) + 1.2,
        zz + Math.sin(a) * 9);
      group.add(rock);
    }
    addSixthClue('zahir', zx, zg - 4, zz, 'q_sq041_title');
  }

  // -------------------------------------------------------------------------
  // 4. MIRAVEL — Blue-Flame Harbor, Echo Isles, Forbidden Sea & Unsinkable Ship
  // -------------------------------------------------------------------------
  function buildMiravel() {
    const hx = -1080, hz = 1140, hg = terrain.heightAt(hx, hz);
    addLandmark('blue_flame_harbor', 'poi_unsinkable_ship', hx, hg, hz, 'miravel');
    addCampfire('campfire_harbor', hx + 16, hz - 18, 'miravel');
    // Wooden piers with pilings extending into the sea.
    for (let p = 0; p < 3; p++) {
      const pz = hz - 10 + p * 22;
      for (let i = 0; i < 14; i++) {
        const px = hx - 20 + i * 7;
        box(px, hg + 1.1, pz, 7.2, 0.45, 4.6, materials.miravel_planks, { collide: false });
        if (i % 3 === 0) cylinder(px, -3, pz - 2, 0.35, 0.4, 10, materials.miravel_planks);
      }
    }
    // Captain Tariq's moored vessel & Dana's cartography loft.
    box(hx + 68, WORLD.seaLevel + 1.2, hz + 22, 20, 3.2, 6.5, materials.miravel_planks);
    cylinder(hx + 68, WORLD.seaLevel + 10, hz + 22, 0.22, 0.32, 16, materials.miravel_planks);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(10, 11), materials.elora_thatch);
    sail.position.set(hx + 68, WORLD.seaLevel + 11, hz + 22.4);
    group.add(sail);
    addInteractable('captain_tariq', 'hud_sail', hx + 68, WORLD.seaLevel + 3, hz + 28, 4.2,
      () => ({ type: 'npc', id: 'char_tariq', sail: true }));
    box(hx - 30, hg + 3.5, hz - 26, 11, 7, 9, materials.miravel_planks);
    gableRoof(hx - 30, hg + 7, hz - 26, 12.5, 3.5, 10, materials.elora_thatch);
    addInteractable('dana_loft', 'char_dana', hx - 30, hg + 2.2, hz - 20.8, 3.6,
      () => ({ type: 'npc', id: 'char_dana' }));

    // Younes's lighthouse with rotating Blue-Flame volumetric beam.
    const lx = hx - 46, lz = hz + 34, lg = terrain.heightAt(lx, lz);
    cylinder(lx, lg + 20, lz, 3.2, 5.2, 40, materials.elora_monolith, { collide: true, segments: 12 });
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), glowCyan);
    flame.position.set(lx, lg + 42.5, lz);
    group.add(flame);
    addPointLight(lx, lg + 42.5, lz, 0x7fe6ff, 55, 110);
    const lighthouseBeam = addVolumetricCone(lx, lg + 40, lz, 16, 90, 0x7fe6ff, 0.95, 21.4);
    lighthouseBeam.rotation.z = Math.PI * 0.5;
    animated.push((time) => {
      lighthouseBeam.rotation.y = time * 0.35;
      flame.rotation.y = time * 0.9;
    });

    // Echo Isles: 3 volcanic islands + tide-dependent stone causeways.
    const isles = [[-420, 1500], [-90, 1640], [160, 1320]];
    for (let i = 0; i < isles.length; i++) {
      const [ix, iz] = isles[i];
      const ig = terrain.heightAt(ix, iz);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(14, 22, 7), materials.varion_basalt);
      peak.position.set(ix, ig + 8, iz);
      group.add(peak);
      // Submerged ruin arches.
      for (let a = 0; a < 3; a++) {
        cylinder(ix - 8 + a * 8, ig + 3, iz + 10, 0.6, 0.7, 6, materials.miravel_slate, { collide: true });
      }
      box(ix - 8, ig + 6.4, iz + 10, 17, 1.0, 1.4, materials.miravel_slate, { collide: false });
    }
    for (let i = 0; i < isles.length - 1; i++) {
      const [ax, az] = isles[i], [bx, bz] = isles[i + 1];
      const steps = 10;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const x = ax + (bx - ax) * f;
        const z = az + (bz - az) * f;
        box(x, WORLD.seaLevel + 0.4, z, 7, 0.8, 4.5, materials.miravel_slate,
          { rotY: Math.atan2(bx - ax, bz - az), collide: false });
      }
    }

    // Forbidden Sea & colossal half-phased Unsinkable Ship "أثر الفجر" (t()).
    const sx = -1450, sz = 1750;
    const sy = WORLD.seaLevel + 4.5;
    addLandmark('unsinkable_ship', 'poi_unsinkable_ship', sx, sy, sz, 'miravel');
    box(sx, sy, sz, 58, 9, 18, materials.miravel_planks);
    box(sx - 22, sy + 6, sz, 14, 6, 14, materials.miravel_planks);
    cylinder(sx + 4, sy + 22, sz, 0.45, 0.65, 32, materials.miravel_planks);
    cylinder(sx - 14, sy + 18, sz, 0.4, 0.55, 26, materials.miravel_planks);
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.25, 6, 14, Math.PI), glowCyan);
      rib.position.set(sx - 24 + i * 7, sy - 3, sz);
      rib.rotation.y = Math.PI * 0.5;
      group.add(rib);
    }
    signPlane(sx - 8, sy + 6.5, sz + 9.3, 9.5, 3.4, materials.shipPlaque);
    // Fourth Gate (باب العبور) on deck.
    const fourthGate = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.65, 10, 28), glowGold);
    fourthGate.position.set(sx - 18, sy + 11, sz);
    group.add(fourthGate);
    addVolumetricCone(sx - 18, sy + 5, sz, 5.0, 22, 0xf2d79f, 0.8, 33.1);
    addPointLight(sx, sy + 10, sz, 0x7fe6ff, 45, 80);
    animated.push((time) => {
      fourthGate.rotation.z = time * 0.18;
    });
    addInteractable('fourth_gate', 'q_mq24_title', sx - 18, sy + 6, sz + 5, 5.0,
      () => ({ type: 'gate', id: 'fourth', message: t('q_mq23_title') }));

    // Phase-Tide Weight Lock (Puzzle Archetype 5) at the harbor.
    const wx = hx + 4, wz = hz - 22, wg = terrain.heightAt(wx, wz);
    const crates = [];
    for (let i = 0; i < 2; i++) {
      const crate = box(wx + i * 3.5, wg + 1, wz, 2.2, 2.0, 2.2, materials.lantern_brass);
      crates.push(crate);
      addInteractable(`phase_crate_${i}`, 'q_mq22_title', wx + i * 3.5, wg + 1.2, wz + 2, 3.2, () => {
        crate.visible = !crate.visible;
        if (crate.visible) state.puzzles.phaseTide.presentWeight++;
        else state.puzzles.phaseTide.memoryWeight++;
        if (state.puzzles.phaseTide.presentWeight >= 1 && state.puzzles.phaseTide.memoryWeight >= 1) {
          state.puzzles.phaseTide.solved = true;
          state.gateKeys.fourth = true;
          return { type: 'puzzleSolved', id: 'phase_tide_weight_lock' };
        }
        return { type: 'puzzle', id: 'phase_tide_weight_lock' };
      });
    }
    puzzles.push({
      id: 'phase_tide_weight_lock',
      archetype: 'Phase-Tide Weight Locks',
      kingdom: 'miravel',
      position: new THREE.Vector3(wx, wg, wz),
      solved: () => state.puzzles.phaseTide.solved
    });

    // Miravel Secret: "The Moving Island" mapped by Dana (low fog-tide).
    const mx = -700, mz = 1880, my = WORLD.seaLevel + 2.0;
    box(mx, my, mz, 18, 2.4, 14, materials.miravel_slate);
    addSixthClue('miravel', mx, my + 1.2, mz, 'q_sq061_title');
  }

  // -------------------------------------------------------------------------
  // 5. ARCADIA & OR-NOOR — Terraces of Dusk, Archive, Spire & Fifth Gate
  // -------------------------------------------------------------------------
  function buildArcadiaAndOrNoor() {
    const cx = 0, cz = -60, cg = terrain.heightAt(cx, cz);
    addLandmark('terraces_dusk', 'poi_heart_spire', cx, cg, cz, 'arcadia');
    addCampfire('campfire_arcadia', -130, 90, 'arcadia');

    // White-marble avenues, aqueduct arches & royal market stalls.
    for (let i = 0; i < 10; i++) {
      box(-150 + i * 32, cg + 0.3, cz - 110, 28, 0.6, 9, materials.arcadia_marble, { collide: false });
      box(-150 + i * 32, cg + 0.3, cz + 110, 28, 0.6, 9, materials.arcadia_marble, { collide: false });
    }
    for (let i = 0; i < 8; i++) {
      const ax = -140 + i * 40;
      cylinder(ax, cg + 6, cz - 140, 0.8, 1.0, 12, materials.arcadia_marble, { collide: true });
      box(ax + 20, cg + 12.2, cz - 140, 42, 1.2, 2.4, materials.arcadia_marble, { collide: false });
      if (i % 2 === 0) {
        // Royal market stall with gold trim.
        box(ax + 10, cg + 1.5, cz + 60, 6, 3, 5, materials.arcadia_marble);
        box(ax + 10, cg + 3.4, cz + 60, 7, 0.5, 6, materials.arcadia_gold, { collide: false });
      }
    }

    // Heart of Light (قلب النور) suspended over the Spire.
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(7.5, 1), glowGold);
    heart.position.copy(HEART_OF_LIGHT_POS);
    group.add(heart);
    const heartHalo = new THREE.Mesh(new THREE.TorusGeometry(13, 0.35, 8, 48), glowCyan);
    heartHalo.position.copy(HEART_OF_LIGHT_POS);
    heartHalo.rotation.x = Math.PI * 0.42;
    group.add(heartHalo);
    addVolumetricCone(cx, cg, cz, 18, 260, 0xf2d79f, 0.85, 41.2);
    addPointLight(HEART_OF_LIGHT_POS.x, HEART_OF_LIGHT_POS.y - 30, HEART_OF_LIGHT_POS.z, 0xf2d79f, 120, 480);
    animated.push((time) => {
      heart.rotation.y = time * 0.28;
      heartHalo.rotation.z = time * 0.36;
      heart.scale.setScalar(1 + Math.sin(time * 2.2) * 0.06);
    });

    // Grand Archive & Shadow Catacombs + false bookcase + secret vault.
    const ax = -180, az = 140, ag = terrain.heightAt(ax, az);
    addLandmark('grand_archive', 'q_mq28_title', ax, ag, az, 'arcadia');
    box(ax, ag + 0.5, az, 44, 1.0, 32, materials.arcadia_marble);
    for (let i = 0; i < 6; i++) {
      const px = ax - 18 + i * 7.2;
      cylinder(px, ag + 7, az - 13, 0.75, 0.9, 14, materials.arcadia_marble, { collide: true });
      cylinder(px, ag + 7, az + 13, 0.75, 0.9, 14, materials.arcadia_marble, { collide: true });
    }
    box(ax, ag + 14.6, az, 46, 1.6, 34, materials.arcadia_marble, { collide: false });
    const archiveDome = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      materials.arcadia_gold
    );
    archiveDome.position.set(ax, ag + 15.4, az);
    group.add(archiveDome);
    // Shadow Catacombs tunnel arches beneath the archive.
    for (let i = 0; i < 6; i++) {
      const tx = ax - 20 + i * 8;
      box(tx, ag - 6, az + 26, 2.0, 12, 2.0, materials.five_eyed_stone);
      box(tx, ag - 0.4, az + 26, 8, 1.2, 10, materials.five_eyed_stone, { collide: false });
    }
    const falseBookcase = box(ax - 10, ag + 3.5, az + 11.5, 7.5, 7, 1.4, materials.elora_timber);
    addSixthClue('arcadia', ax - 10, ag + 1.0, az + 8.0, 'q_sq081_title');
    clues[clues.length - 1].requiresBookcase = falseBookcase;
    addInteractable('jalal_vault', 'q_sq081_title', ax - 10, ag + 2.4, az + 13, 3.4, () => {
      falseBookcase.visible = false;
      return { type: 'secretReveal', id: 'jalal_secret_vault' };
    });

    // Spire & Fifth Gate leading to Or-Noor.
    const sx = 100, sz = -120, sg = terrain.heightAt(sx, sz);
    addLandmark('spire_fifth_gate', 'poi_heart_spire', sx, sg, sz, 'arcadia');
    cylinder(sx, sg + 45, sz, 6.5, 13, 90, materials.arcadia_marble, { collide: true, segments: 10 });
    const spireTip = new THREE.Mesh(new THREE.ConeGeometry(7.5, 24, 10), materials.arcadia_gold);
    spireTip.position.set(sx, sg + 102, sz);
    group.add(spireTip);
    const fifthGate = new THREE.Mesh(new THREE.TorusGeometry(8.5, 1.1, 10, 32), glowCyan);
    fifthGate.position.set(sx, sg + 10, sz + 14);
    group.add(fifthGate);
    signPlane(sx, sg + 20.5, sz + 14.2, 10, 4.0, materials.fifthGate);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      cylinder(sx + Math.cos(a) * 13, sg + 2.5, sz + 14 + Math.sin(a) * 13,
        0.7, 0.9, 5, materials.arcadia_gold, { collide: true });
    }
    addVolumetricCone(sx, sg, sz + 14, 8, 70, 0x7fe6ff, 0.9, 55.3);
    addPointLight(sx, sg + 10, sz + 18, 0x7fe6ff, 45, 60);
    animated.push((time) => { fifthGate.rotation.z = time * 0.12; });
    addInteractable('fifth_gate', 'q_mq39_title', sx, sg + 5, sz + 19, 5.0, () => {
      const keys = Object.values(state.gateKeys).filter(Boolean).length;
      state.subRealm = keys >= 4 ? 'or_noor' : null;
      return { type: 'fifthGate', unlocked: keys >= 4, keys, subRealm: state.subRealm };
    });

    // Or-Noor (المدينة المنسية): suspended stone streets, frozen rain & blue
    // memory silhouettes of vanished citizens (frozen rain via weather pool).
    const oy = 175;
    for (let i = 0; i < 8; i++) {
      const bx = sx - 42 + i * 12;
      const bz = sz - 55 + (i % 3) * 18;
      box(bx, oy + Math.sin(i * 1.2) * 8, bz, 10, 1.2, 6, materials.arcadia_marble, { collide: false });
      if (i % 2 === 0) {
        const silhouette = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.45, 1.7, 4, 8),
          createEchoBridgeMaterial(shared, { color: 0x7fe6ff, alpha: 0.7, solidify: 1 })
        );
        silhouette.position.set(bx, oy + 2 + Math.sin(i * 1.2) * 8, bz);
        group.add(silhouette);
      }
    }
    addPointLight(sx, oy + 12, sz - 30, 0x7fe6ff, 50, 90);
    addLandmark('or_noor', 'realm_ornoor', sx, oy, sz - 35, 'arcadia');
  }

  // -------------------------------------------------------------------------
  // Build all five kingdoms
  // -------------------------------------------------------------------------
  buildAshVillage();
  buildEasternForestAndCave();
  buildClocktowerAndLibrary();
  buildVarion();
  buildZahir();
  buildMiravel();
  buildArcadiaAndOrNoor();

  // Additional Temporal Echo-Bridge at the Arcadia chasm.
  {
    const bx = 260, bz = 220, bg = terrain.heightAt(bx, bz);
    const mat = createEchoBridgeMaterial(shared, { solidify: 0, alpha: 0.85 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 0.8, 5), mat);
    mesh.position.set(bx, bg + 2.5, bz);
    group.add(mesh);
    const collider = registerCollider(bx - 10, bg + 2.0, bz - 2.5, bx + 10, bg + 2.9, bz + 2.5,
      { kind: 'echo_bridge' });
    collider.active = false;
    echoBridges.push({ mesh, material: mat, collider, position: mesh.position.clone() });
  }

  // -------------------------------------------------------------------------
  // Runtime drivers: echo pulses, interactions, animation, preset & disposal
  // -------------------------------------------------------------------------
  function onEchoPulse(origin, radius = COMBAT.echoRadius) {
    const bridgeState = state.puzzles.temporalBridge;
    for (const bridge of echoBridges) {
      if (bridge.position.distanceTo(origin) <= radius + 16) {
        bridgeState.active = true;
        bridgeState.timer = COMBAT.echoBridgeDuration;
        bridge.collider.active = true;
      }
    }
  }

  function update(dt, time) {
    for (let i = 0; i < volumetrics.length; i++) volumetrics[i].uniforms.uTime.value = time;
    for (let i = 0; i < animated.length; i++) animated[i](time);

    const bridgeState = state.puzzles.temporalBridge;
    if (bridgeState.active) {
      bridgeState.timer -= dt;
      const solidify = clamp(bridgeState.timer / 2.0, 0, 1);
      for (const bridge of echoBridges) {
        bridge.material.uniforms.uSolidify.value = solidify;
        bridge.mesh.visible = solidify > 0.01;
      }
      if (bridgeState.timer <= 0) {
        bridgeState.active = false;
        for (const bridge of echoBridges) {
          bridge.collider.active = false;
          bridge.mesh.visible = false;
        }
      }
    }
    for (const puzzle of puzzles) {
      if (puzzle.solved() && puzzle.onSolve && !puzzle._didSolve) {
        puzzle._didSolve = true;
        puzzle.onSolve();
      }
    }
  }

  function findNearest(playerPos, range) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < interactables.length; i++) {
      const item = interactables[i];
      const d = item.position.distanceTo(playerPos);
      if (d <= Math.max(range, item.radius) && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    if (!best) return null;
    // Sixth World Clues are gated behind their environmental secrets.
    if (best.id === 'sixth_elora' && !state.bellRung) return null;
    return best;
  }

  function peekNearest(playerPos, range = COMBAT.interactRange) {
    const best = findNearest(playerPos, range);
    return best ? { labelKey: best.labelKey, id: best.id } : null;
  }

  function interactNearest(playerPos, range = COMBAT.interactRange) {
    const best = findNearest(playerPos, range);
    if (!best) return null;
    const result = best.onInteract();
    return result ? { ...result, labelKey: best.labelKey, id: best.id } : null;
  }

  function getStats() {
    return {
      colliders: colliders.length,
      interactables: interactables.length,
      landmarks: landmarks.length,
      campfires: campfires.length,
      clues: Object.values(state.sixthWorldClues).filter(Boolean).length,
      puzzles: puzzles.length
    };
  }

  function applyPreset(nextPreset) {
    const q = nextPreset.volumetricQuality;
    for (let i = 0; i < volumetrics.length; i++) {
      const base = volumetrics[i].userData.baseIntensity;
      volumetrics[i].uniforms.uIntensity.value = q === 0 ? 0.0 : (i % 3 <= q || q >= 3 ? base : 0.0);
    }
    for (let i = 0; i < dynamicLights.length; i++) {
      dynamicLights[i].visible = q > 0 || i % 2 === 0;
    }
  }

  function dispose() {
    scene.remove(group);
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && obj.material.dispose && !Object.values(materials).includes(obj.material)) {
        obj.material.dispose();
      }
    });
    for (const g of [glowCyan, glowGold, glowBlue, glowAmber, glowViolet, glowWater]) g.dispose();
  }

  return {
    group,
    state,
    colliders,
    interactables,
    landmarks,
    campfires,
    clues,
    puzzles,
    echoBridges,
    onEchoPulse,
    peekNearest,
    interactNearest,
    update,
    applyPreset,
    getStats,
    dispose
  };
}
