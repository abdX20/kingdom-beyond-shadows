// ============================================================================
// src/core/math_noise.js — Deterministic seeded math, noise & spatial indexing
// Mulberry32 PRNG, 2D/3D Simplex, FBM/Ridged noise, Worley (F1/F2),
// bilinear/trilinear interpolation, and allocation-free 2D/3D SpatialHash.
// ============================================================================

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const F3 = 1 / 3;
const G3 = 1 / 6;

const GRAD3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1
]);

const OFFSET_2D = 1048576;
const STRIDE_2D = 2097152;
const OFFSET_3D = 1024;
const STRIDE_3D = 2048;

export function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function inverseLerp(a, b, value) {
  const denom = b - a;
  return denom === 0 ? 0 : (value - a) / denom;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function fract(x) {
  return x - Math.floor(x);
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

export function smoothMin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function hash2D(ix, iy, seed = 0) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hash3D(ix, iy, iz, seed = 0) {
  let h = hash2D(ix, iy, seed) ^ Math.imul(iz | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hashUnit2D(ix, iy, seed = 0) {
  return hash2D(ix, iy, seed) / 4294967296;
}

export function hashUnit3D(ix, iy, iz, seed = 0) {
  return hash3D(ix, iy, iz, seed) / 4294967296;
}

export function packCell2D(cx, cy) {
  return (cx + OFFSET_2D) * STRIDE_2D + (cy + OFFSET_2D);
}

export function packCell3D(cx, cy, cz) {
  return ((cx + OFFSET_3D) * STRIDE_3D + (cy + OFFSET_3D)) * STRIDE_3D + (cz + OFFSET_3D);
}

// Mulberry32: fast, fully deterministic 32-bit PRNG.
export class PRNG {
  constructor(seed = 0x9e3779b9) {
    this.seed = typeof seed === 'string' ? hashString(seed) : (seed >>> 0);
    this.state = this.seed || 1;
  }

  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  int(min, max) {
    return Math.floor(this.range(min, max + 1));
  }

  chance(probability) {
    return this.next() < probability;
  }

  pick(array) {
    return array[Math.floor(this.next() * array.length)];
  }

  // In-place Fisher-Yates shuffle; zero allocation.
  shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = array[i];
      array[i] = array[j];
      array[j] = tmp;
    }
    return array;
  }

  fork(salt) {
    return new PRNG((this.seed ^ hashString(String(salt))) >>> 0);
  }

  reset() {
    this.state = this.seed || 1;
  }
}

export function createRNG(seed = 0x9e3779b9) {
  return new PRNG(seed);
}

// Classic 2D/3D Simplex noise with a seeded 512-entry permutation table.
export class SimplexNoise {
  constructor(seed = 1337) {
    const rng = new PRNG(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
  }

  noise2D(xin, yin) {
    const perm = this.perm;
    const permMod12 = this.permMod12;
    let n0 = 0, n1 = 0, n2 = 0;

    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);

    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;
    const gi0 = permMod12[ii + perm[jj]] * 3;
    const gi1 = permMod12[ii + i1 + perm[jj + j1]] * 3;
    const gi2 = permMod12[ii + 1 + perm[jj + 1]] * 3;

    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * (GRAD3[gi0] * x0 + GRAD3[gi0 + 1] * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * (GRAD3[gi1] * x1 + GRAD3[gi1 + 1] * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * (GRAD3[gi2] * x2 + GRAD3[gi2 + 1] * y2);
    }
    return 70 * (n0 + n1 + n2);
  }

  noise3D(xin, yin, zin) {
    const perm = this.perm;
    const permMod12 = this.permMod12;
    let n0 = 0, n1 = 0, n2 = 0, n3 = 0;

    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);

    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }

    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;

    const ii = i & 255, jj = j & 255, kk = k & 255;
    const gi0 = permMod12[ii + perm[jj + perm[kk]]] * 3;
    const gi1 = permMod12[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3;
    const gi2 = permMod12[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3;
    const gi3 = permMod12[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3;

    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * (GRAD3[gi0] * x0 + GRAD3[gi0 + 1] * y0 + GRAD3[gi0 + 2] * z0);
    }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * (GRAD3[gi1] * x1 + GRAD3[gi1 + 1] * y1 + GRAD3[gi1 + 2] * z1);
    }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * (GRAD3[gi2] * x2 + GRAD3[gi2 + 1] * y2 + GRAD3[gi2 + 2] * z2);
    }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 >= 0) {
      t3 *= t3;
      n3 = t3 * t3 * (GRAD3[gi3] * x3 + GRAD3[gi3 + 1] * y3 + GRAD3[gi3 + 2] * z3);
    }
    return 32 * (n0 + n1 + n2 + n3);
  }
}

