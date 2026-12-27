// ============================================================================
// src/core/textures_pbr.js — Seeded 100% Procedural PBR & Arabic RTL Signage
// Albedo / Sobel Normal / Roughness / Metalness / AO / Emissive for all 5
// kingdoms, hero relics, a 5-biome terrain atlas, and Canvas2D RTL inscriptions.
// Zero external URLs. Async chunked generation with boot progress callbacks.
// ============================================================================

import * as THREE from 'three';
import { SimplexNoise, clamp, fbm2D, ridged2D, worley2D, hash2D } from './math_noise.js';
import { t } from '../data/locale_ar.js';

const ATLAS_COLS = 3;
const ATLAS_ROWS = 2;

// 5 terrain biomes in canonical order: Elora, Varion, Zahir, Miravel, Arcadia.
export const BIOME_IDS = Object.freeze([
  'elora_moss', 'varion_snow', 'zahir_sand', 'miravel_slate', 'arcadia_marble'
]);

export const MATERIAL_SPECS = Object.freeze({
  // --- Terrain biomes ---
  elora_moss: {
    base: [0.19, 0.28, 0.20], accent: [0.33, 0.43, 0.27], crevice: [0.09, 0.13, 0.12],
    scale: 5.0, rough: 0.86, metal: 0.0, bump: 0.85, cavity: 1.35,
    emissive: [0.03, 0.12, 0.10], emissiveMask: 0.16, pattern: 'moss'
  },
  varion_snow: {
    base: [0.72, 0.80, 0.88], accent: [0.91, 0.95, 1.0], crevice: [0.34, 0.43, 0.56],
    scale: 6.5, rough: 0.46, metal: 0.02, bump: 0.55, cavity: 0.8,
    emissive: [0.08, 0.16, 0.26], emissiveMask: 0.06, pattern: 'snow'
  },
  zahir_sand: {
    base: [0.66, 0.50, 0.30], accent: [0.86, 0.70, 0.44], crevice: [0.38, 0.26, 0.16],
    scale: 8.0, rough: 0.78, metal: 0.04, bump: 0.62, cavity: 0.9,
    emissive: [0.35, 0.24, 0.09], emissiveMask: 0.08, pattern: 'ripple'
  },
  miravel_slate: {
    base: [0.18, 0.25, 0.29], accent: [0.30, 0.43, 0.47], crevice: [0.07, 0.11, 0.15],
    scale: 7.0, rough: 0.62, metal: 0.14, bump: 0.9, cavity: 1.5,
    emissive: [0.05, 0.28, 0.34], emissiveMask: 0.12, pattern: 'slate'
  },
  arcadia_marble: {
    base: [0.76, 0.73, 0.68], accent: [0.92, 0.86, 0.72], crevice: [0.42, 0.39, 0.40],
    scale: 4.0, rough: 0.34, metal: 0.06, bump: 0.32, cavity: 0.6,
    emissive: [0.42, 0.32, 0.14], emissiveMask: 0.09, pattern: 'vein'
  },

  // --- Architectural materials ---
  elora_timber: {
    base: [0.27, 0.20, 0.15], accent: [0.42, 0.31, 0.21], crevice: [0.10, 0.08, 0.07],
    scale: 9.0, rough: 0.82, metal: 0.0, bump: 0.7, cavity: 1.1,
    emissive: [0.0, 0.0, 0.0], emissiveMask: 0.0, pattern: 'wood'
  },
  elora_thatch: {
    base: [0.38, 0.31, 0.20], accent: [0.56, 0.46, 0.28], crevice: [0.16, 0.13, 0.09],
    scale: 14.0, rough: 0.94, metal: 0.0, bump: 0.9, cavity: 1.2,
    emissive: [0.0, 0.0, 0.0], emissiveMask: 0.0, pattern: 'straw'
  },
  elora_monolith: {
    base: [0.24, 0.30, 0.31], accent: [0.36, 0.48, 0.46], crevice: [0.10, 0.14, 0.16],
    scale: 5.5, rough: 0.72, metal: 0.05, bump: 1.0, cavity: 1.4,
    emissive: [0.10, 0.55, 0.62], emissiveMask: 0.34, pattern: 'monolith'
  },
  varion_basalt: {
    base: [0.12, 0.15, 0.20], accent: [0.25, 0.31, 0.39], crevice: [0.05, 0.06, 0.09],
    scale: 6.0, rough: 0.58, metal: 0.12, bump: 0.95, cavity: 1.3,
    emissive: [0.18, 0.42, 0.68], emissiveMask: 0.10, pattern: 'basalt'
  },
  zahir_sandstone: {
    base: [0.58, 0.43, 0.27], accent: [0.78, 0.61, 0.38], crevice: [0.31, 0.22, 0.15],
    scale: 5.0, rough: 0.84, metal: 0.02, bump: 0.85, cavity: 1.2,
    emissive: [0.50, 0.34, 0.12], emissiveMask: 0.10, pattern: 'strata'
  },
  miravel_planks: {
    base: [0.24, 0.20, 0.18], accent: [0.38, 0.32, 0.26], crevice: [0.08, 0.10, 0.11],
    scale: 8.0, rough: 0.76, metal: 0.04, bump: 0.8, cavity: 1.2,
    emissive: [0.06, 0.26, 0.32], emissiveMask: 0.08, pattern: 'planks'
  },
  arcadia_gold: {
    base: [0.72, 0.55, 0.28], accent: [0.95, 0.82, 0.49], crevice: [0.33, 0.23, 0.11],
    scale: 7.0, rough: 0.28, metal: 0.92, bump: 0.30, cavity: 0.55,
    emissive: [0.52, 0.35, 0.10], emissiveMask: 0.14, pattern: 'vein'
  },
  five_eyed_stone: {
    base: [0.13, 0.15, 0.20], accent: [0.24, 0.29, 0.36], crevice: [0.04, 0.05, 0.08],
    scale: 5.0, rough: 0.66, metal: 0.18, bump: 1.0, cavity: 1.4,
    emissive: [0.28, 0.86, 1.0], emissiveMask: 0.42, pattern: 'monolith'
  },

  // --- Hero & Relic PBR ---
  nader_cloak: {
    base: [0.11, 0.13, 0.24], accent: [0.22, 0.25, 0.42], crevice: [0.05, 0.06, 0.12],
    scale: 18.0, rough: 0.88, metal: 0.02, bump: 0.45, cavity: 0.8,
    emissive: [0.06, 0.12, 0.26], emissiveMask: 0.05, pattern: 'weave', physical: true
  },
  twilight_blade: {
    base: [0.55, 0.66, 0.78], accent: [0.86, 0.93, 1.0], crevice: [0.22, 0.28, 0.38],
    scale: 12.0, rough: 0.18, metal: 0.96, bump: 0.22, cavity: 0.4,
    emissive: [0.30, 0.82, 1.0], emissiveMask: 0.36, pattern: 'scratch', physical: true
  },
  five_eyed_pendant: {
    base: [0.20, 0.55, 0.66], accent: [0.60, 0.96, 1.0], crevice: [0.08, 0.24, 0.30],
    scale: 6.0, rough: 0.10, metal: 0.35, bump: 0.18, cavity: 0.3,
    emissive: [0.42, 0.95, 1.0], emissiveMask: 0.72, pattern: 'crystal', physical: true
  },
  lantern_brass: {
    base: [0.60, 0.44, 0.20], accent: [0.92, 0.74, 0.36], crevice: [0.24, 0.16, 0.08],
    scale: 10.0, rough: 0.30, metal: 0.88, bump: 0.38, cavity: 0.7,
    emissive: [0.95, 0.55, 0.16], emissiveMask: 0.30, pattern: 'scratch', physical: true
  }
});

