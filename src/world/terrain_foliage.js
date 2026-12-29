// ============================================================================
// src/world/terrain_foliage.js — 4km x 4km Procedural World & Streaming Foliage
// 16x16 chunked LOD heightfield, 5 biome masks, Gerstner ocean CPU/GPU sync
// with planar reflection, GPU-instanced grass/trees, regional weather pools.
// ============================================================================

import * as THREE from 'three';
import { WORLD, KINGDOMS, PHYSICS, getKingdomAt } from '../core/config.js';
import { loadTreeInstancedParts } from '../core/model_loader.js';
import {
  SimplexNoise, PRNG, clamp, lerp, smoothstep, fbm2D, ridged2D
} from '../core/math_noise.js';
import {
  createSkyMaterial,
  createTerrainMaterial,
  createOceanMaterial,
  createGrassMaterial,
  createCanopyMaterial,
  gerstnerHeight
} from '../core/shaders_world.js';

const HEIGHT_RANGE_MIN = -120;
const HEIGHT_RANGE_MAX = 520;
const HEIGHT_RANGE = HEIGHT_RANGE_MAX - HEIGHT_RANGE_MIN;
const BIOME_NAMES = ['elora', 'varion', 'zahir', 'miravel', 'arcadia'];

// Flat pads keep architectural landmarks seated cleanly on the heightfield.
export const TERRAIN_PADS = Object.freeze([
  Object.freeze({ x: -1220, z: -340, radius: 85, y: 38 }),   // Ash Village
  Object.freeze({ x: -610, z: -150, radius: 45, y: 26 }),    // Five-Eyed Cave
  Object.freeze({ x: -1040, z: 120, radius: 65, y: 12 }),    // Clocktower lake
  Object.freeze({ x: -860, z: 390, radius: 52, y: 16 }),     // Library of Memories
  Object.freeze({ x: -1180, z: -350, radius: 35, y: 38 }),   // Nader's cottage
  Object.freeze({ x: 640, z: -1280, radius: 90, y: 335 }),   // Varion Citadel
  Object.freeze({ x: 240, z: -980, radius: 55, y: 210 }),    // Frost-Ember Outpost
  Object.freeze({ x: 1120, z: 320, radius: 70, y: 62 }),     // Oasis of Mirrors
  Object.freeze({ x: 1280, z: 620, radius: 55, y: 32 }),     // Sunken City rim
  Object.freeze({ x: -1080, z: 1140, radius: 80, y: 10 }),   // Blue-Flame Harbor
  Object.freeze({ x: 0, z: -60, radius: 95, y: 235 }),       // Arcadia Spire plateau
  Object.freeze({ x: -180, z: 140, radius: 65, y: 205 })     // Grand Archive
]);

function rectWeight(x, z, bounds, feather = 190) {
  const wx = smoothstep(bounds.minX - feather, bounds.minX + feather, x) *
    (1 - smoothstep(bounds.maxX - feather, bounds.maxX + feather, x));
  const wz = smoothstep(bounds.minZ - feather, bounds.minZ + feather, z) *
    (1 - smoothstep(bounds.maxZ - feather, bounds.maxZ + feather, z));
  return wx * wz;
}