const DEFAULT_SIMPLEX = new SimplexNoise(0x5eed1234);

export function fbm2D(x, y, octaves = 4, lacunarity = 2, gain = 0.5, noise = DEFAULT_SIMPLEX) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise.noise2D(x * freq, y * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export function fbm3D(x, y, z, octaves = 4, lacunarity = 2, gain = 0.5, noise = DEFAULT_SIMPLEX) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise.noise3D(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export function ridged2D(x, y, octaves = 4, lacunarity = 2, gain = 0.5, noise = DEFAULT_SIMPLEX) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(noise.noise2D(x * freq, y * freq));
    sum += amp * n * n;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export function ridged3D(x, y, z, octaves = 4, lacunarity = 2, gain = 0.5, noise = DEFAULT_SIMPLEX) {
  let sum = 0, amp = 1, freq = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(noise.noise3D(x * freq, y * freq, z * freq));
    sum += amp * n * n;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export function warpedFbm2D(x, y, warpStrength = 0.35, octaves = 4, noise = DEFAULT_SIMPLEX) {
  const wx = noise.noise2D(x + 17.3, y - 9.1) * warpStrength;
  const wy = noise.noise2D(x - 23.7, y + 31.9) * warpStrength;
  return fbm2D(x + wx, y + wy, octaves, 2, 0.5, noise);
}

// Reusable Worley result objects. Copy fields before retaining; they are overwritten.
export const WORLEY_OUT_2D = { f1: 0, f2: 0, cellX: 0, cellY: 0 };
export const WORLEY_OUT_3D = { f1: 0, f2: 0, cellX: 0, cellY: 0, cellZ: 0 };

export function worley2D(x, y, seed = 0, out = WORLEY_OUT_2D) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let d1 = Infinity, d2 = Infinity;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox, cy = iy + oy;
      const h = hash2D(cx, cy, seed);
      const px = cx + 0.1 + (h & 0xffff) * (0.8 / 65535);
      const py = cy + 0.1 + ((h >>> 16) & 0xffff) * (0.8 / 65535);
      const dx = px - x, dy = py - y;
      const dist = dx * dx + dy * dy;
      if (dist < d1) { d2 = d1; d1 = dist; out.cellX = cx; out.cellY = cy; }
      else if (dist < d2) { d2 = dist; }
    }
  }
  out.f1 = Math.sqrt(d1);
  out.f2 = Math.sqrt(d2);
  return out.f1;
}

export function worley3D(x, y, z, seed = 0, out = WORLEY_OUT_3D) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let d1 = Infinity, d2 = Infinity;
  for (let oz = -1; oz <= 1; oz++) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = ix + ox, cy = iy + oy, cz = iz + oz;
        const h = hash3D(cx, cy, cz, seed);
        const px = cx + 0.1 + (h & 0xffff) * (0.8 / 65535);
        const py = cy + 0.1 + ((h >>> 16) & 0xffff) * (0.8 / 65535);
        const pz = cz + 0.1 + ((hash2D(cx ^ cz, cy + cz, seed + 7) & 0xffff) * (0.8 / 65535));
        const dx = px - x, dy = py - y, dz = pz - z;
        const dist = dx * dx + dy * dy + dz * dz;
        if (dist < d1) {
          d2 = d1; d1 = dist;
          out.cellX = cx; out.cellY = cy; out.cellZ = cz;
        } else if (dist < d2) { d2 = dist; }
      }
    }
  }
  out.f1 = Math.sqrt(d1);
  out.f2 = Math.sqrt(d2);
  return out.f1;
}

