// ============================================================================
// src/world/architecture_puzzles.js — Procedural Five-Kingdom Landmarks,
// 5 Puzzle Archetypes, Sanctuary Campfires & 5 Hidden Sixth World Clues
// Every solid collider is registered in the shared SpatialHash grids.
// ============================================================================

import * as THREE from 'three';
import { attachStaticModel } from '../core/model_loader.js';
import { COMBAT, PALETTE, WORLD } from '../core/config.js';
import { PRNG, clamp } from '../core/math_noise.js';
import { t } from '../data/locale_ar.js';
import { createEchoBridgeMaterial, createVolumetricConeMaterial } from '../core/shaders_echo_fx.js';
import { HEART_OF_LIGHT_POS } from '../core/shaders_world.js';
import { getArchMaterials, getArchMaterialSet } from '../core/textures_architecture.js';

// World-scale box UVs (BoxGeometry has 4 verts per face in +X,-X,+Y,-Y,+Z,-Z order).
// Long horizontal beams rotate UVs 90 deg so vertical plank/grain lines follow length.
function scaleBoxUVs(geo, w, h, d, tileMeters = 3.2) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  const faceW = [d, d, w, w, w, w];
  const faceH = [h, h, d, d, h, h];
  for (let f = 0; f < 6; f++) {
    const fw = faceW[f], fh = faceH[f];
    const swap = fw > fh * 2.2;
    const su = (swap ? fh : fw) / tileMeters;
    const sv = (swap ? fw : fh) / tileMeters;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      const u = uv.getX(i), v = uv.getY(i);
      if (swap) uv.setXY(i, v * su, u * sv);
      else uv.setXY(i, u * su, v * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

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
  const _kbsLandmarks = [];
  const _kbsKeepCoords = [];
  const interactables = [];
  const landmarks = [];
  const campfires = [];
  const clues = [];
  const puzzles = [];
  const volumetrics = [];
  const echoBridges = [];
  const animated = [];
  const dynamicLights = [];
  const arch = getArchMaterials();
  const ARCH_SET = getArchMaterialSet();

  const glowCyan = makeGlowMaterial(0x7fe6ff, 2.4);
  const glowGold = makeGlowMaterial(0xf2d79f, 2.1, 0.7);
  const glowBlue = makeGlowMaterial(0x4aa8e8, 1.9);
  const glowAmber = makeGlowMaterial(0xff9b45, 2.6);
  const glowViolet = makeGlowMaterial(0x9a6bff, 1.8);
  const glowWater = makeGlowMaterial(0x2a7ea6, 0.9, 0.35);

  const state = {
    bellRung: false,
    gateKeys: { first: true, second: true, third: true, fourth: true },
    sixthWorldClues: { elora: false, varion: false, zahir: false, miravel: false, arcadia: false },
    puzzles: {
      fiveEyed: { rings: [0, 0, 0], solved: false },
      temporalBridge: { active: false, timer: 0 },
      solarPrism: { mirrors: [0, 0, 0], solved: false },
      acousticChimes: { sequence: [], solved: false },
      phaseTide: { presentWeight: 0, memoryWeight: 0, solved: false }
    },
    subRealm: null,
    finaleCompleted: false,
    discovered: new Set()
  };

  // KBS_ARCH_SAVE_V1: Visual sync hooks populated during world build (save/load & new-game reset)
  const _puzzleVisualSync = {
    fiveEyed: null,
    bell: null,
    solarPrism: null,
    phaseTide: null
  };
  let fiveEyedResonanceReset = null;
  let solarPrismPuzzleObj = null;
  let phaseTideCratesRef = null;

  // -------------------------------------------------------------------------
  // Collider registration across every overlapped SpatialHash cell
  // -------------------------------------------------------------------------
  function registerCollider(minX, minY, minZ, maxX, maxY, maxZ, meta = {}) {
    const collider = {
      minX, minY, minZ, maxX, maxY, maxZ,
      kind: meta.kind || 'solid',
      id: meta.id || null,
      walkable: meta.walkable === true,
      active: true
    };
    // KBS_OPEN_GATES_V1: allow free entry through kingdom gates/barriers/seals
    const _mk = String((meta && (meta.kind || meta.id || meta.gate || meta.label)) || '');
    if ((meta && (meta.locked || meta.isGate || meta.gate)) || /gate|barrier|seal|door|portcullis|block/i.test(_mk)) {
      collider.active = false;
    }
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
    _kbsLandmarks.push({ id, nameKey, x, y, z, kingdom });
    landmarks.push({ id, nameKey, position: new THREE.Vector3(x, y, z), kingdom });
    state.discovered.add(id);
  }

  function addVolumetricCone(x, y, z, radius, height, color, intensity, seed) {
    const material = createVolumetricConeMaterial({
      color, intensity: 0.0, seed, fadeRange: 90, fogDensity: shared.uFogDensity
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
    const geo = new THREE.BoxGeometry(w, h, d);
    const tileMeters = options.tileMeters || (ARCH_SET.has(mat) ? 3.2 : 0);
    if (tileMeters > 0) {
      scaleBoxUVs(geo, w, h, d, tileMeters);
      if (options.roofUV) {
        // On top/bottom faces V must run down the slope (local X) for thatch/shingles.
        const uv = geo.attributes.uv;
        const su = d / tileMeters, sv = w / tileMeters;
        for (let f = 2; f <= 3; f++) {
          const o = f * 4;
          uv.setXY(o, 0, sv);
          uv.setXY(o + 1, su, sv);
          uv.setXY(o + 2, 0, 0);
          uv.setXY(o + 3, su, 0);
        }
        uv.needsUpdate = true;
      }
    }
    const mesh = new THREE.Mesh(geo, mat);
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
        { kind: options.kind || 'building', id: options.id || null, walkable: options.walkable === true });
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

  function buildGablePrismGeo(halfW, sideH, peakH, halfD, tileMeters = 3.2) {
    const pos = [];
    const nor = [];
    const uv = [];
    const s = 1 / tileMeters;
    function tri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, u0, v0, u1, v1, u2, v2) {
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uv.push(u0, v0, u1, v1, u2, v2);
    }
    // Front (+Z)
    tri(-halfW, 0, halfD,  halfW, 0, halfD,  halfW, sideH, halfD,  0, 0, 1,
      -halfW * s, 0,  halfW * s, 0,  halfW * s, sideH * s);
    tri(-halfW, 0, halfD,  halfW, sideH, halfD,  -halfW, sideH, halfD,  0, 0, 1,
      -halfW * s, 0,  halfW * s, sideH * s,  -halfW * s, sideH * s);
    tri(-halfW, sideH, halfD,  halfW, sideH, halfD,  0, peakH, halfD,  0, 0, 1,
      -halfW * s, sideH * s,  halfW * s, sideH * s,  0, peakH * s);
    // Back (-Z)
    tri(halfW, 0, -halfD,  -halfW, 0, -halfD,  -halfW, sideH, -halfD,  0, 0, -1,
      halfW * s, 0,  -halfW * s, 0,  -halfW * s, sideH * s);
    tri(halfW, 0, -halfD,  -halfW, sideH, -halfD,  halfW, sideH, -halfD,  0, 0, -1,
      halfW * s, 0,  -halfW * s, sideH * s,  halfW * s, sideH * s);
    tri(halfW, sideH, -halfD,  -halfW, sideH, -halfD,  0, peakH, -halfD,  0, 0, -1,
      halfW * s, sideH * s,  -halfW * s, sideH * s,  0, peakH * s);
    // Right (+X)
    tri(halfW, 0, halfD,  halfW, 0, -halfD,  halfW, sideH, -halfD,  1, 0, 0,
      halfD * s, 0,  -halfD * s, 0,  -halfD * s, sideH * s);
    tri(halfW, 0, halfD,  halfW, sideH, -halfD,  halfW, sideH, halfD,  1, 0, 0,
      halfD * s, 0,  -halfD * s, sideH * s,  halfD * s, sideH * s);
    // Left (-X)
    tri(-halfW, 0, -halfD,  -halfW, 0, halfD,  -halfW, sideH, halfD,  -1, 0, 0,
      -halfD * s, 0,  halfD * s, 0,  halfD * s, sideH * s);
    tri(-halfW, 0, -halfD,  -halfW, sideH, halfD,  -halfW, sideH, -halfD,  -1, 0, 0,
      -halfD * s, 0,  halfD * s, sideH * s,  -halfD * s, sideH * s);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geo;
  }

  function gableRoof(x, baseY, z, w, h, d, mat, opts = {}) {
    const parent = opts.parent || null;
    const addPart = (px, py, pz, pw, ph, pd, pmat, popts = {}) => {
      if (parent) return localBox(parent, px, py, pz, pw, ph, pd, pmat, popts);
      return box(px, py, pz, pw, ph, pd, pmat, Object.assign({ collide: false }, popts));
    };

    const slope = Math.hypot(w * 0.5, h);
    const angle = Math.atan2(h, w * 0.5);
    addPart(x - w * 0.25, baseY + h * 0.5, z, slope, 0.34, d, mat, { rotZ: angle, roofUV: true, tileMeters: 2.6 });
    addPart(x + w * 0.25, baseY + h * 0.5, z, slope, 0.34, d, mat, { rotZ: -angle, roofUV: true, tileMeters: 2.6 });

    // Ridge cap beam & overhanging eave fascia boards.
    addPart(x, baseY + h + 0.11, z, 0.46, 0.28, d + 0.44, arch.woodDark, { tileMeters: 2.2 });
    addPart(x - w * 0.5, baseY + 0.02, z, 0.20, 0.28, d + 0.24, arch.woodTrim);
    addPart(x + w * 0.5, baseY + 0.02, z, 0.20, 0.28, d + 0.24, arch.woodTrim);

    // Front & back angled bargeboards.
    const bargeZ = d * 0.5 + 0.05;
    for (let side = -1; side <= 1; side += 2) {
      addPart(x - w * 0.25, baseY + h * 0.5 - 0.02, z + side * bargeZ, slope + 0.20, 0.28, 0.14, arch.woodDark, { rotZ: angle });
      addPart(x + w * 0.25, baseY + h * 0.5 - 0.02, z + side * bargeZ, slope + 0.20, 0.28, 0.14, arch.woodDark, { rotZ: -angle });
    }

    // Solid enclosed gable prism (seals the hollow triangle under every gable roof).
    const halfW = opts.wallW ? opts.wallW * 0.5 : Math.min(w * 0.43, w * 0.5 - 0.55);
    const halfD = opts.wallD ? opts.wallD * 0.5 : Math.max(1.2, d * 0.5 - 0.62);
    const peakH = Math.max(0.4, h - 0.10);
    const sideH = Math.max(0.06, h * (1 - halfW / (w * 0.5)) - 0.10);
    const gableGeo = buildGablePrismGeo(halfW, sideH, peakH, halfD, 3.0);
    const gableMesh = new THREE.Mesh(gableGeo, opts.wallMat || arch.planks);
    gableMesh.position.set(x, baseY - 0.02, z);
    gableMesh.castShadow = true;
    gableMesh.receiveShadow = true;
    (parent || group).add(gableMesh);

    // Half-timber gable framing & warm attic window.
    for (let side = -1; side <= 1; side += 2) {
      const fz = z + side * (halfD + 0.05);
      addPart(x, baseY + sideH + 0.02, fz, halfW * 2 + 0.10, 0.22, 0.12, arch.woodDark);
      const kingH = Math.max(0.4, peakH - sideH - 0.14);
      addPart(x, baseY + sideH + kingH * 0.5, fz, 0.20, kingH, 0.12, arch.woodDark);
      if (kingH > 1.35) {
        const collarY = baseY + sideH + kingH * 0.46;
        const collarW = halfW * 2 * (1 - ((collarY - baseY) / h)) * 0.92;
        if (collarW > 1.2) {
          addPart(x, collarY, fz, collarW, 0.16, 0.12, arch.woodDark);
        }
        if (side === 1) {
          const ventY = baseY + sideH + kingH * 0.42;
          addPart(x, ventY, fz + 0.04, 0.78, 0.78, 0.12, arch.woodDark);
          addPart(x, ventY, fz + 0.07, 0.52, 0.52, 0.08, glowGold, { castShadow: false });
          addPart(x, ventY, fz + 0.10, 0.56, 0.07, 0.06, arch.woodDark, { castShadow: false });
          addPart(x, ventY, fz + 0.10, 0.07, 0.56, 0.06, arch.woodDark, { castShadow: false });
        }
      }
    }

    // Exposed rafter tails tucked under the eaves.
    const rafterCount = Math.max(3, Math.min(7, Math.floor(d / 1.9)));
    for (let i = 0; i < rafterCount; i++) {
      const rz = z - (d * 0.42) + (i / Math.max(1, rafterCount - 1)) * (d * 0.84);
      addPart(x - w * 0.5 + 0.24, baseY + 0.08, rz, 0.55, 0.14, 0.14, arch.woodDark, { rotZ: angle });
      addPart(x + w * 0.5 - 0.24, baseY + 0.08, rz, 0.55, 0.14, 0.14, arch.woodDark, { rotZ: -angle });
    }
  }

  // -------------------------------------------------------------------------
  // Architectural detail helpers: fresh geometries, no colliders, local groups
  // -------------------------------------------------------------------------
  function localBox(parent, x, y, z, w, h, d, mat, opts = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    scaleBoxUVs(geo, w, h, d, opts.tileMeters || 3.2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (opts.rotX) mesh.rotation.x = opts.rotX;
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    if (opts.rotZ) mesh.rotation.z = opts.rotZ;
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = opts.receiveShadow !== false;
    parent.add(mesh);
    return mesh;
  }

  // Planked timber door with iron straps/ring, jambs, lintel & stone threshold.
  // Local +Z faces outward from the wall; yBase is floor/plinth top.
  function addDoorway(x, yBase, z, rotY, width = 1.7, height = 2.7, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, yBase, z);
    g.rotation.y = rotY;
    group.add(g);
    const frameMat = opts.stoneFrame ? arch.stone : arch.woodTrim;

    localBox(g, 0, height * 0.5, -0.02, width + 0.08, height + 0.04, 0.1, arch.recess,
      { castShadow: false, receiveShadow: false });
    localBox(g, 0, height * 0.5 + 0.02, 0.0, width, height, 0.1, arch.planks, { tileMeters: 2.3 });
    for (const fy of [0.2, 0.5, 0.8]) {
      localBox(g, 0, height * fy, 0.06, width - 0.14, 0.085, 0.03, arch.darkIron, { castShadow: false });
    }
    // Ring handle + boss plate.
    localBox(g, width * 0.3, height * 0.46, 0.068, 0.09, 0.09, 0.03, arch.darkIron, { castShadow: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.016, 6, 14), arch.darkIron);
    ring.position.set(width * 0.3, height * 0.43, 0.095);
    ring.castShadow = false;
    g.add(ring);

    // Jambs, lintel and projecting stone doorstep (no collider: never snags player).
    localBox(g, -(width * 0.5 + 0.1), height * 0.5, 0.05, 0.2, height + 0.06, 0.22, frameMat);
    localBox(g, width * 0.5 + 0.1, height * 0.5, 0.05, 0.2, height + 0.06, 0.22, frameMat);
    localBox(g, 0, height + 0.12, 0.08, width + 0.72, 0.24, 0.3, frameMat);
    localBox(g, 0, -0.075, 0.28, width + 0.62, 0.18, 0.64, arch.stone, { castShadow: false });
    if (opts.stepDrop && opts.stepDrop > 0.15) {
      const drop = opts.stepDrop;
      for (let s = 1; s <= 2; s++) {
        const topY = 0.015 - (drop * s) / 3;
        const h = drop + 0.3;
        localBox(g, 0, topY - h * 0.5, 0.35 + s * 0.42, width + 0.5 + s * 0.16, h, 0.56, arch.stone,
          { castShadow: false });
      }
    }

    if (opts.transom) {
      localBox(g, 0, height + 0.44, 0.02, width * 0.72 + 0.14, 0.42, 0.08, arch.woodTrim);
      localBox(g, 0, height + 0.44, 0.06, width * 0.72, 0.3, 0.03, arch.lanternGlass,
        { castShadow: false, receiveShadow: false });
      localBox(g, 0, height + 0.44, 0.08, 0.05, 0.3, 0.04, arch.woodTrim, { castShadow: false });
    }
    return g;
  }

  // Mullioned 4-pane warm amber window with open timber shutters (never a solid glow slab).
  // yCenter is window center; local +Z faces outward.
  function addWindow(x, yCenter, z, rotY, w = 1.4, h = 1.25, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, yCenter, z);
    g.rotation.y = rotY;
    group.add(g);
    const frameMat = opts.stoneFrame ? arch.stone : arch.woodTrim;
    const mullionMat = opts.ironMullions ? arch.darkIron : arch.woodTrim;

    localBox(g, 0, 0, -0.005, w + 0.04, h + 0.04, 0.04, arch.recess,
      { castShadow: false, receiveShadow: false });

    // 4 separate glass panes separated by mullions so crossbars read dark.
    const pw = (w - 0.06) * 0.5;
    const ph = (h - 0.06) * 0.5;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        localBox(g, sx * (0.03 + pw * 0.5), sy * (0.03 + ph * 0.5), 0.03, pw, ph, 0.03, arch.lanternGlass,
          { castShadow: false, receiveShadow: false });
      }
    }
    localBox(g, 0, 0, 0.06, 0.06, h, 0.06, mullionMat, { castShadow: false });
    localBox(g, 0, 0, 0.06, w, 0.06, 0.06, mullionMat, { castShadow: false });

    // Frame jambs, header, protruding sill.
    localBox(g, -(w * 0.5 + 0.06), 0, 0.04, 0.12, h + 0.24, 0.16, frameMat);
    localBox(g, w * 0.5 + 0.06, 0, 0.04, 0.12, h + 0.24, 0.16, frameMat);
    localBox(g, 0, h * 0.5 + 0.065, 0.045, w + 0.36, 0.13, 0.18, frameMat);
    localBox(g, 0, -h * 0.5 - 0.055, 0.09, w + 0.44, 0.11, 0.3, opts.stoneFrame ? arch.stone : arch.woodTrim,
      { castShadow: false });

    if (opts.shutters !== false) {
      const panelW = w * 0.46;
      const panelH = h + 0.06;
      const pivotL = new THREE.Group();
      pivotL.position.set(-(w * 0.5 + 0.13), 0, 0.09);
      pivotL.rotation.y = -2.82;
      g.add(pivotL);
      localBox(pivotL, panelW * 0.5, 0, 0, panelW, panelH, 0.045, arch.woodDark, { tileMeters: 1.6 });

      const pivotR = new THREE.Group();
      pivotR.position.set(w * 0.5 + 0.13, 0, 0.09);
      pivotR.rotation.y = 2.82;
      g.add(pivotR);
      localBox(pivotR, -panelW * 0.5, 0, 0, panelW, panelH, 0.045, arch.woodDark, { tileMeters: 1.6 });
    }
    return g;
  }

  // Wrought-iron hanging lantern on a wall arm. Local +Z points away from wall.
  function addHangingLantern(x, y, z, rotY, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    group.add(g);

    localBox(g, 0, 0, 0.02, 0.18, 0.34, 0.04, arch.darkIron, { castShadow: false });
    localBox(g, 0, 0.08, 0.32, 0.045, 0.045, 0.64, arch.darkIron, { castShadow: false });
    localBox(g, 0, -0.01, 0.29, 0.03, 0.46, 0.03, arch.darkIron,
      { rotX: Math.atan2(0.42, 0.18), castShadow: false });
    localBox(g, 0, -0.07, 0.58, 0.025, 0.3, 0.025, arch.darkIron, { castShadow: false });

    // Stepped iron cap & base with amber glass core & corner cage bars.
    localBox(g, 0, -0.22, 0.58, 0.24, 0.045, 0.24, arch.darkIron, { castShadow: false });
    localBox(g, 0, -0.185, 0.58, 0.17, 0.03, 0.17, arch.darkIron, { castShadow: false });
    localBox(g, 0, -0.58, 0.58, 0.22, 0.05, 0.22, arch.darkIron, { castShadow: false });
    localBox(g, 0, -0.4, 0.58, 0.15, 0.3, 0.15, arch.lanternGlass,
      { castShadow: false, receiveShadow: false });
    for (const cx of [-0.078, 0.078]) {
      for (const cz of [-0.078, 0.078]) {
        localBox(g, cx, -0.4, 0.58 + cz, 0.022, 0.3, 0.022, arch.darkIron, { castShadow: false });
      }
    }

    if (opts.light) {
      const s = Math.sin(rotY), c = Math.cos(rotY);
      addPointLight(x + s * 0.78, y - 0.4, z + c * 0.78, 0xffb066, opts.intensity || 4.0, opts.distance || 10);
    }
    return g;
  }

  // Corner posts + bottom & top belt plates on all 4 walls of a timber building.
  function addTimberFraming(x, yBase, z, w, h, d, mat = arch.woodDark, midY = 0) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(x + sx * w * 0.5, yBase + h * 0.5, z + sz * d * 0.5, 0.26, h, 0.26, mat,
          { collide: false, tileMeters: 2.4 });
      }
    }
    // Back bottom sill only on rear; front uses the projecting stone doorstep.
    box(x, yBase + 0.08, z - (d * 0.5 + 0.03), w + 0.26, 0.16, 0.16, arch.woodTrim, { collide: false });
    for (const sz of [-1, 1]) {
      box(x, yBase + h - 0.11, z + sz * (d * 0.5 + 0.03), w + 0.3, 0.22, 0.18, mat,
        { collide: false, tileMeters: 2.4 });
    }
    for (const sx of [-1, 1]) {
      box(x + sx * (w * 0.5 + 0.03), yBase + 0.08, z, 0.16, 0.16, d + 0.26, arch.woodTrim,
        { collide: false });
      box(x + sx * (w * 0.5 + 0.03), yBase + h - 0.11, z, 0.18, 0.22, d + 0.3, mat,
        { collide: false, tileMeters: 2.4 });
    }
    if (midY > 0) {
      for (const sz of [-1, 1]) {
        box(x, yBase + midY, z + sz * (d * 0.5 + 0.03), w + 0.26, 0.16, 0.16, mat,
          { collide: false, tileMeters: 2.4 });
      }
      for (const sx of [-1, 1]) {
        box(x + sx * (w * 0.5 + 0.03), yBase + midY, z, 0.16, 0.16, d + 0.26, mat,
          { collide: false, tileMeters: 2.4 });
      }
    }
  }

  // Directional village timber signpost with arrow boards.
  function addSignpost(x, z, opts = {}) {
    const y = terrain.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = opts.rotY || 0;
    group.add(g);

    localBox(g, 0, 0.15, 0, 0.5, 0.3, 0.5, arch.stone, { castShadow: false });
    localBox(g, 0, 1.65, 0, 0.22, 3.3, 0.22, arch.woodDark, { tileMeters: 2.0 });
    localBox(g, 0, 3.32, 0, 0.28, 0.1, 0.28, arch.woodTrim);

    const boards = opts.boards || [
      { y: 2.92, yaw: 0.75, dir: 1 },
      { y: 2.54, yaw: -1.15, dir: 1 },
      { y: 2.16, yaw: 2.65, dir: 1 }
    ];
    for (let i = 0; i < boards.length; i++) {
      const b = boards[i];
      const bg = new THREE.Group();
      bg.position.set(0, b.y, 0);
      bg.rotation.y = b.yaw;
      g.add(bg);
      const dir = b.dir || 1;
      localBox(bg, dir * 0.52, 0, 0.13, 1.15, 0.22, 0.055, arch.planks, { tileMeters: 1.6 });
      localBox(bg, dir * 1.13, 0, 0.13, 0.1, 0.26, 0.06, arch.woodTrim);
      localBox(bg, 0, 0, 0.16, 0.06, 0.06, 0.03, arch.darkIron, { castShadow: false });
    }
    return g;
  }

  // Single merged ground-hugging dirt path mesh for all village routes.
  function addVillagePaths(routes) {
    const positions = [];
    const uvs = [];
    const indices = [];
    let vOffset = 0;
    for (let r = 0; r < routes.length; r++) {
      const route = routes[r];
      const raw = route.points;
      const halfW = (route.width || 2.6) * 0.5;
      const cum = [0];
      for (let i = 1; i < raw.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
      }
      const total = cum[cum.length - 1];
      if (total < 0.5) continue;
      const steps = Math.max(2, Math.ceil(total / 2.2));
      const centers = [];
      let seg = 0;
      for (let s = 0; s <= steps; s++) {
        const target = (s / steps) * total;
        while (seg < raw.length - 2 && cum[seg + 1] < target) seg++;
        const segLen = cum[seg + 1] - cum[seg] || 1;
        const t = clamp((target - cum[seg]) / segLen, 0, 1);
        centers.push([
          raw[seg][0] + (raw[seg + 1][0] - raw[seg][0]) * t,
          raw[seg][1] + (raw[seg + 1][1] - raw[seg][1]) * t
        ]);
      }
      const baseIndex = vOffset;
      const lift = 0.055 + r * 0.004;
      for (let s = 0; s <= steps; s++) {
        const prev = centers[Math.max(0, s - 1)];
        const next = centers[Math.min(steps, s + 1)];
        let tx = next[0] - prev[0], tz = next[1] - prev[1];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const px = -tz, pz = tx;
        const cx = centers[s][0], cz = centers[s][1];
        const v = ((s / steps) * total) / 3.2;
        const wL = halfW + Math.sin(s * 1.7 + r) * 0.14;
        const wR = halfW + Math.cos(s * 1.3 + r) * 0.14;
        const lx = cx + px * wL, lz = cz + pz * wL;
        const rx = cx - px * wR, rz = cz - pz * wR;
        positions.push(lx, terrain.heightAt(lx, lz) + lift, lz);
        positions.push(cx, terrain.heightAt(cx, cz) + lift, cz);
        positions.push(rx, terrain.heightAt(rx, rz) + lift, rz);
        const uSpan = (wL + wR) / 3.2;
        uvs.push(0, v, uSpan * (wL / (wL + wR)), v, uSpan, v);
        if (s < steps) {
          const a = baseIndex + s * 3;
          indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
          indices.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
        }
      }
      vOffset += (steps + 1) * 3;
    }
    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, arch.path);
    mesh.name = 'KBS_VillageDirtPaths';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  // -------------------------------------------------------------------------
  // Sanctuary Campfires (fast travel & rest points across all 5 kingdoms)
  // -------------------------------------------------------------------------
  function addCampfire(id, x, z, kingdom) {
    _kbsKeepCoords.push({ x, z }); // campfire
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
    _kbsKeepCoords.push({ x, z }); // clue
    const shard = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 0.85, 2.2, 6), glowCyan);
    shard.position.set(x, y + 1.3, z);
    shard.rotation.z = 0.12;
    group.add(shard);
    const cone = addVolumetricCone(x, y + 0.3, z, 2.2, 12, 0x7fe6ff, 0.45, x * 0.02);
    const entry = {
      id: `sixth_${kingdom}`,
      kingdom,
      hintKey,
      position: new THREE.Vector3(x, y, z),
      mesh: shard,
      cone,
      collected: false
    };
    clues.push(entry);
    addInteractable(entry.id, 'item_sixth_shard', x, y + 1.0, z, 3.2, () => {
      if (entry.collected) return null;
      entry.collected = true;
      state.sixthWorldClues[kingdom] = true;
      shard.visible = false;
      if (cone) cone.visible = false;
      const count = Object.values(state.sixthWorldClues).filter(Boolean).length;
      return { type: 'sixthClue', kingdom, count, message: t('hud_sixth_clue', { count }) };
    });
    return entry;
  }

  // -------------------------------------------------------------------------
  // 1. ELORA — Ash Village, Eastern Forest, Five-Eyed Portal, Clocktower, Library
  // -------------------------------------------------------------------------
  const sharedSmokeGeo = new THREE.IcosahedronGeometry(0.32, 1);

  function addChimneySmoke(x, y, z, colorHex = 0xcfd6e2, speed = 0.28, rise = 3.4) {
    const puffs = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex, roughness: 1.0, metalness: 0.0,
        transparent: true, opacity: 0.22, depthWrite: false
      });
      const m = new THREE.Mesh(sharedSmokeGeo, mat);
      m.position.set(x, y, z);
      m.castShadow = false;
      m.receiveShadow = false;
      group.add(m);
      puffs.push({ mesh: m, mat, phase: i * 0.25 });
    }
    animated.push((time) => {
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        const t = (time * speed + p.phase) % 1;
        p.mesh.position.set(
          x + Math.sin(time * 0.9 + i * 1.7) * 0.35 + t * 0.75,
          y + t * rise,
          z + Math.cos(time * 0.7 + i * 1.3) * 0.25 + t * 0.35
        );
        p.mesh.scale.setScalar(0.45 + t * 1.35);
        p.mat.opacity = Math.sin(t * Math.PI) * 0.25;
      }
    });
  }

  function addPorchAwning(x, yBase, zFront, width, roofY, depth = 1.45, mat = arch.thatch) {
    const hw = width * 0.5;
    box(x - hw, yBase + (roofY - yBase) * 0.5, zFront + depth - 0.12, 0.22, roofY - yBase, 0.22, arch.woodDark, { collide: false });
    box(x + hw, yBase + (roofY - yBase) * 0.5, zFront + depth - 0.12, 0.22, roofY - yBase, 0.22, arch.woodDark, { collide: false });
    box(x, roofY - 0.08, zFront + depth - 0.12, width + 0.35, 0.18, 0.20, arch.woodDark, { collide: false });
    box(x, roofY + 0.20, zFront + depth * 0.5, width + 0.65, 0.22, depth + 0.45, mat, { rotX: 0.26, collide: false, roofUV: true, tileMeters: 2.2 });
  }

  function addWindowPlanter(x, y, z, rotY = 0, w = 1.35) {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.rotation.y = rotY;
    localBox(p, 0, 0, 0.18, w, 0.28, 0.32, arch.woodDark);
    localBox(p, 0, 0.15, 0.18, w - 0.14, 0.10, 0.22, arch.stone);
    for (let i = -1; i <= 1; i++) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), i === 0 ? glowGold : materials.elora_timber);
      bush.position.set(i * (w * 0.28), 0.24, 0.18);
      bush.scale.set(1.2, 0.85, 0.9);
      p.add(bush);
    }
    group.add(p);
  }

  function addFirewoodStack(x, y, z, rotY = 0) {
    const stack = new THREE.Group();
    stack.position.set(x, y, z);
    stack.rotation.y = rotY;
    localBox(stack, -0.78, 0.45, 0, 0.10, 0.90, 0.55, arch.woodDark);
    localBox(stack,  0.78, 0.45, 0, 0.10, 0.90, 0.55, arch.woodDark);
    localBox(stack, 0, 0.94, 0, 1.75, 0.08, 0.68, arch.woodTrim, { rotX: 0.12 });
    const logGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.52, 6);
    logGeo.rotateX(Math.PI * 0.5);
    for (let row = 0; row < 4; row++) {
      const count = 6 - (row % 2);
      for (let i = 0; i < count; i++) {
        const log = new THREE.Mesh(logGeo, arch.woodDark);
        log.position.set((i - (count - 1) * 0.5) * 0.21, 0.12 + row * 0.16, 0);
        log.castShadow = true;
        log.receiveShadow = true;
        stack.add(log);
      }
    }
    group.add(stack);
  }

  function addVillagerCottage(x, z, rotY = 0, w = 8.4, h = 3.4, d = 6.8) {
    const g = terrain.heightAt(x, z);
    const rotRight = Math.abs(Math.sin(rotY)) > 0.7;
    const colW = rotRight ? d : w;
    const colD = rotRight ? w : d;
    registerCollider(x - colW * 0.52, g - 1, z - colD * 0.52, x + colW * 0.52, g + h + 3.2, z + colD * 0.52, { kind: 'cottage' });

    const wrapper = new THREE.Group();
    wrapper.position.set(x, g, z);
    wrapper.rotation.y = rotY;
    group.add(wrapper);

    const visual = new THREE.Group();
    wrapper.add(visual);

    localBox(visual, 0, 0.4, 0, w + 0.5, 0.8, d + 0.5, arch.stone);
    localBox(visual, 0, 0.8 + h * 0.5, 0, w, h, d, arch.planks);
    gableRoof(0, 0.8 + h - 0.05, 0, w + 1.4, 2.7, d + 1.2, arch.thatch, { parent: visual, wallW: w, wallD: d });
    localBox(visual, -w * 0.30, 0.8 + h + 1.1, -d * 0.22, 0.95, 2.8, 0.95, arch.stone);
    localBox(visual, -w * 0.30, 0.8 + h + 2.55, -d * 0.22, 1.22, 0.22, 1.22, arch.stone);
    localBox(visual, 1.6, 0.8 + 1.15, d * 0.5 + 0.04, 1.45, 2.3, 0.14, arch.woodDark);
    localBox(visual, -1.9, 0.8 + 1.75, d * 0.5 + 0.04, 1.25, 1.05, 0.12, arch.woodDark);
    localBox(visual, -1.9, 0.8 + 1.75, d * 0.5 + 0.07, 0.98, 0.80, 0.08, glowGold, { castShadow: false });
    localBox(visual, -1.9, 0.8 + 1.75, d * 0.5 + 0.10, 1.02, 0.07, 0.06, arch.woodDark, { castShadow: false });
    localBox(visual, -1.9, 0.8 + 1.75, d * 0.5 + 0.10, 0.07, 0.84, 0.06, arch.woodDark, { castShadow: false });
    localBox(visual, w * 0.5 + 0.04, 0.8 + 1.75, 0, 0.12, 1.05, 1.25, arch.woodDark);
    localBox(visual, w * 0.5 + 0.07, 0.8 + 1.75, 0, 0.08, 0.80, 0.98, glowGold, { castShadow: false });
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sz = -1; sz <= 1; sz += 2) {
        localBox(visual, sx * (w * 0.5 + 0.02), 0.8 + h * 0.5, sz * (d * 0.5 + 0.02), 0.24, h, 0.24, arch.woodDark);
      }
    }

    attachStaticModel(wrapper, 'house', h + 3.4, 0, () => {
      visual.visible = false;
    });
  }

  function buildAshVillage() {
    const cx = -1220, cz = -340, g = terrain.heightAt(cx, cz);
    addLandmark('ash_village', 'poi_ash_village', cx, g, cz, 'elora');
    addCampfire('campfire_ash', cx + 5, cz - 20, 'elora');

    // Nader's cottage: stone plinth, timber walls, thatched gable roof, hearth.
    const nx = -1180, nz = -350, ng = terrain.heightAt(nx, nz);
    box(nx, ng + 0.45, nz, 10.5, 0.9, 8.5, arch.stone);
    box(nx, ng + 2.7, nz, 10, 3.7, 8, arch.planks);
    gableRoof(nx, ng + 4.5, nz, 11.6, 3.3, 9.2, arch.thatch, { wallW: 10, wallD: 8 });
    addChimneySmoke(nx - 3.2, ng + 7.8, nz - 2.2, 0xd8dfe8, 0.26, 3.6);
    addPorchAwning(nx + 2.6, ng + 0.9, nz + 4.02, 2.3, ng + 3.65, 1.35, arch.thatch);
    addWindowPlanter(nx - 3.2, ng + 1.72, nz + 4.02, 0, 1.45);
    addFirewoodStack(nx + 5.38, ng, nz + 1.85, Math.PI * 0.5);
    box(nx - 3.2, ng + 5.8, nz - 2.2, 1.1, 3.4, 1.1, arch.stone, { collide: false });
    box(nx - 3.2, ng + 7.56, nz - 2.2, 1.42, 0.24, 1.42, arch.stone, { collide: false });
    addTimberFraming(nx, ng + 0.85, nz, 10, 3.7, 8);
    addDoorway(nx + 2.6, ng + 0.9, nz + 4.01, 0, 1.6, 2.6, { stepDrop: 0.9 });
    addWindow(nx - 3.2, ng + 2.5, nz + 4.01, 0, 1.4, 1.2);
    addWindow(nx + 5.01, ng + 2.5, nz - 0.4, Math.PI * 0.5, 1.3, 1.15);
    addWindow(nx - 5.01, ng + 2.5, nz - 0.4, -Math.PI * 0.5, 1.3, 1.15);
    addHangingLantern(nx + 4.25, ng + 3.25, nz + 4.01, 0, { light: true, intensity: 4.2, distance: 10 });
    addInteractable('nader_cottage', 'hud_examine', nx + 2.6, ng + 1.6, nz + 4.3, 3.2,
      () => ({ type: 'story', id: 'SCENE_01_ASH_VILLAGE' }));

    // Rayan's cluttered invention workshop: steam pipes & clockwork contraptions.
    const rx = -1265, rz = -305, rg = terrain.heightAt(rx, rz);
    box(rx, rg + 0.4, rz, 11.5, 0.8, 9.5, arch.stone);
    box(rx, rg + 2.9, rz, 11, 4.2, 9, arch.planks);
    gableRoof(rx, rg + 5.0, rz, 12.2, 2.8, 10, arch.thatch, { wallW: 11, wallD: 9 });
    addChimneySmoke(rx - 4.5, rg + 7.9, rz - 3.2, 0xcbe8f5, 0.36, 3.2);
    addPorchAwning(rx + 1.0, rg + 0.8, rz + 4.52, 2.2, rg + 3.55, 1.30, arch.thatch);
    addWindowPlanter(rx - 2.9, rg + 1.75, rz + 4.52, 0, 1.35);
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
    addTimberFraming(rx, rg + 0.8, rz, 11, 4.2, 9);
    addDoorway(rx + 1.0, rg + 0.8, rz + 4.51, 0, 1.5, 2.5, { stepDrop: 0.8 });
    addWindow(rx - 2.9, rg + 2.5, rz + 4.51, 0, 1.3, 1.1);
    addWindow(rx - 5.51, rg + 2.6, rz + 1.2, -Math.PI * 0.5, 1.2, 1.1);
    addHangingLantern(rx - 0.83, rg + 3.25, rz + 4.51, 0, { light: true, intensity: 4.0, distance: 11 });
    addInteractable('rayan_workshop', 'hud_talk', rx + 1.2, rg + 1.6, rz + 5.2, 3.4,
      () => ({ type: 'npc', id: 'char_rayan' }));

    // Abu Salim's Tavern — native RTL Arabic sign حانة أبي سليم via t().
    const tx = -1148, tz = -262, tg = terrain.heightAt(tx, tz);
    box(tx, tg + 0.5, tz, 14, 1.0, 10, arch.stone);
    box(tx, tg + 3.3, tz, 13.5, 4.6, 9.5, arch.planks);
    gableRoof(tx, tg + 5.6, tz, 15, 3.6, 10.8, arch.thatch, { wallW: 13.5, wallD: 9.5 });
    box(tx - 4.6, tg + 6.9, tz - 2.4, 1.25, 4.2, 1.25, arch.stone, { collide: false });
    box(tx - 4.6, tg + 9.05, tz - 2.4, 1.56, 0.26, 1.56, arch.stone, { collide: false });
    addChimneySmoke(tx - 4.6, tg + 9.25, tz - 2.4, 0xd9d4cc, 0.24, 4.2);
    box(tx, tg + 5.55, tz + 5.25, 10.4, 0.24, 2.2, arch.thatch, { rotX: 0.24, collide: false, roofUV: true, tileMeters: 2.2 });
    box(tx - 4.5, tg + 2.7, tz + 5.2, 0.35, 5.4, 0.35, arch.woodDark, { collide: false });
    box(tx + 4.5, tg + 2.7, tz + 5.2, 0.35, 5.4, 0.35, arch.woodDark, { collide: false });
    box(tx, tg + 5.35, tz + 5.2, 9.6, 0.3, 0.32, arch.woodDark, { collide: false, tileMeters: 2.4 });
    addTimberFraming(tx, tg + 1.0, tz, 13.5, 4.6, 9.5);
    signPlane(tx, tg + 5.1, tz + 5.65, 6.2, 2.3, materials.tavern);
    // Hanging sign bracket & side sign so it reads from the village square.
    signPlane(tx + 7.15, tg + 4.4, tz, 4.2, 1.6, materials.tavern, Math.PI * 0.5);
    box(tx + 6.85, tg + 5.23, tz, 0.7, 0.08, 0.08, arch.darkIron, { collide: false });
    for (let i = 0; i < 4; i++) {
      cylinder(tx - 6.8 + i * 0.9, tg + 0.75, tz + 6.2, 0.42, 0.42, 1.2, arch.woodDark);
    }
    addDoorway(tx, tg + 1.0, tz + 4.77, 0, 1.8, 2.5, { stepDrop: 1.0 });
    addWindow(tx - 5.85, tg + 2.9, tz + 4.76, 0, 1.05, 1.05, { shutters: false });
    addWindow(tx + 5.85, tg + 2.9, tz + 4.76, 0, 1.05, 1.05, { shutters: false });
    addWindow(tx - 6.76, tg + 3.0, tz - 0.5, -Math.PI * 0.5, 1.2, 1.1);
    addWindow(tx + 6.76, tg + 2.35, tz, Math.PI * 0.5, 1.2, 1.0);
    addHangingLantern(tx - 2.45, tg + 3.55, tz + 4.76, 0, { light: true, intensity: 5.0, distance: 12 });
    addHangingLantern(tx + 2.45, tg + 3.55, tz + 4.76, 0, { light: false });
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

    addVillagePaths([
      { width: 2.6, points: [[-1222, -340], [-1236, -334], [-1252, -324], [-1262, -308], [-1264, -298]] },
      { width: 3.0, points: [[-1220, -338], [-1208, -330], [-1188, -326], [-1168, -308], [-1154, -284], [-1149, -266], [-1148, -258.5]] },
      { width: 2.8, points: [[-1218, -336], [-1204, -333], [-1190, -333], [-1179, -336], [-1177.4, -345.5]] },
      { width: 2.2, points: [[-1222, -336], [-1212, -328], [-1198, -323], [-1188, -321.5], [-1180, -320]] },
      { width: 1.8, points: [[-1198, -323], [-1202, -316.5], [-1202, -313]] },
      { width: 2.2, points: [[-1264, -297.2], [-1274, -298.5], [-1282, -314], [-1285, -345], [-1285, -372], [-1284, -391]] }
    ]);
    addSignpost(-1212, -330, { rotY: 0.35 });
    addSignpost(-1184, -334, { rotY: -0.6 });
    addVillagerCottage(-1228, -388, 0, 8.6, 3.4, 7.0);
    addVillagerCottage(-1238, -280, Math.PI * 0.5, 8.0, 3.2, 6.6);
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
      // Extend shaft 2.6m downward only: top stays unchanged (lintel & collider top intact),
      // bottom is always buried underground so broken columns never float.
      cylinder(px, rg + rng.range(2.2, 4.5) - 1.3, pz, 0.55, 0.62, rng.range(4.4, 9) + 2.6,
        materials.five_eyed_stone, { collide: true });
      box(px, rg + 0.3, pz, 1.7, 0.6, 1.7, arch.stone, { collide: false });
    }
    box(rx + 5.5, rg + 8.4, rz, 12, 0.9, 2.2, materials.five_eyed_stone);
    cylinder(rx - 8, rg + 4, rz + 4, 0.9, 1.3, 8, materials.five_eyed_stone, { collide: true });
    cylinder(rx + 12.5, rg + 0.46, rz + 9, 0.55, 0.55, 3.4, materials.five_eyed_stone,
      { rotZ: Math.PI * 0.5, collide: false });
    cylinder(rx + 13.3, rg + 0.46, rz + 12.4, 0.55, 0.55, 2.9, materials.five_eyed_stone,
      { rotZ: Math.PI * 0.5, collide: false });
    cylinder(rx + 4.5, rg + 0.46, rz + 13.5, 0.55, 0.55, 3.2, materials.five_eyed_stone,
      { rotZ: Math.PI * 0.5, collide: false });
    box(rx + 10.6, rg + 0.35, rz + 10.8, 1.4, 0.7, 1.4, arch.stone, { rotY: 0.35, collide: false });

    // Five-Eyed Stone Portal + RTL runes + concentric ring resonance puzzle.
    const px = cx, pz = cz, pg = terrain.heightAt(px, pz);
    box(px - 7.5, pg + 7.5, pz, 3.2, 15, 4.0, materials.five_eyed_stone);
    box(px + 7.5, pg + 7.5, pz, 3.2, 15, 4.0, materials.five_eyed_stone);
    box(px, pg + 15.6, pz, 18.2, 3.2, 4.4, materials.five_eyed_stone);
    for (const sx of [-1, 1]) {
      box(px + sx * 7.5, pg + 0.35, pz, 4.0, 0.7, 4.8, arch.stone, { collide: false });
      box(px + sx * 7.5, pg + 7.2, pz + 2.05, 1.1, 12.4, 0.14, arch.stone, { collide: false });
      box(px + sx * 5.82, pg + 7.2, pz + 2.04, 0.36, 12.4, 0.12, arch.stone, { collide: false });
      box(px + sx * 7.5, pg + 13.65, pz + 2.08, 1.5, 0.45, 0.22, arch.stone, { collide: false });
    }
    box(px, pg + 17.48, pz, 19.6, 0.56, 5.1, arch.stone, { collide: false });
    // KBS_FIVE_EYED_CAVE_V1: Replaced washed-out lintel strip with crisp plaques & carved cave below.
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

    // KBS_FIVE_EYED_CAVE_V1: Rock cavern enclosure, dark portal backdrop, carved eyes & legible plaques
    {
      const makeCragGeo = (radius, detail, seed, sx = 1, sy = 1, sz = 1) => {
        const geo = new THREE.DodecahedronGeometry(radius, detail);
        const pos = geo.attributes.position;
        for (let v = 0; v < pos.count; v++) {
          const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
          const key = `${Math.round(vx * 50)}_${Math.round(vy * 50)}_${Math.round(vz * 50)}_${seed}`;
          let h = 2166136261;
          for (let k = 0; k < key.length; k++) h = Math.imul(h ^ key.charCodeAt(k), 16777619);
          const n = 0.78 + (((h >>> 0) % 1000) / 1000) * 0.42;
          pos.setXYZ(v, vx * n * sx, vy * n * sy, vz * n * sz);
        }
        geo.computeVertexNormals();
        return geo;
      };
      const rockOuterMat = new THREE.MeshStandardMaterial({ color: 0x353d4b, roughness: 0.96, metalness: 0.04, flatShading: true });
      const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0x1b212b, roughness: 0.98, metalness: 0.03, flatShading: true });
      const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.88, metalness: 0.14 });
      const eyeIrisMat = new THREE.MeshStandardMaterial({ color: 0x12485c, emissive: 0x29b8e0, emissiveIntensity: 1.05, roughness: 0.25, metalness: 0.1 });
      const addRock = (rx, ry, rz, radius, seed, sx, sy, sz, mat, rotY = 0, rotZ = 0) => {
        const m = new THREE.Mesh(makeCragGeo(radius, 1, seed, sx, sy, sz), mat);
        m.position.set(rx, ry, rz);
        m.rotation.set(0, rotY, rotZ);
        m.castShadow = true; m.receiveShadow = true;
        group.add(m);
        return m;
      };

      const socketGeo = new THREE.TorusGeometry(0.46, 0.14, 6, 14);
      for (let i = 0; i < eyes.length; i++) {
        const eye = eyes[i];
        const tn = eyes.length > 1 ? (i / (eyes.length - 1)) * 2 - 1 : 0;
        const ex = px + tn * 4.15;
        const ey = pg + 13.75 + (1 - tn * tn) * 0.42;
        const ez = pz + 2.38;
        eye.position.set(ex, ey, ez);
        eye.scale.set(0.62, 0.36, 0.30);
        eye.material = puzzleState.solved ? glowGold : eyeIrisMat;
        const socket = new THREE.Mesh(socketGeo, rockDarkMat);
        socket.position.set(ex, ey, ez - 0.14);
        socket.scale.set(1.25, 0.72, 0.65);
        group.add(socket);
      }

      box(px, pg + 11.5, pz - 7.8, 38, 28, 8.5, rockDarkMat, { collide: true, kind: 'cave_wall' });
      for (let i = 0; i < 9; i++) {
        const ox = px - 18 + i * 4.5;
        addRock(ox, pg + 6 + (i % 3) * 3.8, pz - 4.2 - (i % 2) * 1.4, 5.4, 10 + i, 1.35, 1.45, 0.9, rockDarkMat, i * 0.5);
        addRock(ox, pg + 18 + (i % 2) * 3.2, pz - 6.8, 6.2, 30 + i, 1.5, 1.15, 1.25, rockOuterMat, i * 0.7);
      }

      const recess = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 13.6), new THREE.MeshBasicMaterial({ color: 0x050912, side: THREE.DoubleSide }));
      recess.position.set(px, pg + 6.8, pz + 0.15);
      group.add(recess);
      const mistMat = new THREE.MeshBasicMaterial({ color: 0x10384c, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
      const mistDisc = new THREE.Mesh(new THREE.CircleGeometry(5.85, 32), mistMat);
      mistDisc.position.set(px, pg + 6.8, pz + 0.45);
      group.add(mistDisc);
      const mistInner = new THREE.Mesh(new THREE.CircleGeometry(3.25, 28), new THREE.MeshBasicMaterial({ color: 0x185872, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
      mistInner.position.set(px, pg + 6.8, pz + 0.62);
      group.add(mistInner);

      for (const side of [-1, 1]) {
        const wx = px + side * 14.5;
        registerCollider(px + side * 11.4 - (side > 0 ? 0 : 7.0), pg - 2, pz - 8, px + side * 11.4 + (side > 0 ? 7.0 : 0), pg + 24, pz + 11, { kind: 'cave_wall' });
        addRock(wx, pg + 4.5, pz + 1.5, 5.8, side < 0 ? 51 : 61, 1.05, 1.35, 1.35, rockOuterMat, side * 0.4);
        addRock(wx + side * 1.4, pg + 12.2, pz + 0.8, 5.6, side < 0 ? 52 : 62, 1.15, 1.25, 1.2, rockDarkMat, side * 0.9);
        addRock(wx + side * 0.4, pg + 4.0, pz + 8.8, 4.9, side < 0 ? 53 : 63, 1.0, 1.25, 1.25, rockOuterMat, side * 1.2);
        addRock(wx + side * 2.2, pg + 10.5, pz + 6.6, 4.6, side < 0 ? 54 : 64, 1.1, 1.1, 1.1, rockDarkMat, side * 0.3);
        addRock(px + side * 11.2, pg + 1.1, pz + 12.2, 2.3, side < 0 ? 55 : 65, 1.3, 0.72, 1.15, rockOuterMat, side * 0.6);
        addRock(px + side * 13.8, pg + 1.6, pz + 14.8, 2.8, side < 0 ? 56 : 66, 1.25, 0.82, 1.1, rockOuterMat, side * 1.4);
      }

      for (let i = 0; i < 7; i++) {
        const ax = px - 13.5 + i * 4.5;
        const archLift = (1 - Math.pow((i - 3) / 3.4, 2)) * 2.6;
        addRock(ax, pg + 20.6 + archLift, pz + 1.2, 4.6, 70 + i, 1.25, 0.85, 1.45, rockOuterMat, i * 0.45);
        addRock(ax, pg + 19.6 + archLift * 0.7, pz + 4.0, 3.6, 80 + i, 1.15, 0.72, 1.15, rockDarkMat, i * 0.8);
        if (i > 0 && i < 6) {
          const stH = 1.6 + (i % 2) * 0.9;
          const stal = new THREE.Mesh(new THREE.ConeGeometry(0.42 + (i % 2) * 0.14, stH, 6), rockDarkMat);
          stal.position.set(ax + (i % 2 ? 0.5 : -0.4), pg + 18.2 + archLift * 0.45 - stH * 0.4, pz + 4.2);
          stal.rotation.x = Math.PI;
          group.add(stal);
        }
      }

      const emberMat = new THREE.MeshStandardMaterial({ color: 0xffa64d, emissive: 0xff7b1f, emissiveIntensity: 1.4, roughness: 0.4 });
      for (const side of [-1, 1]) {
        const bx = px + side * 9.8, bz = pz + 9.2;
        cylinder(bx, pg + 0.9, bz, 0.45, 0.62, 2.4, rockDarkMat, { collide: true, segments: 8 });
        cylinder(bx, pg + 2.15, bz, 0.72, 0.48, 0.42, stoneTrimMat, { collide: false, segments: 8 });
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), emberMat);
        flame.position.set(bx, pg + 2.65, bz);
        group.add(flame);
        addPointLight(bx, pg + 3.0, bz, 0xffa252, 14, 24);
      }

      box(px, pg - 0.46, pz + 4.5, 28, 1.0, 19, rockDarkMat, { collide: false });

      const makeGatePlaqueMat = (cw, ch, titlePx, subPx, footPx) => {
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        const c = cv.getContext('2d');
        c.fillStyle = '#0a111d';
        c.fillRect(0, 0, cw, ch);
        const pad = Math.round(ch * 0.06);
        c.strokeStyle = '#d9b26a';
        c.lineWidth = Math.max(6, Math.round(ch * 0.025));
        c.strokeRect(pad, pad, cw - pad * 2, ch - pad * 2);
        c.strokeStyle = 'rgba(104, 204, 232, 0.55)';
        c.lineWidth = Math.max(2, Math.round(ch * 0.008));
        c.strokeRect(pad + 14, pad + 14, cw - (pad + 14) * 2, ch - (pad + 14) * 2);
        const ey = Math.round(ch * 0.16);
        for (let k = -2; k <= 2; k++) {
          const ex = cw * 0.5 + k * Math.round(cw * 0.045);
          c.fillStyle = k === 0 ? '#6ad8f5' : '#3ea4c4';
          c.beginPath();
          c.ellipse(ex, ey, Math.round(ch * 0.032), Math.round(ch * 0.017), 0, 0, Math.PI * 2);
          c.fill();
        }
        c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `bold ${titlePx}px Cairo, Tahoma, Arial, sans-serif`;
        c.fillStyle = '#f3d28f';
        c.fillText('\u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0630\u0627\u062a \u0627\u0644\u0639\u064a\u0648\u0646 \u0627\u0644\u062e\u0645\u0633', cw * 0.5, ch * 0.40);
        c.font = `bold ${subPx}px Cairo, Tahoma, Arial, sans-serif`;
        c.fillStyle = '#f4f7fb';
        c.fillText('\u0627\u0636\u063a\u0637 \u200EV\u200E \u0644\u0643\u0634\u0641 \u0627\u0644\u0631\u0645\u0648\u0632 \u0648\u062a\u0641\u0639\u064a\u0644 \u0627\u0644\u062d\u0644\u0642\u0627\u062a', cw * 0.5, ch * 0.64);
        c.font = `${footPx}px Cairo, Tahoma, Arial, sans-serif`;
        c.fillStyle = '#7ad4ee';
        c.fillText('\u0643\u0647\u0641 \u0627\u0644\u0635\u062f\u0649 \u0627\u0644\u0642\u062f\u064a\u0645', cw * 0.5, ch * 0.83);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4; tex.needsUpdate = true;
        return new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.28, roughness: 0.90, metalness: 0.06 });
      };

      const lintelMat = makeGatePlaqueMat(1024, 320, 66, 40, 30);
      box(px, pg + 16.05, pz + 2.22, 11.4, 2.55, 0.34, stoneTrimMat, { collide: false });
      const lintelSign = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 2.25), lintelMat);
      lintelSign.position.set(px, pg + 16.05, pz + 2.42);
      group.add(lintelSign);

      const steleMat = makeGatePlaqueMat(1024, 512, 74, 46, 36);
      const steleGrp = new THREE.Group();
      steleGrp.position.set(px + 6.9, pg, pz + 6.9);
      steleGrp.rotation.y = -0.46;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.1, 1.4, 1.05), rockDarkMat);
      plinth.position.set(0, 0.4, 0); steleGrp.add(plinth);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.7, 0.62), stoneTrimMat);
      slab.position.set(0, 2.4, 0); slab.castShadow = true; slab.receiveShadow = true; steleGrp.add(slab);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(5.25, 0.34, 0.88), rockDarkMat);
      cap.position.set(0, 3.85, 0); steleGrp.add(cap);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(4.55, 2.28), steleMat);
      face.position.set(0, 2.4, 0.33); steleGrp.add(face);
      group.add(steleGrp);
      registerCollider(px + 4.8, pg - 1, pz + 5.7, px + 9.0, pg + 4.0, pz + 8.1, { kind: 'plaque_stele' });

      animated.push((time) => { mistMat.opacity = 0.36 + Math.sin(time * 1.1) * 0.08; });
    }
    // KBS_FIVE_EYED_FIX_V1
    let resonanceStep = puzzleState.solved ? 3 : 0;
    fiveEyedResonanceReset = (step) => { resonanceStep = step; };
    const fiveEyedPuzzle = {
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
        return {
          type: 'puzzleSolved',
          id: 'five_eyed_resonance',
          targetId: 'five_eyed_portal',
          message: t('q_mq02_obj2')
        };
      }
    };
    _puzzleVisualSync.fiveEyed = (solvedFlag) => {
      applyRings();
      for (let i = 0; i < eyes.length; i++) eyes[i].material = solvedFlag ? glowGold : glowCyan;
    };
    puzzles.push(fiveEyedPuzzle);
    addInteractable('five_eyed_portal', 'q_mq02_obj1', px, pg + 1.5, pz + 4.8, 7.0, () => {
      if (puzzleState.solved) {
        return {
          type: 'puzzleSolved',
          id: 'five_eyed_resonance',
          targetId: 'five_eyed_portal',
          alreadySolved: true,
          message: 'تم فتح البوابة ذات العيون الخمس وحصلت على المفتاح الأول.'
        };
      }
      resonanceStep++;
      puzzleState.rings[0] = resonanceStep % 4;
      puzzleState.rings[1] = (resonanceStep + 1) % 4;
      puzzleState.rings[2] = (resonanceStep + 2) % 4;
      applyRings();
      if (resonanceStep >= 3) {
        return fiveEyedPuzzle.solve();
      }
      return {
        type: 'puzzle',
        id: 'five_eyed_resonance',
        targetId: 'five_eyed_portal',
        rings: puzzleState.rings.slice(),
        message: 'تم تدوير الحلقات الحجرية (' + resonanceStep + '/3) — اضغط [E] مجدداً.'
      };
    });

    // Wide solid stone causeway bridge spanning the eastern cave rim:
    // walkable flat deck + smooth ascending ramp with cyan brazier posts.
    const deckZ = cz;
    const deckY = 26.4;
    const flatStart = -638, flatEnd = -580;
    box((flatStart + flatEnd) * 0.5, deckY - 0.55, deckZ,
      flatEnd - flatStart, 1.1, 8.2, materials.five_eyed_stone,
      { kind: 'stone_bridge', walkable: true });

    const rampStart = -580, rampEnd = -505, rampY0 = deckY, rampY1 = 32.8;
    const rampLen = rampEnd - rampStart;
    const rampRise = rampY1 - rampY0;
    const rampAngle = Math.atan2(rampRise, rampLen);
    const rampMesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.hypot(rampLen, rampRise), 0.9, 8.2),
      materials.five_eyed_stone
    );
    rampMesh.position.set((rampStart + rampEnd) * 0.5, (rampY0 + rampY1) * 0.5 - 0.45, deckZ);
    rampMesh.rotation.z = rampAngle;
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    group.add(rampMesh);

    // Invisible walkable ramp collider slabs (each rise < stepHeight) under the visual deck.
    const rampSteps = 18;
    const stepLen = rampLen / rampSteps;
    for (let i = 0; i < rampSteps; i++) {
      const sx = rampStart + (i + 0.5) * stepLen;
      const stepTop = rampY0 + rampRise * ((i + 0.5) / rampSteps) + 0.06;
      const slab = box(sx, stepTop - 0.45, deckZ, stepLen + 0.2, 0.9, 8.2,
        materials.five_eyed_stone, { kind: 'stone_bridge_ramp', walkable: true });
      slab.visible = false;
    }

    // Low parapet curbs keep the centering clear without blocking the deck.
    for (let s = -1; s <= 1; s += 2) {
      box((flatStart + flatEnd) * 0.5, deckY + 0.28, deckZ + s * 4.15,
        flatEnd - flatStart, 0.56, 0.35, materials.five_eyed_stone, { kind: 'bridge_parapet' });
    }

    const bridgeFlames = [];
    for (let i = 0; i <= 6; i++) {
      const px = flatStart + 8 + i * 20;
      const py = px <= flatEnd
        ? deckY
        : rampY0 + rampRise * clamp((px - rampStart) / rampLen, 0, 1);
      for (let side = -1; side <= 1; side += 2) {
        const pz = deckZ + side * 4.65;
        cylinder(px, py + 1.3, pz, 0.42, 0.55, 2.6, materials.five_eyed_stone,
          { collide: true, kind: 'brazier_post' });
        cylinder(px, py + 2.75, pz, 0.68, 0.38, 0.45, materials.lantern_brass, { collide: false });
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), glowCyan);
        flame.position.set(px, py + 3.35, pz);
        group.add(flame);
        bridgeFlames.push({ mesh: flame, baseY: py + 3.35, phase: i * 0.9 + side });
        if (side === 1 && i % 2 === 0) addPointLight(px, py + 3.4, pz, 0x7fe6ff, 10, 18);
      }
    }
    animated.push((time) => {
      for (let i = 0; i < bridgeFlames.length; i++) {
        const f = bridgeFlames[i];
        f.mesh.position.y = f.baseY + Math.sin(time * 3.2 + f.phase) * 0.12;
        f.mesh.rotation.y = time * 1.4 + f.phase;
      }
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
    // --- Procedural PBR textures dedicated to Clocktower & Library of Memories ---
    function makeEloraTex(kind, rx = 2, ry = 2) {
      const S = 512;
      const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
      const ctx = cCol.getContext('2d');
      const cBmp = document.createElement('canvas'); cBmp.width = S; cBmp.height = S;
      const btx = cBmp.getContext('2d');
      let seed = kind.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 4242) >>> 0;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

      if (kind === 'stone' || kind === 'plaza') {
        const rows = kind === 'plaza' ? 8 : 10;
        const cols = kind === 'plaza' ? 8 : 5;
        ctx.fillStyle = '#252c36'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#282828'; btx.fillRect(0, 0, S, S);
        const rh = S / rows, cw = S / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const x = c * cw + off + 3, y = r * rh + 3, w = cw - 6, h = rh - 6;
            const d = Math.floor((rnd() - 0.5) * 24);
            const br = kind === 'plaza' ? 112 : 104;
            const bg = kind === 'plaza' ? 120 : 114;
            const bb = kind === 'plaza' ? 132 : 126;
            ctx.fillStyle = 'rgb(' + (br + d) + ',' + (bg + d) + ',' + (bb + d) + ')';
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x, y, w, 3);
            ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(x, y + h - 3, w, 3);
            if (rnd() < 0.25) {
              ctx.fillStyle = 'rgba(58,92,72,0.18)';
              ctx.fillRect(x, y + h - 10, w, 10);
            }
            const bv = 165 + Math.floor((rnd() - 0.5) * 40);
            btx.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
            btx.fillRect(x + 1, y + 1, w - 2, h - 2);
          }
        }
      } else if (kind === 'slate') {
        ctx.fillStyle = '#1b2633'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#303030'; btx.fillRect(0, 0, S, S);
        const rows = 12, cols = 10, rh = S / rows, cw = S / cols;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const x = c * cw + off + 2, y = r * rh + 2;
            const d = Math.floor((rnd() - 0.5) * 20);
            ctx.fillStyle = 'rgb(' + (42 + d) + ',' + (62 + d) + ',' + (82 + d) + ')';
            ctx.fillRect(x, y, cw - 4, rh - 4);
            btx.fillStyle = '#c8c8c8'; btx.fillRect(x + 1, y + 1, cw - 6, rh - 6);
          }
        }
      } else if (kind === 'books') {
        // Rich oak bookcase filled with colorful leather-bound antique tomes
        ctx.fillStyle = '#24140b'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#404040'; btx.fillRect(0, 0, S, S);
        const shelves = 6, sh = S / shelves;
        const spinePal = ['#7d2626', '#214063', '#27573d', '#6e4d23', '#4b2a5e', '#875e25', '#2a5a63', '#5c2c24'];
        for (let s = 0; s < shelves; s++) {
          const y0 = s * sh;
          let bx = 8;
          while (bx < S - 14) {
            const bw = 12 + Math.floor(rnd() * 14);
            const bh = sh * (0.62 + rnd() * 0.24);
            const by = y0 + sh - 10 - bh;
            ctx.fillStyle = spinePal[Math.floor(rnd() * spinePal.length)];
            ctx.fillRect(bx, by, bw - 2, bh);
            // Gold leaf spine bands
            ctx.fillStyle = 'rgba(232,194,104,0.65)';
            ctx.fillRect(bx + 1, by + 6, bw - 4, 2);
            ctx.fillRect(bx + 1, by + bh - 10, bw - 4, 2);
            btx.fillStyle = '#d4d4d4';
            btx.fillRect(bx, by, bw - 2, bh);
            bx += bw;
          }
          // Heavy carved oak shelf board
          ctx.fillStyle = '#4e2f1a'; ctx.fillRect(0, y0 + sh - 10, S, 10);
          ctx.fillStyle = 'rgba(255,215,160,0.12)'; ctx.fillRect(0, y0 + sh - 10, S, 2);
          btx.fillStyle = '#ffffff'; btx.fillRect(0, y0 + sh - 10, S, 10);
        }
        // Vertical oak frame sides
        ctx.fillStyle = '#422513';
        ctx.fillRect(0, 0, 10, S); ctx.fillRect(S - 10, 0, 10, S);
      } else if (kind === 'clockface') {
        ctx.fillStyle = '#1b222c'; ctx.fillRect(0, 0, S, S);
        const cx0 = S * 0.5, cy0 = S * 0.5, R = S * 0.45;
        // Soft aged parchment dial (mid-tone so HDR bloom never blows it out)
        const grad = ctx.createRadialGradient(cx0, cy0, R * 0.1, cx0, cy0, R);
        grad.addColorStop(0, '#c8b896');
        grad.addColorStop(0.85, '#9e8d6c');
        grad.addColorStop(1, '#5e4f37');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(cx0, cy0, R, 0, Math.PI * 2); ctx.fill();
        // Ornate brass rings
        ctx.strokeStyle = '#c89e48'; ctx.lineWidth = 14;
        ctx.beginPath(); ctx.arc(cx0, cy0, R - 4, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx0, cy0, R * 0.72, 0, Math.PI * 2); ctx.stroke();
        // 12 Roman numerals & ticks
        const romans = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
        ctx.fillStyle = '#1e1914';
        ctx.font = 'bold 34px Georgia, serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
          ctx.fillText(romans[i], cx0 + Math.cos(a) * R * 0.83, cy0 + Math.sin(a) * R * 0.83);
        }
        for (let i = 0; i < 60; i++) {
          const a = (i / 60) * Math.PI * 2;
          ctx.strokeStyle = '#2c241b';
          ctx.lineWidth = (i % 5 === 0) ? 4 : 1.5;
          ctx.beginPath();
          ctx.moveTo(cx0 + Math.cos(a) * R * 0.93, cy0 + Math.sin(a) * R * 0.93);
          ctx.lineTo(cx0 + Math.cos(a) * R * (i % 5 === 0 ? 0.88 : 0.905), cy0 + Math.sin(a) * R * (i % 5 === 0 ? 0.88 : 0.905));
          ctx.stroke();
        }
        btx.fillStyle = '#909090'; btx.fillRect(0, 0, S, S);
      } else if (kind === 'libFloor') {
        ctx.fillStyle = '#2d3745'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#606060'; btx.fillRect(0, 0, S, S);
        const cells = 8, cs = S / cells;
        for (let r = 0; r < cells; r++) {
          for (let c = 0; c < cells; c++) {
            const alt = (r + c) % 2 === 0;
            ctx.fillStyle = alt ? '#8a919e' : '#535f70';
            ctx.fillRect(c * cs + 2, r * cs + 2, cs - 4, cs - 4);
            btx.fillStyle = '#c8c8c8';
            btx.fillRect(c * cs + 2, r * cs + 2, cs - 4, cs - 4);
          }
        }
        ctx.strokeStyle = 'rgba(218,180,96,0.35)'; ctx.lineWidth = 4;
        ctx.strokeRect(8, 8, S - 16, S - 16);
      }

      const map = new THREE.CanvasTexture(cCol);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = kind === 'clockface' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      map.repeat.set(rx, ry);
      map.anisotropy = 8;
      const bumpMap = new THREE.CanvasTexture(cBmp);
      bumpMap.wrapS = bumpMap.wrapT = map.wrapS;
      bumpMap.repeat.set(rx, ry);
      bumpMap.anisotropy = 8;
      return { map, bumpMap };
    }

    const tStone = makeEloraTex('stone', 2, 4);
    const tPlaza = makeEloraTex('plaza', 8, 8);
    const tSlate = makeEloraTex('slate', 3, 3);
    const tBooks = makeEloraTex('books', 2, 2);
    const tClock = makeEloraTex('clockface', 1, 1);
    const tLibFl = makeEloraTex('libFloor', 7, 7);

    const EM = {
      stone:      new THREE.MeshStandardMaterial({ map: tStone.map, bumpMap: tStone.bumpMap, bumpScale: 0.32, roughness: 0.82, metalness: 0.08 }),
      stoneTrim:  new THREE.MeshStandardMaterial({ map: tStone.map, bumpMap: tStone.bumpMap, bumpScale: 0.25, color: 0xbac4cf, roughness: 0.72, metalness: 0.14 }),
      plaza:      new THREE.MeshStandardMaterial({ map: tPlaza.map, bumpMap: tPlaza.bumpMap, bumpScale: 0.22, roughness: 0.86, metalness: 0.06 }),
      slate:      new THREE.MeshStandardMaterial({ map: tSlate.map, bumpMap: tSlate.bumpMap, bumpScale: 0.30, roughness: 0.68, metalness: 0.18 }),
      brass:      new THREE.MeshStandardMaterial({ color: 0xcfa44a, emissive: 0x3b2606, emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.82 }),
      darkWood:   new THREE.MeshStandardMaterial({ color: 0x4a2d19, roughness: 0.85, metalness: 0.05 }),
      books:      new THREE.MeshStandardMaterial({ map: tBooks.map, bumpMap: tBooks.bumpMap, bumpScale: 0.26, roughness: 0.78, metalness: 0.05 }),
      clockFace:  new THREE.MeshStandardMaterial({ map: tClock.map, emissive: 0x705b38, emissiveIntensity: 0.38, roughness: 0.55, metalness: 0.1 }),
      handDark:   new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 0.35, metalness: 0.75 }),
      libFloor:   new THREE.MeshStandardMaterial({ map: tLibFl.map, bumpMap: tLibFl.bumpMap, bumpScale: 0.18, roughness: 0.65, metalness: 0.12 }),
      domeShell:  new THREE.MeshStandardMaterial({ color: 0x223d52, roughness: 0.42, metalness: 0.38, side: THREE.DoubleSide }),
      amberGlow:  new THREE.MeshStandardMaterial({ color: 0xffc66b, emissive: 0xff8a24, emissiveIntensity: 1.9, roughness: 0.25 }),
      runeBlue:   new THREE.MeshStandardMaterial({ color: 0x8ae8ff, emissive: 0x2cb8e8, emissiveIntensity: 1.8, roughness: 0.2 })
    };

    const gBox = new THREE.BoxGeometry(1, 1, 1);
    const gCyl = new THREE.CylinderGeometry(1, 1, 1, 16);
    const gOct = new THREE.OctahedronGeometry(1, 0);
    const mk = (parent, geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // =======================================================================
    // A. GRAND CLOCKTOWER OF ELORA (-1040, 120)
    // =======================================================================
    const cx = -1040, cz = 120, g = terrain.heightAt(cx, cz);
    addLandmark('clocktower', 'poi_clocktower', cx, g, cz, 'elora');

    const ctRoot = new THREE.Group();
    ctRoot.name = 'KBS_GrandClocktower';
    group.add(ctRoot);

    // Level circular stone plaza + ceremonial south runner toward fast travel (z=140)
    mk(ctRoot, new THREE.CylinderGeometry(28, 28.8, 0.36, 40), EM.plaza, cx, g - 0.12, cz, 1, 1, 1, 0, 0, 0, false);
    mk(ctRoot, gBox, EM.plaza, cx, g - 0.10, cz + 18, 9.5, 0.34, 24, 0, 0, 0, false);
    const ctRing = new THREE.Mesh(new THREE.TorusGeometry(27.6, 0.32, 8, 56), EM.brass);
    ctRing.rotation.x = Math.PI * 0.5;
    ctRing.position.set(cx, g + 0.08, cz);
    ctRoot.add(ctRing);

    // Enterable vaulted ground foyer: 4 massive corner stone piers (wide 6.5m open arches on all 4 sides!)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = cx + sx * 4.8, pz = cz + sz * 4.8;
      mk(ctRoot, gBox, EM.stone, px, g + 4.5, pz, 3.0, 11.0, 3.0);
      mk(ctRoot, gBox, EM.stoneTrim, px, g + 0.55, pz, 3.5, 1.3, 3.5);
      mk(ctRoot, gBox, EM.stoneTrim, px, g + 9.2, pz, 3.4, 0.9, 3.4);
      registerCollider(px - 1.5, g - 2, pz - 1.5, px + 1.5, g + 10, pz + 1.5, { kind: 'clocktower_pier' });
    }
    // Overhead vaulted arch lintels framing the 4 open ground portals
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 8.8, cz + 4.8, 12.6, 1.6, 2.8);
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 8.8, cz - 4.8, 12.6, 1.6, 2.8);
    mk(ctRoot, gBox, EM.stoneTrim, cx + 4.8, g + 8.8, cz, 2.8, 1.6, 12.6);
    mk(ctRoot, gBox, EM.stoneTrim, cx - 4.8, g + 8.8, cz, 2.8, 1.6, 12.6);

    // Swinging brass pendulum hanging cleanly inside the open foyer ceiling
    const pendPivot = new THREE.Group();
    pendPivot.position.set(cx, g + 9.2, cz);
    mk(pendPivot, gCyl, EM.brass, 0, -2.5, 0, 0.1, 4.8, 0.1);
    mk(pendPivot, new THREE.CylinderGeometry(1.05, 1.05, 0.28, 20), EM.brass, 0, -5.0, 0, 1, 1, 1, Math.PI * 0.5, 0, 0);
    ctRoot.add(pendPivot);
    addPointLight(cx, g + 6.5, cz, 0xffcc80, 14, 28);

    // Main square clocktower shaft (g+9.5 -> g+38) with stone belt cornices & corner buttresses
    mk(ctRoot, gBox, EM.stone, cx, g + 23.5, cz, 10.6, 28.5, 10.6);
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 10.2, cz, 12.8, 1.4, 12.8);
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 24.5, cz, 11.8, 1.1, 11.8);
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 37.6, cz, 12.4, 1.5, 12.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      mk(ctRoot, gBox, EM.stoneTrim, cx + sx * 5.2, g + 23.5, cz + sz * 5.2, 1.4, 28.0, 1.4);
    }

    // 4 Illuminated Clock Faces (N, S, E, W) with live rotating golden hands!
    const clockHands = [];
    const dialGeo = new THREE.CylinderGeometry(3.6, 3.6, 0.28, 32);
    const bezelGeo = new THREE.TorusGeometry(3.65, 0.22, 10, 36);
    const faceDirs = [
      { dx: 0, dz: 5.45, ry: 0 },
      { dx: 0, dz: -5.45, ry: Math.PI },
      { dx: 5.45, dz: 0, ry: Math.PI * 0.5 },
      { dx: -5.45, dz: 0, ry: -Math.PI * 0.5 }
    ];
    for (const fd of faceDirs) {
      const fg = new THREE.Group();
      fg.position.set(cx + fd.dx, g + 31.2, cz + fd.dz);
      fg.rotation.y = fd.ry;
      const dial = new THREE.Mesh(dialGeo, EM.clockFace);
      dial.rotation.x = Math.PI * 0.5;
      fg.add(dial);
      const bezel = new THREE.Mesh(bezelGeo, EM.brass);
      bezel.position.z = 0.14;
      fg.add(bezel);
      const minPivot = new THREE.Group(); minPivot.position.z = 0.22;
      mk(minPivot, gBox, EM.handDark, 0, 1.25, 0, 0.18, 2.5, 0.08, 0, 0, 0, false);
      const hrPivot = new THREE.Group(); hrPivot.position.z = 0.27;
      mk(hrPivot, gBox, EM.handDark, 0, 0.85, 0, 0.24, 1.7, 0.08, 0, 0, 0, false);
      mk(fg, gCyl, EM.brass, 0, 0, 0.26, 0.28, 0.16, 0.28, Math.PI * 0.5, 0, 0, false);
      fg.add(minPivot, hrPivot);
      ctRoot.add(fg);
      clockHands.push({ minPivot, hrPivot });
    }

    // Open upper belfry lantern & steep Gothic slate spire + golden finial
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      mk(ctRoot, gCyl, EM.stoneTrim, cx + sx * 3.8, g + 41.2, cz + sz * 3.8, 0.65, 6.2, 0.65);
    }
    mk(ctRoot, new THREE.CylinderGeometry(1.4, 2.2, 3.2, 16), EM.brass, cx, g + 41.5, cz, 1, 1, 1);
    mk(ctRoot, gBox, EM.stoneTrim, cx, g + 44.6, cz, 10.6, 1.1, 10.6);
    mk(ctRoot, new THREE.ConeGeometry(6.8, 13.5, 8), EM.slate, cx, g + 51.8, cz, 1, 1, 1, 0, Math.PI * 0.125, 0);
    mk(ctRoot, gCyl, EM.brass, cx, g + 59.8, cz, 0.14, 3.2, 0.14);
    mk(ctRoot, gOct, EM.amberGlow, cx, g + 61.5, cz, 0.55, 0.8, 0.55, 0, 0, 0, false);

    // Entrance braziers framing the southern approach
    for (const s of [-1, 1]) {
      mk(ctRoot, gCyl, EM.stoneTrim, cx + s * 6.2, g + 1.1, cz + 12.5, 0.5, 2.4, 0.5);
      mk(ctRoot, gOct, EM.amberGlow, cx + s * 6.2, g + 2.8, cz + 12.5, 0.5, 0.8, 0.5, 0, 0, 0, false);
    }
    signPlane(cx, g + 9.2, cz + 6.45, 5.0, 2.0, materials.clocktower);
    addVolumetricCone(cx, g + 26, cz, 7.5, 46, 0xa8d8f0, 0.32, 7.7);

    // Mystical Waterfall framed by a mossy stone grotto arch (hiding Elora's 6th World Clue)
    const wfX = cx - 14.5, wfZ = cz + 3.5;
    mk(ctRoot, gBox, EM.stone, wfX - 2.6, g + 6.5, wfZ + 2.6, 2.4, 15.0, 2.4, 0, Math.PI * 0.35, 0);
    mk(ctRoot, gBox, EM.stone, wfX + 2.6, g + 6.5, wfZ - 2.6, 2.4, 15.0, 2.4, 0, Math.PI * 0.35, 0);
    mk(ctRoot, gBox, EM.stoneTrim, wfX, g + 14.0, wfZ, 8.6, 2.0, 2.8, 0, Math.PI * 0.35, 0);
    const waterfall = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 14.5, 1, 4),
      new THREE.MeshStandardMaterial({
        color: 0x7fcfe8, emissive: 0x2a80a8, emissiveIntensity: 0.75,
        transparent: true, opacity: 0.72, side: THREE.DoubleSide
      })
    );
    waterfall.position.set(wfX, g + 7.2, wfZ);
    waterfall.rotation.y = Math.PI * 0.35;
    ctRoot.add(waterfall);

    // 5 Reachable Ground-Level Bronze Bell Shrines around the Clocktower Courtyard!
    // (Fixes the unreachable floating-steps bug while keeping bell_1..bell_5 quest logic 100% intact)
    const bellAngles = [-0.25, -0.95, -1.65, -2.35, -3.0]; // Arc from East -> North -> West (South stays wide open!)
    const bells = [];
    let bellRungLight = null;
    _puzzleVisualSync.bell = (rung) => {
      if (rung) {
        waterfall.material.opacity = 0.22;
        waterfall.material.emissive.setHex(0xf2d79f);
        waterfall.material.emissiveIntensity = 1.8;
        if (!bellRungLight) bellRungLight = addPointLight(wfX, g + 6, wfZ, 0xf2d79f, 22, 42);
        bellRungLight.visible = true;
      } else {
        waterfall.material.emissive.setHex(0x2a80a8);
        waterfall.material.emissiveIntensity = 0.75;
        waterfall.material.opacity = 0.72;
        if (bellRungLight) bellRungLight.visible = false;
      }
    };
    for (let i = 0; i < 5; i++) {
      const a = bellAngles[i];
      const bx0 = cx + Math.cos(a) * 16.5;
      const bz0 = cz + Math.sin(a) * 16.5;
      const bg0 = new THREE.Group();
      bg0.position.set(bx0, g, bz0);
      bg0.rotation.y = -a + Math.PI * 0.5;
      // Stone plinth & timber/brass bell-yoke frame
      mk(bg0, gBox, EM.stoneTrim, 0, 0.25, 0, 3.8, 0.5, 2.2);
      mk(bg0, gBox, EM.darkWood, -1.4, 2.4, 0, 0.36, 4.4, 0.36);
      mk(bg0, gBox, EM.darkWood,  1.4, 2.4, 0, 0.36, 4.4, 0.36);
      mk(bg0, gBox, EM.darkWood, 0, 4.65, 0, 3.6, 0.42, 0.6);
      mk(bg0, gBox, EM.slate, 0, 5.15, 0, 4.2, 0.5, 1.8);
      const bell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 1.02, 1.75, 14),
        i === 4 ? EM.brass : materials.lantern_brass
      );
      bell.position.set(0, 3.4, 0);
      bell.castShadow = true;
      bg0.add(bell);
      if (i === 4) {
        // Subtle golden lantern marking the legendary 5th Bell
        mk(bg0, gOct, EM.amberGlow, 0, 5.8, 0, 0.42, 0.65, 0.42, 0, 0, 0, false);
      }
      ctRoot.add(bg0);
      bells.push(bell);

      addInteractable(`bell_${i + 1}`, i === 4 ? 'hud_ring_bell' : 'hud_examine',
        bx0, g + 1.8, bz0, 3.8, () => {
          bell.rotation.z = 0.45;
          if (i === 4) {
            state.bellRung = true;
            state.gateKeys.second = true;
            if (_puzzleVisualSync.bell) _puzzleVisualSync.bell(true);
            return { type: 'fifthBell', bellRung: true, message: t('q_sq001_obj2') };
          }
          return { type: 'bell', index: i + 1 };
        });
    }

    animated.push((time) => {
      pendPivot.rotation.z = Math.sin(time * 1.65) * 0.28;
      for (let i = 0; i < clockHands.length; i++) {
        clockHands[i].minPivot.rotation.z = -time * 0.14;
        clockHands[i].hrPivot.rotation.z = -time * 0.012 - 0.8;
      }
      for (let i = 0; i < bells.length; i++) {
        if (Math.abs(bells[i].rotation.z) > 0.002) bells[i].rotation.z *= 0.94;
      }
      if (!state.bellRung) waterfall.material.opacity = 0.58 + Math.sin(time * 2.4) * 0.12;
    });
    addSixthClue('elora', cx - 17, terrain.heightAt(cx - 17, cz + 2), cz + 2, 'q_sq001_obj2');
    clues[clues.length - 1].requiresBell = true;

    // =======================================================================
    // B. GRAND LIBRARY OF MEMORIES (-860, 390)
    // =======================================================================
    const lx = -860, lz = 390, lg = terrain.heightAt(lx, lz);
    addLandmark('memory_library', 'poi_memory_library', lx, lg, lz, 'elora');

    const libRoot = new THREE.Group();
    libRoot.name = 'KBS_GrandMemoryLibrary';
    group.add(libRoot);

    // Level circular tiled marble-slate floor & approach runner from fast travel (z=414)
    mk(libRoot, new THREE.CylinderGeometry(28, 28.8, 0.36, 44), EM.plaza, lx, lg - 0.14, lz, 1, 1, 1, 0, 0, 0, false);
    mk(libRoot, new THREE.CylinderGeometry(18.2, 18.6, 0.38, 36), EM.libFloor, lx, lg - 0.06, lz, 1, 1, 1, 0, 0, 0, false);
    mk(libRoot, gBox, EM.libFloor, lx, lg - 0.08, lz + 21, 10.5, 0.34, 16, 0, 0, 0, false);
    const libTrimRing = new THREE.Mesh(new THREE.TorusGeometry(18.3, 0.28, 8, 56), EM.brass);
    libTrimRing.rotation.x = Math.PI * 0.5;
    libTrimRing.position.set(lx, lg + 0.12, lz);
    libRoot.add(libTrimRing);

    // Grand Southern Entrance Portico facing Fast Travel (z=414) — wide 10m open archway!
    for (const s of [-1, 1]) {
      const ex = lx + s * 5.4, ez = lz + 17.8;
      mk(libRoot, gCyl, EM.stoneTrim, ex, lg + 6.5, ez, 0.95, 13.0, 0.95);
      mk(libRoot, gBox, EM.brass, ex, lg + 0.55, ez, 2.4, 1.1, 2.4);
      mk(libRoot, gBox, EM.brass, ex, lg + 13.1, ez, 2.5, 0.8, 2.5);
      registerCollider(ex - 1.0, lg - 2, ez - 1.0, ex + 1.0, lg + 13, ez + 1.0, { kind: 'library_portico' });
      // Welcoming entrance braziers
      mk(libRoot, gCyl, EM.stoneTrim, lx + s * 7.4, lg + 1.1, lz + 20.5, 0.48, 2.3, 0.48);
      mk(libRoot, gOct, EM.amberGlow, lx + s * 7.4, lg + 2.75, lz + 20.5, 0.46, 0.78, 0.46, 0, 0, 0, false);
    }
    // Portico lintel & pediment crown with glowing arcane crest
    mk(libRoot, gBox, EM.stone, lx, lg + 13.8, lz + 17.8, 13.8, 2.0, 3.0);
    mk(libRoot, gBox, EM.brass, lx, lg + 15.0, lz + 17.8, 14.4, 0.65, 3.4);
    mk(libRoot, gOct, EM.runeBlue, lx, lg + 13.8, lz + 19.4, 0.95, 1.35, 0.45, 0, 0, 0, false);

    // 12-Bay Two-Story Circular Rotunda Colonnade & Rich Bookshelves (South bay i=3 stays 100% OPEN!)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const isSouthEntry = (i === 3);
      if (!isSouthEntry) {
        const px = lx + Math.cos(a) * 16.4;
        const pz = lz + Math.sin(a) * 16.4;
        mk(libRoot, gCyl, EM.stoneTrim, px, lg + 6.5, pz, 0.72, 13.0, 0.72);
        mk(libRoot, gBox, EM.brass, px, lg + 0.5, pz, 1.85, 1.0, 1.85);
        mk(libRoot, gBox, EM.brass, px, lg + 13.0, pz, 1.95, 0.75, 1.95);
        registerCollider(px - 0.85, lg - 2, pz - 0.85, px + 0.85, lg + 13, pz + 0.85, { kind: 'library_col' });
      }
      // Two-tier carved oak bookshelves between columns (skip the 2 bays flanking South entry!)
      if (i === 2 || i === 3) continue;
      const ba = a + Math.PI / 12;
      const sx = lx + Math.cos(ba) * 15.2;
      const sz = lz + Math.sin(ba) * 15.2;
      const shelfGrp = new THREE.Group();
      shelfGrp.position.set(sx, lg, sz);
      shelfGrp.rotation.y = -ba + Math.PI * 0.5;
      // Lower & upper towering bookcase stacks
      mk(shelfGrp, gBox, EM.books, 0, 3.1, 0, 6.4, 5.8, 1.15);
      mk(shelfGrp, gBox, EM.darkWood, 0, 6.25, 0.25, 6.8, 0.5, 1.8); // mezzanine balcony ledge
      mk(shelfGrp, gBox, EM.books, 0, 9.4, 0, 6.4, 5.6, 1.15);
      // Warm brass reading sconce lamp mounted on each shelf bay
      if (i % 2 === 0) {
        mk(shelfGrp, gOct, EM.amberGlow, 0, 6.8, 0.95, 0.34, 0.52, 0.34, 0, 0, 0, false);
      }
      libRoot.add(shelfGrp);
    }

    // Grand Ribbed Rotunda Cornice & Domed Roof with Central Skylight Oculus
    const cornice = new THREE.Mesh(new THREE.TorusGeometry(16.6, 0.85, 10, 48), EM.stoneTrim);
    cornice.rotation.x = Math.PI * 0.5;
    cornice.position.set(lx, lg + 13.4, lz);
    libRoot.add(cornice);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(16.8, 32, 16, 0, Math.PI * 2, 0.26, Math.PI * 0.38),
      EM.domeShell
    );
    dome.position.set(lx, lg + 12.6, lz);
    dome.castShadow = true;
    dome.receiveShadow = true;
    libRoot.add(dome);
    // Golden dome ribs & glowing skylight oculus ring
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(16.95, 0.24, 6, 32, Math.PI * 0.72), EM.brass);
      rib.position.set(lx, lg + 12.6, lz);
      rib.rotation.y = (i / 8) * Math.PI;
      rib.rotation.z = Math.PI * 0.14;
      libRoot.add(rib);
    }
    const oculus = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.35, 10, 36), EM.brass);
    oculus.rotation.x = Math.PI * 0.5;
    oculus.position.set(lx, lg + 28.6, lz);
    libRoot.add(oculus);

    // Central Memory Sanctum Dais, Pedestal & Floating Golden Memory Orrery
    mk(libRoot, new THREE.CylinderGeometry(4.6, 5.2, 0.38, 8), EM.stoneTrim, lx, lg + 0.14, lz, 1, 1, 1, 0, 0, 0, false);
    mk(libRoot, new THREE.CylinderGeometry(1.35, 1.85, 2.0, 12), EM.stone, lx, lg + 1.15, lz, 1, 1, 1);
    mk(libRoot, new THREE.CylinderGeometry(1.65, 1.5, 0.32, 12), EM.brass, lx, lg + 2.25, lz, 1, 1, 1);
    registerCollider(lx - 1.5, lg - 1, lz - 1.5, lx + 1.5, lg + 2.6, lz + 1.5, { kind: 'library_altar' });

    const dust = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), EM.runeBlue);
    dust.position.set(lx, lg + 4.0, lz);
    libRoot.add(dust);
    const libRing1 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.09, 8, 40), EM.brass);
    libRing1.position.set(lx, lg + 4.0, lz);
    libRoot.add(libRing1);
    const libRing2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.07, 8, 40), EM.runeBlue);
    libRing2.position.set(lx, lg + 4.0, lz);
    libRoot.add(libRing2);

    // 4 Floating Memory Orbs orbiting gently under the dome
    const memOrbs = [];
    for (let i = 0; i < 4; i++) {
      const orb = mk(libRoot, gOct, i % 2 === 0 ? EM.amberGlow : EM.runeBlue, lx, lg + 9.0, lz, 0.45, 0.65, 0.45, 0, 0, 0, false);
      memOrbs.push(orb);
    }

    animated.push((time) => {
      dust.position.y = lg + 4.0 + Math.sin(time * 0.9) * 0.35;
      dust.rotation.y = time * 0.55;
      libRing1.position.y = dust.position.y;
      libRing1.rotation.x = time * 0.35;
      libRing1.rotation.y = time * 0.45;
      libRing2.position.y = dust.position.y;
      libRing2.rotation.x = -time * 0.25 + 0.6;
      libRing2.rotation.z = time * 0.4;
      for (let i = 0; i < memOrbs.length; i++) {
        const a = time * 0.28 + (i / memOrbs.length) * Math.PI * 2;
        memOrbs[i].position.set(lx + Math.cos(a) * 9.5, lg + 9.2 + Math.sin(time * 1.1 + i) * 0.7, lz + Math.sin(a) * 9.5);
        memOrbs[i].rotation.y = -a;
      }
    });
    // Balanced warm & arcane interior lighting (zero bloom blowout)
    addPointLight(lx, lg + 5.5, lz, 0xf2d79f, 16, 36);
    addPointLight(lx, lg + 14.0, lz, 0x7fe6ff, 14, 42);

    addInteractable('sage_idris', 'hud_talk', lx, lg + 2.2, lz + 2.6, 3.8,
      () => ({ type: 'npc', id: 'char_idris' }));

    // =======================================================================
    // C. Temporal Echo-Bridge across the Elora river (Puzzle Archetype 2)
    // =======================================================================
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
        const _py = terrain.heightAt(x + 2, z - 3.2);
        cylinder(x + 2, _py + 3.2, z - 3.2, 0.9, 1.2, 10.4, materials.varion_basalt, { collide: true });
      }
    }
    addLandmark('silent_winds', 'poi_guardian_citadel', px + 80, terrain.heightAt(px + 80, pz), pz, 'varion');

    // Frost-Ember Outpost: Burhan's geothermal forge, tavern & caravan.
    const fx = 240, fz = -980, fg = terrain.heightAt(fx, fz);
    addLandmark('frost_ember', 'poi_guardian_citadel', fx, fg, fz, 'varion');
    addCampfire('campfire_frost_ember', fx + 12, fz + 12, 'varion');
    box(fx - 12, fg + 3.2, fz, 12, 6.4, 10, materials.varion_basalt);
    box(fx - 17.45, fg + 0.3, fz, 1.3, 0.6, 10.5, arch.stone, { collide: false });
    box(fx - 9.85, fg + 0.3, fz, 7.7, 0.6, 10.5, arch.stone, { collide: false });
    box(fx - 12, fg + 6.4, fz, 12.5, 0.3, 10.6, arch.stone, { collide: false });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(fx - 12 + sx * 6.0, fg + 3.2, fz + sz * 5.0, 0.6, 6.4, 0.6, arch.stone, { collide: false });
      }
    }
    gableRoof(fx - 12, fg + 6.4, fz, 13, 3.5, 11, materials.varion_snow);
    cylinder(fx - 17, fg + 8, fz - 3, 0.9, 1.1, 10, materials.varion_basalt);
    const forge = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.4, 10), glowAmber);
    forge.position.set(fx - 9, fg + 1.2, fz + 4);
    group.add(forge);
    addPointLight(fx - 9, fg + 2.5, fz + 5, 0xff8336, 18, 24);
    addDoorway(fx - 15.2, fg + 0.02, fz + 5.01, 0, 1.5, 2.4, { stoneFrame: true });
    addWindow(fx - 7.6, fg + 4.35, fz + 5.01, 0, 1.2, 1.0, { ironMullions: true, stoneFrame: true });
    addInteractable('burhan', 'hud_talk', fx - 9, fg + 1.8, fz + 6, 3.6,
      () => ({ type: 'npc', id: 'char_burhan' }));
    box(fx + 14, fg + 2.8, fz - 4, 10, 5.6, 8, arch.planks);
    gableRoof(fx + 14, fg + 5.6, fz - 4, 11, 3, 9, materials.varion_snow);
    addTimberFraming(fx + 14, fg, fz - 4, 10, 5.6, 8);
    addDoorway(fx + 14, fg + 0.02, fz + 0.01, 0, 1.6, 2.5);
    addWindow(fx + 10.8, fg + 2.8, fz + 0.01, 0, 1.3, 1.1);
    addWindow(fx + 17.2, fg + 2.8, fz + 0.01, 0, 1.3, 1.1);
    addHangingLantern(fx + 15.65, fg + 3.25, fz + 0.01, 0, { light: true, intensity: 4.5, distance: 11 });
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
    for (const sx of [-1, 1]) {
      box(cx + sx * 5.45, cg + 8.6, cz + 27.8, 0.3, 17.2, 3.2, arch.stone, { collide: false });
      box(cx + sx * 5.78, cg + 8.6, cz + 29.56, 0.56, 17.2, 0.22, arch.stone, { collide: false });
    }
    box(cx, cg + 17.55, cz + 29.62, 1.8, 1.5, 0.24, arch.stone, { collide: false });
    box(cx, cg + 20.95, cz + 26, 26.4, 0.4, 7.8, arch.stone, { collide: false });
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
    box(cx - 18, cg + 9.15, cz - 12, 12.8, 0.3, 12.8, arch.stone, { collide: false });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(cx - 18 + sx * 6, cg + 4.5, cz - 12 + sz * 6, 0.6, 9, 0.6, arch.stone, { collide: false });
      }
    }
    addDoorway(cx - 18, cg + 0.02, cz - 5.99, 0, 1.8, 2.9, { stoneFrame: true });
    addWindow(cx - 11.99, cg + 4.4, cz - 12, Math.PI * 0.5, 0.9, 1.1, { stoneFrame: true, ironMullions: true });
    addWindow(cx - 24.01, cg + 4.4, cz - 12, -Math.PI * 0.5, 0.9, 1.1, { stoneFrame: true, ironMullions: true });
    signPlane(cx - 18, cg + 5.0, cz - 5.8, 6.4, 3.2, materials.orenPlaque);
    // KBS_SILENCE_SHRINE_KEEP_V1: Visible, grounded silence shrine preserved across Varion overhaul.
    {
      const sxS = cx - 18, szS = cz - 4.8;
      const shrineGrp = new THREE.Group();
      shrineGrp.userData.kbsPreserve = true;
      const sBase = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.65, 0.9, 10), materials.varion_basalt);
      sBase.position.set(sxS, cg + 0.35, szS);
      sBase.castShadow = true; sBase.receiveShadow = true;
      shrineGrp.add(sBase);
      const sCol = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.62, 2.0, 10), materials.varion_basalt);
      sCol.position.set(sxS, cg + 1.65, szS);
      sCol.castShadow = true; sCol.receiveShadow = true;
      shrineGrp.add(sCol);
      const silenceCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), glowBlue);
      silenceCore.position.set(sxS, cg + 3.25, szS);
      shrineGrp.add(silenceCore);
      const silenceHalo = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 8, 24), glowGold);
      silenceHalo.position.set(sxS, cg + 3.25, szS);
      shrineGrp.add(silenceHalo);
      group.add(shrineGrp);
      addPointLight(sxS, cg + 3.3, szS, 0x9ed8ff, 18, 26);
      animated.push((time) => {
        silenceCore.rotation.y = time * 0.9;
        silenceCore.position.y = cg + 3.25 + Math.sin(time * 1.8) * 0.10;
        silenceHalo.rotation.y = -time * 0.65;
        silenceHalo.rotation.x = Math.PI * 0.28 + Math.sin(time * 1.2) * 0.18;
      });
    }
    addInteractable('oren_chamber', 'char_silence', cx - 18, cg + 2.0, cz - 4.8, 6.8,
      () => ({ type: 'npc', id: 'oren_chamber' }));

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
    // KBS_CHIME_FRAME_V1: Grounded support posts & crossbar for acoustic chimes (clear of oren_chamber)
    for (const sxPost of [-12.2, 12.2]) {
      const postX = cx + sxPost, postZ = cz - 4;
      cylinder(postX, cg + 2.35, postZ, 0.24, 0.34, 6.7, materials.varion_basalt, { collide: false, segments: 8 });
      box(postX, cg - 0.1, postZ, 0.95, 1.4, 0.95, arch.stone, { collide: false });
    }
    box(cx, cg + 5.65, cz - 4, 25.4, 0.36, 0.42, materials.lantern_brass, { collide: false });
    for (let i = 0; i < 5; i++) {
      cylinder(cx - 10 + i * 5, cg + 5.25, cz - 4, 0.045, 0.045, 0.85, materials.lantern_brass, { collide: false, segments: 6 });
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
      // Hut local +X maps to radial (cos a, sin a) under rotY = -a; door group +Z uses doorRot.
      const ca = Math.cos(a), sa = Math.sin(a);
      const doorRot = Math.atan2(ca, sa);
      addDoorway(sx + ca * 3.51, og + 0.36, sz + sa * 3.51, doorRot, 1.25, 2.3, { stoneFrame: true });
      // Tangent unit for doorRot local X is (sin a, -cos a).
      const tx = sa, tz = -ca;
      addWindow(sx + ca * 3.52 + tx * 1.8, og + 2.35, sz + sa * 3.52 + tz * 1.8, doorRot,
        0.85, 0.95, { stoneFrame: true, shutters: false, ironMullions: true });
      box(sx, og + 3.66, sz, 7.4, 0.26, 5.9, arch.stone, { rotY: -a, collide: false });
      box(sx, og + 0.18, sz, 7.3, 0.36, 5.8, arch.stone, { rotY: -a, collide: false });
    }
    // Karim's brass rooftop observatory.
    const kx = ox + 26, kz = oz - 18, kg = terrain.heightAt(kx, kz);
    cylinder(kx, kg + 4, kz, 4.2, 4.8, 8, materials.zahir_sandstone, { collide: true });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.3, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), materials.arcadia_gold);
    dome.position.set(kx, kg + 8, kz);
    dome.castShadow = true;
    dome.receiveShadow = true;
    group.add(dome);
    const telescope = cylinder(kx + 1.5, kg + 9.5, kz + 1.5, 0.45, 0.65, 5.2, materials.lantern_brass,
      { rotZ: 0.7, collide: false });
    void telescope;
    for (const [ry, rr, tr] of [[3.6, 4.54, 0.12], [7.86, 4.24, 0.16]]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(rr, tr, 8, 36), arch.stone);
      band.rotation.x = Math.PI * 0.5;
      band.position.set(kx, kg + ry, kz);
      group.add(band);
    }
    addDoorway(kx, kg + 0.02, kz + 4.78, 0, 1.4, 2.5, { stoneFrame: true });
    addWindow(kx, kg + 5.4, kz + 4.42, 0, 0.9, 0.95, { stoneFrame: true, shutters: false, ironMullions: true });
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
    tent.castShadow = true;
    tent.receiveShadow = true;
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
    for (const sxn of [-1, 1]) {
      box(sx + sxn * 6.3, sg + 9, sz + 28.2, 1.4, 18, 0.4, arch.stone, { collide: false });
      box(sx + sxn * 6.3, sg + 1.4, sz + 28.25, 2.0, 0.8, 0.7, arch.stone, { collide: false });
    }
    box(sx, sg + 14.2, sz + 28.16, 13.8, 0.7, 0.14, arch.stone, { collide: false });
    box(sx, sg + 18.35, sz + 27, 16.2, 0.7, 3.4, arch.stone, { collide: false });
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
    solarPrismPuzzleObj = {
      id: 'solar_prism_relay',
      archetype: 'Solar-Prism Mirror Relays',
      kingdom: 'zahir',
      position: new THREE.Vector3(sx, sg + 4, sz - 12),
      solved: () => state.puzzles.solarPrism.solved,
      onSolve: () => { relayBeam.visible = true; }
    };
    puzzles.push(solarPrismPuzzleObj);
    _puzzleVisualSync.solarPrism = (solvedFlag) => {
      const mArr = state.puzzles.solarPrism.mirrors;
      for (let i = 0; i < mirrors.length; i++) {
        mirrors[i].rotation.y = (Number(mArr[i]) || 0) * Math.PI * 0.25;
      }
      relayBeam.visible = !!solvedFlag;
      if (solarPrismPuzzleObj) solarPrismPuzzleObj._didSolve = !!solvedFlag;
    };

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
    addLandmark('blue_flame_harbor', 'poi_blue_flame_harbor', hx, hg, hz, 'miravel');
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
    box(hx - 30, hg + 3.5, hz - 26, 11, 7, 9, arch.planks);
    gableRoof(hx - 30, hg + 7, hz - 26, 12.5, 3.5, 10, arch.thatch);
    addTimberFraming(hx - 30, hg, hz - 26, 11, 7, 9, arch.woodDark, 3.95);
    addDoorway(hx - 30, hg + 0.02, hz - 21.49, 0, 1.7, 2.6);
    addWindow(hx - 33.5, hg + 2.3, hz - 21.49, 0, 1.2, 1.15);
    addWindow(hx - 26.5, hg + 2.3, hz - 21.49, 0, 1.2, 1.15);
    addWindow(hx - 33.5, hg + 5.25, hz - 21.49, 0, 1.15, 1.0);
    addWindow(hx - 26.5, hg + 5.25, hz - 21.49, 0, 1.15, 1.0);
    addWindow(hx - 24.49, hg + 4.6, hz - 26, Math.PI * 0.5, 1.2, 1.15);
    addWindow(hx - 35.51, hg + 4.6, hz - 26, -Math.PI * 0.5, 1.2, 1.15);
    addHangingLantern(hx - 28.27, hg + 3.3, hz - 21.49, 0, { light: true, intensity: 4.0, distance: 10 });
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
      peak.castShadow = true;
      peak.receiveShadow = true;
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

    // Forbidden Sea & colossal half-phased Unsinkable Ship (KBS_SHIP_OVERHAUL_V2)
    const sx = -1450, sz = 1750;
    const sy = WORLD.seaLevel + 4.5;
    const deckTop = sy + 4.5;
    const dockTop = WORLD.seaLevel + 1.35;
    addLandmark('unsinkable_ship', 'poi_unsinkable_ship', sx, sy, sz, 'miravel');

    // Main hull & walkable deck (X: sx-29..sx+29, Z: sz-9..sz+9, top: sy+4.5)
    box(sx, sy, sz, 58, 9, 18, materials.miravel_planks, { kind: 'ship_deck', walkable: true });
    // Horizontal hull trim wales along both sides
    for (const s of [-1, 1]) {
      box(sx, sy + 3.6, sz + s * 9.18, 58.2, 0.55, 0.45, materials.miravel_slate, { collide: false });
      box(sx, sy + 0.6, sz + s * 9.18, 58.2, 0.45, 0.4, materials.miravel_slate, { collide: false });
    }

    // Tapered pointed bow (+X side: sx+28.9 to sx+40.9) + bowsprit
    const bowShape = new THREE.Shape();
    bowShape.moveTo(0, -9.0);
    bowShape.lineTo(12.0, 0);
    bowShape.lineTo(0, 9.0);
    bowShape.closePath();
    const bowGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 9.0, bevelEnabled: false });
    const bowMesh = new THREE.Mesh(bowGeo, materials.miravel_planks);
    bowMesh.rotation.x = -Math.PI * 0.5;
    bowMesh.position.set(sx + 28.9, sy - 4.5, sz);
    bowMesh.castShadow = true;
    bowMesh.receiveShadow = true;
    group.add(bowMesh);
    // Walkable bow cap slab covering the inner triangle
    box(sx + 32.2, sy, sz, 6.8, 9.0, 9.2, materials.miravel_planks, { kind: 'ship_deck', walkable: true });
    const bowsprit = cylinder(sx + 43.0, sy + 6.4, sz, 0.18, 0.48, 14, materials.miravel_planks, { collide: false });
    bowsprit.rotation.z = -1.25;
    const bowOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), glowCyan);
    bowOrb.position.set(sx + 49.5, sy + 8.6, sz);
    group.add(bowOrb);

    // Stern quarterdeck cabin pushed aft (X: sx-29.1..sx-20.9) so fourth_gate is wide open
    box(sx - 25.0, sy + 7.2, sz, 8.2, 5.4, 15.6, materials.miravel_planks);
    box(sx - 25.0, sy + 10.0, sz, 8.8, 0.45, 16.4, materials.miravel_slate, { collide: false });
    for (const wzOff of [-4.2, 0, 4.2]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.4, 1.5), glowCyan);
      win.position.set(sx - 29.15, sy + 7.4, sz + wzOff);
      group.add(win);
    }

    // Deck railings with open boarding gaps at North (sx+6) and South (sx+10) gangplanks
    const addRailSpan = (xStart, xEnd, zPos) => {
      const len = xEnd - xStart;
      if (len < 0.8) return;
      const mid = (xStart + xEnd) * 0.5;
      box(mid, deckTop + 1.05, zPos, len, 0.22, 0.22, materials.miravel_slate, { collide: false });
      box(mid, deckTop + 0.55, zPos, len, 0.14, 0.16, materials.miravel_planks, { collide: false });
      const posts = Math.max(2, Math.round(len / 4.2) + 1);
      for (let i = 0; i < posts; i++) {
        const px = xStart + (len * i) / (posts - 1);
        cylinder(px, deckTop + 0.55, zPos, 0.11, 0.13, 1.15, materials.miravel_planks, { collide: false });
      }
    };
    addRailSpan(sx - 20.6, sx + 2.6, sz - 8.75);
    addRailSpan(sx + 9.4, sx + 28.4, sz - 8.75);
    addRailSpan(sx - 20.6, sx + 6.6, sz + 8.75);
    addRailSpan(sx + 13.4, sx + 28.4, sz + 8.75);

    // Two masts with billowing sails, cross-yards & rigging (clear of fourth_gate and ramps)
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xdbeaf2, roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide
    });
    const shipSails = [];
    const addMast = (mx, height, sailW, sailH) => {
      cylinder(mx, deckTop + height * 0.5, sz, 0.34, 0.58, height, materials.miravel_planks, { collide: true });
      const yYard = deckTop + height * 0.62;
      const yard = cylinder(mx + 0.3, yYard, sz, 0.14, 0.16, sailW + 1.8, materials.miravel_planks, { collide: false });
      yard.rotation.x = Math.PI * 0.5;
      const sailMesh = new THREE.Mesh(new THREE.PlaneGeometry(sailW, sailH), sailMat);
      sailMesh.position.set(mx + 0.85, yYard - sailH * 0.48, sz);
      sailMesh.rotation.y = Math.PI * 0.5;
      sailMesh.castShadow = true;
      group.add(sailMesh);
      shipSails.push(sailMesh);
      const topLantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), glowCyan);
      topLantern.position.set(mx, deckTop + height + 0.45, sz);
      group.add(topLantern);
    };
    addMast(sx + 14, 29, 13.5, 11.5);
    addMast(sx - 4, 23, 11.0, 9.0);
    // Rigging stay lines
    const addStay = (ax, ay, az, bx, by, bz) => {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 5), materials.miravel_slate);
      stay.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      stay.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(bx - ax, by - ay, bz - az).normalize()
      );
      group.add(stay);
    };
    addStay(sx + 14, deckTop + 26, sz, sx + 48.0, sy + 8.3, sz);
    addStay(sx + 14, deckTop + 24, sz, sx - 4, deckTop + 21, sz);
    addStay(sx - 4, deckTop + 20, sz, sx - 25, sy + 10.2, sz);

    // Exterior glowing cyan hull ribs hugging outside the 18m-wide hull below deck
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(9.38, 0.26, 6, 18, Math.PI), glowCyan);
      rib.position.set(sx - 22 + i * 7.0, sy + 2.5, sz);
      rib.rotation.x = Math.PI;
      rib.rotation.y = Math.PI * 0.5;
      rib.scale.set(1, 0.72, 1);
      group.add(rib);
    }
    signPlane(sx - 8, sy + 6.5, sz + 9.42, 9.5, 3.4, materials.shipPlaque);

    // Fourth Gate (open aft deck at sx-15, clear of stern cabin and mizzen mast)
    cylinder(sx - 15, deckTop + 0.28, sz, 2.2, 2.6, 0.56, materials.miravel_slate, { collide: false, segments: 12 });
    const fourthGate = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.58, 10, 28), glowGold);
    fourthGate.position.set(sx - 15, sy + 10.2, sz);
    group.add(fourthGate);
    addVolumetricCone(sx - 15, sy + 5.0, sz, 4.6, 20, 0xf2d79f, 0.8, 33.1);
    addPointLight(sx - 15, sy + 10.0, sz, 0xf2d79f, 28, 45);
    addPointLight(sx + 8, sy + 10.5, sz, 0x7fe6ff, 42, 80);
    animated.push((time) => {
      fourthGate.rotation.z = time * 0.18;
      for (let i = 0; i < shipSails.length; i++) {
        shipSails[i].rotation.y = Math.PI * 0.5 + Math.sin(time * 0.8 + i) * 0.04;
      }
    });
    addInteractable('fourth_gate', 'q_mq24_title', sx - 15, deckTop + 1.4, sz + 1.6, 7.5,
      () => ({ type: 'gate', id: 'fourth', message: t('q_mq23_title') }));

    // Floating boarding docks + smooth walkable gangplanks (North & South) + [E] ladders
    {
      const addFloatingDock = (dx, dz, rampX) => {
        box(dx, WORLD.seaLevel + 0.90, dz, 11.0, 0.9, 9.0, materials.miravel_planks, { kind: 'ship_dock', walkable: true });
        for (const cxOff of [-4.8, 4.8]) {
          for (const czOff of [-3.8, 3.8]) {
            cylinder(dx + cxOff, WORLD.seaLevel - 1.5, dz + czOff, 0.36, 0.42, 7.0, materials.miravel_slate, { collide: false });
          }
        }
        // Subtle submerged boarding steps off the outer edge for swimming players
        const dir = dz < sz ? -1 : 1;
        for (let s = 1; s <= 3; s++) {
          const stepY = dockTop - s * 0.32;
          box(rampX, stepY - 0.3, dz + dir * (4.5 + s * 1.4), 5.6, 0.6, 1.6,
            materials.miravel_planks, { kind: 'ship_dock', walkable: true });
        }
      };

      const addShipGangplank = (x0, z0, x1, z1, width) => {
        const y0 = dockTop - 0.02;
        const y1 = deckTop;
        const dx = x1 - x0, dz = z1 - z0;
        const horiz = Math.hypot(dx, dz);
        const rise = y1 - y0;
        const rampLen = Math.hypot(horiz, rise);
        const pitch = Math.atan2(rise, horiz);
        const yaw = Math.atan2(dx, dz);

        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(width, 0.5, rampLen + 0.8),
          materials.miravel_planks
        );
        plank.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5 - 0.24, (z0 + z1) * 0.5);
        plank.rotation.order = 'YXZ';
        plank.rotation.y = yaw;
        plank.rotation.x = -pitch;
        plank.castShadow = true;
        plank.receiveShadow = true;
        group.add(plank);

        // Visual handrails outside the walking lane
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, 0.18, rampLen + 0.4),
            materials.miravel_slate
          );
          rail.position.set((x0 + x1) * 0.5 + side * (width * 0.5 + 0.08), (y0 + y1) * 0.5 + 1.05, (z0 + z1) * 0.5);
          rail.rotation.order = 'YXZ';
          rail.rotation.y = yaw;
          rail.rotation.x = -pitch;
          group.add(rail);
          for (let pIdx = 0; pIdx <= 4; pIdx++) {
            const f = pIdx / 4;
            cylinder(x0 + dx * f + side * (width * 0.5 + 0.08), y0 + rise * f + 0.52, z0 + dz * f,
              0.10, 0.12, 1.15, materials.miravel_planks, { collide: false });
          }
        }

        // Walkable step slabs (~0.32m per step, well below PHYSICS.stepHeight = 1.2)
        const steps = 26;
        const stepSpan = Math.max(horiz / steps + 0.45, 1.4);
        for (let i = 0; i <= steps; i++) {
          const f = i / steps;
          const rx = x0 + dx * f;
          const rz = z0 + dz * f;
          const topY = y0 + rise * f + 0.02;
          const slab = box(rx, topY - 0.45, rz, width, 0.9, stepSpan,
            materials.miravel_planks, { kind: 'ship_ramp', walkable: true });
          slab.visible = false;
        }

        // Cyan guide lanterns at foot and top of ramp
        for (const [lx, ly, lz] of [[x0, y0, z0], [x1, y1, z1]]) {
          for (const side of [-1, 1]) {
            const ox = side * (width * 0.5 + 0.36);
            cylinder(lx + ox, ly + 1.1, lz, 0.16, 0.2, 2.2, materials.miravel_planks, { collide: false });
            const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowCyan);
            orb.position.set(lx + ox, ly + 2.4, lz);
            group.add(orb);
          }
        }
      };

      // North dock & gangplank (Miravel Harbor approach side)
      addFloatingDock(sx + 6, sz - 35.5, sx + 6);
      addShipGangplank(sx + 6, sz - 31.5, sx + 6, sz - 7.5, 5.6);

      // South dock & gangplank
      addFloatingDock(sx + 10, sz + 35.5, sx + 10);
      addShipGangplank(sx + 10, sz + 31.5, sx + 10, sz + 7.5, 5.4);

      // Visible hanging rope ladder on mid-hull North side
      for (const side of [-0.6, 0.6]) {
        cylinder(sx - 2 + side, sy + 0.4, sz - 9.35, 0.06, 0.06, 9.6, materials.miravel_slate, { collide: false });
      }
      for (let ry = WORLD.seaLevel + 0.4; ry <= deckTop - 0.2; ry += 0.65) {
        box(sx - 2, ry, sz - 9.35, 1.3, 0.08, 0.12, materials.miravel_planks, { collide: false });
      }

      // [E] fallback boarding points (North dock, South dock, North hull rope ladder)
      addInteractable('ship_board_north', 'ship_board_prompt', sx + 6, dockTop + 1.2, sz - 33.5, 6.5,
        () => ({ type: 'shipBoard', dest: { x: sx + 6, y: deckTop + 0.08, z: sz - 3.5, yaw: Math.PI } }));
      addInteractable('ship_board_south', 'ship_board_prompt', sx + 10, dockTop + 1.2, sz + 33.5, 6.5,
        () => ({ type: 'shipBoard', dest: { x: sx + 10, y: deckTop + 0.08, z: sz + 3.5, yaw: 0 } }));
      addInteractable('ship_board_ladder', 'ship_board_prompt', sx - 2, WORLD.seaLevel + 1.8, sz - 11.0, 6.0,
        () => ({ type: 'shipBoard', dest: { x: sx - 2, y: deckTop + 0.08, z: sz - 4.5, yaw: Math.PI } }));

      // [E] disembark points on deck next to North & South gangplank landings
      addInteractable('ship_disembark_north', 'ship_disembark_prompt', sx + 11.2, deckTop + 1.2, sz - 6.8, 4.2,
        () => ({ type: 'shipBoard', dest: { x: sx + 6, y: dockTop + 0.08, z: sz - 36.0, yaw: Math.PI } }));
      addInteractable('ship_disembark_south', 'ship_disembark_prompt', sx + 15.0, deckTop + 1.2, sz + 6.8, 4.2,
        () => ({ type: 'shipBoard', dest: { x: sx + 10, y: dockTop + 0.08, z: sz + 36.0, yaw: 0 } }));

      // KBS_SEA_BRIDGE_V1: Straight lantern-lit timber pier from Miravel Harbor (-1118, 1172) to Unsinkable Ship North Dock (-1444, 1713)
      {
        const bx0 = -1118, bz0 = 1172;
        const bx1 = sx + 6, bz1 = sz - 37.5; // (-1444, 1712.5) flush into North Floating Dock
        const by0 = Math.max(terrain.heightAt(bx0, bz0) + 0.05, dockTop);
        const by1 = dockTop;
        const dx = bx1 - bx0, dz = bz1 - bz0;
        const totalLen = Math.hypot(dx, dz);
        const dirX = dx / totalLen, dirZ = dz / totalLen;
        const perpX = -dirZ, perpZ = dirX;
        const yaw = Math.atan2(dx, dz);
        const rampDist = 34;
        const bridgeW = 6.0;

        const pierGrp = new THREE.Group();
        pierGrp.name = 'KBS_MiravelSeaPier';
        pierGrp.userData.kbsPreserve = true;

        const yAtDist = (dist) => {
          if (dist <= 0) return by0;
          if (dist >= rampDist) return by1;
          const u = dist / rampDist;
          return by0 + (by1 - by0) * u;
        };

        // Visual deck spans (sloped harbor ramp + crisp tiled flat spans across sea)
        const addDeckSpan = (d0, d1) => {
          const y0 = yAtDist(d0), y1 = yAtDist(d1);
          const spanH = d1 - d0;
          const rise = y1 - y0;
          const len3d = Math.hypot(spanH, rise);
          const pitch = Math.atan2(rise, spanH);
          const midD = (d0 + d1) * 0.5;
          const mx = bx0 + dirX * midD;
          const mz = bz0 + dirZ * midD;
          const my = (y0 + y1) * 0.5;

          const deck = new THREE.Mesh(new THREE.BoxGeometry(bridgeW, 0.45, len3d + 0.2), materials.miravel_planks);
          deck.position.set(mx, my - 0.225, mz);
          deck.rotation.order = 'YXZ';
          deck.rotation.y = yaw;
          deck.rotation.x = -pitch;
          deck.receiveShadow = true;
          pierGrp.add(deck);

          for (const side of [-1, 1]) {
            const ox = perpX * side * (bridgeW * 0.5 - 0.14);
            const oz = perpZ * side * (bridgeW * 0.5 - 0.14);
            const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, len3d + 0.15), materials.miravel_slate);
            curb.position.set(mx + ox, my + 0.14, mz + oz);
            curb.rotation.order = 'YXZ';
            curb.rotation.y = yaw;
            curb.rotation.x = -pitch;
            pierGrp.add(curb);

            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, len3d + 0.15), materials.miravel_planks);
            rail.position.set(mx + ox, my + 1.05, mz + oz);
            rail.rotation.order = 'YXZ';
            rail.rotation.y = yaw;
            rail.rotation.x = -pitch;
            pierGrp.add(rail);
          }
        };

        // Sloped approach from harbor
        addDeckSpan(0, rampDist);
        // Flat sea causeway spans every 24m
        for (let d = rampDist; d < totalLen; d += 24) {
          addDeckSpan(d, Math.min(totalLen, d + 24));
        }

        // Instanced support pilings & railing posts (1 draw call each)
        const pilingStep = 12;
        const pilingCount = (Math.floor(totalLen / pilingStep) + 1) * 2;
        const pilingInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.30, 8.5, 7), materials.miravel_slate, pilingCount);
        const postInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.10, 0.11, 1.25, 6), materials.miravel_planks, pilingCount);
        const dummy = new THREE.Object3D();
        let pi = 0;
        for (let d = 0; d <= totalLen && pi < pilingCount; d += pilingStep) {
          const py = yAtDist(d);
          for (const side of [-1, 1]) {
            if (pi >= pilingCount) break;
            const pxP = bx0 + dirX * d + perpX * side * (bridgeW * 0.5 - 0.16);
            const pzP = bz0 + dirZ * d + perpZ * side * (bridgeW * 0.5 - 0.16);
            dummy.position.set(pxP, py - 4.35, pzP);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            pilingInst.setMatrixAt(pi, dummy.matrix);

            dummy.position.set(pxP, py + 0.55, pzP);
            dummy.updateMatrix();
            postInst.setMatrixAt(pi, dummy.matrix);
            pi++;
          }
        }
        pilingInst.count = pi;
        postInst.count = pi;
        pilingInst.instanceMatrix.needsUpdate = true;
        postInst.instanceMatrix.needsUpdate = true;
        pierGrp.add(pilingInst, postInst);

        // Instanced glowing blue-flame guide lanterns along pier (2 draw calls)
        const lanternStep = 36;
        const lanternCount = (Math.floor(totalLen / lanternStep) + 1) * 2;
        const lPostInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.15, 2.7, 6), materials.miravel_slate, lanternCount);
        const lOrbInst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.32, 0), glowCyan, lanternCount);
        let li = 0;
        for (let d = 8; d <= totalLen && li < lanternCount; d += lanternStep) {
          const py = yAtDist(d);
          for (const side of [-1, 1]) {
            if (li >= lanternCount) break;
            const lxL = bx0 + dirX * d + perpX * side * (bridgeW * 0.5 + 0.25);
            const lzL = bz0 + dirZ * d + perpZ * side * (bridgeW * 0.5 + 0.25);
            dummy.position.set(lxL, py + 1.35, lzL);
            dummy.updateMatrix();
            lPostInst.setMatrixAt(li, dummy.matrix);

            dummy.position.set(lxL, py + 2.85, lzL);
            dummy.updateMatrix();
            lOrbInst.setMatrixAt(li, dummy.matrix);
            li++;
          }
        }
        lPostInst.count = li;
        lOrbInst.count = li;
        lPostInst.instanceMatrix.needsUpdate = true;
        lOrbInst.instanceMatrix.needsUpdate = true;
        pierGrp.add(lPostInst, lOrbInst);
        group.add(pierGrp);

        // Dense smooth walkable colliders along the pier (step <= 0.18m on ramp, seamless over water)
        for (let d = 0; d <= totalLen; d += (d < rampDist ? 2.0 : 3.8)) {
          const topY = yAtDist(d);
          const cxB = bx0 + dirX * d;
          const czB = bz0 + dirZ * d;
          registerCollider(cxB - 3.3, topY - 1.1, czB - 3.3, cxB + 3.3, topY, czB + 3.3,
            { kind: 'sea_bridge', walkable: true });
        }
      }
    }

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
    phaseTideCratesRef = crates;
    _puzzleVisualSync.phaseTide = (visibleArr) => {
      if (crates[0]) crates[0].visible = visibleArr ? !!visibleArr[0] : true;
      if (crates[1]) crates[1].visible = visibleArr ? !!visibleArr[1] : true;
    };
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
    archiveDome.castShadow = true;
    archiveDome.receiveShadow = true;
    group.add(archiveDome);
    // Shadow Catacombs tunnel arches beneath the archive.
    for (let i = 0; i < 6; i++) {
      const tx = ax - 20 + i * 8;
      box(tx, ag - 6, az + 26, 2.0, 12, 2.0, materials.five_eyed_stone);
      box(tx, ag - 0.4, az + 26, 8, 1.2, 10, materials.five_eyed_stone, { collide: false });
    }
    const falseBookcase = box(ax - 10, ag + 3.5, az + 11.5, 7.5, 7, 1.4, arch.woodDark, { tileMeters: 2.2 });
    // Shelves & books are children in local space (case spans x [-3.75,3.75], y [-3.5,3.5], front z = +0.7)
    // so toggling falseBookcase.visible = false hides the entire bookshelf assembly at once.
    localBox(falseBookcase, 0, 0, 0.73, 7.3, 6.8, 0.06, arch.recess, { castShadow: false });
    localBox(falseBookcase, -3.69, 0, 0.96, 0.2, 7.04, 0.5, arch.woodDark);
    localBox(falseBookcase, 3.69, 0, 0.96, 0.2, 7.04, 0.5, arch.woodDark);
    localBox(falseBookcase, 0, 3.56, 0.99, 7.82, 0.16, 0.52, arch.woodDark);
    localBox(falseBookcase, 0, -3.38, 0.99, 7.78, 0.22, 0.54, arch.woodDark);
    for (const dx of [-1.2, 1.2]) {
      localBox(falseBookcase, dx, 0.1, 0.96, 0.08, 6.72, 0.44, arch.woodDark);
    }
    const shelfYs = [-2.2, -1.0, 0.2, 1.4, 2.6];
    for (const sy of shelfYs) {
      localBox(falseBookcase, 0, sy, 0.97, 7.2, 0.09, 0.46, arch.woodDark);
    }
    const bays = [[-3.52, -1.28], [-1.12, 1.12], [1.28, 3.52]];
    const bookBuckets = [[], [], []];
    const brng = new PRNG(0xb00c5e1);
    for (let s = 0; s < shelfYs.length; s++) {
      const topY = shelfYs[s] + 0.045;
      for (let b = 0; b < bays.length; b++) {
        let cx = bays[b][0];
        const bayMax = bays[b][1];
        while (cx < bayMax - 0.13) {
          const bw = brng.range(0.1, 0.19);
          if (cx + bw > bayMax) break;
          const bh = brng.range(0.64, 0.8);
          const bd = brng.range(0.32, 0.38);
          const ci = Math.min(2, Math.floor(brng.next() * 3));
          bookBuckets[ci].push(cx + bw * 0.5, topY + bh * 0.5, 0.98, bw, bh, bd);
          cx += bw + 0.012 + (brng.chance(0.1) ? 0.11 : 0);
        }
      }
    }
    const bookMats = [arch.bookRed, arch.bookTeal, arch.bookOchre];
    const scratchM = new THREE.Matrix4();
    for (let c = 0; c < 3; c++) {
      const arr = bookBuckets[c];
      const count = arr.length / 6;
      if (count === 0) continue;
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bookMats[c], count);
      for (let i = 0; i < count; i++) {
        const o = i * 6;
        scratchM.makeScale(arr[o + 3], arr[o + 4], arr[o + 5]);
        scratchM.setPosition(arr[o], arr[o + 1], arr[o + 2]);
        inst.setMatrixAt(i, scratchM);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      falseBookcase.add(inst);
    }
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
    spireTip.castShadow = true;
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
      const shards = Object.values(state.sixthWorldClues).filter(Boolean).length;
      state.subRealm = keys >= 4 ? 'or_noor' : null;
      return { type: 'fifthGate', unlocked: keys >= 4, keys, shards, allShards: shards >= 5, subRealm: state.subRealm };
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
  // KBS_PURGE_LEGACY_4_KINGDOMS: keep quests/landmarks/campfires, purge broken floating boxes & blocking colliders
  const _kbsRoots = [scene];
  if (typeof group !== 'undefined' && group && group !== scene) _kbsRoots.push(group);
  const _kbsPreMeshes = new Set();
  for (let r = 0; r < _kbsRoots.length; r++) {
    _kbsRoots[r].traverse((o) => _kbsPreMeshes.add(o));
  }
  const _kbsColStart = colliders.length;
  const _kbsInterStart = Array.isArray(interactables) ? interactables.length : -1;

  buildVarion();
  buildZahir();
  buildMiravel();
  buildArcadiaAndOrNoor();

  // KBS_PURGE_PRESERVE_V1: Keep Unsinkable Ship & Sea Pier colliders active
  const _kbsKeepKinds = new Set(['ship_deck', 'ship_ramp', 'ship_dock', 'sea_bridge']);
  for (let i = _kbsColStart; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c) continue;
    const cxC = (c.minX + c.maxX) * 0.5;
    const czC = (c.minZ + c.maxZ) * 0.5;
    const nearShip = (cxC + 1450) * (cxC + 1450) + (czC - 1750) * (czC - 1750) < 110 * 110;
    if (!nearShip && !_kbsKeepKinds.has(c.kind)) c.active = false;
  }
  const _kbsTmpV = new THREE.Vector3();
  for (let r = 0; r < _kbsRoots.length; r++) {
    _kbsRoots[r].updateMatrixWorld(true);
    _kbsRoots[r].traverse((o) => {
      if (_kbsPreMeshes.has(o) || !o.isMesh) return;
      for (let anc = o; anc; anc = anc.parent) {
        if (anc.userData && anc.userData.kbsPreserve) return;
      }
      o.getWorldPosition(_kbsTmpV);
      if ((_kbsTmpV.x + 1450) * (_kbsTmpV.x + 1450) + (_kbsTmpV.z - 1750) * (_kbsTmpV.z - 1750) < 110 * 110) return;
      for (let k = 0; k < _kbsKeepCoords.length; k++) {
        const kc = _kbsKeepCoords[k];
        const dx = _kbsTmpV.x - kc.x;
        const dz = _kbsTmpV.z - kc.z;
        if (dx * dx + dz * dz < 14) return;
      }
      o.visible = false;
    });
  }
  if (_kbsInterStart >= 0) {
    for (let i = _kbsInterStart; i < interactables.length; i++) {
      const it = interactables[i];
      if (!it || typeof it.x !== 'number' || typeof it.z !== 'number') continue;
      const gy = terrain.heightAt(it.x, it.z);
      if (gy > WORLD.seaLevel + 0.5 && it.y > gy + 3.2) {
        it.y = gy + 1.8;
      }
    }
  }
  const _kbsAnimObjects = buildKingdomOverhaulV2();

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
    // KBS_ANIM_OVERHAUL_V2
    if (typeof _kbsAnimObjects !== 'undefined' && _kbsAnimObjects) {
      for (let i = 0; i < _kbsAnimObjects.length; i++) {
        const a = _kbsAnimObjects[i];
        if (a.type === 'spin') {
          a.mesh.rotation.x += a.rx * dt;
          a.mesh.rotation.y += a.ry * dt;
          a.mesh.rotation.z += a.rz * dt;
        } else if (a.type === 'bob') {
          a.mesh.position.y = a.baseY + Math.sin(time * a.speed + a.phase) * a.amp;
        }
      }
    }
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

  // KBS_INTERACT_REACH_V1: Horizontal reach + vertical tolerance so overhead bells & tall gates respond to [E]
  function findNearest(playerPos, range) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < interactables.length; i++) {
      const item = interactables[i];
      if (item.id && item.id.startsWith('sixth_')) {
        const k = item.id.slice(6);
        if (state.sixthWorldClues[k]) continue;
        if (item.id === 'sixth_elora' && !state.bellRung) continue;
      }
      const dx = item.position.x - playerPos.x;
      const dz = item.position.z - playerPos.z;
      const dy = Math.abs(item.position.y - playerPos.y);
      const horiz = Math.hypot(dx, dz);
      const maxVert = (item.id && item.id.startsWith('ship_')) ? 3.2 : 5.6;
      const reach = Math.max(range, item.radius);
      if (horiz <= reach && dy <= maxVert) {
        const score = horiz + dy * 0.16;
        if (score < bestScore) {
          bestScore = score;
          best = item;
        }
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
      volumetrics[i].uniforms.uIntensity.value = 0.0;
    }
    for (let i = 0; i < dynamicLights.length; i++) {
      dynamicLights[i].visible = q > 0 || i % 2 === 0;
    }
  }

  function dispose() {
    scene.remove(group);
    const sharedMatList = Object.values(materials);
    group.traverse((obj) => {
      if (obj.isInstancedMesh && obj.dispose) obj.dispose();
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && obj.material.dispose && !ARCH_SET.has(obj.material) && !sharedMatList.includes(obj.material)) {
        obj.material.dispose();
      }
    });
    for (const g of [glowCyan, glowGold, glowBlue, glowAmber, glowViolet, glowWater]) g.dispose();
  }





  // KBS_KINGDOM_OVERHAUL_V2_START
  // V3: Symmetrical, single-level kingdoms with procedural 512px PBR textures & real shadows
  function buildKingdomOverhaulV2() {
    const root = new THREE.Group();
    root.name = 'KBS_KingdomOverhaulV3';

    // KBS_MIRAVEL_SHARD_BRIDGE_V1: Walkable lantern-lit wooden sea bridge from Miravel Harbor coast to sixth_miravel
    {
      const shardItem = interactables.find((it) => it && it.id === 'sixth_miravel');
      if (shardItem && shardItem.position) {
        const tx = shardItem.position.x;
        const tz = shardItem.position.z;
        const hx = -1080, hz = 1140; // Miravel Harbor center
        const fullDx = tx - hx;
        const fullDz = tz - hz;
        const fullDist = Math.hypot(fullDx, fullDz);

        if (fullDist > 24) {
          const ux = fullDx / fullDist;
          const uz = fullDz / fullDist;
          // Find the last solid shoreline point along the line from Miravel Harbor toward the shard
          let shoreDist = 28;
          for (let d = 20; d < fullDist - 12; d += 2) {
            const gy = terrain.heightAt(hx + ux * d, hz + uz * d);
            if (gy >= WORLD.seaLevel + 1.1) shoreDist = d;
          }
          const startDist = Math.max(12, shoreDist - 4);
          const sx = hx + ux * startDist;
          const sz = hz + uz * startDist;
          const startY = Math.max(WORLD.seaLevel + 1.4, terrain.heightAt(sx, sz));
          const deckY = WORLD.seaLevel + 2.45;
          const bridgeLen = fullDist - startDist;
          const yaw = Math.atan2(fullDx, fullDz);

          const deckMat = new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.86, metalness: 0.05 });
          const postMat = new THREE.MeshStandardMaterial({ color: 0x46301f, roughness: 0.90, metalness: 0.05 });
          const lanternMat = new THREE.MeshStandardMaterial({
            color: 0x9beeff, emissive: 0x48d8ff, emissiveIntensity: 2.2, roughness: 0.25, metalness: 0.1
          });

          const bridgeGroup = new THREE.Group();
          bridgeGroup.name = 'KBS_MiravelShardBridge';
          const rampLen = Math.min(20, bridgeLen * 0.25);

          const yAt = (distAlong) => {
            if (distAlong < rampLen) {
              const k = distAlong / Math.max(1, rampLen);
              return startY + (deckY - startY) * (k * k * (3 - 2 * k));
            }
            return deckY;
          };

          // Visual wooden planks + side curbs every 6m
          const segLen = 6.0;
          const segCount = Math.ceil(bridgeLen / segLen);
          const plankGeo = new THREE.BoxGeometry(5.6, 0.36, segLen + 0.25);
          const railGeo = new THREE.BoxGeometry(0.22, 0.32, segLen + 0.25);
          const postGeo = new THREE.CylinderGeometry(0.22, 0.26, 7.5, 8);
          const lampGeo = new THREE.OctahedronGeometry(0.30, 0);

          for (let i = 0; i < segCount; i++) {
            const d0 = i * segLen;
            const d1 = Math.min(bridgeLen, d0 + segLen);
            const dm = (d0 + d1) * 0.5;
            const y0 = yAt(d0);
            const y1 = yAt(d1);
            const ym = (y0 + y1) * 0.5;
            const pitch = Math.atan2(y0 - y1, Math.max(0.1, d1 - d0));

            const seg = new THREE.Group();
            seg.position.set(sx + ux * dm, ym - 0.18, sz + uz * dm);
            seg.rotation.y = yaw;
            seg.rotation.x = pitch;

            const plank = new THREE.Mesh(plankGeo, deckMat);
            plank.receiveShadow = true;
            plank.castShadow = true;
            seg.add(plank);

            const railL = new THREE.Mesh(railGeo, postMat);
            railL.position.set(-2.65, 0.28, 0);
            const railR = new THREE.Mesh(railGeo, postMat);
            railR.position.set(2.65, 0.28, 0);
            seg.add(railL, railR);
            bridgeGroup.add(seg);

            // Support pilings every 12m & glowing blue-flame lanterns every 24m
            if (i % 2 === 0) {
              const pxL = sx + ux * dm - uz * 2.5;
              const pzL = sz + uz * dm + ux * 2.5;
              const pxR = sx + ux * dm + uz * 2.5;
              const pzR = sz + uz * dm - ux * 2.5;
              const pL = new THREE.Mesh(postGeo, postMat);
              pL.position.set(pxL, ym - 2.6, pzL);
              const pR = new THREE.Mesh(postGeo, postMat);
              pR.position.set(pxR, ym - 2.6, pzR);
              bridgeGroup.add(pL, pR);

              if (i % 4 === 0) {
                const side = (i % 8 === 0) ? 1 : -1;
                const lx = sx + ux * dm + uz * (2.5 * side);
                const lz = sz + uz * dm - ux * (2.5 * side);
                const lamp = new THREE.Mesh(lampGeo, lanternMat);
                lamp.position.set(lx, ym + 1.45, lz);
                bridgeGroup.add(lamp);
              }
            }
          }

          // Smooth overlapping walkable AABB colliders along the diagonal centerline
          for (let d = 0; d <= bridgeLen; d += 2.6) {
            const cx = sx + ux * d;
            const cz = sz + uz * d;
            const cy = yAt(d);
            registerCollider(cx - 3.1, cy - 1.2, cz - 3.1, cx + 3.1, cy, cz + 3.1, {
              kind: 'miravel_shard_bridge', walkable: true
            });
          }

          // Destination wooden dock platform right beneath the shard
          const dock = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 10.5), deckMat);
          dock.position.set(tx, deckY - 0.275, tz);
          dock.receiveShadow = true;
          dock.castShadow = true;
          bridgeGroup.add(dock);

          for (const [ox, oz] of [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]]) {
            const cp = new THREE.Mesh(postGeo, postMat);
            cp.position.set(tx + ox, deckY - 2.2, tz + oz);
            bridgeGroup.add(cp);
            const cl = new THREE.Mesh(lampGeo, lanternMat);
            cl.position.set(tx + ox, deckY + 1.85, tz + oz);
            bridgeGroup.add(cl);
          }

          registerCollider(tx - 5.4, deckY - 1.5, tz - 5.4, tx + 5.4, deckY, tz + 5.4, {
            kind: 'miravel_shard_dock', walkable: true
          });

          // Ensure the shard interactable & its visual crystal sit cleanly above the dock
          if (shardItem.position.y < deckY + 0.6) {
            const oldY = shardItem.position.y;
            const newY = deckY + 1.25;
            const dyLift = newY - oldY;
            shardItem.position.y = newY;
            group.traverse((obj) => {
              if (!obj || !obj.isMesh || !obj.position) return;
              const mdx = obj.position.x - tx;
              const mdz = obj.position.z - tz;
              if (mdx * mdx + mdz * mdz < 6.25 && Math.abs(obj.position.y - oldY) < 2.5) {
                obj.position.y += dyLift;
              }
            });
          }

          root.add(bridgeGroup);
        }
      }
    }
    const anims = [];

    // --- Procedural High-Detail Canvas PBR Texture Generator (albedo + bump) ---
    function makePBRTextures(kind, repeatX = 2, repeatY = 2) {
      const S = 512;
      const cCol = document.createElement('canvas'); cCol.width = S; cCol.height = S;
      const ctx = cCol.getContext('2d');
      const cBmp = document.createElement('canvas'); cBmp.width = S; cBmp.height = S;
      const btx = cBmp.getContext('2d');

      // Deterministic fast hash for crisp stonework noise
      let seed = kind.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 1337) >>> 0;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

      const fillNoise = (targetCtx, count, minA, maxA, size, light) => {
        for (let i = 0; i < count; i++) {
          const x = rnd() * S, y = rnd() * S;
          const v = light ? (185 + Math.floor(rnd() * 70)) : Math.floor(rnd() * 70);
          const a = minA + rnd() * (maxA - minA);
          targetCtx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + a.toFixed(3) + ')';
          targetCtx.fillRect(x, y, size + rnd() * size, size + rnd() * size);
        }
      };

      const drawAshlar = (baseHex, mortarHex, rows, cols, jitter, frost = false, goldBand = false) => {
        ctx.fillStyle = mortarHex; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#2a2a2a'; btx.fillRect(0, 0, S, S);
        const rh = S / rows, cw = S / cols;
        const br = (baseHex >> 16) & 255, bg = (baseHex >> 8) & 255, bb = baseHex & 255;
        for (let r = 0; r < rows; r++) {
          const off = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const bx = c * cw + off + 3;
            const by = r * rh + 3;
            const bw = cw - 6, bh = rh - 6;
            const d = Math.floor((rnd() - 0.5) * jitter);
            const rr = Math.max(0, Math.min(255, br + d));
            const gg = Math.max(0, Math.min(255, bg + d));
            const bb2 = Math.max(0, Math.min(255, bb + d));
            ctx.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb2 + ')';
            ctx.fillRect(bx, by, bw, bh);
            // Beveled top highlight & bottom shade
            ctx.fillStyle = 'rgba(255,255,255,0.11)'; ctx.fillRect(bx, by, bw, 4);
            ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(bx, by + bh - 4, bw, 4);
            const bv = 165 + Math.floor((rnd() - 0.5) * 45);
            btx.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
            btx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
            if (frost && rnd() < 0.35) {
              ctx.fillStyle = 'rgba(215,240,255,0.22)';
              ctx.fillRect(bx, by, bw, 7 + rnd() * 6);
            }
          }
        }
        if (goldBand) {
          ctx.fillStyle = 'rgba(235,190,85,0.45)';
          ctx.fillRect(0, S * 0.48, S, 10);
          ctx.fillRect(0, S * 0.51, S, 4);
        }
        fillNoise(ctx, 1800, 0.03, 0.09, 3, true);
        fillNoise(ctx, 1800, 0.04, 0.12, 3, false);
        fillNoise(btx, 2200, 0.06, 0.16, 3, false);
      };

      if (kind === 'basalt') {
        drawAshlar(0x3a4556, '#1a202b', 8, 4, 28, true, false);
      } else if (kind === 'sandstone') {
        drawAshlar(0xdfba84, '#8c653a', 8, 4, 26, false, true);
      } else if (kind === 'whiteStone') {
        drawAshlar(0xe9edf2, '#a7b4c2', 10, 5, 16, false, false);
      } else if (kind === 'marble') {
        ctx.fillStyle = '#f3f0f8'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#c8c8c8'; btx.fillRect(0, 0, S, S);
        // Subtle architectural marble slab seams
        ctx.strokeStyle = 'rgba(175,165,195,0.35)'; ctx.lineWidth = 3;
        btx.strokeStyle = '#606060'; btx.lineWidth = 3;
        for (let i = 1; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(0, i * 128); ctx.lineTo(S, i * 128); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, S); ctx.stroke();
          btx.beginPath(); btx.moveTo(0, i * 128); btx.lineTo(S, i * 128); btx.stroke();
        }
        // Flowing gold & lavender marble veins
        for (let v = 0; v < 22; v++) {
          const isGold = v % 3 === 0;
          ctx.strokeStyle = isGold ? 'rgba(218,182,102,0.34)' : 'rgba(145,136,178,0.24)';
          ctx.lineWidth = isGold ? 1.8 : 2.8;
          ctx.beginPath();
          let vx = rnd() * S, vy = rnd() * S;
          ctx.moveTo(vx, vy);
          for (let s = 0; s < 10; s++) {
            vx += 24 + rnd() * 44;
            vy += (rnd() - 0.45) * 42;
            ctx.lineTo(vx, vy);
          }
          ctx.stroke();
        }
        fillNoise(ctx, 900, 0.02, 0.05, 4, true);
      } else if (kind === 'terracotta') {
        ctx.fillStyle = '#803422'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#303030'; btx.fillRect(0, 0, S, S);
        const rows = 10, cols = 12, rh = S / rows, cw = S / cols;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * cw + 2, y = r * rh + 2;
            const d = Math.floor((rnd() - 0.5) * 24);
            ctx.fillStyle = 'rgb(' + (194 + d) + ',' + (94 + d) + ',' + (62 + d) + ')';
            ctx.fillRect(x, y, cw - 4, rh - 5);
            ctx.fillStyle = 'rgba(255,220,190,0.18)'; ctx.fillRect(x, y, cw - 4, 4);
            btx.fillStyle = '#d8d8d8'; btx.fillRect(x + 1, y + 1, cw - 6, rh - 7);
          }
        }
      } else if (kind === 'paving_varion' || kind === 'paving_zahir' || kind === 'paving_miravel' || kind === 'paving_arcadia') {
        const pal = kind === 'paving_varion' ? [0x445266, '#1f2836', 'rgba(135,215,255,0.22)']
          : kind === 'paving_zahir' ? [0xd8b179, '#8c653a', 'rgba(245,205,110,0.30)']
          : kind === 'paving_miravel' ? [0xd9e1e8, '#7e90a1', 'rgba(42,92,135,0.22)']
          : [0xeae6f4, '#b5acc7', 'rgba(232,194,104,0.38)'];
        drawAshlar(pal[0], pal[1], 8, 8, 18, false, false);
        // Ornamental border framing every tile
        ctx.strokeStyle = pal[2]; ctx.lineWidth = 6;
        ctx.strokeRect(10, 10, S - 20, S - 20);
      } else if (kind === 'gold') {
        ctx.fillStyle = '#eec262'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#a0a0a0'; btx.fillRect(0, 0, S, S);
        for (let i = 0; i < 650; i++) {
          const y = rnd() * S;
          ctx.fillStyle = i % 2 ? 'rgba(255,244,195,0.15)' : 'rgba(140,95,20,0.14)';
          ctx.fillRect(0, y, S, 1.5 + rnd() * 2);
        }
        ctx.strokeStyle = 'rgba(120,78,16,0.35)'; ctx.lineWidth = 4;
        ctx.strokeRect(14, 14, S - 28, S - 28);
      } else if (kind === 'wood') {
        ctx.fillStyle = '#5e3c23'; ctx.fillRect(0, 0, S, S);
        btx.fillStyle = '#888888'; btx.fillRect(0, 0, S, S);
        for (let r = 0; r < 8; r++) {
          const y = r * 64;
          const d = Math.floor((rnd() - 0.5) * 20);
          ctx.fillStyle = 'rgb(' + (104 + d) + ',' + (68 + d) + ',' + (41 + d) + ')';
          ctx.fillRect(0, y + 2, S, 60);
          ctx.fillStyle = '#2d1a0d'; ctx.fillRect(0, y, S, 3);
          btx.fillStyle = '#262626'; btx.fillRect(0, y, S, 4);
        }
        fillNoise(ctx, 900, 0.04, 0.1, 14, false);
      }

      const map = new THREE.CanvasTexture(cCol);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repeatX, repeatY);
      map.anisotropy = 8;

      const bumpMap = new THREE.CanvasTexture(cBmp);
      bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
      bumpMap.repeat.set(repeatX, repeatY);
      bumpMap.anisotropy = 8;

      return { map, bumpMap };
    }

    const T = {
      basalt:    makePBRTextures('basalt', 2, 3),
      sandstone: makePBRTextures('sandstone', 2, 3),
      whiteStone:makePBRTextures('whiteStone', 2, 3),
      marble:    makePBRTextures('marble', 2, 3),
      terracotta:makePBRTextures('terracotta', 3, 2),
      gold:      makePBRTextures('gold', 2, 2),
      wood:      makePBRTextures('wood', 2, 2),
      pavVarion: makePBRTextures('paving_varion', 10, 10),
      pavZahir:  makePBRTextures('paving_zahir', 10, 10),
      pavMiravel:makePBRTextures('paving_miravel', 9, 9),
      pavArcadia:makePBRTextures('paving_arcadia', 11, 11)
    };

    const M = {
      basalt:      new THREE.MeshStandardMaterial({ map: T.basalt.map, bumpMap: T.basalt.bumpMap, bumpScale: 0.35, roughness: 0.78, metalness: 0.18 }),
      basaltDark:  new THREE.MeshStandardMaterial({ map: T.basalt.map, bumpMap: T.basalt.bumpMap, bumpScale: 0.4, color: 0x6f7c91, roughness: 0.85, metalness: 0.22 }),
      snowRoof:    new THREE.MeshStandardMaterial({ color: 0xc5d8ea, roughness: 0.72, metalness: 0.06 }),
      ice:         new THREE.MeshStandardMaterial({ color: 0x9be9ff, emissive: 0x2292d4, emissiveIntensity: 1.35, roughness: 0.12, metalness: 0.25 }),
      varionCloth: new THREE.MeshStandardMaterial({ color: 0x1a4e85, roughness: 0.82, side: THREE.DoubleSide }),
      sandstone:   new THREE.MeshStandardMaterial({ map: T.sandstone.map, bumpMap: T.sandstone.bumpMap, bumpScale: 0.35, color: 0xd4bc98, roughness: 0.82, metalness: 0.06 }),
      sandDark:    new THREE.MeshStandardMaterial({ map: T.sandstone.map, bumpMap: T.sandstone.bumpMap, bumpScale: 0.4, color: 0xc49c6e, roughness: 0.82, metalness: 0.1 }),
      lapis:       new THREE.MeshStandardMaterial({ color: 0x1c5985, roughness: 0.32, metalness: 0.35 }),
      gold:        new THREE.MeshStandardMaterial({ map: T.gold.map, bumpMap: T.gold.bumpMap, bumpScale: 0.15, emissive: 0x5c3e08, emissiveIntensity: 0.35, roughness: 0.24, metalness: 0.86 }),
      zahirCloth:  new THREE.MeshStandardMaterial({ color: 0xb52b2a, roughness: 0.82, side: THREE.DoubleSide }),
      whiteStone:  new THREE.MeshStandardMaterial({ map: T.whiteStone.map, bumpMap: T.whiteStone.bumpMap, bumpScale: 0.28, color: 0xc2ccd8, roughness: 0.76, metalness: 0.06 }),
      navyTrim:    new THREE.MeshStandardMaterial({ color: 0x173c5e, roughness: 0.42, metalness: 0.28 }),
      terracotta:  new THREE.MeshStandardMaterial({ map: T.terracotta.map, bumpMap: T.terracotta.bumpMap, bumpScale: 0.35, roughness: 0.76, metalness: 0.05 }),
      woodDock:    new THREE.MeshStandardMaterial({ map: T.wood.map, bumpMap: T.wood.bumpMap, bumpScale: 0.28, roughness: 0.82, metalness: 0.06 }),
      sail:        new THREE.MeshStandardMaterial({ color: 0xfbf5e8, roughness: 0.88, side: THREE.DoubleSide }),
      marble:      new THREE.MeshStandardMaterial({ map: T.marble.map, bumpMap: T.marble.bumpMap, bumpScale: 0.16, color: 0xd0cadc, roughness: 0.44, metalness: 0.12 }),
      marbleTrim:  new THREE.MeshStandardMaterial({ map: T.marble.map, color: 0xd9d2e8, roughness: 0.35, metalness: 0.22 }),
      arcane:      new THREE.MeshStandardMaterial({ color: 0x99f8ff, emissive: 0x33d4f5, emissiveIntensity: 2.1, roughness: 0.12, metalness: 0.2 }),
      flame:       new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: 0xff7014, emissiveIntensity: 2.6, roughness: 0.25 }),
      pavVarion:   new THREE.MeshStandardMaterial({ map: T.pavVarion.map, bumpMap: T.pavVarion.bumpMap, bumpScale: 0.22, roughness: 0.76, metalness: 0.12 }),
      pavZahir:    new THREE.MeshStandardMaterial({ map: T.pavZahir.map, bumpMap: T.pavZahir.bumpMap, bumpScale: 0.24, color: 0xcab28e, roughness: 0.86, metalness: 0.06 }),
      pavMiravel:  new THREE.MeshStandardMaterial({ map: T.pavMiravel.map, bumpMap: T.pavMiravel.bumpMap, bumpScale: 0.22, color: 0xb0bcc9, roughness: 0.86, metalness: 0.08 }),
      pavArcadia:  new THREE.MeshStandardMaterial({ map: T.pavArcadia.map, bumpMap: T.pavArcadia.bumpMap, bumpScale: 0.18, color: 0xbdb7cf, roughness: 0.54, metalness: 0.14 })
    };

    const gBox = new THREE.BoxGeometry(1, 1, 1);
    const gCyl = new THREE.CylinderGeometry(1, 1, 1, 16);
    const gDisc = new THREE.CylinderGeometry(1, 1.03, 1, 40);
    const gCone = new THREE.ConeGeometry(1, 1, 8);
    const gOct = new THREE.OctahedronGeometry(1, 0);
    const gSphere = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const gTorus = new THREE.TorusGeometry(1, 0.042, 12, 64);

    const groundY = (x, z) => terrain.heightAt(x, z);

    function part(parent, geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, cast = true) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = cast;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }

    // Unified single-level circular courtyard paving slab (decorative, flush with flat plateau)
    function addCourtyardFloor(cx, cz, baseY, radius, floorMat, rimMat) {
      part(root, gDisc, floorMat, cx, baseY - 0.12, cz, radius, 0.34, radius, 0, 0, 0, false);
      // Decorative outer curb ring (low, walkable, no collider)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.4, 0.32, 8, 56), rimMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(cx, baseY + 0.08, cz);
      ring.receiveShadow = true;
      root.add(ring);
    }

    // All structures inside a kingdom share the EXACT same baseY (zero uneven steps!)
    function levelBox(x, z, baseY, w, h, d, mat, rotY = 0, collide = false) {
      const depthBelow = 3.0;
      const m = part(root, gBox, mat, x, baseY + h * 0.5 - depthBelow * 0.5, z, w, h + depthBelow, d, 0, rotY, 0, true);
      if (collide) {
        const c = Math.abs(Math.cos(rotY)), s = Math.abs(Math.sin(rotY));
        const ex = (w * c + d * s) * 0.5;
        const ez = (w * s + d * c) * 0.5;
        registerCollider(x - ex, baseY - 2, z - ez, x + ex, baseY + h, z + ez, { kind: 'kbs_v3_solid' });
      }
      return baseY + h;
    }

    function levelPillar(x, z, baseY, r, h, mat, capMat = null, collide = true) {
      part(root, gCyl, mat, x, baseY + h * 0.5 - 1.5, z, r, h + 3.0, r, 0, 0, 0, true);
      part(root, gBox, capMat || mat, x, baseY - 0.55, z, r * 2.55, 3.1, r * 2.55, 0, 0, 0, true);
      if (capMat) {
        part(root, gBox, capMat, x, baseY + h + 0.35, z, r * 2.75, 0.85, r * 2.75, 0, 0, 0, true);
      }
      if (collide) {
        const cr = r * 1.05;
        registerCollider(x - cr, baseY - 2, z - cr, x + cr, baseY + h, z + cr, { kind: 'kbs_v3_pillar' });
      }
      return baseY + h;
    }

    function addTower(x, z, baseY, w, h, wallMat, trimMat, roofMat, roofStyle = 'spire', glowMat = null) {
      const top = levelBox(x, z, baseY, w, h, w, wallMat, 0, true);
      // Plinth, mid-belt & crown cornice
      part(root, gBox, trimMat, x, baseY + 0.7, z, w + 1.1, 1.8, w + 1.1);
      part(root, gBox, trimMat, x, baseY + h * 0.52, z, w + 0.65, 0.75, w + 0.65);
      part(root, gBox, trimMat, x, top - 0.2, z, w + 1.0, 1.0, w + 1.0);
      const half = w * 0.5 + 0.1;
      for (const s of [-1, 1]) {
        part(root, gBox, trimMat, x + s * half, top + 0.75, z + half, 1.1, 1.3, 1.1);
        part(root, gBox, trimMat, x + s * half, top + 0.75, z - half, 1.1, 1.3, 1.1);
      }
      if (roofStyle === 'spire') {
        part(root, gCone, roofMat, x, top + w * 0.68, z, w * 0.78, w * 1.45, w * 0.78, 0, Math.PI * 0.25, 0);
      } else if (roofStyle === 'dome') {
        part(root, gSphere, roofMat, x, top + 0.2, z, w * 0.56, w * 0.6, w * 0.56);
        part(root, gCone, trimMat, x, top + w * 0.72, z, 0.45, 2.8, 0.45);
      } else if (roofStyle === 'pylon') {
        part(root, gBox, trimMat, x, top + 0.85, z, w * 0.74, 1.4, w * 0.74);
        part(root, gCone, trimMat, x, top + 2.3, z, w * 0.35, 1.8, w * 0.35, 0, Math.PI * 0.25, 0);
      }
      if (glowMat) {
        const wy = baseY + h * 0.68;
        part(root, gBox, glowMat, x, wy, z + w * 0.51, 0.9, 3.0, 0.2, 0, 0, 0, false);
        part(root, gBox, glowMat, x, wy, z - w * 0.51, 0.9, 3.0, 0.2, 0, 0, 0, false);
        part(root, gBox, glowMat, x + w * 0.51, wy, z, 0.2, 3.0, 0.9, 0, 0, 0, false);
        part(root, gBox, glowMat, x - w * 0.51, wy, z, 0.2, 3.0, 0.9, 0, 0, 0, false);
      }
      return top;
    }

    function addOpenGatehouse(cx, cz, baseY, rotY, clearSpan, gateH, wallMat, trimMat, roofMat, glowMat, roofStyle = 'spire') {
      const cos = Math.cos(rotY), sin = Math.sin(rotY);
      const half = clearSpan * 0.5 + 3.0;
      const tH = addTower(cx - cos * half, cz + sin * half, baseY, 5.8, gateH + 5.5, wallMat, trimMat, roofMat, roofStyle, glowMat);
      addTower(cx + cos * half, cz - sin * half, baseY, 5.8, gateH + 5.5, wallMat, trimMat, roofMat, roofStyle, glowMat);
      const bridgeY = tH - 4.0;
      const bridgeLen = clearSpan + 6.2;
      part(root, gBox, wallMat, cx, bridgeY, cz, bridgeLen, 2.8, 3.8, 0, rotY, 0);
      part(root, gBox, trimMat, cx, bridgeY + 1.8, cz, bridgeLen + 0.8, 0.85, 4.3, 0, rotY, 0);
      part(root, gBox, trimMat, cx, bridgeY - 1.5, cz, bridgeLen - 1.0, 0.55, 4.0, 0, rotY, 0);
      part(root, gOct, glowMat, cx, bridgeY + 0.2, cz, 1.35, 1.9, 2.4, 0, rotY, 0, false);
    }

    function addEnterableHall(cx, cz, baseY, width, depth, wallH, wallMat, trimMat, roofMat, glowMat, roofStyle = 'gable') {
      const hw = width * 0.5, hd = depth * 0.5;
      // Low flush sanctuary threshold (decorative)
      part(root, gBox, trimMat, cx, baseY - 0.08, cz, width + 3.2, 0.32, depth + 3.2, 0, 0, 0, false);
      const zSteps = [-hd, -hd * 0.34, hd * 0.34, hd];
      for (const sz of zSteps) {
        levelPillar(cx - hw, cz + sz, baseY, 1.05, wallH, wallMat, trimMat, true);
        levelPillar(cx + hw, cz + sz, baseY, 1.05, wallH, wallMat, trimMat, true);
      }
      // Rear sanctuary wall
      levelBox(cx, cz - hd, baseY, width + 1.2, wallH, 1.6, wallMat, 0, true);
      const roofY = baseY + wallH + 0.55;
      part(root, gBox, trimMat, cx - hw, roofY, cz, 2.2, 1.4, depth + 2.6);
      part(root, gBox, trimMat, cx + hw, roofY, cz, 2.2, 1.4, depth + 2.6);
      part(root, gBox, trimMat, cx, roofY, cz + hd, width + 2.6, 1.6, 2.2);
      part(root, gBox, trimMat, cx, roofY, cz - hd, width + 2.6, 1.6, 2.2);

      if (roofStyle === 'gable') {
        const slopeW = width * 0.63;
        part(root, gBox, roofMat, cx - width * 0.27, roofY + 2.8, cz, slopeW, 0.75, depth + 3.4, 0, 0, 0.42);
        part(root, gBox, roofMat, cx + width * 0.27, roofY + 2.8, cz, slopeW, 0.75, depth + 3.4, 0, 0, -0.42);
        part(root, gBox, trimMat, cx, roofY + 5.05, cz, 1.2, 1.2, depth + 3.8);
      } else if (roofStyle === 'ziggurat') {
        part(root, gBox, roofMat, cx, roofY + 1.5, cz, width + 2.0, 2.0, depth + 2.0);
        part(root, gBox, trimMat, cx, roofY + 3.4, cz, width * 0.72, 1.8, depth * 0.72);
        part(root, gBox, glowMat, cx, roofY + 5.1, cz, width * 0.34, 1.6, depth * 0.34, 0, 0, 0, false);
      } else {
        part(root, gBox, trimMat, cx, roofY + 0.9, cz, width + 1.8, 1.2, depth + 1.8);
        part(root, gSphere, roofMat, cx, roofY + 1.4, cz, width * 0.46, 6.6, depth * 0.46);
        part(root, gCone, trimMat, cx, roofY + 8.6, cz, 0.55, 2.6, 0.55);
      }
      // Glowing interior focal altar
      part(root, gCyl, trimMat, cx, baseY + 0.55, cz - hd * 0.42, 2.2, 1.2, 2.2);
      const crystal = part(root, gOct, glowMat, cx, baseY + 3.2, cz - hd * 0.42, 1.15, 2.1, 1.15, 0, 0, 0, false);
      anims.push({ type: 'spin', mesh: crystal, rx: 0, ry: 0.75, rz: 0 });
      addPointLight(cx, baseY + 5.0, cz - hd * 0.3, glowMat.emissive.getHex(), 4.5, 52);
    }

    function addBrazier(x, z, baseY, pedMat, glowMat) {
      part(root, gCyl, pedMat, x, baseY + 0.3, z, 0.52, 4.2, 0.52);
      part(root, gBox, pedMat, x, baseY - 0.55, z, 1.35, 1.6, 1.35);
      part(root, gCyl, pedMat, x, baseY + 2.45, z, 0.92, 0.42, 0.92);
      part(root, gOct, glowMat, x, baseY + 3.15, z, 0.62, 0.95, 0.62, 0, 0, 0, false);
    }

    function addBanner(x, z, baseY, rotY, clothMat, poleMat) {
      const g = new THREE.Group();
      g.position.set(x, baseY, z);
      g.rotation.y = rotY;
      part(g, gCyl, poleMat, 0, 3.2, 0, 0.14, 10.8, 0.14);
      part(g, gBox, poleMat, 0, -0.45, 0, 0.68, 1.5, 0.68);
      part(g, gBox, poleMat, 0, 7.8, 0.9, 0.16, 0.16, 2.0);
      part(g, gBox, clothMat, 0, 5.7, 1.0, 0.08, 3.8, 1.5);
      root.add(g);
    }

    function addGalleon(x, z, rotY, scale = 1.0) {
      const wy = Math.max(WORLD.seaLevel, groundY(x, z)) + 0.35;
      const g = new THREE.Group();
      g.position.set(x, wy, z);
      g.rotation.y = rotY;
      g.scale.setScalar(scale);
      part(g, gBox, M.woodDock, 0, 0.8, 0, 5.2, 2.4, 15.0);
      part(g, gBox, M.navyTrim, 0, 2.2, 0, 5.6, 0.65, 15.6);
      part(g, gBox, M.woodDock, 0, 3.0, -5.2, 5.0, 2.2, 4.6);
      part(g, gOct, M.arcane, 0, 4.8, -7.2, 0.6, 0.9, 0.6, 0, 0, 0, false);
      part(g, gCyl, M.woodDock, 0, 2.6, 9.2, 0.22, 6.2, 0.22, 1.15, 0, 0);
      for (const mz of [-1.2, 4.2]) {
        const mh = mz < 0 ? 15.0 : 12.0;
        part(g, gCyl, M.woodDock, 0, mh * 0.5 + 1.5, mz, 0.26, mh, 0.26);
        part(g, gBox, M.woodDock, 0, mh * 0.68, mz, 7.6, 0.22, 0.22);
        part(g, gBox, M.sail, 0, mh * 0.55, mz + 0.35, 7.2, mh * 0.45, 0.18, 0.08, 0, 0);
      }
      root.add(g);
      anims.push({ type: 'bob', mesh: g, baseY: wy, speed: 1.1, amp: 0.28, phase: x * 0.1 });
    }

    // -----------------------------------------------------------------------
    // 1. VARION — Symmetrical Level Glacial Fortress (Citadel of Guardians)
    // -----------------------------------------------------------------------
    function buildVarionCitadel(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 50, M.pavVarion, M.ice);
      // Southern ceremonial stone runner from Fast Travel landing (cz + 38)
      part(root, gBox, M.pavVarion, cx, y - 0.1, cz + 20, 12, 0.32, 42, 0, 0, 0, false);
      // Grand Twin-Tower Ice Gatehouse (15m wide open entry!)
      addOpenGatehouse(cx, cz + 22, y, 0, 15.0, 13.5, M.basalt, M.ice, M.snowRoof, M.ice, 'spire');
      // Symmetrical flanking walls & 4 corner bastions
      addTower(cx - 32, cz + 18, y, 6.4, 17.5, M.basalt, M.ice, M.snowRoof, 'spire', M.ice);
      addTower(cx + 32, cz + 18, y, 6.4, 17.5, M.basalt, M.ice, M.snowRoof, 'spire', M.ice);
      addTower(cx - 32, cz - 26, y, 6.8, 19.5, M.basalt, M.ice, M.snowRoof, 'spire', M.ice);
      addTower(cx + 32, cz - 26, y, 6.8, 19.5, M.basalt, M.ice, M.snowRoof, 'spire', M.ice);
      // Side colonnade galleries (open walkways)
      for (let i = 0; i < 4; i++) {
        const pz = cz + 10 - i * 9.5;
        levelPillar(cx - 24, pz, y, 1.0, 9.5, M.basalt, M.ice, true);
        levelPillar(cx + 24, pz, y, 1.0, 9.5, M.basalt, M.ice, true);
      }
      // Approach braziers & cobalt war banners
      for (const s of [-1, 1]) {
        addBrazier(cx + s * 8.0, cz + 32, y, M.basaltDark, M.flame);
        addBrazier(cx + s * 9.5, cz + 11, y, M.basaltDark, M.flame);
        addBrazier(cx + s * 9.5, cz - 5,  y, M.basaltDark, M.flame);
        addBanner(cx + s * 11.5, cz + 28, y, s > 0 ? Math.PI : 0, M.varionCloth, M.basaltDark);
        addBanner(cx + s * 15.0, cz + 2,  y, s > 0 ? Math.PI : 0, M.varionCloth, M.basaltDark);
      }
      // Enterable Grand Hall of the Guardians
      addEnterableHall(cx, cz - 22, y, 18.0, 21.0, 11.0, M.basalt, M.ice, M.snowRoof, M.ice, 'gable');
      // Sculpted glacial crystal monoliths ringing outer perimeter
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        if (Math.sin(a) > 0.55 && Math.abs(Math.cos(a)) < 0.55) continue;
        const sx = cx + Math.cos(a) * 44, sz = cz + Math.sin(a) * 44;
        part(root, gCone, M.ice, sx, y + 6.5, sz, 2.4, 15.5, 2.4, 0.08, a, -0.06);
      }
      addPointLight(cx, y + 14, cz + 12, 0x99e8ff, 4.5, 78);
    }

    function buildVarionOutpost(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 26, M.pavVarion, M.ice);
      addOpenGatehouse(cx, cz + 16, y, 0, 12.0, 9.5, M.basalt, M.ice, M.snowRoof, M.ice, 'spire');
      addEnterableHall(cx, cz - 10, y, 13.0, 14.0, 8.0, M.basalt, M.ice, M.snowRoof, M.flame, 'gable');
      addBrazier(cx - 6.5, cz + 10, y, M.basaltDark, M.flame);
      addBrazier(cx + 6.5, cz + 10, y, M.basaltDark, M.flame);
    }

    // -----------------------------------------------------------------------
    // 2. ZAHIR — Symmetrical Level Golden Sun-City
    // -----------------------------------------------------------------------
    function buildZahirCity(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 50, M.pavZahir, M.gold);
      part(root, gBox, M.pavZahir, cx, y - 0.1, cz + 18, 12, 0.32, 40, 0, 0, 0, false);
      // Grand Solar Pylon Gatehouse (15m wide open entry)
      addOpenGatehouse(cx, cz + 20, y, 0, 15.0, 13.0, M.sandstone, M.gold, M.lapis, M.gold, 'pylon');
      // Twin Golden-Tipped Obelisks & braziers flanking approach
      for (const s of [-1, 1]) {
        const ox = cx + s * 11.5, oz = cz + 29;
        const top = levelBox(ox, oz, y, 2.4, 15.5, 2.4, M.sandDark, 0, true);
        part(root, gCone, M.gold, ox, top + 1.8, oz, 1.8, 3.6, 1.8, 0, Math.PI * 0.25, 0);
        addBrazier(cx + s * 7.5, cz + 26, y, M.sandDark, M.flame);
        addBrazier(cx + s * 9.0, cz + 8,  y, M.sandDark, M.flame);
        addBanner(cx + s * 10.5, cz + 12, y, 0, M.zahirCloth, M.gold);
      }
      // Hypostyle Sun-Colonnade lining the level plaza
      for (let i = 0; i < 4; i++) {
        const pz = cz + 11 - i * 7.2;
        levelPillar(cx - 17.5, pz, y, 1.1, 10.0, M.sandstone, M.gold, true);
        levelPillar(cx + 17.5, pz, y, 1.1, 10.0, M.sandstone, M.gold, true);
      }
      // Enterable Grand Solar Ziggurat Sanctuary
      addEnterableHall(cx, cz - 22, y, 19.0, 20.0, 11.0, M.sandstone, M.gold, M.sandDark, M.gold, 'ziggurat');
      // 4 Turquoise-Domed Minaret Towers at corners
      addTower(cx - 30, cz + 16, y, 6.0, 16.0, M.sandstone, M.gold, M.lapis, 'dome', M.flame);
      addTower(cx + 30, cz + 16, y, 6.0, 16.0, M.sandstone, M.gold, M.lapis, 'dome', M.flame);
      addTower(cx - 30, cz - 24, y, 6.4, 18.5, M.sandstone, M.gold, M.lapis, 'dome', M.flame);
      addTower(cx + 30, cz - 24, y, 6.4, 18.5, M.sandstone, M.gold, M.lapis, 'dome', M.flame);
      // Crimson Silk Pavilions
      for (const s of [-1, 1]) {
        const px = cx + s * 28, pz = cz - 2;
        part(root, gCone, M.zahirCloth, px, y + 5.8, pz, 5.2, 2.5, 5.2, 0, Math.PI * 0.25, 0);
        for (const dx of [-3.0, 3.0]) for (const dz of [-3.0, 3.0]) {
          part(root, gCyl, M.woodDock, px + dx, y + 2.5, pz + dz, 0.18, 5.2, 0.18);
        }
      }
      addPointLight(cx, y + 14, cz + 8, 0xffcc70, 4.5, 80);
    }

    function buildZahirOasis(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 28, M.pavZahir, M.gold);
      addOpenGatehouse(cx, cz + 16, y, 0, 12.0, 10.0, M.sandstone, M.gold, M.lapis, M.gold, 'dome');
      addEnterableHall(cx, cz - 10, y, 14.0, 14.0, 8.5, M.sandstone, M.lapis, M.lapis, M.gold, 'dome');
    }

    // -----------------------------------------------------------------------
    // 3. MIRAVEL — Level Mediterranean White-Stone & Terracotta Harbor
    // -----------------------------------------------------------------------
    function buildMiravelHarbor(cx, cz) {
      const y = groundY(cx, cz);
      // Keep (-1065, 1140) completely open on the level stone waterfront square!
      addCourtyardFloor(cx, cz, y, 44, M.pavMiravel, M.navyTrim);
      // Towering 34m Striped Coastal Lighthouse
      const lx = cx + 30, lz = cz + 14;
      part(root, gCyl, M.whiteStone, lx, y + 14.0, lz, 3.8, 30.0, 3.8);
      part(root, gCyl, M.navyTrim, lx, y + 11.0, lz, 4.05, 3.8, 4.05);
      part(root, gCyl, M.navyTrim, lx, y + 20.5, lz, 4.05, 3.8, 4.05);
      const beacon = part(root, gCyl, M.arcane, lx, y + 29.8, lz, 2.8, 3.8, 2.8, 0, 0, 0, false);
      anims.push({ type: 'spin', mesh: beacon, rx: 0, ry: 1.2, rz: 0 });
      part(root, gSphere, M.navyTrim, lx, y + 32.0, lz, 3.4, 3.6, 3.4);
      registerCollider(lx - 3.8, y - 2, lz - 3.8, lx + 3.8, y + 30, lz + 3.8, { kind: 'kbs_v3_lighthouse' });
      addPointLight(lx, y + 30.5, lz, 0x80ebff, 6.0, 105);

      // North Grand Maritime Arch & Terracotta-Roofed Guild Hall to the West
      addOpenGatehouse(cx + 4, cz - 26, y, 0, 14.0, 11.5, M.whiteStone, M.navyTrim, M.terracotta, M.arcane, 'dome');
      addEnterableHall(cx - 24, cz - 4, y, 16.0, 18.0, 9.5, M.whiteStone, M.navyTrim, M.terracotta, M.arcane, 'gable');
      addTower(cx - 26, cz + 22, y, 6.2, 14.5, M.whiteStone, M.navyTrim, M.terracotta, 'spire', M.flame);
      addTower(cx + 30, cz - 18, y, 6.2, 15.5, M.whiteStone, M.navyTrim, M.terracotta, 'dome', M.arcane);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        addBrazier(cx + 6 + Math.cos(a) * 20, cz + Math.sin(a) * 20, y, M.navyTrim, i % 2 === 0 ? M.arcane : M.flame);
      }
      // Moored wooden galleons in the harbor bay
      addGalleon(cx + 36, cz + 46, -0.7, 1.05);
      addGalleon(cx - 12, cz + 50, 0.45, 0.95);
    }

    // -----------------------------------------------------------------------
    // 4. ARCADIA — Unified Level Celestial Marble Capital RIGHT AT (0, -60)!
    // -----------------------------------------------------------------------
    function buildArcadiaCapital(cx, cz) {
      const y = groundY(cx, cz);
      // Grand circular gleaming marble plaza (Fast Travel lands at center (0,-60)!)
      addCourtyardFloor(cx, cz, y, 54, M.pavArcadia, M.gold);
      // 4 Cardinal Monumental Marble & Gold Triumphal Arches (14m wide open passages)
      addOpenGatehouse(cx, cz + 26, y, 0, 14.0, 13.5, M.marble, M.gold, M.gold, M.arcane, 'dome');
      addOpenGatehouse(cx, cz - 26, y, 0, 14.0, 13.5, M.marble, M.gold, M.gold, M.arcane, 'dome');
      addOpenGatehouse(cx + 26, cz, y, Math.PI * 0.5, 14.0, 13.5, M.marble, M.gold, M.gold, M.arcane, 'dome');
      addOpenGatehouse(cx - 26, cz, y, Math.PI * 0.5, 14.0, 13.5, M.marble, M.gold, M.gold, M.arcane, 'dome');

      // 4 Diagonal Golden-Domed Imperial Spire Towers + Arcane Braziers
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addTower(cx + sx * 28, cz + sz * 28, y, 6.8, 21.0, M.marble, M.gold, M.gold, 'dome', M.arcane);
        addBrazier(cx + sx * 13, cz + sz * 13, y, M.marbleTrim, M.arcane);
      }

      // Enterable Domed Sanctuary right past North Arch
      addEnterableHall(cx, cz - 48, y, 19.0, 21.0, 12.5, M.marble, M.gold, M.marbleTrim, M.arcane, 'dome');

      // Iconic Rotating Golden & Arcane Astrolabe high above the central marble plaza
      const skyY = y + 27.5;
      const r1 = part(root, gTorus, M.gold, cx, skyY, cz, 15.5, 15.5, 15.5, 0.45, 0.2, 0.3, false);
      const r2 = part(root, gTorus, M.arcane, cx, skyY, cz, 11.5, 11.5, 11.5, -0.55, 0.8, -0.2, false);
      const r3 = part(root, gTorus, M.gold, cx, skyY, cz, 7.6, 7.6, 7.6, 0.85, -0.4, 0.6, false);
      const core = part(root, gOct, M.arcane, cx, skyY, cz, 2.6, 4.4, 2.6, 0, 0, 0, false);
      anims.push({ type: 'spin', mesh: r1, rx: 0.08, ry: 0.22, rz: 0.05 });
      anims.push({ type: 'spin', mesh: r2, rx: -0.14, ry: -0.32, rz: 0.11 });
      anims.push({ type: 'spin', mesh: r3, rx: 0.21, ry: 0.45, rz: -0.15 });
      anims.push({ type: 'spin', mesh: core, rx: 0, ry: 0.8, rz: 0 });
      addPointLight(cx, skyY, cz, 0xa8f2ff, 5.5, 100);
    }

    function buildArcadiaSpireSanctuary(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 36, M.pavArcadia, M.gold);
      addEnterableHall(cx, cz, y, 18.0, 20.0, 12.5, M.marble, M.gold, M.marbleTrim, M.arcane, 'dome');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addTower(cx + sx * 22, cz + sz * 22, y, 5.6, 17.5, M.marble, M.gold, M.gold, 'dome', M.arcane);
      }
    }

    function buildArcadiaArchive(cx, cz) {
      const y = groundY(cx, cz);
      addCourtyardFloor(cx, cz, y, 28, M.pavArcadia, M.gold);
      addEnterableHall(cx, cz, y, 16.0, 16.0, 11.0, M.marble, M.gold, M.marbleTrim, M.arcane, 'dome');
      addBrazier(cx - 8, cz + 11, y, M.marbleTrim, M.arcane);
      addBrazier(cx + 8, cz + 11, y, M.marbleTrim, M.arcane);
    }

    // Dispatch exact bespoke builds by landmark ID
    const built = new Set();
    for (const lm of _kbsLandmarks) {
      if (!lm || built.has(lm.id)) continue;
      built.add(lm.id);
      if (lm.id === 'guardian_citadel') buildVarionCitadel(lm.x, lm.z);
      else if (lm.id === 'frost_ember' || lm.id === 'silent_winds') buildVarionOutpost(lm.x, lm.z);
      else if (lm.id === 'sunken_city') buildZahirCity(lm.x, lm.z);
      else if (lm.id === 'oasis_mirrors') buildZahirOasis(lm.x, lm.z);
      else if (lm.id === 'blue_flame_harbor') buildMiravelHarbor(lm.x, lm.z);
      // KBS_DEDUP_SHIP_V1: unsinkable_ship is already built in buildMiravel()
      // else if (lm.id === 'unsinkable_ship') addGalleon(lm.x, lm.z, 0.35, 1.85);
      else if (lm.id === 'terraces_dusk') buildArcadiaCapital(lm.x, lm.z);
      else if (lm.id === 'spire_fifth_gate') buildArcadiaSpireSanctuary(lm.x, lm.z);
      else if (lm.id === 'grand_archive') buildArcadiaArchive(lm.x, lm.z);
    }

    scene.add(root);
    return anims;
  }
  // KBS_KINGDOM_OVERHAUL_V2_END

  // KBS_ARCH_SAVE_V1: Persistence helpers (also compatible with legacy data.world shape)
  function syncClueVisuals() {
    for (let i = 0; i < clues.length; i++) {
      const c = clues[i];
      if (!c) continue;
      const collected = c.kingdom ? !!state.sixthWorldClues[c.kingdom] : !!c.collected;
      c.collected = collected;
      if (c.mesh) c.mesh.visible = !collected;
      if (c.cone) c.cone.visible = !collected;
    }
  }

  function syncAllPuzzleVisuals(phaseTideCrateVis) {
    if (_puzzleVisualSync.fiveEyed) _puzzleVisualSync.fiveEyed(state.puzzles.fiveEyed.solved);
    if (_puzzleVisualSync.bell) _puzzleVisualSync.bell(state.bellRung);
    if (_puzzleVisualSync.solarPrism) _puzzleVisualSync.solarPrism(state.puzzles.solarPrism.solved);
    if (_puzzleVisualSync.phaseTide) _puzzleVisualSync.phaseTide(phaseTideCrateVis || null);
    syncClueVisuals();
  }

  function getSaveData() {
    const p = state.puzzles;
    return {
      bellRung: !!state.bellRung,
      finaleCompleted: !!state.finaleCompleted,
      gateKeys: {
        first: !!state.gateKeys.first,
        second: !!state.gateKeys.second,
        third: !!state.gateKeys.third,
        fourth: !!state.gateKeys.fourth
      },
      sixthWorldClues: {
        elora: !!state.sixthWorldClues.elora,
        varion: !!state.sixthWorldClues.varion,
        zahir: !!state.sixthWorldClues.zahir,
        miravel: !!state.sixthWorldClues.miravel,
        arcadia: !!state.sixthWorldClues.arcadia
      },
      puzzles: {
        fiveEyed: { solved: !!p.fiveEyed.solved, rings: p.fiveEyed.rings.slice(0, 3) },
        solarPrism: { solved: !!p.solarPrism.solved, mirrors: p.solarPrism.mirrors.slice(0, 3) },
        acousticChimes: { solved: !!p.acousticChimes.solved, sequence: p.acousticChimes.sequence.slice(0, 4) },
        phaseTide: {
          presentWeight: Number(p.phaseTide.presentWeight) || 0,
          memoryWeight: Number(p.phaseTide.memoryWeight) || 0,
          solved: !!p.phaseTide.solved,
          crateVisible: phaseTideCratesRef
            ? [!!phaseTideCratesRef[0].visible, !!phaseTideCratesRef[1].visible]
            : [true, true]
        }
      }
    };
  }

  function applySaveData(data) {
    if (!data || typeof data !== 'object') {
      // Save without architecture data: still align clue flags/meshes to current state.
      syncClueVisuals();
      return false;
    }
    if (typeof data.bellRung === 'boolean') state.bellRung = data.bellRung;
    state.finaleCompleted = data.finaleCompleted === true;
    if (data.gateKeys && typeof data.gateKeys === 'object') {
      const keys = ['first', 'second', 'third', 'fourth'];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (typeof data.gateKeys[k] === 'boolean') state.gateKeys[k] = data.gateKeys[k];
      }
    }
    if (data.sixthWorldClues && typeof data.sixthWorldClues === 'object') {
      const kingdoms = ['elora', 'varion', 'zahir', 'miravel', 'arcadia'];
      for (let i = 0; i < kingdoms.length; i++) {
        const k = kingdoms[i];
        if (k in data.sixthWorldClues) state.sixthWorldClues[k] = !!data.sixthWorldClues[k];
      }
    }
    const p = state.puzzles;
    const srcPuzzles = data.puzzles && typeof data.puzzles === 'object' ? data.puzzles : null;
    let phaseCrateVis = null;
    if (srcPuzzles) {
      if (srcPuzzles.fiveEyed && typeof srcPuzzles.fiveEyed === 'object') {
        const fe = srcPuzzles.fiveEyed;
        p.fiveEyed.solved = !!fe.solved;
        if (Array.isArray(fe.rings)) {
          for (let i = 0; i < 3; i++) {
            const v = Number(fe.rings[i]);
            p.fiveEyed.rings[i] = Number.isFinite(v) ? ((Math.round(v) % 4) + 4) % 4 : 0;
          }
        }
        if (fiveEyedResonanceReset) fiveEyedResonanceReset(p.fiveEyed.solved ? 3 : 0);
      }
      if (srcPuzzles.solarPrism && typeof srcPuzzles.solarPrism === 'object') {
        const sp = srcPuzzles.solarPrism;
        p.solarPrism.solved = !!sp.solved;
        if (Array.isArray(sp.mirrors)) {
          for (let i = 0; i < 3; i++) {
            const v = Number(sp.mirrors[i]);
            p.solarPrism.mirrors[i] = Number.isFinite(v) ? ((Math.round(v) % 4) + 4) % 4 : 0;
          }
        }
      }
      p.acousticChimes.solved = false;
      p.acousticChimes.sequence.length = 0;
      if (srcPuzzles.acousticChimes && typeof srcPuzzles.acousticChimes === 'object') {
        const ac = srcPuzzles.acousticChimes;
        p.acousticChimes.solved = !!ac.solved;
        if (Array.isArray(ac.sequence)) {
          for (let i = 0; i < ac.sequence.length && p.acousticChimes.sequence.length < 4; i++) {
            const n = Number(ac.sequence[i]);
            if (Number.isFinite(n)) p.acousticChimes.sequence.push(n | 0);
          }
        }
      }
      if (srcPuzzles.phaseTide && typeof srcPuzzles.phaseTide === 'object') {
        const pt = srcPuzzles.phaseTide;
        p.phaseTide.solved = !!pt.solved;
        if (Number.isFinite(Number(pt.presentWeight))) p.phaseTide.presentWeight = Math.max(0, Number(pt.presentWeight));
        if (Number.isFinite(Number(pt.memoryWeight))) p.phaseTide.memoryWeight = Math.max(0, Number(pt.memoryWeight));
        if (Array.isArray(pt.crateVisible)) phaseCrateVis = [!!pt.crateVisible[0], !!pt.crateVisible[1]];
      }
    }
    syncAllPuzzleVisuals(phaseCrateVis);
    return true;
  }

  function resetWorldState(options) {
    const resetGateKeys = !options || options.resetGateKeys !== false;
    state.bellRung = false;
    state.finaleCompleted = false;
    if (resetGateKeys) {
      state.gateKeys.first = false;
      state.gateKeys.second = false;
      state.gateKeys.third = false;
      state.gateKeys.fourth = false;
    }
    for (const k of Object.keys(state.sixthWorldClues)) state.sixthWorldClues[k] = false;
    const p = state.puzzles;
    p.fiveEyed.solved = false;
    p.fiveEyed.rings[0] = 0; p.fiveEyed.rings[1] = 0; p.fiveEyed.rings[2] = 0;
    if (fiveEyedResonanceReset) fiveEyedResonanceReset(0);
    p.temporalBridge.active = false;
    p.temporalBridge.timer = 0;
    for (let i = 0; i < echoBridges.length; i++) {
      echoBridges[i].collider.active = false;
      echoBridges[i].mesh.visible = false;
    }
    p.solarPrism.solved = false;
    p.solarPrism.mirrors[0] = 0; p.solarPrism.mirrors[1] = 0; p.solarPrism.mirrors[2] = 0;
    p.acousticChimes.solved = false;
    p.acousticChimes.sequence.length = 0;
    p.phaseTide.presentWeight = 0;
    p.phaseTide.memoryWeight = 0;
    p.phaseTide.solved = false;
    syncAllPuzzleVisuals([true, true]);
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
    getSaveData,
    applySaveData,
    resetWorldState,
    syncClueVisuals,
    dispose
  };
}
