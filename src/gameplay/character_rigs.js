// ============================================================================
// src/gameplay/character_rigs.js — 100% Procedural Articulated Character Rigs
// Nader (twilight cloak, Five-Eyed Pendant, Twilight Blade), Rayan (satchel &
// brass goggles), Lian, Abu Salim, Guardian of Silence, and Shadow Stalkers.
// Procedural animation state machine; zero per-frame allocations.
// Convention: every rig faces local +Z; heading yaw = atan2(dirX, dirZ).
// ============================================================================

import * as THREE from 'three';
import { clamp, lerp } from '../core/math_noise.js';
import { attachCharacterModel, disposeCharacterModel, updateCharacterModel } from '../core/model_loader.js';

// Shared geometry cache keeps GPU buffers lean across all humanoid instances.
const GEO_CACHE = Object.create(null);

function cached(key, build) {
  let g = GEO_CACHE[key];
  if (g === undefined) {
    g = build();
    GEO_CACHE[key] = g;
  }
  return g;
}

function geoCapsule(r, l, rs = 4, hs = 8) {
  return cached(`cap:${r}:${l}:${rs}:${hs}`, () => new THREE.CapsuleGeometry(r, l, rs, hs));
}
function geoSphere(r, w = 10, h = 8) {
  return cached(`sph:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}
function geoBox(w, h, d) {
  return cached(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
}
function geoCyl(rt, rb, h, seg = 8) {
  return cached(`cyl:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}

export function disposeRig(rig) {
  if (!rig || !rig.root) return;
  disposeCharacterModel(rig);
  if (rig.root.parent) rig.root.parent.remove(rig.root);
  if (rig.ownedMaterials) {
    for (let i = 0; i < rig.ownedMaterials.length; i++) rig.ownedMaterials[i].dispose();
    rig.ownedMaterials.length = 0;
  }
}

function createPalette(owned) {
  const std = (color, rough = 0.76, metal = 0.06, emissive = 0x000000, emissiveIntensity = 0) => {
    const m = new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal, emissive, emissiveIntensity
    });
    owned.push(m);
    return m;
  };
  const glow = (color, intensity = 1.8, metal = 0.2, rough = 0.3) => {
    const m = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: intensity,
      metalness: metal, roughness: rough, toneMapped: false
    });
    owned.push(m);
    return m;
  };
  return { std, glow };
}

function joint(name, px, py, pz, parent) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(px, py, pz);
  parent.add(g);
  return g;
}