export function worleyEdge2D(x, y, seed = 0) {
  const f1 = worley2D(x, y, seed, WORLEY_OUT_2D);
  return WORLEY_OUT_2D.f2 - f1;
}

// Bilinear sample of a row-major Float32Array heightfield. Coordinates clamp to edges.
export function bilinear2D(grid, width, height, x, y) {
  const x0 = clamp(Math.floor(x), 0, width - 1);
  const y0 = clamp(Math.floor(y), 0, height - 1);
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;
  const tx = clamp(x - x0, 0, 1);
  const ty = clamp(y - y0, 0, 1);
  const row0 = y0 * width;
  const row1 = y1 * width;
  const a = grid[row0 + x0], b = grid[row0 + x1];
  const c = grid[row1 + x0], d = grid[row1 + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

export function bilinear2DWrapped(grid, width, height, x, y) {
  const xi = ((Math.floor(x) % width) + width) % width;
  const yi = ((Math.floor(y) % height) + height) % height;
  const x1 = (xi + 1) % width;
  const y1 = (yi + 1) % height;
  const tx = x - Math.floor(x);
  const ty = y - Math.floor(y);
  const row0 = yi * width;
  const row1 = y1 * width;
  const a = grid[row0 + xi], b = grid[row0 + x1];
  const c = grid[row1 + xi], d = grid[row1 + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

export function trilinear3D(grid, width, height, depth, x, y, z) {
  const x0 = clamp(Math.floor(x), 0, width - 1);
  const y0 = clamp(Math.floor(y), 0, height - 1);
  const z0 = clamp(Math.floor(z), 0, depth - 1);
  const x1 = x0 + 1 < width ? x0 + 1 : x0;
  const y1 = y0 + 1 < height ? y0 + 1 : y0;
  const z1 = z0 + 1 < depth ? z0 + 1 : z0;
  const tx = clamp(x - x0, 0, 1), ty = clamp(y - y0, 0, 1), tz = clamp(z - z0, 0, 1);
  const slice = width * height;
  const r00 = z0 * slice + y0 * width, r10 = z0 * slice + y1 * width;
  const r01 = z1 * slice + y0 * width, r11 = z1 * slice + y1 * width;
  const a = grid[r00 + x0] + (grid[r00 + x1] - grid[r00 + x0]) * tx;
  const b = grid[r10 + x0] + (grid[r10 + x1] - grid[r10 + x0]) * tx;
  const c = grid[r01 + x0] + (grid[r01 + x1] - grid[r01 + x0]) * tx;
  const d = grid[r11 + x0] + (grid[r11 + x1] - grid[r11 + x0]) * tx;
  return (a + (b - a) * ty) * (1 - tz) + (c + (d - c) * ty) * tz;
}

// Fast allocation-free uniform spatial hash. Query results are written into a
// caller-provided array (or the internal reused buffer); buckets are recycled.
export class SpatialHash2D {
  constructor(cellSize = 8) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    this.buckets = new Map();
    this._result = [];
  }

  cellKey(cx, cy) {
    return packCell2D(cx, cy);
  }

  insert(item, x, y) {
    const key = packCell2D(Math.floor(x * this.invCellSize), Math.floor(y * this.invCellSize));
    let bucket = this.buckets.get(key);
    if (bucket === undefined) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(item);
    return key;
  }

  remove(item, x, y) {
    const key = packCell2D(Math.floor(x * this.invCellSize), Math.floor(y * this.invCellSize));
    const bucket = this.buckets.get(key);
    if (bucket === undefined) return false;
    const idx = bucket.indexOf(item);
    if (idx < 0) return false;
    bucket[idx] = bucket[bucket.length - 1];
    bucket.pop();
    return true;
  }

  update(item, oldX, oldY, newX, newY) {
    const oldCx = Math.floor(oldX * this.invCellSize);
    const oldCy = Math.floor(oldY * this.invCellSize);
    const newCx = Math.floor(newX * this.invCellSize);
    const newCy = Math.floor(newY * this.invCellSize);
    if (oldCx === newCx && oldCy === newCy) return;
    this.remove(item, oldX, oldY);
    this.insert(item, newX, newY);
  }

  queryBox(minX, minY, maxX, maxY, out = this._result) {
    out.length = 0;
    const cx0 = Math.floor(minX * this.invCellSize);
    const cy0 = Math.floor(minY * this.invCellSize);
    const cx1 = Math.floor(maxX * this.invCellSize);
    const cy1 = Math.floor(maxY * this.invCellSize);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = this.buckets.get(packCell2D(cx, cy));
        if (bucket === undefined) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!out.includes(item)) out.push(item);
        }
      }
    }
    return out;
  }

  query(x, y, radius, out = this._result) {
    return this.queryBox(x - radius, y - radius, x + radius, y + radius, out);
  }

  get count() {
    return this.buckets.size;
  }

  clear() {
    for (const bucket of this.buckets.values()) bucket.length = 0;
  }
}