function nextPow2Size(size) {
  let s = Math.max(32, Math.floor(size));
  if ((s & (s - 1)) !== 0) {
    s = 32;
    while (s < size) s <<= 1;
  }
  return s;
}

function makeTexture(data, size, colorSpace = THREE.NoColorSpace, anisotropy = 1) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.colorSpace = colorSpace;
  tex.channel = 0;
  tex.needsUpdate = true;
  return tex;
}

// Pattern height + tonal modulation. Fully periodic on power-of-two grids.
function samplePattern(spec, u, v, noise, seed) {
  const s = spec.scale;
  const x = u * s;
  const y = v * s;
  const fbm = fbm2D(x, y, 4, 2.02, 0.5, noise);
  const ridge = ridged2D(x * 0.7 + 11.3, y * 0.7 - 7.1, 3, 2.0, 0.55, noise);
  let height = 0.5 + fbm * 0.32 + (ridge - 0.5) * 0.16;
  let tone = 0.5 + fbm * 0.45;
  let mask = 0.0;

  switch (spec.pattern) {
    case 'moss': {
      const cells = worley2D(x * 1.4, y * 1.4, seed);
      height = 0.44 + fbm * 0.3 + (cells - 0.45) * 0.25;
      mask = clamp(0.5 + Math.sin(x * 1.9 + fbm * 4.0) * 0.5, 0, 1);
      tone = clamp(tone * 0.7 + mask * 0.3, 0, 1);
      break;
    }
    case 'snow': {
      const drift = Math.sin(x * 1.15 + fbm * 3.1) * 0.15;
      height = 0.55 + drift + fbm * 0.14;
      mask = clamp(ridge - 0.58, 0, 1) * 2.0;
      tone = clamp(0.65 + drift + fbm * 0.22, 0, 1);
      break;
    }
    case 'ripple': {
      const ripple = Math.sin(y * 5.4 + Math.sin(x * 0.9) * 1.6 + fbm * 1.2);
      height = 0.5 + ripple * 0.16 + fbm * 0.18;
      tone = clamp(0.55 + ripple * 0.2 + fbm * 0.25, 0, 1);
      break;
    }
    case 'slate': {
      const layers = Math.sin(y * 3.2 + fbm * 2.4);
      height = 0.48 + layers * 0.14 + ridge * 0.22;
      mask = clamp(0.45 + layers * 0.4, 0, 1);
      tone = clamp(0.45 + layers * 0.22 + fbm * 0.35, 0, 1);
      break;
    }
    case 'vein': {
      const vein = 1.0 - Math.abs(Math.sin(x * 1.1 + y * 0.6 + fbm * 6.2));
      const gold = Math.pow(clamp(vein, 0, 1), 12.0);
      height = 0.5 + fbm * 0.12 + gold * 0.18;
      mask = gold;
      tone = clamp(0.55 + fbm * 0.22 + gold * 0.45, 0, 1);
      break;
    }
    case 'wood': {
      const grain = Math.sin(y * 9.0 + fbm * 3.5 + Math.sin(x * 1.4) * 1.2);
      height = 0.5 + grain * 0.16 + fbm * 0.16;
      tone = clamp(0.48 + grain * 0.22 + fbm * 0.2, 0, 1);
      break;
    }
    case 'straw': {
      const straw = Math.sin((x * 1.7 + y * 5.5) + fbm * 2.0);
      height = 0.5 + straw * 0.22 + fbm * 0.14;
      tone = clamp(0.5 + straw * 0.25 + fbm * 0.2, 0, 1);
      break;
    }
    case 'monolith': {
      const carve = Math.abs(Math.sin(x * 2.0) * Math.sin(y * 2.0));
      const rune = Math.pow(clamp(1.0 - Math.abs(Math.sin(x * 1.5 + fbm * 2.5)), 0, 1), 18.0);
      height = 0.5 + fbm * 0.24 - (1.0 - carve) * 0.12 + rune * 0.22;
      mask = rune;
      tone = clamp(0.42 + fbm * 0.3 + carve * 0.2, 0, 1);
      break;
    }
    case 'basalt': {
      const column = worley2D(x * 0.8, y * 0.8, seed + 31);
      height = 0.45 + ridge * 0.28 + (column - 0.5) * 0.22;
      mask = clamp(ridge - 0.7, 0, 1) * 2.5;
      tone = clamp(0.38 + ridge * 0.35 + fbm * 0.2, 0, 1);
      break;
    }
    case 'strata': {
      const strata = Math.sin(y * 4.2 + fbm * 2.1);
      height = 0.5 + strata * 0.13 + fbm * 0.2;
      tone = clamp(0.52 + strata * 0.18 + fbm * 0.24, 0, 1);
      break;
    }
    case 'planks': {
      const plank = Math.floor(y * 2.0);
      const seam = Math.abs((y * 2.0) % 1.0 - 0.5);
      const grain = Math.sin(x * 8.0 + hash2D(plank, 0, seed) * 6.28 + fbm * 1.8);
      const barnacle = clamp(worley2D(x * 3.0, y * 3.0, seed + 9) - 0.55, 0, 1) * 2.0;
      height = 0.45 + grain * 0.1 + (seam > 0.46 ? -0.28 : 0) + barnacle * 0.24;
      tone = clamp(0.45 + grain * 0.16 + barnacle * 0.18, 0, 1);
      break;
    }
    case 'weave': {
      const warp = Math.sin(x * 12.0);
      const weft = Math.sin(y * 12.0);
      height = 0.5 + (warp * weft) * 0.22 + fbm * 0.08;
      tone = clamp(0.5 + warp * 0.1 + fbm * 0.25, 0, 1);
      break;
    }
    case 'scratch': {
      const scratch = Math.pow(clamp(Math.sin(x * 16.0 + y * 4.0 + fbm * 2.0), 0, 1), 14.0);
      height = 0.5 + fbm * 0.1 + scratch * 0.14;
      mask = scratch;
      tone = clamp(0.56 + fbm * 0.25 + scratch * 0.28, 0, 1);
      break;
    }
    case 'crystal': {
      const facet = worley2D(x * 1.6, y * 1.6, seed + 5);
      height = 0.5 + (0.8 - facet) * 0.35;
      mask = clamp(0.85 - facet, 0, 1);
      tone = clamp(0.55 + (0.8 - facet) * 0.5, 0, 1);
      break;
    }
    default:
      break;
  }

  return { height: clamp(height, 0, 1), tone: clamp(tone, 0, 1), mask: clamp(mask, 0, 1) };
}