function limb(geo, material, name, px, py, pz, parent) {
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.position.set(px, py, pz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeHumanoidBase(opts) {
  const { name, cloakMat, clothMat, leatherMat, skinMat, metalMat, bootMat } = opts;
  const root = new THREE.Group();
  root.name = name;

  const hips = joint('hips', 0, 1.02, 0, root);
  const spine = joint('spine', 0, 0.14, 0, hips);
  const chest = joint('chest', 0, 0.26, 0, spine);
  const neck = joint('neck', 0, 0.24, 0, chest);
  const head = joint('head', 0, 0.11, 0, neck);

  limb(geoBox(0.34, 0.22, 0.20), leatherMat, 'pelvis', 0, 0, 0, hips);
  limb(geoBox(0.36, 0.34, 0.20), clothMat, 'torso', 0, 0.10, 0, chest);
  limb(geoBox(0.40, 0.17, 0.22), cloakMat, 'chestPlate', 0, 0.19, 0, chest);
  limb(geoCyl(0.075, 0.095, 0.12, 8), skinMat, 'neckMesh', 0, 0.01, 0, neck);
  const headMesh = limb(geoSphere(0.175, 12, 10), skinMat, 'headMesh', 0, 0.18, 0.01, head);
  const hood = limb(geoSphere(0.198, 12, 10), cloakMat, 'hood', 0, 0.18, -0.025, head);
  hood.scale.set(1.06, 0.96, 1.06);

  function makeArm(side) {
    const s = side === 'l' ? -1 : 1;
    const shoulder = joint(side + 'Shoulder', s * 0.245, 0.18, 0, chest);
    const upper = joint(side + 'UpperArm', 0, -0.05, 0, shoulder);
    const elbow = joint(side + 'Elbow', 0, -0.27, 0, upper);
    const fore = joint(side + 'ForeArm', 0, -0.02, 0, elbow);
    const wrist = joint(side + 'Wrist', 0, -0.25, 0, fore);
    const hand = joint(side + 'Hand', 0, -0.04, 0, wrist);
    limb(geoCapsule(0.072, 0.20, 4, 8), clothMat, side + 'UpperArmMesh', 0, -0.14, 0, upper);
    limb(geoCapsule(0.060, 0.19, 4, 8), leatherMat, side + 'ForeArmMesh', 0, -0.13, 0, fore);
    limb(geoSphere(0.062, 8, 6), skinMat, side + 'HandMesh', 0, -0.03, 0.015, hand);
    limb(geoBox(0.11, 0.085, 0.13), metalMat, side + 'Pauldron', s * 0.02, 0.02, 0, shoulder);
    return { shoulder, upper, elbow, fore, wrist, hand };
  }

  function makeLeg(side) {
    const s = side === 'l' ? -1 : 1;
    const hip = joint(side + 'Hip', s * 0.115, -0.04, 0, hips);
    const upper = joint(side + 'UpperLeg', 0, -0.06, 0, hip);
    const knee = joint(side + 'Knee', 0, -0.37, 0, upper);
    const lower = joint(side + 'LowerLeg', 0, -0.02, 0, knee);
    const ankle = joint(side + 'Ankle', 0, -0.35, 0, lower);
    const foot = joint(side + 'Foot', 0, -0.03, 0.055, ankle);
    limb(geoCapsule(0.092, 0.27, 4, 8), leatherMat, side + 'UpperLegMesh', 0, -0.19, 0, upper);
    limb(geoCapsule(0.074, 0.27, 4, 8), leatherMat, side + 'LowerLegMesh', 0, -0.17, 0, lower);
    limb(geoBox(0.105, 0.08, 0.235), bootMat, side + 'Boot', 0, -0.02, 0.045, foot);
    return { hip, upper, knee, lower, ankle, foot };
  }

  const leftArm = makeArm('l');
  const rightArm = makeArm('r');
  const leftLeg = makeLeg('l');
  const rightLeg = makeLeg('r');

  const cloakRoot = joint('cloakRoot', 0, 0.19, -0.13, chest);
  const cloakSegments = [];
  let cloakParent = cloakRoot;
  for (let i = 0; i < 4; i++) {
    const seg = joint('cloakSeg' + i, 0, -0.18, -0.015, cloakParent);
    limb(geoBox(0.36 - i * 0.035, 0.21, 0.035), cloakMat,
      'cloakPanel' + i, 0, -0.10, 0, seg);
    cloakSegments.push(seg);
    cloakParent = seg;
  }

  return {
    root, hips, spine, chest, neck, head, headMesh, hood,
    leftArm, rightArm, leftLeg, rightLeg,
    cloakRoot, cloakSegments
  };
}

function addPendant(chest, mat, glowMat) {
  const pendant = limb(geoSphere(0.085, 8, 6), mat, 'fiveEyedPendant', 0, -0.02, 0.155, chest);
  pendant.scale.set(0.82, 1.15, 0.62);
  const core = limb(geoSphere(0.045, 8, 6), glowMat, 'pendantCore', 0, -0.02, 0.178, chest);
  return { pendant, core };
}

function addWeapon(hand, bladeMat, guardMat, pommelMat, isGreatsword = false) {
  const grip = joint('weaponGrip', 0, -0.05, 0.04, hand);
  const length = isGreatsword ? 1.35 : 0.95;
  const width = isGreatsword ? 0.085 : 0.06;
  limb(geoBox(width, length, 0.038), bladeMat, 'twilightBlade', 0, -length * 0.5, 0, grip);
  limb(geoBox(isGreatsword ? 0.28 : 0.19, 0.045, 0.075), guardMat, 'bladeGuard', 0, 0.02, 0, grip);
  limb(geoSphere(0.045, 8, 6), pommelMat, 'bladePommel', 0, 0.10, 0, grip);
  return { grip };
}

function addSatchel(hips, mat, strapMat) {
  const satchel = limb(geoBox(0.23, 0.19, 0.12), mat, 'satchel', -0.19, -0.03, 0.075, hips);
  const strap = limb(geoBox(0.045, 0.36, 0.045), strapMat, 'satchelStrap', -0.09, 0.18, 0.10, hips);
  strap.rotation.z = -0.48;
  return { satchel, strap };
}

function buildNader(textures, owned, p) {
  const m = textures && textures.materials ? textures.materials : {};
  // Clone shared cloak material so warm rim only affects Nader and shared textures.materials stay untouched.
  const cloakMat = m.nader_cloak ? m.nader_cloak.clone() : p.std(0x2f3a57, 0.84, 0.04, 0x101a2a, 0.2);
  if (m.nader_cloak) owned.push(cloakMat);
  const clothMat = m.elora_timber || p.std(0x4a3f35, 0.86, 0.03);
  const leatherMat = p.std(0x5a4638, 0.78, 0.07);
  const skinMat = p.std(0xcfa27a, 0.66, 0.04);
  const metalMat = m.lantern_brass || p.std(0x8a7a62, 0.40, 0.68);
  const bootMat = p.std(0x241d1a, 0.84, 0.08);
  const base = makeHumanoidBase({
    name: 'KBS_Nader', cloakMat, clothMat, leatherMat, skinMat, metalMat, bootMat
  });
  limb(geoBox(0.43, 0.11, 0.27), cloakMat, 'cloakCollar', 0, 0.20, -0.015, base.chest);
  const pendant = addPendant(
    base.chest,
    m.five_eyed_pendant || p.std(0x4ab6d6, 0.14, 0.4, 0x7fe6ff, 0.8),
    p.glow(0x7fe6ff, 2.2)
  );
  const weapon = addWeapon(
    base.rightArm.hand,
    m.twilight_blade || p.std(0xa8c0d4, 0.22, 0.92, 0x7fe6ff, 0.35),
    metalMat,
    p.glow(0x7fe6ff, 1.4, 0.3)
  );
  return Object.assign(base, { pendant, weapon, kind: 'nader', ownedMaterials: owned });
}

function buildRayan(textures, owned, p) {
  const m = textures && textures.materials ? textures.materials : {};
  const cloakMat = p.std(0x6a4a32, 0.86, 0.04);
  const clothMat = p.std(0x7a5b44, 0.86, 0.04);
  const leatherMat = p.std(0x5c3f2a, 0.82, 0.07);
  const skinMat = p.std(0xd2a57f, 0.65, 0.04);
  const metalMat = m.lantern_brass || p.std(0xb58a45, 0.36, 0.74);
  const base = makeHumanoidBase({
    name: 'KBS_Rayan', cloakMat, clothMat, leatherMat, skinMat, metalMat,
    bootMat: p.std(0x2b211b, 0.82, 0.08)
  });
  base.hood.visible = false;
  limb(geoSphere(0.20, 10, 8), p.std(0x3a2a20, 0.9, 0.02), 'hair', 0, 0.20, -0.01, base.head);
  const satchel = addSatchel(base.hips, p.std(0x7b5a3a, 0.9, 0.04), leatherMat);
  limb(geoBox(0.20, 0.065, 0.08), metalMat, 'goggles', 0, 0.21, 0.15, base.head);
  const lensL = limb(geoSphere(0.035, 8, 6), p.glow(0xffd37a, 0.85, 0.2), 'lensL', -0.055, 0.21, 0.195, base.head);
  const lensR = limb(geoSphere(0.035, 8, 6), p.glow(0xffd37a, 0.85, 0.2), 'lensR', 0.055, 0.21, 0.195, base.head);
  return Object.assign(base, { satchel, lensL, lensR, kind: 'rayan', ownedMaterials: owned });
}

function buildLian(textures, owned, p) {
  const m = textures && textures.materials ? textures.materials : {};
  const cloakMat = p.std(0x4e4562, 0.82, 0.05);
  const clothMat = p.std(0x6d5a7a, 0.80, 0.04);
  const leatherMat = p.std(0x4a3f4f, 0.78, 0.07);
  const skinMat = p.std(0xd7b08a, 0.64, 0.04);
  const metalMat = m.lantern_brass || p.std(0xa89a7a, 0.42, 0.52);
  const base = makeHumanoidBase({
    name: 'KBS_Lian', cloakMat, clothMat, leatherMat, skinMat, metalMat,
    bootMat: p.std(0x29232e, 0.82, 0.06)
  });
  base.hood.visible = false;
  const hair = limb(geoSphere(0.205, 10, 8), p.std(0x2a1f1a, 0.9, 0.02), 'hair', 0, 0.19, -0.02, base.head);
  hair.scale.set(1.02, 1.0, 1.02);
  limb(geoBox(0.15, 0.19, 0.05), p.std(0x6b4e35, 0.85, 0.04), 'journal', 0.14, -0.02, 0.11, base.hips);
  return Object.assign(base, { hair, kind: 'lian', ownedMaterials: owned });
}

function buildAbuSalim(textures, owned, p) {
  const cloakMat = p.std(0x5a4938, 0.90, 0.03);
  const clothMat = p.std(0x7a6348, 0.88, 0.04);
  const leatherMat = p.std(0x4a3a2c, 0.86, 0.05);
  const skinMat = p.std(0xc89a72, 0.70, 0.04);
  const metalMat = p.std(0x8a7a5a, 0.50, 0.38);
  const base = makeHumanoidBase({
    name: 'KBS_AbuSalim', cloakMat, clothMat, leatherMat, skinMat, metalMat,
    bootMat: p.std(0x2e241c, 0.86, 0.05)
  });
  base.hood.visible = false;
  base.headMesh.scale.set(1.05, 1.0, 1.0);
  limb(geoBox(0.15, 0.15, 0.10), p.std(0x8a7a6a, 0.95, 0.02), 'beard', 0, 0.06, 0.13, base.head);
  limb(geoBox(0.33, 0.42, 0.055), p.std(0x6e5a46, 0.92, 0.02), 'apron', 0, -0.08, 0.12, base.chest);
  return Object.assign(base, { kind: 'abu_salim', ownedMaterials: owned });
}

function buildGuardian(textures, owned, p) {
  const cloakMat = p.std(0x1a1f2a, 0.70, 0.12);
  const clothMat = p.std(0x202633, 0.75, 0.10);
  const leatherMat = p.std(0x2a2f3a, 0.70, 0.14);
  const skinMat = p.std(0x8a8f9a, 0.52, 0.10);
  const metalMat = p.std(0x7a8695, 0.32, 0.82);
  const base = makeHumanoidBase({
    name: 'KBS_GuardianOfSilence', cloakMat, clothMat, leatherMat, skinMat, metalMat,
    bootMat: p.std(0x12161e, 0.62, 0.25)
  });
  base.root.scale.setScalar(1.18);
  limb(geoBox(0.21, 0.17, 0.08), p.std(0x2a3142, 0.34, 0.62, 0x7fe6ff, 0.4), 'mask', 0, 0.18, 0.145, base.head);
  limb(geoSphere(0.036, 8, 6), p.glow(0x7fe6ff, 2.8, 0.3), 'eyeL', -0.055, 0.19, 0.19, base.head);
  limb(geoSphere(0.036, 8, 6), p.glow(0x7fe6ff, 2.8, 0.3), 'eyeR', 0.055, 0.19, 0.19, base.head);
  const weapon = addWeapon(
    base.rightArm.hand,
    p.std(0x8fa3ba, 0.20, 0.95, 0x7fe6ff, 0.4),
    p.std(0x4a5568, 0.38, 0.72),
    p.glow(0x7fe6ff, 1.8, 0.3),
    true
  );
  for (let i = 0; i < base.cloakSegments.length; i++) {
    const panel = base.cloakSegments[i].children[0];
    if (panel) panel.scale.y = 1.25;
  }
  return Object.assign(base, { weapon, kind: 'guardian', ownedMaterials: owned });
}

function buildShadowStalker(owned, p, variant = 0) {
  const dark = p.std(0x121420, 0.55, 0.20, 0x4a2a6a, 0.35);
  const smoke = p.std(0x1b152c, 0.65, 0.10, 0x35205a, 0.28);
  const glow = p.glow(0xa86bff, 1.8, 0.2, 0.35);
  const root = new THREE.Group();
  root.name = 'KBS_ShadowStalker';

  const hips = joint('hips', 0, 0.92, 0, root);
  const spine = joint('spine', 0, 0.18, 0, hips);
  const chest = joint('chest', 0, 0.26, 0, spine);
  const head = joint('head', 0, 0.26, 0, chest);
  const body = limb(geoSphere(0.19, 10, 8), dark, 'body', 0, 0.0, 0, chest);
  body.scale.set(0.9, 1.22, 0.72);
  limb(geoSphere(0.145, 10, 8), dark, 'headMesh', 0, 0.10, 0.02, head);
  limb(geoSphere(0.042, 8, 6), glow, 'eyeL', -0.055, 0.12, 0.13, head);
  limb(geoSphere(0.042, 8, 6), glow, 'eyeR', 0.055, 0.12, 0.13, head);

  function arm(side) {
    const s = side === 'l' ? -1 : 1;
    const shoulder = joint(side + 'Shoulder', s * 0.21, 0.15, 0, chest);
    const upper = joint(side + 'UpperArm', 0, -0.05, 0, shoulder);
    const elbow = joint(side + 'Elbow', 0, -0.27, 0, upper);
    const fore = joint(side + 'ForeArm', 0, -0.02, 0, elbow);
    const hand = joint(side + 'Hand', 0, -0.27, 0, fore);
    limb(geoCapsule(0.062, 0.21, 4, 8), dark, side + 'UA', 0, -0.14, 0, upper);
    limb(geoCapsule(0.052, 0.22, 4, 8), dark, side + 'FA', 0, -0.14, 0, fore);
    limb(geoBox(0.10, 0.18, 0.045), glow, side + 'Claw', 0, -0.10, 0.045, hand);
    return { shoulder, upper, elbow, fore, wrist: hand, hand };
  }
  function leg(side) {
    const s = side === 'l' ? -1 : 1;
    const hip = joint(side + 'Hip', s * 0.105, -0.05, 0, hips);
    const upper = joint(side + 'UpperLeg', 0, -0.05, 0, hip);
    const knee = joint(side + 'Knee', 0, -0.33, 0, upper);
    const lower = joint(side + 'LowerLeg', 0, -0.02, 0, knee);
    const foot = joint(side + 'Foot', 0, -0.31, 0.05, lower);
    limb(geoCapsule(0.075, 0.23, 4, 8), dark, side + 'UL', 0, -0.16, 0, upper);
    limb(geoCapsule(0.062, 0.24, 4, 8), dark, side + 'LL', 0, -0.16, 0, lower);
    limb(geoBox(0.10, 0.065, 0.20), smoke, side + 'FootM', 0, -0.02, 0.05, foot);
    return { hip, upper, knee, lower, ankle: foot, foot };
  }
  const leftArm = arm('l');
  const rightArm = arm('r');
  const leftLeg = leg('l');
  const rightLeg = leg('r');

  const cloakRoot = joint('cloakRoot', 0, 0.16, -0.11, chest);
  const cloakSegments = [];
  let cloakParent = cloakRoot;
  for (let i = 0; i < 3; i++) {
    const seg = joint('cs' + i, 0, -0.20, -0.015, cloakParent);
    limb(geoBox(0.32 - i * 0.05, 0.22, 0.032), smoke, 'cp' + i, 0, -0.10, 0, seg);
    cloakSegments.push(seg);
    cloakParent = seg;
  }
  // Smoky wisps modulated by AI stealth/opacity state.
  const wisps = [];
  for (let i = 0; i < 3; i++) {
    const wMat = p.std(0x5a2a7a, 0.6, 0.1, 0x7b3bb0, 0.8);
    wMat.transparent = true;
    wMat.opacity = 0.34;
    const w = limb(geoSphere(0.12 + i * 0.04, 7, 6), wMat,
      'wisp' + i, (i - 1) * 0.13, 0.5 - i * 0.18, -0.18 - i * 0.07, chest);
    w.castShadow = false;
    wisps.push(w);
  }
  return {
    root, hips, spine, chest, neck: chest, head,
    leftArm, rightArm, leftLeg, rightLeg,
    cloakRoot, cloakSegments, wisps, stealthMaterials: [dark, smoke],
    kind: 'shadow_stalker', variant, ownedMaterials: owned
  };
}

// Single shared warm rim hook -> one program cache key across all rig materials.
// Clamps base of pow() to [0, 1] so rim factor is NaN-safe. Applied after emissive map.
function warmRimShader(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
      vec3 kbsRimV = normalize( vViewPosition );
      float kbsRimF = pow( 1.0 - clamp( dot( normal, kbsRimV ), 0.0, 1.0 ), 3.0 );
      totalEmissiveRadiance += vec3( 0.95, 0.62, 0.32 ) * kbsRimF * 0.14;`
  );
}

function kbsRimProgramKey() {
  return 'kbsWarmRim';
}

export function createCharacterRig(type, textures = { materials: {} }) {
  const owned = [];
  const p = createPalette(owned);
  let rig;
  switch (type) {
    case 'nader': rig = buildNader(textures, owned, p); break;
    case 'rayan': rig = buildRayan(textures, owned, p); break;
    case 'lian': rig = buildLian(textures, owned, p); break;
    case 'abu_salim': rig = buildAbuSalim(textures, owned, p); break;
    case 'guardian': rig = buildGuardian(textures, owned, p); break;
    case 'shadow_stalker': rig = buildShadowStalker(owned, p, 0); break;
    default: rig = buildNader(textures, owned, p); break;
  }
  if (rig && rig.kind !== 'shadow_stalker' && Array.isArray(rig.ownedMaterials)) {
    for (let i = 0; i < rig.ownedMaterials.length; i++) {
      const mat = rig.ownedMaterials[i];
      if (!mat || !mat.isMeshStandardMaterial || mat.toneMapped === false || mat.transparent) continue;
      if (mat.userData && mat.userData.kbsWarmRim) continue;
      mat.userData.kbsWarmRim = true;
      mat.onBeforeCompile = warmRimShader;
      mat.customProgramCacheKey = kbsRimProgramKey;
      mat.needsUpdate = true;
    }
  }
  attachCharacterModel(rig, type);
  return rig;
}

// Smoothly rotate the rig's local +Z toward heading yaw = atan2(dx, dz).
export function setRigFacing(rig, desiredYaw, dt, turnSpeed = 9) {
  if (!rig || !rig.root) return;
  const current = rig.root.rotation.y;
  let diff = desiredYaw - current;
  diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  rig.root.rotation.y = current + clamp(diff, -turnSpeed * dt, turnSpeed * dt);
}

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function animateCloak(rig, dt, speed, time) {
  const segments = rig.cloakSegments;
  if (!segments) return;
  const sway = clamp(speed * 0.075, 0, 0.52);
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const targetX = 0.12 + i * 0.09 + sway + Math.sin(time * 1.7 + i * 0.65) * 0.04;
    const targetZ = Math.sin(time * 1.25 + i * 0.55) * 0.055;
    seg.rotation.x = damp(seg.rotation.x, targetX, 7, dt);
    seg.rotation.z = damp(seg.rotation.z, targetZ, 7, dt);
  }
}

// pose: idle|walk|sprint|jump|fall|climb|swim|attack_light|attack_heavy|
//       parry|dodge|hit|interact|telegraph|stagger
export function animateRig(rig, dt, state) {
  if (!rig || !rig.root) return;
  dt = clamp(dt || 0, 0, 0.1);
  if (rig.externalModel) { updateCharacterModel(rig, dt, state); return; }
  const time = state.time || 0;
  const speed = state.moveSpeed || 0;
  const pose = state.pose || 'idle';
  const attackPhase = clamp(state.attackPhase || 0, 0, 1);
  const grounded = state.grounded !== false;
  const inWater = !!state.inWater;
  const walk01 = clamp(speed / 4.6, 0, 1);
  const sprint01 = clamp((speed - 4.6) / 3.6, 0, 1);

  let hipBob = 0, hipSway = 0, hipYaw = 0, spineLean = 0, chestLean = 0, headNod = 0;
  let lHip = 0, rHip = 0, lKnee = 0, rKnee = 0, lAnk = 0, rAnk = 0;
  let lSh = 0.08, rSh = 0.08, lEl = 0.24, rEl = 0.24;
  let lShZ = 0.12, rShZ = -0.12;

  if (inWater || pose === 'swim') {
    const cy = time * 2.8;
    hipBob = Math.sin(cy) * 0.04;
    chestLean = 0.34;
    lSh = -1.15 + Math.sin(cy) * 0.85;
    rSh = -1.15 + Math.sin(cy + Math.PI) * 0.85;
    lEl = 0.55; rEl = 0.55;
    lHip = 0.35 + Math.sin(cy + Math.PI) * 0.34;
    rHip = 0.35 + Math.sin(cy) * 0.34;
    lKnee = 0.48; rKnee = 0.48;
  } else if (pose === 'climb') {
    const cy = time * 3.4;
    chestLean = 0.16;
    lSh = -1.05 + Math.sin(cy) * 0.52;
    rSh = -1.05 + Math.sin(cy + Math.PI) * 0.52;
    lEl = 0.92; rEl = 0.92;
    lHip = -0.32 + Math.sin(cy + Math.PI) * 0.34;
    rHip = -0.32 + Math.sin(cy) * 0.34;
    lKnee = 0.78; rKnee = 0.78;
  } else if (pose === 'jump' || pose === 'fall') {
    const rising = pose === 'jump';
    hipBob = rising ? 0.03 : -0.04;
    spineLean = rising ? -0.06 : 0.14;
    lHip = rising ? -0.28 : 0.16;
    rHip = rising ? 0.34 : -0.12;
    lKnee = rising ? 0.62 : 0.38;
    rKnee = rising ? 0.22 : 0.52;
    lSh = rising ? -0.82 : -0.40;
    rSh = rising ? -0.62 : -0.22;
    lEl = 0.58; rEl = 0.56;
  } else if (pose === 'dodge') {
    spineLean = 0.36; chestLean = 0.26; hipBob = -0.07;
    lHip = -0.62; rHip = 0.42; lKnee = 0.92; rKnee = 0.32;
    lSh = 0.42; rSh = 0.44; lEl = 0.82; rEl = 0.82;
  } else if (pose === 'parry') {
    spineLean = 0.10; hipYaw = 0.10;
    lSh = -0.38; rSh = -1.05; rEl = 1.12; lEl = 0.52;
    lShZ = 0.26; rShZ = -0.46;
    lHip = 0.14; rHip = -0.24; lKnee = 0.20; rKnee = 0.44;
  } else if (pose === 'interact') {
    lSh = 0.28; rSh = -0.72; rEl = 0.90; lEl = 0.42; chestLean = 0.09;
  } else if (pose === 'hit' || pose === 'stagger') {
    spineLean = -0.22; chestLean = -0.14; headNod = 0.14;
    lSh = 0.36; rSh = 0.38; lEl = 0.50; rEl = 0.50;
    lHip = 0.12; rHip = -0.10; lKnee = 0.24; rKnee = 0.28;
  } else if (pose === 'death') {
    // Procedural fallback collapse; GLTF rigs use the bound Death clip instead.
    hipBob = -0.58;
    spineLean = 0.52; chestLean = 0.38; headNod = 0.32;
    lHip = -0.42; rHip = 0.34; lKnee = 0.82; rKnee = 0.72;
    lSh = 0.55; rSh = 0.62; lEl = 0.88; rEl = 0.88;
    lShZ = 0.34; rShZ = -0.34;
  } else if (pose === 'attack_light') {
    const swing = Math.sin(attackPhase * Math.PI);
    const windup = attackPhase < 0.25 ? attackPhase / 0.25 : 1;
    spineLean = 0.06 + swing * 0.22;
    hipYaw = -windup * 0.30 + swing * 0.46;
    rSh = -1.05 * windup + swing * 1.95;
    rEl = 0.28 + (1 - swing) * 0.55;
    rShZ = -0.22 - swing * 0.24;
    lSh = 0.34 - swing * 0.42;
    lEl = 0.70;
    lHip = 0.16; rHip = -0.20; lKnee = 0.24; rKnee = 0.34;
  } else if (pose === 'attack_heavy' || pose === 'telegraph') {
    const windup = attackPhase < 0.42 ? attackPhase / 0.42 : 1;
    const strike = attackPhase < 0.42 ? 0 : clamp((attackPhase - 0.42) / 0.34, 0, 1);
    spineLean = -0.18 * windup + strike * 0.48;
    rSh = -1.62 * windup + strike * 2.45;
    rEl = 0.95 - strike * 0.52;
    lSh = 0.52 * windup - strike * 0.22;
    hipYaw = -windup * 0.28 + strike * 0.52;
    lHip = 0.22; rHip = -0.26; lKnee = 0.30; rKnee = 0.46;
  } else if (speed > 0.2 && grounded) {
    const rate = lerp(6.2, 10.6, sprint01);
    const stride = lerp(0.52, 0.94, sprint01);
    const cy = time * rate;
    hipBob = Math.sin(cy * 2) * 0.035 * walk01;
    hipSway = Math.sin(cy) * 0.025 * walk01;
    hipYaw = Math.sin(cy) * 0.055 * walk01;
    spineLean = lerp(0.05, 0.24, sprint01);
    chestLean = spineLean * 0.55;
    headNod = -spineLean * 0.35;
    lHip = Math.sin(cy) * stride;
    rHip = Math.sin(cy + Math.PI) * stride;
    lKnee = Math.max(0, -Math.sin(cy)) * 0.92 * (0.8 + sprint01 * 0.5);
    rKnee = Math.max(0, -Math.sin(cy + Math.PI)) * 0.92 * (0.8 + sprint01 * 0.5);
    lAnk = Math.sin(cy + 0.4) * 0.18;
    rAnk = Math.sin(cy + Math.PI + 0.4) * 0.18;
    lSh = Math.sin(cy + Math.PI) * (0.52 + sprint01 * 0.34);
    rSh = Math.sin(cy) * (0.52 + sprint01 * 0.34);
    lEl = 0.34 + Math.max(0, Math.sin(cy + Math.PI)) * 0.34;
    rEl = 0.34 + Math.max(0, Math.sin(cy)) * 0.34;
  } else {
    const breathe = Math.sin(time * 1.8);
    hipBob = breathe * 0.012;
    chestLean = breathe * 0.022;
    headNod = Math.sin(time * 1.2 + 0.4) * 0.022;
    lSh = 0.08 + breathe * 0.028;
    rSh = 0.08 - breathe * 0.028;
    lEl = 0.25; rEl = 0.25;
  }

  const k = 13;
  rig.hips.position.y = damp(rig.hips.position.y, 1.02 + hipBob, k, dt);
  rig.hips.position.x = damp(rig.hips.position.x, hipSway, k, dt);
  rig.hips.rotation.y = damp(rig.hips.rotation.y, hipYaw, k, dt);
  rig.spine.rotation.x = damp(rig.spine.rotation.x, spineLean * 0.5, k, dt);
  rig.chest.rotation.x = damp(rig.chest.rotation.x, chestLean, k, dt);
  rig.chest.rotation.y = damp(rig.chest.rotation.y, hipYaw * 0.45, k, dt);
  rig.head.rotation.x = damp(rig.head.rotation.x, headNod, k, dt);

  rig.leftLeg.upper.rotation.x = damp(rig.leftLeg.upper.rotation.x, lHip, k, dt);
  rig.rightLeg.upper.rotation.x = damp(rig.rightLeg.upper.rotation.x, rHip, k, dt);
  rig.leftLeg.knee.rotation.x = damp(rig.leftLeg.knee.rotation.x, lKnee, k, dt);
  rig.rightLeg.knee.rotation.x = damp(rig.rightLeg.knee.rotation.x, rKnee, k, dt);
  rig.leftLeg.ankle.rotation.x = damp(rig.leftLeg.ankle.rotation.x, lAnk, k, dt);
  rig.rightLeg.ankle.rotation.x = damp(rig.rightLeg.ankle.rotation.x, rAnk, k, dt);

  rig.leftArm.shoulder.rotation.x = damp(rig.leftArm.shoulder.rotation.x, lSh, k, dt);
  rig.rightArm.shoulder.rotation.x = damp(rig.rightArm.shoulder.rotation.x, rSh, k, dt);
  rig.leftArm.shoulder.rotation.z = damp(rig.leftArm.shoulder.rotation.z, lShZ, k, dt);
  rig.rightArm.shoulder.rotation.z = damp(rig.rightArm.shoulder.rotation.z, rShZ, k, dt);
  rig.leftArm.elbow.rotation.x = damp(rig.leftArm.elbow.rotation.x, -lEl, k, dt);
  rig.rightArm.elbow.rotation.x = damp(rig.rightArm.elbow.rotation.x, -rEl, k, dt);

  animateCloak(rig, dt, speed, time);

  if (rig.wisps) {
    for (let i = 0; i < rig.wisps.length; i++) {
      const w = rig.wisps[i];
      w.position.y = 0.5 - i * 0.18 + Math.sin(time * 2.2 + i) * 0.07;
      w.material.opacity = state.stealth === true ? 0.14 : 0.34;
    }
  }
}
