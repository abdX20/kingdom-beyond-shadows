// ============================================================================
// src/core/textures_architecture.js — Cached Procedural Architectural Textures
// 100% procedural <canvas> albedo + bump maps (zero external assets), seamless
// tiling via wrapped drawing, mipmapped & anisotropic. Shared MeshStandardMaterials
// live for the whole session and are NEVER disposed by per-system dispose().
// ============================================================================

import * as THREE from 'three';

const TILE = 256;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapDraw(ctx, size, fn) {
  for (let oy = -size; oy <= size; oy += size) {
    for (let ox = -size; ox <= size; ox += size) {
      ctx.save();
      ctx.translate(ox, oy);
      fn(ctx);
      ctx.restore();
    }
  }
}

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = TILE;
  c.height = TILE;
  return c;
}

function makeSurface(seed, drawPair, bumpScaleDefault = 1.0) {
  const cCanvas = makeCanvas();
  const bCanvas = makeCanvas();
  const c = cCanvas.getContext('2d');
  const b = bCanvas.getContext('2d');
  drawPair(c, b, TILE, mulberry32(seed));

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;
  bumpMap.anisotropy = 8;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  return { map, bumpMap, bumpScale: bumpScaleDefault };
}

// Subtle speckle overlay drawn periodically so surfaces never look flat/vector.
function speckle(c, b, size, rand, count, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.5;
    const v = Math.floor(90 + rand() * 140);
    wrapDraw(c, size, (ctx) => {
      ctx.fillStyle = `rgba(${v},${v - 6},${v - 14},${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    wrapDraw(b, size, (ctx) => {
      ctx.fillStyle = `rgba(${v},${v},${v},${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function buildPlankSurface() {
  return makeSurface(0x91a7c1, (c, b, size, rand) => {
    const planks = 8;
    const pw = size / planks;
    for (let i = 0; i < planks; i++) {
      const x0 = i * pw;
      const tone = 92 + Math.floor(rand() * 30);
      const r = tone + 20, g = Math.floor(tone * 0.76), bl = Math.floor(tone * 0.52);
      c.fillStyle = `rgb(${r},${g},${bl})`;
      c.fillRect(x0, 0, pw, size);
      b.fillStyle = `rgb(${150 + i * 4},${150 + i * 4},${150 + i * 4})`;
      b.fillRect(x0, 0, pw, size);

      // Long vertical wood grain streaks (wrapped vertically).
      for (let s = 0; s < 26; s++) {
        const sx = x0 + 2 + rand() * (pw - 4);
        const sy = rand() * size;
        const len = 40 + rand() * 160;
        const dark = rand() < 0.55;
        c.strokeStyle = dark ? 'rgba(48,32,20,0.24)' : 'rgba(176,140,98,0.18)';
        c.lineWidth = 0.7 + rand() * 1.2;
        b.strokeStyle = dark ? 'rgba(110,110,110,0.35)' : 'rgba(200,200,200,0.25)';
        b.lineWidth = c.lineWidth;
        wrapDraw(c, size, (ctx) => {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.bezierCurveTo(sx + 2.5, sy + len * 0.33, sx - 2.5, sy + len * 0.66, sx + 1, sy + len);
          ctx.stroke();
        });
        wrapDraw(b, size, (ctx) => {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.bezierCurveTo(sx + 2.5, sy + len * 0.33, sx - 2.5, sy + len * 0.66, sx + 1, sy + len);
          ctx.stroke();
        });
      }

      // Occasional knot.
      if (i % 2 === 0) {
        const kx = x0 + pw * (0.3 + rand() * 0.4);
        const ky = size * (0.2 + rand() * 0.6);
        wrapDraw(c, size, (ctx) => {
          ctx.strokeStyle = 'rgba(45,28,16,0.45)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(kx, ky, 3.2, 5.5, 0.1, 0, Math.PI * 2);
          ctx.stroke();
        });
        wrapDraw(b, size, (ctx) => {
          ctx.strokeStyle = 'rgba(95,95,95,0.5)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(kx, ky, 3.2, 5.5, 0.1, 0, Math.PI * 2);
          ctx.stroke();
        });
      }

      // Deep plank seams.
      c.fillStyle = 'rgba(24,16,10,0.88)';
      c.fillRect(x0, 0, 2.2, size);
      b.fillStyle = 'rgb(28,28,28)';
      b.fillRect(x0, 0, 2.6, size);

      // Hand-forged nail heads near plank ends.
      for (const ny of [14, size - 14]) {
        const nx = x0 + pw * 0.5;
        wrapDraw(c, size, (ctx) => {
          ctx.fillStyle = 'rgba(38,34,32,0.85)';
          ctx.beginPath();
          ctx.arc(nx, ny, 1.8, 0, Math.PI * 2);
          ctx.fill();
        });
        wrapDraw(b, size, (ctx) => {
          ctx.fillStyle = 'rgb(220,220,220)';
          ctx.beginPath();
          ctx.arc(nx, ny, 1.8, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }
    speckle(c, b, size, rand, 220, 0.08);
  }, 0.035);
}

function buildStoneSurface() {
  return makeSurface(0x5701e, (c, b, size, rand) => {
    c.fillStyle = '#2c2b29';
    c.fillRect(0, 0, size, size);
    b.fillStyle = 'rgb(30,30,30)';
    b.fillRect(0, 0, size, size);

    const rows = 6;
    const rh = size / rows;
    for (let row = 0; row < rows; row++) {
      const cols = 4;
      const cw = size / cols;
      const offset = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + offset;
        const by = row * rh;
        const v = 104 + Math.floor(rand() * 34);
        const warm = Math.floor(rand() * 8);
        const drawBlock = (ctx, fill, inset, rad) => {
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(bx + inset, by + inset, cw - inset * 2, rh - inset * 2, rad);
          ctx.fill();
        };
        wrapDraw(c, size, () => drawBlock(c, `rgb(${v + warm},${v},${v - warm - 4})`, 3.0, 5));
        wrapDraw(b, size, () => drawBlock(b, `rgb(${170 + Math.floor(rand() * 40)},175,175)`, 3.0, 5));

        // Top-edge highlight / bevel catchlight.
        wrapDraw(c, size, (ctx) => {
          ctx.strokeStyle = 'rgba(210,206,196,0.22)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(bx + 6, by + 4.5);
          ctx.lineTo(bx + cw - 6, by + 4.5);
          ctx.stroke();
        });
      }
    }
    speckle(c, b, size, rand, 700, 0.16);
  }, 0.055);
}

function buildRoofTileSurface() {
  return makeSurface(0x700f71, (c, b, size, rand) => {
    c.fillStyle = '#2b2422';
    c.fillRect(0, 0, size, size);
    b.fillStyle = 'rgb(40,40,40)';
    b.fillRect(0, 0, size, size);

    const rows = 6;
    const cols = 8;
    const rh = size / rows;
    const cw = size / cols;
    for (let row = rows; row >= -1; row--) {
      const y = row * rh;
      const offset = (row % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + offset;
        const v = 88 + Math.floor(rand() * 36);
        wrapDraw(c, size, (ctx) => {
          const grad = ctx.createLinearGradient(0, y, 0, y + rh + 5);
          grad.addColorStop(0, `rgb(${v - 24},${Math.floor(v * 0.72) - 14},${Math.floor(v * 0.6) - 10})`);
          grad.addColorStop(0.8, `rgb(${v + 8},${Math.floor(v * 0.78)},${Math.floor(v * 0.64)})`);
          grad.addColorStop(1, `rgb(${Math.floor(v * 0.5)},${Math.floor(v * 0.4)},${Math.floor(v * 0.34)})`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x + 1.2, y, cw - 2.4, rh + 5, [2, 2, 6, 6]);
          ctx.fill();
        });
        wrapDraw(b, size, (ctx) => {
          const grad = ctx.createLinearGradient(0, y, 0, y + rh + 4);
          grad.addColorStop(0, 'rgb(95,95,95)');
          grad.addColorStop(0.85, 'rgb(210,210,210)');
          grad.addColorStop(1, 'rgb(70,70,70)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x + 1.2, y, cw - 2.4, rh + 4, [2, 2, 6, 6]);
          ctx.fill();
        });
      }
    }
    speckle(c, b, size, rand, 260, 0.08);
  }, 0.045);
}

function buildThatchSurface() {
  return makeSurface(0x7a7c4, (c, b, size, rand) => {
    c.fillStyle = '#5c4a2c';
    c.fillRect(0, 0, size, size);
    b.fillStyle = 'rgb(110,110,110)';
    b.fillRect(0, 0, size, size);

    // Vertical straw strands grouped in wavy bundles.
    for (let i = 0; i < 340; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 26 + rand() * 48;
      const w = 1.1 + rand() * 1.6;
      const v = 128 + Math.floor(rand() * 68);
      const col = `rgba(${v + 14},${Math.floor(v * 0.82)},${Math.floor(v * 0.48)},0.72)`;
      const bend = (rand() - 0.5) * 5;
      wrapDraw(c, size, (ctx) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + bend, y + len * 0.5, x + bend * 0.4, y + len);
        ctx.stroke();
      });
      wrapDraw(b, size, (ctx) => {
        ctx.strokeStyle = `rgba(${v + 50},${v + 50},${v + 50},0.65)`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + bend, y + len * 0.5, x + bend * 0.4, y + len);
        ctx.stroke();
      });
    }

    // Horizontal course overlaps with shadow lips every 32px.
    for (let y = 0; y < size; y += 32) {
      wrapDraw(c, size, (ctx) => {
        ctx.fillStyle = 'rgba(42,30,16,0.52)';
        ctx.fillRect(0, y, size, 4.5);
        ctx.fillStyle = 'rgba(196,166,102,0.20)';
        ctx.fillRect(0, y + 4.5, size, 2);
      });
      wrapDraw(b, size, (ctx) => {
        ctx.fillStyle = 'rgba(20,20,20,0.75)';
        ctx.fillRect(0, y, size, 4.5);
      });
    }
  }, 0.05);
}

function buildDirtPathSurface() {
  return makeSurface(0xd147, (c, b, size, rand) => {
    c.fillStyle = '#5c4b39';
    c.fillRect(0, 0, size, size);
    b.fillStyle = 'rgb(128,128,128)';
    b.fillRect(0, 0, size, size);

    // Soft compacted-earth patches (wrapped).
    for (let i = 0; i < 70; i++) {
      const x = rand() * size, y = rand() * size, r = 10 + rand() * 26;
      const dark = rand() < 0.5;
      wrapDraw(c, size, (ctx) => {
        ctx.fillStyle = dark ? 'rgba(58,44,32,0.16)' : 'rgba(128,106,80,0.15)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    // Subtle worn track bands running along V (vertical in texture).
    for (const ux of [size * 0.27, size * 0.73]) {
      wrapDraw(c, size, (ctx) => {
        ctx.fillStyle = 'rgba(48,37,27,0.15)';
        ctx.fillRect(ux - 14, 0, 28, size);
      });
    }

    // Small embedded pebbles & grit.
    for (let i = 0; i < 160; i++) {
      const x = rand() * size, y = rand() * size;
      const r = 1.2 + rand() * 2.8;
      const v = 92 + Math.floor(rand() * 60);
      const rot = rand() * 3;
      wrapDraw(c, size, (ctx) => {
        ctx.fillStyle = `rgb(${v + 6},${v},${v - 8})`;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.78, rot, 0, Math.PI * 2);
        ctx.fill();
      });
      wrapDraw(b, size, (ctx) => {
        ctx.fillStyle = 'rgb(205,205,205)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    speckle(c, b, size, rand, 420, 0.12);
  }, 0.03);
}

let cachedMaterials = null;
let cachedMaterialSet = null;

export function getArchMaterials() {
  if (cachedMaterials) return cachedMaterials;

  const planksSurf = buildPlankSurface();
  const stoneSurf = buildStoneSurface();
  const roofSurf = buildRoofTileSurface();
  const thatchSurf = buildThatchSurface();
  const dirtSurf = buildDirtPathSurface();

  const mats = {
    planks: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_Planks',
      map: planksSurf.map,
      bumpMap: planksSurf.bumpMap,
      bumpScale: planksSurf.bumpScale,
      roughness: 0.82,
      metalness: 0.0
    }),
    woodDark: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_WoodDark',
      map: planksSurf.map,
      bumpMap: planksSurf.bumpMap,
      bumpScale: 0.03,
      color: 0x8a725c,
      roughness: 0.86,
      metalness: 0.0
    }),
    woodTrim: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_WoodTrim',
      color: 0x5a4130,
      roughness: 0.78,
      metalness: 0.0
    }),
    stone: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_Stone',
      map: stoneSurf.map,
      bumpMap: stoneSurf.bumpMap,
      bumpScale: stoneSurf.bumpScale,
      roughness: 0.9,
      metalness: 0.0
    }),
    roofTile: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_RoofTile',
      map: roofSurf.map,
      bumpMap: roofSurf.bumpMap,
      bumpScale: roofSurf.bumpScale,
      roughness: 0.85,
      metalness: 0.02
    }),
    thatch: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_Thatch',
      map: thatchSurf.map,
      bumpMap: thatchSurf.bumpMap,
      bumpScale: thatchSurf.bumpScale,
      roughness: 0.95,
      metalness: 0.0
    }),
    dirtPath: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_DirtPath',
      map: dirtSurf.map,
      bumpMap: dirtSurf.bumpMap,
      bumpScale: dirtSurf.bumpScale,
      roughness: 0.95,
      metalness: 0.0
    }),
    path: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_PathRibbon',
      map: dirtSurf.map,
      bumpMap: dirtSurf.bumpMap,
      bumpScale: dirtSurf.bumpScale,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    }),
    darkIron: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_DarkIron',
      color: 0x2b2b30,
      roughness: 0.55,
      metalness: 0.75
    }),
    brass: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_Brass',
      color: 0x8f6b32,
      roughness: 0.42,
      metalness: 0.72
    }),
    recess: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_Recess',
      color: 0x151210,
      roughness: 0.95,
      metalness: 0.0
    }),
    // Strict lantern glass contract: warm amber, gently lit, tone-mapped.
    // Never exceeds 0.45 emissiveIntensity and never disables tone mapping.
    lanternGlass: new THREE.MeshStandardMaterial({
      name: 'KBS_Arch_LanternGlass',
      color: 0xd99242,
      emissive: 0xd99242,
      emissiveIntensity: 0.38,
      roughness: 0.35,
      metalness: 0.05,
      toneMapped: true
    }),
    bookRed: new THREE.MeshStandardMaterial({ name: 'KBS_Arch_BookRed', color: 0x6e2f2a, roughness: 0.88 }),
    bookTeal: new THREE.MeshStandardMaterial({ name: 'KBS_Arch_BookTeal', color: 0x2c5a5c, roughness: 0.88 }),
    bookOchre: new THREE.MeshStandardMaterial({ name: 'KBS_Arch_BookOchre', color: 0x8c6b32, roughness: 0.88 })
  };

  cachedMaterials = mats;
  cachedMaterialSet = new Set(Object.values(mats));
  return cachedMaterials;
}

export function getArchMaterialSet() {
  if (!cachedMaterialSet) getArchMaterials();
  return cachedMaterialSet;
}