// Generate all 6 PBR channels from a single deterministic height/tone pass.
export function generatePBRSet(name, spec, size = 256, seed = 0x5eed1234) {
  const s = nextPow2Size(size);
  const noise = new SimplexNoise((seed ^ hash2D(name.length, spec.scale * 100, seed)) >>> 0);
  const txtSeed = (seed ^ (name.length * 7919)) >>> 0;
  const count = s * s;
  const height = new Float32Array(count);
  const tone = new Float32Array(count);
  const mask = new Float32Array(count);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const i = y * s + x;
      const out = samplePattern(spec, u, v, noise, txtSeed);
      height[i] = out.height;
      tone[i] = out.tone;
      mask[i] = out.mask;
    }
  }

  const albedo = new Uint8Array(count * 4);
  const normal = new Uint8Array(count * 4);
  const roughness = new Uint8Array(count * 4);
  const metalness = new Uint8Array(count * 4);
  const ao = new Uint8Array(count * 4);
  const emissive = new Uint8Array(count * 4);

  const at = (x, y) => height[((y + s) & (s - 1)) * s + ((x + s) & (s - 1))];

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = y * s + x;
      const o = i * 4;
      const h = height[i];
      const k = tone[i];
      const m = mask[i];

      // Albedo: blend crevice -> base -> accent with tonal variation.
      const baseMix = clamp(k * 1.35, 0, 1);
      const accMix = clamp((k - 0.55) * 1.9, 0, 1);
      for (let c = 0; c < 3; c++) {
        let col = spec.crevice[c] + (spec.base[c] - spec.crevice[c]) * baseMix;
        col += (spec.accent[c] - spec.base[c]) * accMix;
        col *= 0.86 + h * 0.28;
        albedo[o + c] = Math.round(clamp(col, 0, 1) * 255);
        emissive[o + c] = Math.round(clamp(spec.emissive[c] * m * spec.emissiveMask * 3.0, 0, 1) * 255);
      }
      albedo[o + 3] = 255;
      emissive[o + 3] = 255;

      // 3x3 Sobel normal from the periodic heightfield.
      const tl = at(x - 1, y - 1), tc = at(x, y - 1), tr = at(x + 1, y - 1);
      const ml = at(x - 1, y), mr = at(x + 1, y);
      const bl = at(x - 1, y + 1), bc = at(x, y + 1), br = at(x + 1, y + 1);
      const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      const strength = spec.bump * 2.4;
      let nx = -gx * strength, ny = -gy * strength, nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen; ny *= invLen; nz *= invLen;
      normal[o] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;

      // Roughness, metalness & cavity AO.
      const rough = clamp(spec.rough + (0.5 - h) * 0.14 - m * 0.16, 0.04, 1.0);
      const metal = clamp(spec.metal + m * spec.metal * 0.18, 0, 1);
      const neighbors = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
      const aoVal = clamp(1.0 - Math.max(0, neighbors - h) * spec.cavity * 3.2 - (1.0 - h) * 0.16, 0.28, 1);
      roughness[o] = roughness[o + 1] = roughness[o + 2] = Math.round(rough * 255);
      roughness[o + 3] = 255;
      metalness[o] = metalness[o + 1] = metalness[o + 2] = Math.round(metal * 255);
      metalness[o + 3] = 255;
      ao[o] = ao[o + 1] = ao[o + 2] = Math.round(aoVal * 255);
      ao[o + 3] = 255;
    }
  }

  return { size: s, albedo, normal, roughness, metalness, ao, emissive };
}