function islandMask(x, z, cx, cz, rx, rz) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const d = Math.sqrt(dx * dx + dz * dz);
  return 1 - smoothstep(0.45, 1.0, d);
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function createBladeGeometry() {
  const rows = [0.0, 0.27, 0.55, 0.80, 1.0];
  const widths = [0.11, 0.095, 0.068, 0.038, 0.0];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < rows.length; i++) {
    const y = rows[i];
    const w = widths[i];
    const curve = y * y * 0.14;
    positions.push(-w, y, curve, w, y, curve);
    normals.push(0, 0.2, 0.98, 0, 0.2, 0.98);
    uvs.push(0, y, 1, y);
    if (i < rows.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createTreeGeometries() {
  function mergeParts(parts) {
    let vCount = 0;
    let iCount = 0;
    for (let p = 0; p < parts.length; p++) {
      const g = parts[p];
      if (!g.attributes.normal) g.computeVertexNormals();
      vCount += g.attributes.position.count;
      iCount += g.index ? g.index.count : g.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = new Float32Array(vCount * 3);
    const uv = new Float32Array(vCount * 2);
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let vo = 0, io = 0;
    for (let p = 0; p < parts.length; p++) {
      const g = parts[p];
      const pa = g.attributes.position;
      const na = g.attributes.normal;
      const ua = g.attributes.uv;
      pos.set(pa.array, vo * 3);
      nor.set(na.array, vo * 3);
      if (ua) uv.set(ua.array, vo * 2);
      if (g.index) {
        const ia = g.index.array;
        for (let i = 0; i < ia.length; i++) idx[io++] = ia[i] + vo;
      } else {
        for (let i = 0; i < pa.count; i++) idx[io++] = i + vo;
      }
      vo += pa.count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.setIndex(new THREE.BufferAttribute(idx, 1));
    return merged;
  }

  function sculptFoliageCluster(radius, sx, sy, sz, px, py, pz, seedVal) {
    const g = new THREE.IcosahedronGeometry(radius, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const lump = 1.0 + 0.14 * Math.sin(x * 2.2 + seedVal) * Math.cos(z * 2.1 - seedVal * 0.7)
        + 0.08 * Math.sin(y * 3.1 + x * 1.4);
      x *= sx * lump;
      y *= sy * lump;
      z *= sz * lump;
      p.setXYZ(i, x + px, y + py, z + pz);
    }
    g.computeVertexNormals();
    return g;
  }

  // 1. OAK (Elora): flared buttress trunk + 4 branches + 7 sculpted foliage clusters
  const oakTrunkParts = [];
  const mainOak = new THREE.CylinderGeometry(0.18, 0.44, 4.4, 8, 5);
  {
    const p = mainOak.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (y + 2.2) / 4.4;
      if (t < 0.28) {
        const f = Math.pow(1 - t / 0.28, 2);
        const ang = Math.atan2(z, x);
        const flare = 1 + f * (0.52 + 0.26 * Math.sin(ang * 4.0 + 0.6));
        x *= flare;
        z *= flare;
      }
      x += Math.sin(t * Math.PI * 0.85) * 0.24;
      z += Math.sin(t * Math.PI) * 0.10;
      p.setXYZ(i, x, y + 2.2, z);
    }
    mainOak.computeVertexNormals();
  }
  oakTrunkParts.push(mainOak);

  const oakBranches = [
    { y: 3.1, len: 2.35, tilt: 0.76, yaw: 0.45, rTop: 0.06, rBot: 0.15 },
    { y: 3.35, len: 2.45, tilt: 0.70, yaw: 2.45, rTop: 0.06, rBot: 0.16 },
    { y: 3.6, len: 2.20, tilt: 0.68, yaw: 4.45, rTop: 0.055, rBot: 0.14 },
    { y: 3.85, len: 1.85, tilt: 0.48, yaw: 5.55, rTop: 0.05, rBot: 0.12 }
  ];
  for (let i = 0; i < oakBranches.length; i++) {
    const b = oakBranches[i];
    const limb = new THREE.CylinderGeometry(b.rTop, b.rBot, b.len, 6, 2);
    limb.translate(0, b.len * 0.5, 0);
    limb.rotateZ(b.tilt);
    limb.rotateY(b.yaw);
    limb.translate(0.16, b.y, 0.08);
    oakTrunkParts.push(limb);
  }
  const oakTrunk = mergeParts(oakTrunkParts);

  const oakCanopy = mergeParts([
    sculptFoliageCluster(2.15, 1.16, 0.78, 1.14,  0.10, 6.45,  0.05, 1.1),
    sculptFoliageCluster(1.80, 1.12, 0.74, 1.06,  1.65, 5.25,  0.85, 2.4),
    sculptFoliageCluster(1.88, 1.10, 0.78, 1.08, -1.65, 5.55,  0.55, 3.7),
    sculptFoliageCluster(1.82, 1.14, 0.76, 1.04, -0.30, 5.40, -1.55, 4.9),
    sculptFoliageCluster(1.42, 1.08, 0.72, 1.05,  1.25, 4.65, -1.15, 6.2),
    sculptFoliageCluster(1.45, 1.05, 0.72, 1.02, -1.10, 4.80,  1.35, 7.5),
    sculptFoliageCluster(1.30, 1.08, 0.70, 1.04, -0.25, 7.45,  0.20, 8.8)
  ]);

  // 2. PINE (Varion): root-flared trunk + 5 tiered bough cones
  const pineTrunk = new THREE.CylinderGeometry(0.09, 0.35, 5.8, 7, 3);
  {
    const p = pineTrunk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (y + 2.9) / 5.8;
      if (t < 0.22) {
        const f = 1 + Math.pow(1 - t / 0.22, 2) * 0.45;
        x *= f; z *= f;
      }
      p.setXYZ(i, x, y + 2.9, z);
    }
    pineTrunk.computeVertexNormals();
  }
  const pineTiers = [
    { r: 2.55, h: 2.9, y: 3.15, rot: 0.00 },
    { r: 2.18, h: 2.7, y: 4.50, rot: 0.42 },
    { r: 1.74, h: 2.5, y: 5.80, rot: 0.84 },
    { r: 1.24, h: 2.2, y: 7.00, rot: 1.26 },
    { r: 0.72, h: 1.8, y: 8.05, rot: 1.68 }
  ];
  const pineCanopyParts = [];
  for (let i = 0; i < pineTiers.length; i++) {
    const t = pineTiers[i];
    const cone = new THREE.ConeGeometry(t.r, t.h, 8, 2);
    const p = cone.attributes.position;
    for (let j = 0; j < p.count; j++) {
      let x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      if (y < -t.h * 0.25) {
        const ang = Math.atan2(z, x);
        const scallop = 1.0 + 0.12 * Math.sin(ang * 4.0 + i * 1.1);
        x *= scallop;
        z *= scallop;
        y -= 0.14 * (0.5 + 0.5 * Math.cos(ang * 4.0));
      }
      p.setXYZ(j, x, y, z);
    }
    cone.rotateY(t.rot);
    cone.translate(0, t.y, 0);
    cone.computeVertexNormals();
    pineCanopyParts.push(cone);
  }
  const pineCanopy = mergeParts(pineCanopyParts);

  // 3. PALM (Zahir): curved ringed trunk + 9 arching fronds
  const palmTrunk = new THREE.CylinderGeometry(0.13, 0.30, 6.4, 7, 8);
  {
    const p = palmTrunk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = (y + 3.2) / 6.4;
      const ring = 1 + Math.sin(t * 26) * 0.045;
      x = x * ring + t * t * 1.15;
      z = z * ring + Math.sin(t * 2.1) * 0.18;
      p.setXYZ(i, x, y + 3.2, z);
    }
    palmTrunk.computeVertexNormals();
  }
  const palmParts = [];
  for (let i = 0; i < 9; i++) {
    const yaw = (i / 9) * Math.PI * 2;
    const inner = new THREE.ConeGeometry(0.46, 2.2, 4, 1);
    inner.scale(1.0, 1.0, 0.32);
    inner.rotateZ(-Math.PI * 0.34);
    inner.translate(0.95, 0.42, 0);
    inner.rotateY(yaw);
    inner.translate(1.15, 6.25, 0.15);
    palmParts.push(inner);

    const outer = new THREE.ConeGeometry(0.38, 2.2, 4, 1);
    outer.scale(1.0, 1.0, 0.28);
    outer.rotateZ(-Math.PI * 0.62);
    outer.translate(2.55, 0.25, 0);
    outer.rotateY(yaw);
    outer.translate(1.15, 6.25, 0.15);
    palmParts.push(outer);
  }
  const palmCanopy = mergeParts(palmParts);

  return {
    oak: { trunk: oakTrunk, canopy: oakCanopy },
    pine: { trunk: pineTrunk, canopy: pineCanopy },
    palm: { trunk: palmTrunk, canopy: palmCanopy }
  };
}

function createWeatherShader(mode, colorA, colorB) {
  return new THREE.ShaderMaterial({
    name: `KBS_Weather_${mode}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: mode === 0 || mode === 4 ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uWindStrength: { value: 0.5 },
      uOpacity: { value: 0 },
      uBox: { value: new THREE.Vector3(130, 62, 130) },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uMode: { value: mode }
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed; // phase, fallSpeed, size, variant
      uniform float uTime;
      uniform vec3 uCameraPos;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform vec3 uBox;
      uniform int uMode;
      varying vec2 vUv;
      varying float vVariant;
      varying float vFade;

      void main() {
        vUv = uv;
        vVariant = aSeed.w;
        vec3 p = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float fall = uMode == 0 ? 0.15 : (uMode == 2 ? 0.6 : (uMode == 4 ? 0.0 : (uMode == 1 ? 4.5 : 12.0)));
        float drift = uMode == 2 ? 9.0 * (0.5 + uWindStrength) : 2.5 * (0.4 + uWindStrength);
        float t = uMode == 4 ? 0.0 : uTime;
        p.y -= t * fall * aSeed.y;
        p.xz += uWindDir * t * drift * (0.5 + aSeed.z * 0.6);
        p = mod(p - uCameraPos + uBox * 0.5, uBox) - uBox * 0.5 + uCameraPos;

        vec3 toCam = normalize(uCameraPos - p);
        vec3 vel = normalize(vec3(uWindDir.x * drift, -fall * aSeed.y, uWindDir.y * drift) + vec3(0.0001));
        vec3 right;
        vec3 up;
        if (uMode == 0 || uMode == 4) {
          right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          up = normalize(cross(toCam, right));
          if (length(right) < 0.01) right = vec3(1.0, 0.0, 0.0);
        } else {
          right = normalize(cross(vel, toCam));
          up = vel;
        }
        float size = aSeed.z;
        float width = uMode == 0 ? size * 3.4 : (uMode == 2 ? size * 1.8 : size * 0.45);
        float segLength = uMode == 0 ? size * 2.2 : (uMode == 1 ? size * 2.4 : (uMode == 3 ? size * 3.6 : size * 1.6));
        vec3 world = p + right * position.x * width + up * position.y * segLength;
        vec3 rel = p - uCameraPos;
        vFade = 1.0 - smoothstep(uBox.x * 0.22, uBox.x * 0.5, length(rel));
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      varying float vVariant;
      varying float vFade;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uOpacity;
      uniform float uTime;
      uniform int uMode;
      void main() {
        vec2 q = (vUv - 0.5) * 2.0;
        float d = length(q);
        float soft = 1.0 - smoothstep(0.25, 1.0, d);
        if (uMode == 0) soft = pow(soft, 1.8) * 0.28;
        else if (uMode == 2) soft = pow(soft, 1.2) * 0.55;
        else if (uMode == 4) soft = pow(soft, 1.5) * (0.7 + 0.3 * sin(uTime * 2.4 + vVariant * 31.0));
        else soft = (1.0 - smoothstep(0.15, 0.9, abs(q.x))) * (1.0 - smoothstep(0.2, 1.0, abs(q.y)));
        float a = soft * uOpacity * vFade;
        if (a < 0.008) discard;
        vec3 col = mix(uColorA, uColorB, vVariant);
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.9));
      }
    `
  });
}

export function createTerrainSystem({ scene, renderer, preset, textures, shared, seed = 0x5eed1234 }) {
  const noise = new SimplexNoise(seed);
  const group = new THREE.Group();
  group.name = 'KBS_ProceduralWorld';
  scene.add(group);

  // -------------------------------------------------------------------------
  // Deterministic 4km heightfield + 5 biome mask generator
  // -------------------------------------------------------------------------
  function biomeWeightsAt(x, z) {
    const raw = [0, 0, 0, 0, 0];
    for (let i = 0; i < KINGDOMS.length; i++) {
      const k = KINGDOMS[i];
      raw[i] = rectWeight(x, z, k.bounds, k.id === 'arcadia' ? 110 : 200);
      if (k.id === 'arcadia') raw[i] *= 1.45;
    }
    let sum = raw[0] + raw[1] + raw[2] + raw[3] + raw[4];
    if (sum < 0.001) {
      // Open sea outside all five kingdoms: Miravel coastal slate dominates.
      raw[3] = 1;
      sum = 1;
    }
    return [raw[0] / sum, raw[1] / sum, raw[2] / sum, raw[3] / sum, raw[4] / sum];
  }

  function heightAt(x, z) {
    const w = biomeWeightsAt(x, z);
    const f = fbm2D(x * 0.0015, z * 0.0015, 5, 2.0, 0.52, noise);
    const r = ridged2D(x * 0.0026, z * 0.0026, 4, 2.05, 0.5, noise);
    const fine = fbm2D(x * 0.013, z * 0.013, 3, 2.0, 0.5, noise) * 3.4;

    // Elora: misty twilight hills, winding river, Eastern cave basin (-60m below).
    const riverLine = -260 + Math.sin(x * 0.0022) * 130;
    const river = Math.exp(-Math.pow((z - riverLine) / 62, 2)) * 28;
    // Wider, shallower cut keeps the cave pit legible while giving soft outer rims.
    const cave = islandMask(x, z, -610, -150, 110, 108) * 52;
    const hElora = 38 + f * 62 + r * 22 - river - cave;

    // Varion: glacial ridges and twin Citadel peaks up to +480m.
    const twinA = islandMask(x, z, 560, -1320, 260, 220) * 115;
    const twinB = islandMask(x, z, 760, -1230, 240, 200) * 130;
    const hVarion = 190 + f * 75 + r * 165 + twinA + twinB;

    // Zahir: wind-carved dunes and the -85m sunken canyon.
    const dunes = Math.sin(x * 0.007 + z * 0.002 + f * 3.2) * 26;
    const canyon = islandMask(x, z, 1280, 620, 180, 150) * 145;
    const hZahir = 58 + f * 78 + dunes - canyon;

    // Miravel: -35m seabed with cliff islands and archipelago.
    const harbor = islandMask(x, z, -1080, 1140, 340, 300) * 88;
    const isle1 = islandMask(x, z, -420, 1500, 190, 160) * 96;
    const isle2 = islandMask(x, z, -90, 1640, 150, 140) * 84;
    const isle3 = islandMask(x, z, 160, 1320, 170, 150) * 92;
    const hMiravel = -28 + f * 22 + r * 16 + harbor + isle1 + isle2 + isle3;

    // Arcadia: +160..420m marble plateau with spire apex & -50m catacombs.
    const spire = islandMask(x, z, 0, -60, 220, 200) * 145;
    const catacombs = islandMask(x, z, 180, 180, 110, 100) * 240;
    const hArcadia = 218 + f * 82 + r * 38 + spire - catacombs;

    let h = w[0] * hElora + w[1] * hVarion + w[2] * hZahir + w[3] * hMiravel + w[4] * hArcadia + fine;

    // Exterior continental shelf drops gently to open sea.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    h = lerp(h, -46, smoothstep(1900, 2150, edge));

    // Keep Elora's mossy highlands (including Ash Village) clearly above the
    // global ocean plane; only the softened cave basin stays as a shallow cut.
    const caveCut = islandMask(x, z, -610, -150, 118, 118) * 0.72;
    const eloraLand = smoothstep(0.25, 0.70, w[0]) * (1 - caveCut);
    h = lerp(h, Math.max(h, WORLD.seaLevel + 7.0 + fine * 0.5), eloraLand);

    // Smooth walkable land causeway from the western rim into the Five-Eyed
    // Cave pad: eliminates the former impassable water moat & sheer cliffs.
    if (x > -780 && x < -595 && Math.abs(z + 150) < 64) {
      const along = clamp((x + 740) / 110, 0, 1);
      const rampY = lerp(73.5, 26.0, along);
      const fadeX = smoothstep(-775, -735, x) * (1 - smoothstep(-635, -595, x));
      const zCenter = -150 + Math.sin((x + 740) * 0.012) * 5;
      const fadeZ = 1 - smoothstep(20, 62, Math.abs(z - zCenter));
      h = lerp(h, rampY, fadeX * fadeZ);
    }

    // Flatten landmark pads for clean architecture placement.
    for (let i = 0; i < TERRAIN_PADS.length; i++) {
      const pad = TERRAIN_PADS[i];
      const d = Math.hypot(x - pad.x, z - pad.z);
      if (d < pad.radius * 1.6) {
        const t = 1 - smoothstep(pad.radius * 0.55, pad.radius * 1.6, d);
        h = lerp(h, pad.y, t);
      }
    }
    return clamp(h, -95, 490);
  }

  function normalAt(x, z) {
    const e = 1.5;
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    const inv = 1 / Math.sqrt(hx * hx + 4 * e * e + hz * hz);
    return new THREE.Vector3(-hx * inv, 2 * e * inv, -hz * inv);
  }

  // Compact heightmap texture shared with the Gerstner ocean shoreline foam.
  const HM_RES = 256;
  const hmData = new Uint8Array(HM_RES * HM_RES * 4);
  for (let j = 0; j < HM_RES; j++) {
    const z = -WORLD.halfSize + (j / (HM_RES - 1)) * WORLD.size;
    for (let i = 0; i < HM_RES; i++) {
      const x = -WORLD.halfSize + (i / (HM_RES - 1)) * WORLD.size;
      const h = heightAt(x, z);
      const o = (j * HM_RES + i) * 4;
      hmData[o] = Math.round(clamp((h - HEIGHT_RANGE_MIN) / HEIGHT_RANGE, 0, 1) * 255);
      hmData[o + 1] = Math.round(clamp((h + 40) / 200, 0, 1) * 255);
      hmData[o + 2] = 0;
      hmData[o + 3] = 255;
    }
  }
  const heightMapTexture = new THREE.DataTexture(hmData, HM_RES, HM_RES, THREE.RGBAFormat);
  heightMapTexture.wrapS = heightMapTexture.wrapT = THREE.ClampToEdgeWrapping;
  heightMapTexture.magFilter = heightMapTexture.minFilter = THREE.LinearFilter;
  heightMapTexture.needsUpdate = true;
  shared.uHeightMap.value = heightMapTexture;
  shared.uAlbedoAtlas.value = textures.atlas.albedo;
  shared.uNormalAtlas.value = textures.atlas.normal;
  shared.uOrmAtlas.value = textures.atlas.orm;

  // -------------------------------------------------------------------------
  // Sky dome + 16x16 chunked LOD terrain streaming
  // -------------------------------------------------------------------------
  const skyMaterial = createSkyMaterial(shared);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3200, 40, 28), skyMaterial);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  group.add(skyDome);

  const terrainMaterial = createTerrainMaterial(shared);
  // Power-of-two neighbor ratios (8/16/32/64) with exact snapped perimeters.
  const LOD_SEGMENTS = [8, 16, 32, 64];
  const chunks = new Map();
  const chunkReady = new Uint8Array(WORLD.chunksPerAxis * WORLD.chunksPerAxis);
  let currentMaxLod = clamp(preset.terrainLOD, 0, 3);
  const streamRadius = WORLD.streamingRadiusChunks;

  function chunkCenter(cx, cz) {
    return {
      x: -WORLD.halfSize + (cx + 0.5) * WORLD.chunkSize,
      z: -WORLD.halfSize + (cz + 0.5) * WORLD.chunkSize
    };
  }

  const SKIRT_DEPTH = 22;
  function buildTerrainGrid(centerX, centerZ, size, segments, yOffset = 0, withSkirt = false) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const biomes = new Float32Array(pos.count * 4);
    const half = size * 0.5;
    for (let i = 0; i < pos.count; i++) {
      // rotateX(-PI/2) maps local +y to world -z, leaving X/Z as local offsets.
      // Bake world X/Z into the vertices once; the mesh stays at origin so
      // terrain, foliage instances, landmarks and the player share heightAt(wx, wz).
      // Snap perimeter & quantize to 1/1024m so shared edges across chunks and
      // LOD levels are bit-identical before height/normal/biome sampling.
      let lx = pos.getX(i);
      let lz = pos.getZ(i);
      if (Math.abs(Math.abs(lx) - half) < 1e-3) lx = lx < 0 ? -half : half;
      if (Math.abs(Math.abs(lz) - half) < 1e-3) lz = lz < 0 ? -half : half;
      const wx = Math.round((centerX + lx) * 1024) / 1024;
      const wz = Math.round((centerZ + lz) * 1024) / 1024;
      pos.setXYZ(i, wx, heightAt(wx, wz) + yOffset, wz);
      const n = normalAt(wx, wz);
      norm.setXYZ(i, n.x, n.y, n.z);
      const b = biomeWeightsAt(wx, wz);
      biomes[i * 4] = b[0];
      biomes[i * 4 + 1] = b[1];
      biomes[i * 4 + 2] = b[2];
      biomes[i * 4 + 3] = b[3];
    }
    geo.setAttribute('aBiome', new THREE.BufferAttribute(biomes, 4));

    // Descending perimeter skirts hide T-junction cracks between adjacent
    // chunks built at different LOD resolutions.
    if (withSkirt) {
      const topCount = pos.count;
      const row = segments + 1;
      const skirtVerts = row * 8;
      const newPos = new Float32Array((topCount + skirtVerts) * 3);
      const newNorm = new Float32Array((topCount + skirtVerts) * 3);
      const newBiome = new Float32Array((topCount + skirtVerts) * 4);
      newPos.set(pos.array);
      newNorm.set(norm.array);
      newBiome.set(biomes);
      const topIdx = geo.index.array;
      const newIdx = new Uint16Array(topIdx.length + segments * 4 * 6);
      newIdx.set(topIdx);
      let vi = topCount;
      let ii = topIdx.length;
      for (let edge = 0; edge < 4; edge++) {
        const base = vi;
        for (let k = 0; k < row; k++) {
          let ti;
          if (edge === 0) ti = k;
          else if (edge === 1) ti = segments + k * row;
          else if (edge === 2) ti = segments * row + (segments - k);
          else ti = (segments - k) * row;
          const t3 = ti * 3;
          const v3 = vi * 3;
          newPos[v3] = newPos[t3];
          newPos[v3 + 1] = newPos[t3 + 1];
          newPos[v3 + 2] = newPos[t3 + 2];
          newPos[v3 + 3] = newPos[t3];
          newPos[v3 + 4] = newPos[t3 + 1] - SKIRT_DEPTH;
          newPos[v3 + 5] = newPos[t3 + 2];
          newNorm[v3] = newNorm[t3];
          newNorm[v3 + 1] = newNorm[t3 + 1];
          newNorm[v3 + 2] = newNorm[t3 + 2];
          newNorm[v3 + 3] = newNorm[t3];
          newNorm[v3 + 4] = newNorm[t3 + 1];
          newNorm[v3 + 5] = newNorm[t3 + 2];
          const t4 = ti * 4;
          const v4 = vi * 4;
          newBiome[v4] = newBiome[t4];
          newBiome[v4 + 1] = newBiome[t4 + 1];
          newBiome[v4 + 2] = newBiome[t4 + 2];
          newBiome[v4 + 3] = newBiome[t4 + 3];
          newBiome[v4 + 4] = newBiome[t4];
          newBiome[v4 + 5] = newBiome[t4 + 1];
          newBiome[v4 + 6] = newBiome[t4 + 2];
          newBiome[v4 + 7] = newBiome[t4 + 3];
          vi += 2;
        }
        // Clockwise perimeter traversal: (top, nextTop, bottom) faces outward.
        for (let k = 0; k < segments; k++) {
          const t0 = base + k * 2;
          const b0 = t0 + 1;
          const t1 = t0 + 2;
          const b1 = t0 + 3;
          newIdx[ii++] = t0; newIdx[ii++] = t1; newIdx[ii++] = b0;
          newIdx[ii++] = t1; newIdx[ii++] = b1; newIdx[ii++] = b0;
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
      geo.setAttribute('aBiome', new THREE.BufferAttribute(newBiome, 4));
      geo.setIndex(new THREE.BufferAttribute(newIdx, 1));
    }
    geo.computeBoundingSphere();
    return geo;
  }

  function buildChunkGeometry(cx, cz, segments) {
    const center = chunkCenter(cx, cz);
    return buildTerrainGrid(center.x, center.z, WORLD.chunkSize, segments, 0, true);
  }

  // Distant horizon mesh spanning the whole 4km world. Its interior is discarded
  // ONLY inside a rectangle verified to be 100% built & visible streamed chunks,
  // so it never pokes through LOD chords, causes moire seams, or leaves sky holes
  // while chunk streaming is budget-limited. Sits 1.5m low so distant landmark
  // plinths on flat pads still meet solid ground.
  const horizonBounds = new THREE.Vector4(0, 0, -1, -1);
  const horizonMaterial = createTerrainMaterial(shared, { horizonClip: true, bounds: horizonBounds });
  horizonMaterial.polygonOffset = true;
  horizonMaterial.polygonOffsetFactor = 1;
  horizonMaterial.polygonOffsetUnits = 2;
  const horizonGeo = buildTerrainGrid(0, 0, WORLD.size, 192, -1.5);
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMaterial);
  horizonMesh.name = 'KBS_DistantHorizonTerrain';
  horizonMesh.position.set(0, 0, 0);
  horizonMesh.receiveShadow = true;
  group.add(horizonMesh);

  function updateHorizonBounds(camX, camZ) {
    const camCx = clamp(Math.floor((camX + WORLD.halfSize) / WORLD.chunkSize), 0, 15);
    const camCz = clamp(Math.floor((camZ + WORLD.halfSize) / WORLD.chunkSize), 0, 15);
    const axisMax = WORLD.chunksPerAxis - 1;
    if (!chunkReady[camCz * WORLD.chunksPerAxis + camCx]) {
      horizonBounds.set(0, 0, -1, -1);
      return;
    }
    let x0 = camCx, x1 = camCx, z0 = camCz, z1 = camCz;
    let grew = true;
    while (grew) {
      grew = false;
      if (x0 > 0) {
        let ok = true;
        for (let z = z0; z <= z1; z++) {
          if (!chunkReady[z * WORLD.chunksPerAxis + (x0 - 1)]) { ok = false; break; }
        }
        if (ok) { x0--; grew = true; }
      }
      if (x1 < axisMax) {
        let ok = true;
        for (let z = z0; z <= z1; z++) {
          if (!chunkReady[z * WORLD.chunksPerAxis + (x1 + 1)]) { ok = false; break; }
        }
        if (ok) { x1++; grew = true; }
      }
      if (z0 > 0) {
        let ok = true;
        for (let x = x0; x <= x1; x++) {
          if (!chunkReady[(z0 - 1) * WORLD.chunksPerAxis + x]) { ok = false; break; }
        }
        if (ok) { z0--; grew = true; }
      }
      if (z1 < axisMax) {
        let ok = true;
        for (let x = x0; x <= x1; x++) {
          if (!chunkReady[(z1 + 1) * WORLD.chunksPerAxis + x]) { ok = false; break; }
        }
        if (ok) { z1++; grew = true; }
      }
    }
    // 1m inward overlap keeps the horizon just under outer chunk edges without
    // exposing hairline cracks, while skirts hide any vertical step.
    const minX = -WORLD.halfSize + x0 * WORLD.chunkSize + 1.0;
    const maxX = -WORLD.halfSize + (x1 + 1) * WORLD.chunkSize - 1.0;
    const minZ = -WORLD.halfSize + z0 * WORLD.chunkSize + 1.0;
    const maxZ = -WORLD.halfSize + (z1 + 1) * WORLD.chunkSize - 1.0;
    horizonBounds.set(minX, minZ, maxX, maxZ);
  }

  function rebuildChunk(chunk, lod) {
    if (chunk.mesh) {
      // Keep the mesh attached to the group; swap its geometry in place so LOD
      // upgrades never delete nearby ground.
      chunk.mesh.geometry.dispose();
    } else {
      chunk.mesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMaterial);
      chunk.mesh.name = `chunk_${chunk.cx}_${chunk.cz}`;
      chunk.mesh.receiveShadow = true;
    }
    if (!chunk.mesh.parent) group.add(chunk.mesh);
    chunk.mesh.geometry = buildChunkGeometry(chunk.cx, chunk.cz, LOD_SEGMENTS[lod]);
    // Vertices are already in world coordinates; never add the chunk center twice.
    chunk.mesh.position.set(0, 0, 0);
    chunk.mesh.visible = true;
    chunk.lod = lod;
    chunkReady[chunk.cz * WORLD.chunksPerAxis + chunk.cx] = 1;
  }

  function desiredLod(cx, cz, camCx, camCz) {
    const d = Math.max(Math.abs(cx - camCx), Math.abs(cz - camCz));
    if (d <= 1) return currentMaxLod;
    if (d <= 2) return Math.max(0, currentMaxLod - 1);
    if (d <= 3) return Math.max(0, currentMaxLod - 2);
    return 0;
  }

  // -------------------------------------------------------------------------
  // Six-octave Gerstner Ocean with scalable planar reflection target
  // -------------------------------------------------------------------------
  const fallbackReflection = new THREE.DataTexture(
    new Uint8Array([20, 32, 48, 255]), 1, 1, THREE.RGBAFormat
  );
  fallbackReflection.needsUpdate = true;
  shared.uReflectionMap.value = fallbackReflection;

  const oceanGeo = new THREE.PlaneGeometry(5600, 5600, 160, 160);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = createOceanMaterial(shared);
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.name = 'KBS_GerstnerOcean';
  oceanMesh.frustumCulled = false;
  group.add(oceanMesh);

  const reflectionCamera = new THREE.PerspectiveCamera();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1
  );
  const reflectTarget = new THREE.Vector3();
  const reflectForward = new THREE.Vector3();
  const reflectPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WORLD.seaLevel);
  const viewPlane = new THREE.Plane();
  const clipQ = new THREE.Vector4();
  let reflectionTarget = null;
  let reflectionSize = 0;

  function setReflectionResolution(size) {
    if (reflectionTarget) {
      reflectionTarget.dispose();
      reflectionTarget = null;
    }
    reflectionSize = Math.max(0, Math.floor(size || 0));
    if (reflectionSize > 0) {
      reflectionTarget = new THREE.WebGLRenderTarget(reflectionSize, reflectionSize, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter
      });
      shared.uReflectionMap.value = reflectionTarget.texture;
      shared.uReflectionStrength.value = 1.0;
    } else {
      shared.uReflectionMap.value = fallbackReflection;
      shared.uReflectionStrength.value = 0.0;
    }
  }
  setReflectionResolution(preset.oceanReflections);

  function renderReflection(mainCamera) {
    if (!reflectionTarget) return;
    const prevTarget = renderer.getRenderTarget();
    const prevOceanVisible = oceanMesh.visible;
    oceanMesh.visible = false;

    reflectionCamera.position.copy(mainCamera.position);
    reflectionCamera.position.y = 2 * WORLD.seaLevel - mainCamera.position.y;
    mainCamera.getWorldDirection(reflectForward);
    reflectTarget.copy(mainCamera.position).add(reflectForward);
    reflectTarget.y = 2 * WORLD.seaLevel - reflectTarget.y;
    reflectionCamera.up.set(0, -1, 0);
    reflectionCamera.lookAt(reflectTarget);
    reflectionCamera.fov = mainCamera.fov;
    reflectionCamera.aspect = mainCamera.aspect;
    reflectionCamera.near = mainCamera.near;
    reflectionCamera.far = mainCamera.far;
    reflectionCamera.updateProjectionMatrix();
    reflectionCamera.updateMatrixWorld(true);
    skyDome.position.copy(reflectionCamera.position);

    // Lengyel oblique near-plane clipping at y = seaLevel.
    viewPlane.copy(reflectPlane).applyMatrix4(reflectionCamera.matrixWorldInverse);
    const P = reflectionCamera.projectionMatrix.elements;
    const nx = viewPlane.normal.x, ny = viewPlane.normal.y, nz = viewPlane.normal.z;
    clipQ.set(
      (Math.sign(nx) + P[8]) / P[0],
      (Math.sign(ny) + P[9]) / P[5],
      -1.0,
      (1.0 + P[10]) / P[14]
    );
    const denom = nx * clipQ.x + ny * clipQ.y + nz * clipQ.z + viewPlane.constant * clipQ.w;
    if (Math.abs(denom) > 1e-6) {
      const scale = 2.0 / denom;
      P[2] = clipQ.x * scale;
      P[6] = clipQ.y * scale;
      P[10] = clipQ.z * scale + 1.0;
      P[14] = clipQ.w * scale;
    }

    shared.uReflectionMatrix.value
      .copy(biasMatrix)
      .multiply(reflectionCamera.projectionMatrix)
      .multiply(reflectionCamera.matrixWorldInverse);

    renderer.setRenderTarget(reflectionTarget);
    renderer.clear();
    renderer.render(scene, reflectionCamera);
    renderer.setRenderTarget(prevTarget);
    oceanMesh.visible = prevOceanVisible;
    skyDome.position.copy(mainCamera.position);
  }

  // -------------------------------------------------------------------------
  // GPU-instanced grass & procedural branching trees (preset scalable)
  // -------------------------------------------------------------------------
  const bladeGeo = createBladeGeometry();
  const grassMaterial = createGrassMaterial(shared);
  const treeGeos = createTreeGeometries();
  const canopyMaterials = {
    oak: createCanopyMaterial(shared, 0x3b6642),
    pine: createCanopyMaterial(shared, 0x446e7a),
    palm: createCanopyMaterial(shared, 0x567c3f)
  };
  const trunkMaterials = {
    oak: new THREE.MeshStandardMaterial({ map: textures.textures.elora_timber.albedo, roughness: 0.9 }),
    pine: new THREE.MeshStandardMaterial({ map: textures.textures.varion_basalt.albedo, roughness: 0.8 }),
    palm: new THREE.MeshStandardMaterial({ map: textures.textures.elora_timber.albedo, roughness: 0.85 })
  };

  let grassDensity = preset.grassDensity;
  let customTreeParts = null;

  // Reusable typed buffers: zero Matrix4.clone() or array growth per blade/tree.
  const MAX_GRASS_BLADES = 1400;
  const MAX_TREE_INSTANCES = 48;
  const GRASS_MATRIX_BUFFER = new Float32Array(MAX_GRASS_BLADES * 16);
  const GRASS_BLADE_BUFFER = new Float32Array(MAX_GRASS_BLADES * 3);
  const TREE_MATRIX_BUFFER = new Float32Array(MAX_TREE_INSTANCES * 16);

  function applyCustomTreesToChunk(chunk) {
    const count = chunk.treeMatrixCount || 0;
    if (!customTreeParts || !chunk.treeMatrices || count === 0) return;
    if (chunk.trunks) { group.remove(chunk.trunks); chunk.trunks = null; }
    if (chunk.canopies) { group.remove(chunk.canopies); chunk.canopies = null; }
    if (chunk.customTrees) {
      for (let i = 0; i < chunk.customTrees.length; i++) group.remove(chunk.customTrees[i]);
    }
    const list = [];
    const vis = chunk.mesh ? chunk.mesh.visible : true;
    const matrices = chunk.treeMatrices.subarray(0, count * 16);
    for (let p = 0; p < customTreeParts.length; p++) {
      const part = customTreeParts[p];
      const inst = new THREE.InstancedMesh(part.geometry, part.material, count);
      inst.name = 'tree_ext_' + chunk.cx + '_' + chunk.cz + '_' + p;
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.visible = vis;
      inst.instanceMatrix.array.set(matrices);
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      list.push(inst);
    }
    chunk.customTrees = list;
  }

  loadTreeInstancedParts(7.4).then((parts) => {
    if (!parts) return;
    customTreeParts = parts;
    for (const chunk of chunks.values()) applyCustomTreesToChunk(chunk);
  });
  const scratchMatrix = new THREE.Matrix4();
  const scratchPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchScale = new THREE.Vector3();
  const scratchEuler = new THREE.Euler();

  function makeChunkFoliage(chunk) {
    if (chunk.grass) {
      group.remove(chunk.grass);
      chunk.grass.geometry.dispose();
      chunk.grass = null;
    }
    if (chunk.trunks) {
      group.remove(chunk.trunks);
      chunk.trunks = null;
    }
    if (chunk.canopies) {
      group.remove(chunk.canopies);
      chunk.canopies = null;
    }
    if (chunk.customTrees) {
      for (let i = 0; i < chunk.customTrees.length; i++) group.remove(chunk.customTrees[i]);
      chunk.customTrees = null;
    }
    const center = chunkCenter(chunk.cx, chunk.cz);
    const rng = new PRNG((seed ^ (chunk.cx * 73856093) ^ (chunk.cz * 19349663)) >>> 0);
    const targetGrass = Math.min(MAX_GRASS_BLADES, Math.round(1100 * grassDensity));
    let grassCount = 0;

    for (let i = 0; i < targetGrass; i++) {
      const x = center.x + rng.range(-WORLD.chunkSize * 0.5, WORLD.chunkSize * 0.5);
      const z = center.z + rng.range(-WORLD.chunkSize * 0.5, WORLD.chunkSize * 0.5);
      const h = heightAt(x, z);
      if (h < WORLD.seaLevel + 0.4) continue;
      const b = biomeWeightsAt(x, z);
      const density = b[0] * 1.0 + b[1] * 0.24 + b[2] * 0.07 + b[3] * 0.30 + b[4] * 0.16;
      if (rng.next() > density) continue;
      const sx = rng.range(0.5, 1.0);
      const sy = rng.range(0.55, 1.75) * (b[2] > 0.5 ? 0.6 : 1.0);
      scratchPos.set(x, h - 0.08, z);
      scratchEuler.set(rng.range(-0.12, 0.12), rng.range(0, Math.PI * 2), rng.range(-0.12, 0.12));
      scratchQuat.setFromEuler(scratchEuler);
      scratchScale.set(sx, sy, sx);
      scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
      GRASS_MATRIX_BUFFER.set(scratchMatrix.elements, grassCount * 16);
      const bo = grassCount * 3;
      GRASS_BLADE_BUFFER[bo] = rng.next();
      GRASS_BLADE_BUFFER[bo + 1] = rng.next();
      GRASS_BLADE_BUFFER[bo + 2] = sy;
      grassCount++;
    }
    if (grassCount > 0) {
      const instGeo = bladeGeo.clone();
      const inst = new THREE.InstancedMesh(instGeo, grassMaterial, grassCount);
      inst.name = `grass_${chunk.cx}_${chunk.cz}`;
      inst.frustumCulled = false;
      inst.instanceMatrix.array.set(GRASS_MATRIX_BUFFER.subarray(0, grassCount * 16));
      inst.instanceMatrix.needsUpdate = true;
      instGeo.setAttribute('aBladeData', new THREE.InstancedBufferAttribute(
        GRASS_BLADE_BUFFER.slice(0, grassCount * 3), 3
      ));
      chunk.grass = inst;
      group.add(inst);
    }

    // Procedural trees: Elora oaks, Varion pines, Zahir oasis palms.
    const bCenter = biomeWeightsAt(center.x, center.z);
    let type = 'oak';
    if (bCenter[1] > bCenter[0] && bCenter[1] > bCenter[2]) type = 'pine';
    else if (bCenter[2] > bCenter[0]) type = 'palm';
    const treeChance = type === 'oak' ? 0.55 : (type === 'pine' ? 0.35 : 0.16);
    const treeCount = Math.round(24 * grassDensity * treeChance);
    let treeCountOut = 0;
    for (let i = 0; i < treeCount && treeCountOut < MAX_TREE_INSTANCES; i++) {
      const x = center.x + rng.range(-WORLD.chunkSize * 0.46, WORLD.chunkSize * 0.46);
      const z = center.z + rng.range(-WORLD.chunkSize * 0.46, WORLD.chunkSize * 0.46);
      const h = heightAt(x, z);
      if (h < WORLD.seaLevel + 2 || h > 420) continue;
      let onPadCore = false;
      for (let p = 0; p < TERRAIN_PADS.length; p++) {
        const pad = TERRAIN_PADS[p];
        if (Math.hypot(x - pad.x, z - pad.z) < pad.radius * 0.45) { onPadCore = true; break; }
      }
      if (onPadCore) continue;
      const s = rng.range(0.75, 1.6);
      scratchPos.set(x, h - 0.2, z);
      scratchEuler.set(0, rng.range(0, Math.PI * 2), rng.range(-0.05, 0.05));
      scratchQuat.setFromEuler(scratchEuler);
      scratchScale.set(s, s * rng.range(0.85, 1.25), s);
      scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
      TREE_MATRIX_BUFFER.set(scratchMatrix.elements, treeCountOut * 16);
      treeCountOut++;
    }
    chunk.treeMatrixCount = treeCountOut;
    chunk.treeMatrices = treeCountOut > 0 ? TREE_MATRIX_BUFFER.slice(0, treeCountOut * 16) : null;
    if (treeCountOut > 0 && customTreeParts) {
      applyCustomTreesToChunk(chunk);
    } else if (treeCountOut > 0) {
      const trunks = new THREE.InstancedMesh(treeGeos[type].trunk, trunkMaterials[type], treeCountOut);
      const canopies = new THREE.InstancedMesh(treeGeos[type].canopy, canopyMaterials[type], treeCountOut);
      trunks.name = `trunks_${chunk.cx}_${chunk.cz}`;
      canopies.name = `canopies_${chunk.cx}_${chunk.cz}`;
      trunks.castShadow = true;
      trunks.receiveShadow = true;
      canopies.castShadow = true;
      canopies.receiveShadow = true;
      const matrices = chunk.treeMatrices;
      trunks.instanceMatrix.array.set(matrices);
      canopies.instanceMatrix.array.set(matrices);
      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      chunk.trunks = trunks;
      chunk.canopies = canopies;
      group.add(trunks);
      group.add(canopies);
    }
  }

  // FIFO foliage build queue: at most one chunk's foliage per gameplay frame,
  // fully decoupled from terrain mesh rebuilds (which are also budgeted to 1).
  const foliageQueue = [];
  const queuedFoliage = new Set();

  function queueFoliage(chunk) {
    if (queuedFoliage.has(chunk)) return;
    queuedFoliage.add(chunk);
    foliageQueue.push(chunk);
  }

  function cancelFoliage(chunk) {
    if (!queuedFoliage.has(chunk)) return;
    queuedFoliage.delete(chunk);
    const idx = foliageQueue.indexOf(chunk);
    if (idx !== -1) foliageQueue.splice(idx, 1);
  }

  function flushFoliageQueue(budget = 1) {
    let built = 0;
    while (built < budget && foliageQueue.length > 0) {
      const chunk = foliageQueue.shift();
      queuedFoliage.delete(chunk);
      if (!chunk || chunk.mesh === null) continue;
      const vis = chunk.mesh.visible;
      makeChunkFoliage(chunk);
      if (!vis) {
        if (chunk.grass) chunk.grass.visible = false;
        if (chunk.trunks) chunk.trunks.visible = false;
        if (chunk.canopies) chunk.canopies.visible = false;
        if (chunk.customTrees) {
          for (let i = 0; i < chunk.customTrees.length; i++) chunk.customTrees[i].visible = false;
        }
      }
      built++;
    }
  }

  // -------------------------------------------------------------------------
  // Regional weather particle pools (Elora, Varion, Zahir, Miravel, Or-Noor)
  // -------------------------------------------------------------------------
  const weatherSpecs = [
    { id: 'elora', mode: 0, colorA: 0x8fb8d8, colorB: 0x6fa8dc, box: [150, 42, 150] },
    { id: 'varion', mode: 1, colorA: 0xd9ecff, colorB: 0xa8d8f0, box: [120, 70, 120] },
    { id: 'zahir', mode: 2, colorA: 0xd9b26a, colorB: 0xc28b4e, box: [140, 48, 140] },
    { id: 'miravel', mode: 3, colorA: 0x8ec6dc, colorB: 0xbce4f0, box: [120, 75, 120] },
    { id: 'ornoor', mode: 4, colorA: 0x7fe6ff, colorB: 0xf2d79f, box: [110, 60, 110] }
  ];
  const weatherPools = [];
  const quadGeo = new THREE.PlaneGeometry(1, 1);
  let particleDensity = preset.particleDensity;

  for (const spec of weatherSpecs) {
    const maxCount = 950;
    const material = createWeatherShader(spec.mode, spec.colorA, spec.colorB);
    material.uniforms.uBox.value.set(spec.box[0], spec.box[1], spec.box[2]);
    const poolGeo = quadGeo.clone();
    const mesh = new THREE.InstancedMesh(poolGeo, material, maxCount);
    mesh.name = `weather_${spec.id}`;
    mesh.frustumCulled = false;
    mesh.count = Math.max(1, Math.round(maxCount * particleDensity));
    const rng = new PRNG(seed ^ (spec.mode * 97531 + 17));
    const seeds = new Float32Array(maxCount * 4);
    const m = new THREE.Matrix4();
    for (let i = 0; i < maxCount; i++) {
      const bx = rng.range(-spec.box[0] * 0.5, spec.box[0] * 0.5);
      const by = rng.range(-spec.box[1] * 0.5, spec.box[1] * 0.5);
      const bz = rng.range(-spec.box[2] * 0.5, spec.box[2] * 0.5);
      m.makeTranslation(bx, by, bz);
      mesh.setMatrixAt(i, m);
      seeds[i * 4] = rng.next();
      seeds[i * 4 + 1] = rng.range(0.6, 1.5);
      seeds[i * 4 + 2] = spec.mode === 0 ? rng.range(2.0, 5.5) : rng.range(0.5, 1.5);
      seeds[i * 4 + 3] = rng.next();
    }
    mesh.instanceMatrix.needsUpdate = true;
    poolGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    group.add(mesh);
    weatherPools.push({ spec, mesh, material });
  }

  const kingdomWeights = new Float32Array(5);
  const smoothedWeights = new Float32Array(5);
  smoothedWeights[0] = 1;

  function updateWeather(dt, cameraPos, subRealm) {
    const w = biomeWeightsAt(cameraPos.x, cameraPos.z);
    for (let i = 0; i < 5; i++) {
      kingdomWeights[i] = w[i];
      smoothedWeights[i] = lerp(smoothedWeights[i], w[i], clamp(dt * 1.4, 0, 1));
    }
    for (let i = 0; i < weatherPools.length; i++) {
      const pool = weatherPools[i];
      const u = pool.material.uniforms;
      u.uTime.value = shared.uTime.value;
      u.uCameraPos.value.copy(cameraPos);
      u.uWindDir.value.copy(shared.uWindDir.value);
      u.uWindStrength.value = shared.uWindStrength.value;
      const target = pool.spec.id === 'ornoor'
        ? (subRealm === 'or_noor' ? 0.95 : 0.0)
        : smoothedWeights[i];
      u.uOpacity.value = lerp(u.uOpacity.value, target * (pool.spec.mode === 0 ? 0.10 : 0.20), clamp(dt * 2.0, 0, 1));
      pool.mesh.visible = false;
    }
  }

  // -------------------------------------------------------------------------
  // Streaming update, preset wiring & clean disposal
  // -------------------------------------------------------------------------
  async function initialize(onProgress = () => {}) {
    const startX = -1220, startZ = -340;
    const scx = Math.floor((startX + WORLD.halfSize) / WORLD.chunkSize);
    const scz = Math.floor((startZ + WORLD.halfSize) / WORLD.chunkSize);
    const list = [];
    for (let cz = Math.max(0, scz - streamRadius); cz <= Math.min(15, scz + streamRadius); cz++) {
      for (let cx = Math.max(0, scx - streamRadius); cx <= Math.min(15, scx + streamRadius); cx++) {
        list.push([cx, cz]);
      }
    }
    for (let i = 0; i < list.length; i++) {
      const [cx, cz] = list[i];
      const key = `${cx},${cz}`;
      const chunk = { cx, cz, lod: -1, mesh: null, grass: null, trunks: null, canopies: null };
      chunks.set(key, chunk);
      rebuildChunk(chunk, Math.min(1, currentMaxLod));
      makeChunkFoliage(chunk);
      if (i % 8 === 7) {
        onProgress((i + 1) / list.length);
        await yieldFrame();
      }
    }
    updateHorizonBounds(startX, startZ);
    onProgress(1.0);
  }

  const SCRATCH_FOG = new THREE.Color();
  const SCRATCH_TINT = new THREE.Color();
  // THREE.Color has no Vector3 helpers; accumulate weighted RGB channels directly.
  function accumulateWeightedColor(target, color, weight) {
    target.r += color.r * weight;
    target.g += color.g * weight;
    target.b += color.b * weight;
  }
  // Lift regional twilight fog slightly so distant silhouettes stay legible.
  const FOG_LIFT = new THREE.Color(0x354c68);
  const FOG_COLORS = KINGDOMS.map((k) => new THREE.Color(k.fogColor).lerp(FOG_LIFT, 0.22));
  const GRASS_TINTS = [0x4b7450, 0x6b8891, 0x9c8552, 0x5b8d87, 0x7d8574]
    .map((hex) => new THREE.Color(hex));
  let rebuildBudget = 1;
  function update(dt, camera, playerPos, subRealm) {
    skyDome.position.copy(camera.position);
    shared.uHeartDir.value.copy(shared.uHeartPos.value).sub(camera.position).normalize();

    // Regional wind & fog color interpolation across kingdom borders.
    const w = biomeWeightsAt(camera.position.x, camera.position.z);
    SCRATCH_FOG.setRGB(0, 0, 0);
    for (let i = 0; i < KINGDOMS.length; i++) {
      accumulateWeightedColor(SCRATCH_FOG, FOG_COLORS[i], w[i]);
    }
    if (subRealm === 'or_noor') SCRATCH_FOG.setHex(0x16324c);
    shared.uFogColor.value.lerp(SCRATCH_FOG, clamp(dt * 1.8, 0, 1));
    // Standard PBR architecture/rigs and the scene background follow the same haze.
    if (scene.fog) {
      scene.fog.color.copy(shared.uFogColor.value);
      shared.uFogDensity.value = 0; scene.fog.density = 0;
    }
    scene.background.copy(shared.uFogColor.value);

    const windStr = w[1] * 1.45 + w[2] * 0.9 + w[3] * 1.2 + w[0] * 0.4 + w[4] * 0.35;
    shared.uWindStrength.value = lerp(shared.uWindStrength.value, windStr, clamp(dt * 1.5, 0, 1));
    const angle = shared.uTime.value * 0.035 + w[1] * 0.9;
    shared.uWindDir.value.set(Math.cos(angle), Math.sin(angle)).normalize();

    SCRATCH_TINT.setRGB(0, 0, 0);
    for (let i = 0; i < 5; i++) {
      accumulateWeightedColor(SCRATCH_TINT, GRASS_TINTS[i], w[i]);
    }
    grassMaterial.uniforms.uGrassTint.value.lerp(SCRATCH_TINT, clamp(dt * 1.5, 0, 1));
    if (playerPos) shared.uPlayerPos.value.copy(playerPos);

    updateWeather(dt, camera.position, subRealm);

    // Chunk streaming & LOD upgrades with a per-frame rebuild budget.
    const camCx = clamp(Math.floor((camera.position.x + WORLD.halfSize) / WORLD.chunkSize), 0, 15);
    const camCz = clamp(Math.floor((camera.position.z + WORLD.halfSize) / WORLD.chunkSize), 0, 15);
    rebuildBudget = 1;
    for (let cz = 0; cz < WORLD.chunksPerAxis; cz++) {
      for (let cx = 0; cx < WORLD.chunksPerAxis; cx++) {
        const inRange = Math.max(Math.abs(cx - camCx), Math.abs(cz - camCz)) <= streamRadius;
        const key = `${cx},${cz}`;
        let chunk = chunks.get(key);
        if (!inRange) {
          chunkReady[cz * WORLD.chunksPerAxis + cx] = 0;
          if (chunk) cancelFoliage(chunk);
          if (chunk && chunk.mesh && chunk.mesh.visible) {
            chunk.mesh.visible = false;
            if (chunk.grass) chunk.grass.visible = false;
            if (chunk.trunks) chunk.trunks.visible = false;
            if (chunk.canopies) chunk.canopies.visible = false;
            if (chunk.customTrees) for (let i = 0; i < chunk.customTrees.length; i++) chunk.customTrees[i].visible = false;
          }
          continue;
        }
        if (!chunk) {
          if (rebuildBudget <= 0) continue;
          chunk = { cx, cz, lod: -1, mesh: null, grass: null, trunks: null, canopies: null };
          chunks.set(key, chunk);
          rebuildChunk(chunk, Math.min(1, currentMaxLod));
          queueFoliage(chunk);
          rebuildBudget--;
          continue;
        }
        const lod = desiredLod(cx, cz, camCx, camCz);
        if (chunk.lod !== lod && rebuildBudget > 0) {
          rebuildChunk(chunk, lod);
          rebuildBudget--;
        }
        if (!chunk.grass && !chunk.trunks && !chunk.canopies && !chunk.customTrees) {
          queueFoliage(chunk);
        }
        chunkReady[cz * WORLD.chunksPerAxis + cx] = 1;
        if (chunk.mesh) chunk.mesh.visible = true;
        if (chunk.grass) chunk.grass.visible = true;
        if (chunk.trunks) chunk.trunks.visible = true;
        if (chunk.canopies) chunk.canopies.visible = true;
        if (chunk.customTrees) for (let i = 0; i < chunk.customTrees.length; i++) chunk.customTrees[i].visible = true;
      }
    }
    // One chunk's foliage per frame, always decoupled from mesh rebuilds.
    flushFoliageQueue(1);
    updateHorizonBounds(camera.position.x, camera.position.z);
  }

  function applyPreset(nextPreset) {
    currentMaxLod = clamp(nextPreset.terrainLOD, 0, 3);
    const densityChanged = nextPreset.grassDensity !== grassDensity;
    grassDensity = nextPreset.grassDensity;
    particleDensity = nextPreset.particleDensity;
    for (let i = 0; i < weatherPools.length; i++) {
      weatherPools[i].mesh.count = Math.max(1, Math.round(950 * particleDensity));
    }
    setReflectionResolution(nextPreset.oceanReflections);
    if (densityChanged) {
      for (const chunk of chunks.values()) queueFoliage(chunk);
    }
  }

  function getStats() {
    let activeChunks = 0, blades = 0;
    for (const c of chunks.values()) {
      if (c.mesh && c.mesh.visible) activeChunks++;
      if (c.grass && c.grass.visible) blades += c.grass.count;
    }
    return {
      activeChunks,
      grassBlades: blades,
      reflectionSize,
      height: heightAt
    };
  }

  function dispose() {
    scene.remove(group);
    for (const chunk of chunks.values()) {
      if (chunk.mesh) chunk.mesh.geometry.dispose();
      if (chunk.grass) chunk.grass.geometry.dispose();
    }
    skyDome.geometry.dispose();
    skyMaterial.dispose();
    horizonGeo.dispose();
    oceanGeo.dispose();
    oceanMaterial.dispose();
    bladeGeo.dispose();
    grassMaterial.dispose();
    quadGeo.dispose();
    for (const key of Object.keys(treeGeos)) {
      treeGeos[key].trunk.dispose();
      treeGeos[key].canopy.dispose();
      canopyMaterials[key].dispose();
      trunkMaterials[key].dispose();
    }
    for (const pool of weatherPools) {
      pool.mesh.geometry.dispose();
      pool.material.dispose();
    }
    terrainMaterial.dispose();
    horizonMaterial.dispose();
    heightMapTexture.dispose();
    fallbackReflection.dispose();
    if (reflectionTarget) reflectionTarget.dispose();
  }

  return {
    group,
    skyDome,
    horizonMesh,
    oceanMesh,
    chunks,
    heightAt,
    normalAt,
    biomeWeightsAt,
    heightMapTexture,
    getKingdomAt,
    gerstnerHeight,
    ocean: { mesh: oceanMesh, renderReflection, setReflectionResolution },
    initialize,
    update,
    applyPreset,
    getStats,
    dispose
  };
}