export class SpatialHash3D {
  constructor(cellSize = 8, cellHeight = cellSize) {
    this.cellSize = cellSize;
    this.cellHeight = cellHeight;
    this.invCellSize = 1 / cellSize;
    this.invCellHeight = 1 / cellHeight;
    this.buckets = new Map();
    this._result = [];
  }

  cellKey(cx, cy, cz) {
    return packCell3D(cx, cy, cz);
  }

  insert(item, x, y, z) {
    const key = packCell3D(
      Math.floor(x * this.invCellSize),
      Math.floor(y * this.invCellHeight),
      Math.floor(z * this.invCellSize)
    );
    let bucket = this.buckets.get(key);
    if (bucket === undefined) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(item);
    return key;
  }

  remove(item, x, y, z) {
    const key = packCell3D(
      Math.floor(x * this.invCellSize),
      Math.floor(y * this.invCellHeight),
      Math.floor(z * this.invCellSize)
    );
    const bucket = this.buckets.get(key);
    if (bucket === undefined) return false;
    const idx = bucket.indexOf(item);
    if (idx < 0) return false;
    bucket[idx] = bucket[bucket.length - 1];
    bucket.pop();
    return true;
  }

  update(item, oldX, oldY, oldZ, newX, newY, newZ) {
    const ocx = Math.floor(oldX * this.invCellSize);
    const ocy = Math.floor(oldY * this.invCellHeight);
    const ocz = Math.floor(oldZ * this.invCellSize);
    const ncx = Math.floor(newX * this.invCellSize);
    const ncy = Math.floor(newY * this.invCellHeight);
    const ncz = Math.floor(newZ * this.invCellSize);
    if (ocx === ncx && ocy === ncy && ocz === ncz) return;
    this.remove(item, oldX, oldY, oldZ);
    this.insert(item, newX, newY, newZ);
  }

  queryBox(minX, minY, minZ, maxX, maxY, maxZ, out = this._result) {
    out.length = 0;
    const cx0 = Math.floor(minX * this.invCellSize);
    const cy0 = Math.floor(minY * this.invCellHeight);
    const cz0 = Math.floor(minZ * this.invCellSize);
    const cx1 = Math.floor(maxX * this.invCellSize);
    const cy1 = Math.floor(maxY * this.invCellHeight);
    const cz1 = Math.floor(maxZ * this.invCellSize);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const bucket = this.buckets.get(packCell3D(cx, cy, cz));
          if (bucket === undefined) continue;
          for (let i = 0; i < bucket.length; i++) {
            const item = bucket[i];
            if (!out.includes(item)) out.push(item);
          }
        }
      }
    }
    return out;
  }

  query(x, y, z, radius, out = this._result) {
    return this.queryBox(
      x - radius, y - radius, z - radius,
      x + radius, y + radius, z + radius, out
    );
  }

  get count() {
    return this.buckets.size;
  }

  clear() {
    for (const bucket of this.buckets.values()) bucket.length = 0;
  }
}