export function createPBRMaterialFromSet(name, set, options = {}) {
  const anisotropy = options.anisotropy || 4;
  const repeat = options.repeat || [1, 1];
  const wrap = (data, colorSpace = THREE.NoColorSpace) => {
    const tex = makeTexture(data, set.size, colorSpace, anisotropy);
    tex.repeat.set(repeat[0], repeat[1]);
    return tex;
  };
  const maps = {
    map: wrap(set.albedo, THREE.SRGBColorSpace),
    normalMap: wrap(set.normal),
    roughnessMap: wrap(set.roughness),
    metalnessMap: wrap(set.metalness),
    aoMap: wrap(set.ao),
    emissiveMap: wrap(set.emissive, THREE.SRGBColorSpace)
  };
  maps.aoMap.channel = 0;

  const spec = MATERIAL_SPECS[name] || {};
  const params = {
    name,
    ...maps,
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    aoMapIntensity: 0.85,
    emissive: new THREE.Color().setRGB(1, 1, 1),
    emissiveIntensity: spec.emissiveMask > 0 ? 1.25 : 0.0
  };
  if (spec.physical) {
    params.clearcoat = name === 'twilight_blade' ? 0.9 : 0.28;
    params.clearcoatRoughness = 0.12;
    params.ior = 1.45;
    params.reflectivity = 0.85;
    return new THREE.MeshPhysicalMaterial(params);
  }
  return new THREE.MeshStandardMaterial(params);
}

