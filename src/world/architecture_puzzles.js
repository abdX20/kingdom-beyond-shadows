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
      walkable: meta.walkable === true,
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
    const cx = -1040, cz = 120, g = terrain.heightAt(cx, cz);
    addLandmark('clocktower', 'poi_clocktower', cx, g, cz, 'elora');

    // Half-sunken stone belfry in a misty lake.
    cylinder(cx, g + 18, cz, 5.2, 6.4, 48, materials.elora_monolith, { collide: true, segments: 14 });
    cylinder(cx, g + 42.5, cz, 6.2, 5.8, 2.2, materials.elora_monolith, { collide: false, segments: 14 });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.8, 11, 12), materials.elora_thatch);
    roof.position.set(cx, g + 49, cz);
    roof.castShadow = true;
    roof.receiveShadow = true;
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
      bell.castShadow = true;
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
    ceiling.castShadow = true;
    ceiling.receiveShadow = true;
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