// Pack 5 biome sets into 3x2 atlas textures for triplanar terrain sampling.
export function buildBiomeAtlas(sets, tileSize) {
  const width = ATLAS_COLS * tileSize;
  const height = ATLAS_ROWS * tileSize;
  const channels = ['albedo', 'normal', 'roughness', 'metalness', 'ao', 'emissive'];
  const atlas = {};

  for (const ch of channels) {
    const packed = new Uint8Array(width * height * 4);
    for (let idx = 0; idx < BIOME_IDS.length; idx++) {
      const set = sets[BIOME_IDS[idx]];
      const col = idx % ATLAS_COLS;
      const row = Math.floor(idx / ATLAS_COLS);
      const src = set[ch];
      const srcSize = set.size;
      for (let y = 0; y < tileSize; y++) {
        const sy = Math.min(y, srcSize - 1);
        const dstRow = (row * tileSize + y) * width;
        const srcRow = sy * srcSize;
        for (let x = 0; x < tileSize; x++) {
          const sx = Math.min(x, srcSize - 1);
          const d = (dstRow + col * tileSize + x) * 4;
          const s = (srcRow + sx) * 4;
          packed[d] = src[s];
          packed[d + 1] = src[s + 1];
          packed[d + 2] = src[s + 2];
          packed[d + 3] = src[s + 3];
        }
      }
    }
    // ORM packs roughness, metalness, AO, and emissive strength in one RGBA texture.
    if (ch === 'roughness') {
      const orm = new Uint8Array(packed.length);
      for (let idx = 0; idx < BIOME_IDS.length; idx++) {
        const set = sets[BIOME_IDS[idx]];
        const col = idx % ATLAS_COLS;
        const row = Math.floor(idx / ATLAS_COLS);
        for (let y = 0; y < tileSize; y++) {
          const sy = Math.min(y, set.size - 1);
          for (let x = 0; x < tileSize; x++) {
            const sx = Math.min(x, set.size - 1);
            const d = ((row * tileSize + y) * width + col * tileSize + x) * 4;
            const s = (sy * set.size + sx) * 4;
            orm[d] = set.roughness[s];
            orm[d + 1] = set.metalness[s];
            orm[d + 2] = set.ao[s];
            orm[d + 3] = Math.max(set.emissive[s], set.emissive[s + 1], set.emissive[s + 2]);
          }
        }
      }
      const ormTex = new THREE.DataTexture(orm, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
      ormTex.wrapS = ormTex.wrapT = THREE.RepeatWrapping;
      ormTex.magFilter = THREE.LinearFilter;
      ormTex.minFilter = THREE.LinearMipmapLinearFilter;
      ormTex.generateMipmaps = true;
      ormTex.anisotropy = 8;
      ormTex.needsUpdate = true;
      atlas.orm = ormTex;
      continue;
    }
    if (ch === 'metalness' || ch === 'ao' || ch === 'emissive') continue;

    const colorSpace = ch === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    const tex = new THREE.DataTexture(packed, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.colorSpace = colorSpace;
    tex.needsUpdate = true;
    atlas[ch] = tex;
  }

  return atlas;
}

// ----------------------------------------------------------------------------
// Native RTL Arabic Canvas2D signage. Always ctx.direction = 'rtl' and always
// draws complete connected strings with fillText (never per-glyph).
// ----------------------------------------------------------------------------
export function createArabicSignTexture(lines, options = {}) {
  const width = options.width || 1024;
  const height = options.height || 384;
  const style = options.style || 'wood';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas2D is required for Arabic in-world signage.');

  // Strict RTL context for all Arabic text layout and shaping.
  ctx.direction = 'rtl';

  const bg = ctx.createLinearGradient(0, 0, width, height);
  if (style === 'stone') {
    bg.addColorStop(0, '#2a3140');
    bg.addColorStop(0.5, '#1c2432');
    bg.addColorStop(1, '#121926');
  } else if (style === 'rune') {
    bg.addColorStop(0, '#0b1b2a');
    bg.addColorStop(0.5, '#10283a');
    bg.addColorStop(1, '#07121e');
  } else {
    bg.addColorStop(0, '#3a281a');
    bg.addColorStop(0.5, '#24180f');
    bg.addColorStop(1, '#150e09');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 100% procedural grain / masonry noise.
  const rng = new SimplexNoise(options.seed || 0x1234abcd);
  ctx.globalAlpha = 0.13;
  for (let i = 0; i < 420; i++) {
    const x = (i * 37.13) % width;
    const y = (i * 61.71) % height;
    const n = rng.noise2D(x * 0.02, y * 0.02);
    ctx.fillStyle = n > 0 ? '#d9b26a' : '#05080d';
    ctx.fillRect(x, y, 3 + Math.abs(n) * 26, style === 'wood' ? 2 : 5);
  }
  ctx.globalAlpha = 1.0;

  // Antique gold double frame.
  ctx.strokeStyle = style === 'rune' ? '#7fe6ff' : '#d9b26a';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, width - 36, height - 36);
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.65;
  ctx.strokeRect(32, 32, width - 64, height - 64);
  ctx.globalAlpha = 1.0;

  const list = Array.isArray(lines) ? lines : [lines];
  const fontSize = options.fontSize || (list.length > 1 ? 58 : 88);
  const lineHeight = fontSize * 1.35;
  const startY = height * 0.5 - ((list.length - 1) * lineHeight) * 0.5;

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < list.length; i++) {
    ctx.font = `bold ${i === 0 ? fontSize : Math.round(fontSize * 0.62)}px "Segoe UI", "Tahoma", "Arial", sans-serif`;
    ctx.shadowColor = style === 'rune' ? '#7fe6ff' : '#000000';
    ctx.shadowBlur = style === 'rune' ? 22 : 10;
    ctx.fillStyle = style === 'rune' ? '#d4fbff' : '#f2d79f';
    // One connected full string per line, with maxWidth for safe framing.
    ctx.fillText(list[i], width * 0.5, startY + i * lineHeight, width - 110);
  }
  ctx.shadowBlur = 0;

  // Corner ornaments / Five-Eyed emblem when requested.
  if (options.fiveEyes) {
    ctx.strokeStyle = '#7fe6ff';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI * 0.5 + (i - 2) * 0.42;
      const ex = width * 0.5 + Math.cos(angle) * 300;
      const ey = height * 0.5 + Math.sin(angle) * 150;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 16, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#7fe6ff';
      ctx.beginPath();
      ctx.arc(ex, ey, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = options.anisotropy || 4;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeSignMaterial(tex, options = {}) {
  return new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(options.emissive || 0x886630),
    emissiveIntensity: options.emissiveIntensity !== undefined ? options.emissiveIntensity : 0.4,
    roughness: options.roughness !== undefined ? options.roughness : 0.6,
    metalness: options.metalness !== undefined ? options.metalness : 0.2,
    side: THREE.DoubleSide
  });
}

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Async chunked generator: yields to the browser between material packs so the
// Arabic boot progress bar animates smoothly.
export async function generatePBRTextures(options = {}) {
  const size = nextPow2Size(options.size || 256);
  const seed = options.seed !== undefined ? options.seed : 0x5eed1234;
  const anisotropy = options.anisotropy || 4;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const names = Object.keys(MATERIAL_SPECS);
  const sets = {};
  const textures = {};
  const materials = {};

  onProgress(0.0, `${names.length} PBR`);

  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const spec = MATERIAL_SPECS[name];
    const set = generatePBRSet(name, spec, size, seed);
    sets[name] = set;
    const mat = createPBRMaterialFromSet(name, set, { anisotropy });
    materials[name] = mat;
    textures[name] = {
      albedo: mat.map,
      normal: mat.normalMap,
      roughness: mat.roughnessMap,
      metalness: mat.metalnessMap,
      ao: mat.aoMap,
      emissive: mat.emissiveMap
    };
    onProgress((i + 1) / (names.length + 2), name);
    if (i % 3 === 2) await yieldFrame();
  }

  const atlas = buildBiomeAtlas(sets, size);
  textures.atlas = atlas;
  onProgress((names.length + 1) / (names.length + 2), 'atlas');
  await yieldFrame();

  // All user-visible Arabic inscriptions are imported via t() from locale_ar.js.
  const signage = {
    tavern: createArabicSignTexture([t('poi_tavern')], {
      style: 'wood', seed: seed ^ 0x11, anisotropy
    }),
    noticeBoard: createArabicSignTexture([t('poi_ash_village'), t('q_mq01_obj1')], {
      style: 'wood', fontSize: 60, seed: seed ^ 0x22, anisotropy
    }),
    orenPlaque: createArabicSignTexture(
      [t('codex_oren_message_title'), t('codex_oren_message_body')],
      { style: 'stone', fontSize: 48, seed: seed ^ 0x33, anisotropy }
    ),
    fiveEyedRunes: createArabicSignTexture(
      [t('q_mq02_obj1'), t('item_echo_shard')],
      { style: 'rune', fontSize: 50, fiveEyes: true, seed: seed ^ 0x44, anisotropy }
    ),
    fifthGate: createArabicSignTexture([t('realm_ornoor'), t('q_mq39_title')], {
      style: 'rune', fontSize: 52, fiveEyes: true, seed: seed ^ 0x55, anisotropy
    }),
    clocktower: createArabicSignTexture([t('poi_clocktower'), t('hud_ring_bell')], {
      style: 'stone', fontSize: 54, seed: seed ^ 0x66, anisotropy
    }),
    shipPlaque: createArabicSignTexture([t('poi_unsinkable_ship'), t('q_mq24_title')], {
      style: 'wood', fontSize: 54, seed: seed ^ 0x77, anisotropy
    })
  };

  const signMaterials = {
    tavern: makeSignMaterial(signage.tavern),
    noticeBoard: makeSignMaterial(signage.noticeBoard),
    orenPlaque: makeSignMaterial(signage.orenPlaque, { emissive: 0x4a7fb5, emissiveIntensity: 0.55 }),
    fiveEyedRunes: makeSignMaterial(signage.fiveEyedRunes, {
      emissive: 0x4fd8ff, emissiveIntensity: 1.15, roughness: 0.35
    }),
    fifthGate: makeSignMaterial(signage.fifthGate, {
      emissive: 0x4fd8ff, emissiveIntensity: 1.2, roughness: 0.32
    }),
    clocktower: makeSignMaterial(signage.clocktower, { emissive: 0x997030, emissiveIntensity: 0.5 }),
    shipPlaque: makeSignMaterial(signage.shipPlaque, { emissive: 0x6ba6bb, emissiveIntensity: 0.6 })
  };
  Object.assign(materials, signMaterials);
  onProgress(1.0, 'signage');

  return {
    sets,
    textures,
    atlas,
    signage,
    materials,
    dispose() {
      for (const key of Object.keys(materials)) materials[key].dispose();
      for (const key of Object.keys(atlas)) {
        if (atlas[key] && atlas[key].dispose) atlas[key].dispose();
      }
      for (const key of Object.keys(signage)) signage[key].dispose();
    }
  };
}
