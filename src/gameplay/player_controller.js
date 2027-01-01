// ============================================================================
// src/gameplay/player_controller.js — Third-Person Player Controller
// Fixed-60Hz locomotion, capsule-vs-AABB sliding with step-up and slope limits,
// buoyancy, spring-arm camera with AABB pull-in, and procedural skiff sailing.
// Zero per-frame allocations in update loops.
// Convention: camera/control yaw uses forward = (sin yaw, 0, -cos yaw);
// rig heading = atan2(dirX, dirZ) (local +Z forward).
// ============================================================================

import * as THREE from 'three';
import { CAMERA, COMBAT, PHYSICS, WORLD, ACTIONS, getKingdomAt } from '../core/config.js';
import { clamp, lerp } from '../core/math_noise.js';
import { animateRig, disposeRig, setRigFacing } from './character_rigs.js';

const SCRATCH_FWD = new THREE.Vector3();
const SCRATCH_RIGHT = new THREE.Vector3();
const SCRATCH_MOVE = new THREE.Vector3();
const SCRATCH_CAM_POS = new THREE.Vector3();
const SCRATCH_CAM_PIVOT = new THREE.Vector3();
const SCRATCH_LOOK = new THREE.Vector3();
const PUSH_RESULT = { x: 0, z: 0, hit: false };
const ANIM_STATE = {
  time: 0, pose: 'idle', moveSpeed: 0,
  grounded: true, inWater: false, attackPhase: 0, stealth: false
};
const COLLIDER_SCRATCH = [];
const SLOPE_MIN_COS = Math.cos((PHYSICS.maxSlopeDegrees * Math.PI) / 180);
const SLOPE_SCRATCH = { gx: 0, gz: 0, cos: 1 };

export function createPlayerController({ terrain, spatialHash3D, camera, scene }) {
  const player = {
    pos: new THREE.Vector3(-1180, 40, -350),
    vel: new THREE.Vector3(),
    surface: 'grass',
    yaw: 1.9,
    pitch: 0.16,
    onGround: true,
    inWater: false,
    feetY: 38,
    radius: PHYSICS.playerRadius,
    height: PHYSICS.playerHeight,
    // meters
    health: COMBAT.maxHealth,
    stamina: COMBAT.maxStamina,
    focus: COMBAT.maxFocus,
    maxHealth: COMBAT.maxHealth,
    maxStamina: COMBAT.maxStamina,
    maxFocus: COMBAT.maxFocus,
    staminaRegenDelay: 0,
    staminaRegenMultiplier: 1,
    parryWindowScale: 1,
    timeSinceDamage: 10,
    // state
    pose: 'idle',
    moveSpeed: 0,
    lockOn: false,
    lockTarget: null,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDir: new THREE.Vector3(0, 0, 1),
    attack: null,
    parryTimer: 0,
    parryWindow: 0,
    invulnTimer: 0,
    hitStop: 0,
    hurtTimer: 0,
    interactCooldown: 0,
    wasOnGround: true,
    lastMoveDir: new THREE.Vector3(Math.sin(1.9), 0, -Math.cos(1.9)),
    // camera
    camDistance: CAMERA.distance,
    desiredCamDist: CAMERA.distance,
    camYaw: 1.9,
    camPitch: 0.16,
    camShake: 0,
    // Miravel skiff
    sailing: false,
    skiff: null,
    // Magic carpet
    ridingCarpet: false,
    carpet: null,
    // rig
    rig: null,
    avatar: null,
    animTime: 0
  };

  // Procedural sailing skiff (hidden until Nader boards at Miravel).
  const skiffGroup = new THREE.Group();
  skiffGroup.name = 'KBS_Skiff';
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.82, metalness: 0.06 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb58a45, roughness: 0.38, metalness: 0.72 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb0, roughness: 0.88, metalness: 0.02,
    emissive: 0x2b3d55, emissiveIntensity: 0.15, side: THREE.DoubleSide
  });
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.72, 4.4, 10, 1, false, 0, Math.PI), hullMat);
  hull.rotation.z = Math.PI * 0.5;
  hull.rotation.y = Math.PI * 0.5;
  hull.position.y = 0.28;
  hull.castShadow = true;
  skiffGroup.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 3.7), hullMat);
  deck.position.y = 0.22;
  skiffGroup.add(deck);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8), trimMat);
  mast.position.set(0, 2.0, -0.4);
  skiffGroup.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.5, 4, 4), sailMat);
  sail.position.set(0, 2.2, -0.35);
  sail.rotation.y = Math.PI * 0.5;
  skiffGroup.add(sail);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.0, 8), trimMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.position.set(0, 0.32, -2.35);
  skiffGroup.add(bow);
  skiffGroup.visible = false;
  scene.add(skiffGroup);
  player.skiff = skiffGroup;

  function setRig(rig) {
    player.rig = rig;
    player.avatar = rig.root;
    scene.add(rig.root);
  }

  // KBS_BATCH3_SKIFF_WAKE_V1: Glowing sea-wake foam ribbons trailing behind the Miravel skiff
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xa6f2ff, transparent: true, opacity: 0.45,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const wakeL = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2), wakeMat);
  wakeL.rotation.x = -Math.PI * 0.5;
  wakeL.position.set(-0.85, 0.08, 3.6);
  wakeL.rotation.z = 0.22;
  const wakeR = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2), wakeMat);
  wakeR.rotation.x = -Math.PI * 0.5;
  wakeR.position.set(0.85, 0.08, 3.6);
  wakeR.rotation.z = -0.22;
  skiffGroup.add(wakeL, wakeR);

  // ==========================================================================
  // KBS_MAGIC_CARPET_V1: Procedural flying carpet with brass steering handlebars,
  // glowing cyan crystal grips, rune strips, tassels & pooled hover aura.
  // Local frame: -Z is FRONT (handlebars at -Z), +Y is UP, +X is rider's right.
  // Zero per-frame geometry/material/Vector3 allocations.
  // ==========================================================================
  const carpetGroup = new THREE.Group();
  carpetGroup.name = 'KBS_MagicCarpet';
  carpetGroup.rotation.order = 'YXZ';
  carpetGroup.visible = false;
  scene.add(carpetGroup);
  player.carpet = carpetGroup;

  // Woven crimson/indigo rug texture with gold border & medallion (created once).
  const rugCanvas = document.createElement('canvas');
  rugCanvas.width = 256;
  rugCanvas.height = 432;
  const rctx = rugCanvas.getContext('2d');
  rctx.fillStyle = '#6e1220';
  rctx.fillRect(0, 0, 256, 432);
  // Indigo border band
  rctx.fillStyle = '#1b2152';
  rctx.fillRect(12, 12, 232, 408);
  // Inner crimson field
  rctx.fillStyle = '#821726';
  rctx.fillRect(34, 34, 188, 364);
  // Gold double border lines
  rctx.strokeStyle = '#e8c167';
  rctx.lineWidth = 5;
  rctx.strokeRect(12, 12, 232, 408);
  rctx.lineWidth = 3;
  rctx.strokeRect(34, 34, 188, 364);
  rctx.lineWidth = 2;
  rctx.strokeStyle = '#f5d98d';
  rctx.strokeRect(22, 22, 212, 388);
  // Border diamond motifs (cyan & gold alternating)
  for (let i = 0; i < 12; i++) {
    const yy = 34 + i * 33;
    for (let side = 0; side < 2; side++) {
      const xx = side === 0 ? 23 : 233;
      rctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#e8c167';
      rctx.beginPath();
      rctx.moveTo(xx, yy - 6);
      rctx.lineTo(xx + 5, yy);
      rctx.lineTo(xx, yy + 6);
      rctx.lineTo(xx - 5, yy);
      rctx.closePath();
      rctx.fill();
    }
  }
  for (let i = 0; i < 6; i++) {
    const xx = 52 + i * 30;
    for (let side = 0; side < 2; side++) {
      const yy = side === 0 ? 23 : 409;
      rctx.fillStyle = i % 2 === 0 ? '#e8c167' : '#67e8f9';
      rctx.beginPath();
      rctx.moveTo(xx, yy - 5);
      rctx.lineTo(xx + 5, yy);
      rctx.lineTo(xx, yy + 5);
      rctx.lineTo(xx - 5, yy);
      rctx.closePath();
      rctx.fill();
    }
  }
  // Central indigo medallion with 8-point gold star
  rctx.save();
  rctx.translate(128, 216);
  rctx.fillStyle = '#1b2152';
  rctx.beginPath();
  rctx.ellipse(0, 0, 66, 104, 0, 0, Math.PI * 2);
  rctx.fill();
  rctx.strokeStyle = '#e8c167';
  rctx.lineWidth = 4;
  rctx.stroke();
  rctx.fillStyle = 'rgba(232, 193, 103, 0.22)';
  rctx.beginPath();
  rctx.ellipse(0, 0, 50, 82, 0, 0, Math.PI * 2);
  rctx.fill();
  rctx.strokeStyle = '#67e8f9';
  rctx.lineWidth = 2;
  rctx.stroke();
  for (let k = 0; k < 2; k++) {
    rctx.save();
    rctx.rotate(k * Math.PI * 0.25);
    rctx.fillStyle = k === 0 ? 'rgba(232, 193, 103, 0.85)' : 'rgba(103, 232, 249, 0.55)';
    rctx.beginPath();
    rctx.moveTo(0, -44);
    rctx.lineTo(22, -22);
    rctx.lineTo(44, 0);
    rctx.lineTo(22, 22);
    rctx.lineTo(0, 44);
    rctx.lineTo(-22, 22);
    rctx.lineTo(-44, 0);
    rctx.lineTo(-22, -22);
    rctx.closePath();
    rctx.fill();
    rctx.restore();
  }
  rctx.fillStyle = '#821726';
  rctx.beginPath();
  rctx.arc(0, 0, 15, 0, Math.PI * 2);
  rctx.fill();
  rctx.strokeStyle = '#f5d98d';
  rctx.lineWidth = 3;
  rctx.stroke();
  rctx.restore();
  // Small corner arabesque diamonds in field
  for (let cx = 0; cx < 2; cx++) {
    for (let cy = 0; cy < 3; cy++) {
      const px = cx === 0 ? 56 : 200;
      const py = cy === 0 ? 68 : (cy === 1 ? 216 : 364);
      rctx.fillStyle = 'rgba(232, 193, 103, 0.75)';
      rctx.beginPath();
      rctx.moveTo(px, py - 9);
      rctx.lineTo(px + 7, py);
      rctx.lineTo(px, py + 9);
      rctx.lineTo(px - 7, py);
      rctx.closePath();
      rctx.fill();
    }
  }
  const carpetTex = new THREE.CanvasTexture(rugCanvas);
  carpetTex.colorSpace = THREE.SRGBColorSpace;
  carpetTex.anisotropy = 4;

  const carpetDeckMat = new THREE.MeshStandardMaterial({
    map: carpetTex, roughness: 0.78, metalness: 0.08, side: THREE.DoubleSide
  });
  const carpetGoldMat = new THREE.MeshStandardMaterial({
    color: 0xd9ab4f, roughness: 0.28, metalness: 0.84
  });
  const carpetBrassMat = new THREE.MeshStandardMaterial({
    color: 0xc9973f, roughness: 0.32, metalness: 0.88
  });
  const carpetUnderMat = new THREE.MeshStandardMaterial({
    color: 0x241838, roughness: 0.85, metalness: 0.05
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x8ff8ff, emissive: 0x3ee8ff, emissiveIntensity: 1.8, roughness: 0.15, metalness: 0.12
  });
  const cyanRuneMat = new THREE.MeshStandardMaterial({
    color: 0x6ef4ff, emissive: 0x2ee2ff, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.2
  });
  const goldRuneMat = new THREE.MeshStandardMaterial({
    color: 0xffd97d, emissive: 0xe8a93c, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.6
  });

  // Segmented deck surface (1.55m x 2.6m) for cloth vertex ripple.
  const deckGeo = new THREE.PlaneGeometry(1.55, 2.6, 12, 20);
  deckGeo.rotateX(-Math.PI * 0.5);
  const deckMesh = new THREE.Mesh(deckGeo, carpetDeckMat);
  deckMesh.castShadow = true;
  carpetGroup.add(deckMesh);
  const deckPosAttr = deckGeo.attributes.position;
  const deckVertCount = deckPosAttr.count;

  const underGeo = new THREE.BoxGeometry(1.56, 0.024, 2.62);
  const underMesh = new THREE.Mesh(underGeo, carpetUnderMat);
  underMesh.position.y = -0.022;
  carpetGroup.add(underMesh);

  // Golden perimeter trim (weighted hem covering cloth edges).
  const railSideGeo = new THREE.BoxGeometry(0.055, 0.048, 2.62);
  const railEndGeo = new THREE.BoxGeometry(1.585, 0.048, 0.055);
  for (let s = -1; s <= 1; s += 2) {
    const railL = new THREE.Mesh(railSideGeo, carpetGoldMat);
    railL.position.set(s * 0.765, 0.014, 0);
    carpetGroup.add(railL);
    const railE = new THREE.Mesh(railEndGeo, carpetGoldMat);
    railE.position.set(0, 0.014, s * 1.285);
    carpetGroup.add(railE);
  }

  // Inner glowing cyan rune strips + cyan/gold rune glyphs (pooled meshes).
  const runeStripGeo = new THREE.PlaneGeometry(0.042, 2.12);
  runeStripGeo.rotateX(-Math.PI * 0.5);
  for (let s = -1; s <= 1; s += 2) {
    const strip = new THREE.Mesh(runeStripGeo, cyanRuneMat);
    strip.position.set(s * 0.62, 0.04, 0);
    carpetGroup.add(strip);
  }
  const runeGlyphs = [];
  const glyphGeo = new THREE.PlaneGeometry(0.078, 0.078);
  glyphGeo.rotateX(-Math.PI * 0.5);
  for (let i = 0; i < 7; i++) {
    const gz = -0.96 + i * 0.32;
    const g = new THREE.Mesh(glyphGeo, i % 2 === 0 ? cyanRuneMat : goldRuneMat);
    g.position.set(i === 3 ? 0 : (i % 2 === 0 ? -0.34 : 0.34), 0.041, gz);
    g.rotation.y = Math.PI * 0.25;
    carpetGroup.add(g);
    runeGlyphs.push(g);
  }

  // 4 corner tassels on pivots for speed flutter.
  const tassels = [];
  const knotGeo = new THREE.SphereGeometry(0.042, 8, 6);
  const tasselConeGeo = new THREE.CylinderGeometry(0.016, 0.054, 0.24, 8);
  const tasselCapGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8);
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sz = -1; sz <= 1; sz += 2) {
      const tg = new THREE.Group();
      tg.position.set(sx * 0.8, -0.005, sz * 1.32);
      const knot = new THREE.Mesh(knotGeo, carpetGoldMat);
      knot.position.set(0, -0.01, 0);
      tg.add(knot);
      const cap = new THREE.Mesh(tasselCapGeo, cyanRuneMat);
      cap.position.set(sx * 0.035, -0.045, sz * 0.035);
      cap.rotation.z = sx * 0.48;
      cap.rotation.x = -sz * 0.32;
      tg.add(cap);
      const cone = new THREE.Mesh(tasselConeGeo, carpetGoldMat);
      cone.position.set(sx * 0.07, -0.12, sz * 0.06);
      cone.rotation.z = sx * 0.48;
      cone.rotation.x = -sz * 0.32;
      tg.add(cone);
      carpetGroup.add(tg);
      tassels.push(tg);
    }
  }

  // Front brass/gold steering column (مقود) + twin handlebars + cyan crystal grips.
  const columnBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.045, 14), carpetGoldMat);
  columnBase.position.set(0, 0.035, -0.9);
  carpetGroup.add(columnBase);

  const columnTilt = new THREE.Group();
  columnTilt.position.set(0, 0.05, -0.9);
  columnTilt.rotation.x = 0.3; // tilt stem gently back toward Nader
  carpetGroup.add(columnTilt);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.045, 1.12, 12), carpetBrassMat);
  stem.position.y = 0.56;
  stem.castShadow = true;
  columnTilt.add(stem);
  const collarGeo = new THREE.TorusGeometry(0.045, 0.013, 8, 18);
  collarGeo.rotateX(Math.PI * 0.5);
  for (let i = 0; i < 2; i++) {
    const collar = new THREE.Mesh(collarGeo, carpetGoldMat);
    collar.position.y = i === 0 ? 0.24 : 0.98;
    columnTilt.add(collar);
  }
  const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), gripMat);
  coreOrb.position.y = 1.06;
  columnTilt.add(coreOrb);

  const handlebarPivot = new THREE.Group();
  handlebarPivot.position.set(0, 1.12, 0);
  columnTilt.add(handlebarPivot);

  const crossbarGeo = new THREE.CylinderGeometry(0.023, 0.023, 1.08, 10);
  crossbarGeo.rotateZ(Math.PI * 0.5);
  const crossbar = new THREE.Mesh(crossbarGeo, carpetBrassMat);
  crossbar.castShadow = true;
  handlebarPivot.add(crossbar);

  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), gripMat);
  crest.position.set(0, 0.055, 0);
  handlebarPivot.add(crest);

  const gripGeo = new THREE.CylinderGeometry(0.033, 0.033, 0.24, 6);
  gripGeo.rotateZ(Math.PI * 0.5);
  const tipGeo = new THREE.OctahedronGeometry(0.052, 0);
  const gripRingGeo = new THREE.TorusGeometry(0.036, 0.01, 6, 12);
  gripRingGeo.rotateY(Math.PI * 0.5);
  for (let s = -1; s <= 1; s += 2) {
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(s * 0.44, 0, 0);
    handlebarPivot.add(grip);
    const innerRing = new THREE.Mesh(gripRingGeo, carpetGoldMat);
    innerRing.position.set(s * 0.32, 0, 0);
    handlebarPivot.add(innerRing);
    const outerRing = new THREE.Mesh(gripRingGeo, carpetGoldMat);
    outerRing.position.set(s * 0.56, 0, 0);
    handlebarPivot.add(outerRing);
    const tip = new THREE.Mesh(tipGeo, gripMat);
    tip.position.set(s * 0.62, 0, 0);
    tip.scale.set(1.35, 0.85, 0.85);
    handlebarPivot.add(tip);
  }

  // Cyan/gold hover aura underneath (static/pooled meshes + soft radial glow).
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  const grad = gctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.38, 'rgba(160,245,255,0.55)');
  grad.addColorStop(0.75, 'rgba(90,220,255,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 128, 128);
  const auraGlowTex = new THREE.CanvasTexture(glowCanvas);

  const auraCyanMat = new THREE.MeshBasicMaterial({
    color: 0x5ff2ff, transparent: true, opacity: 0.5,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const auraGoldMat = new THREE.MeshBasicMaterial({
    color: 0xffcf6e, transparent: true, opacity: 0.36,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const auraDiscMat = new THREE.MeshBasicMaterial({
    map: auraGlowTex, color: 0x6eeaff, transparent: true, opacity: 0.45,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  });
  const auraRingGeoC = new THREE.RingGeometry(0.92, 1.04, 48);
  auraRingGeoC.rotateX(-Math.PI * 0.5);
  const auraRingGeoG = new THREE.RingGeometry(0.92, 1.03, 40);
  auraRingGeoG.rotateX(-Math.PI * 0.5);

  const auraRingCyan = new THREE.Mesh(auraRingGeoC, auraCyanMat);
  auraRingCyan.position.y = -0.14;
  auraRingCyan.scale.set(0.82, 1, 1.32);
  carpetGroup.add(auraRingCyan);
  const auraRingGold = new THREE.Mesh(auraRingGeoG, auraGoldMat);
  auraRingGold.position.y = -0.2;
  auraRingGold.scale.set(0.66, 1, 1.12);
  carpetGroup.add(auraRingGold);

  const auraDiscGeo = new THREE.PlaneGeometry(3.4, 4.8);
  auraDiscGeo.rotateX(-Math.PI * 0.5);
  const auraDisc = new THREE.Mesh(auraDiscGeo, auraDiscMat);
  auraDisc.position.y = -0.28;
  carpetGroup.add(auraDisc);

  const motes = [];
  const moteGeo = new THREE.SphereGeometry(0.033, 6, 5);
  const moteCyanMat = new THREE.MeshBasicMaterial({ color: 0x9ff8ff, toneMapped: false });
  const moteGoldMat = new THREE.MeshBasicMaterial({ color: 0xffdc88, toneMapped: false });
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(moteGeo, i % 2 === 0 ? moteCyanMat : moteGoldMat);
    carpetGroup.add(m);
    motes.push(m);
  }

  const carpetLight = new THREE.PointLight(0x55eaff, 8, 9, 2);
  carpetLight.position.set(0, -0.45, 0);
  carpetGroup.add(carpetLight);

  let carpetSpeed = 0;
  let carpetRoll = 0;
  let carpetPitchAngle = 0;
  let carpetSteer = 0;
  let carpetLiftTimer = 0;
  let carpetSummonAlt = 0;
  let carpetPrevYaw = player.yaw;
  let carpetBob = 0;

  function setCarpetRiding(active) {
    const next = Boolean(active);
    if (next && player.sailing) setSailing(false);
    player.ridingCarpet = next;
    carpetGroup.visible = next;
    if (next) {
      // Cancel combat / dodge / parry / lock-on / crouch cleanly.
      player.attack = null;
      player.dodgeTimer = 0;
      player.parryTimer = 0;
      player.parryWindow = 0;
      player.lockOn = false;
      player.lockTarget = null;
      player.crouchToggled = false;
      player.crouching = false;
      player.crouchBlend = 0;
      player.height = PHYSICS.playerHeight;
      player._crouchPrev = false;
      player._crouchHoldTime = 0;
      player.inWater = false;
      player.onGround = false;
      player.vel.set(0, 0, 0);
      player.moveSpeed = 0;
      carpetSpeed = 0;
      carpetRoll = 0;
      carpetPitchAngle = 0;
      carpetSteer = 0;
      carpetLiftTimer = 1.15;
      carpetPrevYaw = player.yaw;
      handlebarPivot.rotation.y = 0;
      const groundY = terrain.heightAt(player.pos.x, player.pos.z);
      const surface = Math.max(groundY, WORLD.seaLevel);
      carpetSummonAlt = Math.max(surface + 1.2, player.feetY);
      if (player.feetY < surface + 0.08) player.feetY = surface + 0.08;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
      carpetGroup.position.set(player.pos.x, player.feetY, player.pos.z);
      carpetGroup.rotation.set(0, Math.atan2(-Math.sin(player.yaw), Math.cos(player.yaw)), 0);
    } else {
      carpetSpeed = 0;
      carpetLiftTimer = 0;
      handlebarPivot.rotation.y = 0;
      player.vel.set(0, 0, 0);
      player.moveSpeed = 0;
    }
    return player.ridingCarpet;
  }

  function setSailing(active) {
    player.sailing = Boolean(active);
    if (player.sailing && player.ridingCarpet) setCarpetRiding(false);
    skiffGroup.visible = player.sailing;
    if (player.sailing) { wakeMat.opacity = 0.35; }
    if (player.sailing) {
      player.vel.set(0, 0, 0);
      player.onGround = false;
      player.inWater = false;
      const h = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
      player.feetY = h + 0.32;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
    }
    return player.sailing;
  }

  function snapToTerrain(x, z) {
    if (player.ridingCarpet) setCarpetRiding(false);
    if (player.sailing) setSailing(false);
    const g = terrain.heightAt(x, z);
    player.pos.set(x, g + PHYSICS.eyeHeight, z);
    player.feetY = g;
    player.vel.set(0, 0, 0);
    player.onGround = true;
  }

  // Instant, safe fast-travel: pre-warms chunks, cancels sailing/combat/motion,
  // and snaps player, avatar and spring-arm camera to solid ground at (x, z, yaw).
  function teleportTo(x, z, yaw, overrideY) {
    if (terrain && typeof terrain.prewarmAt === 'function') terrain.prewarmAt(x, z);
    if (player.sailing) setSailing(false);
    if (player.ridingCarpet) setCarpetRiding(false);

    // Cancel transient combat / movement state before landing.
    player.attack = null;
    player.dodgeTimer = 0;
    player.dodgeCooldown = 0;
    player.parryTimer = 0;
    player.parryWindow = 0;
    player.invulnTimer = 0;
    player.hitStop = 0;
    player.hurtTimer = 0;
    player.interactCooldown = 0;
    player.lockOn = false;
    player.lockTarget = null;
    player.camShake = 0;
    player.vel.set(0, 0, 0);
    player.moveSpeed = 0;
    player.pose = 'idle';

    const ground = Number.isFinite(overrideY) ? overrideY : terrain.heightAt(x, z);
    player.pos.x = x;
    player.pos.z = z;
    player.feetY = ground;
    player.pos.y = player.feetY + PHYSICS.eyeHeight;
    player.onGround = true;
    player.inWater = false;
    player.wasOnGround = true;

    if (Number.isFinite(yaw)) {
      player.yaw = yaw;
      player.camYaw = yaw;
      player.lastMoveDir.set(Math.sin(yaw), 0, -Math.cos(yaw));
    }
    player.pitch = 0;
    player.camPitch = 0;

    if (player.avatar) {
      player.avatar.position.set(player.pos.x, player.feetY, player.pos.z);
      if (player.rig) {
        setRigFacing(player.rig, Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)), 1, 999);
      }
    }
    if (player.skiff) {
      player.skiff.visible = false;
      player.skiff.position.set(player.pos.x, WORLD.seaLevel, player.pos.z);
    }
    resetCameraToPlayer();
  }

  // Snap the spring-arm camera directly to the player (no cross-map spring whip).
  function resetCameraToPlayer() {
    player.camYaw = player.yaw;
    player.camPitch = player.pitch;
    player.camDistance = CAMERA.distance;
    player.camShake = 0;
    const cp = Math.cos(player.pitch);
    const sp = Math.sin(player.pitch);
    SCRATCH_FWD.set(Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp).normalize();
    SCRATCH_RIGHT.set(Math.cos(player.yaw), 0, Math.sin(player.yaw));
    SCRATCH_CAM_PIVOT.set(player.pos.x, (player.feetY + CAMERA.height - (player.crouchBlend || 0) * 0.68), player.pos.z);
    SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT)
      .addScaledVector(SCRATCH_FWD, -player.camDistance)
      .addScaledVector(SCRATCH_RIGHT, CAMERA.shoulderOffset);
    SCRATCH_CAM_POS.y += 0.35;
    const minY = terrain.heightAt(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_PIVOT.z) + 1.1;
    if (SCRATCH_CAM_POS.y < minY) SCRATCH_CAM_POS.y = minY;
    camera.position.copy(SCRATCH_CAM_POS);
    SCRATCH_LOOK.copy(SCRATCH_CAM_PIVOT).addScaledVector(SCRATCH_FWD, 18);
    camera.lookAt(SCRATCH_LOOK);
  }

  function canOccupy(x, feetY, z, colliderScratch) {
    const r = player.radius;
    const h = player.height;
    const ground = terrain.heightAt(x, z);
    if (ground > feetY + PHYSICS.stepHeight + 1.45 && player.onGround) return false;
    if (!spatialHash3D) return true;
    const list = spatialHash3D.queryBox(
      x - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, z - r - 0.5,
      x + r + 0.5, feetY + h, z + r + 0.5, colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.active === false) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(x, c.minX, c.maxX);
      const cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
  }

  // Footprint-averaged gradient: smooths chunk seams, ridges and steep hillsides.
  // Returns shared scratch data (zero allocations).
  function sampleSlope(x, z) {
    const e = 1.05;
    const r = player.radius * 0.8;
    let gx = terrain.heightAt(x + e, z) - terrain.heightAt(x - e, z);
    let gz = terrain.heightAt(x, z + e) - terrain.heightAt(x, z - e);
    gx += terrain.heightAt(x + e + r, z + r) - terrain.heightAt(x - e + r, z + r);
    gz += terrain.heightAt(x + r, z + e + r) - terrain.heightAt(x + r, z - e + r);
    gx += terrain.heightAt(x + e - r, z - r) - terrain.heightAt(x - e - r, z - r);
    gz += terrain.heightAt(x - r, z + e - r) - terrain.heightAt(x - r, z - e - r);
    gx /= 3;
    gz /= 3;
    const run = 2 * e;
    SLOPE_SCRATCH.gx = gx / run;
    SLOPE_SCRATCH.gz = gz / run;
    SLOPE_SCRATCH.cos = run / Math.sqrt(gx * gx + gz * gz + run * run);
    return SLOPE_SCRATCH;
  }

  function isWalkableSlope(x, z) {
    return sampleSlope(x, z).cos >= SLOPE_MIN_COS;
  }

  function resolveColliders(x, feetY, z, colliderScratch) {
    const r = player.radius;
    const h = player.height;
    let px = x, pz = z;
    PUSH_RESULT.hit = false;
    if (!spatialHash3D) {
      PUSH_RESULT.x = px;
      PUSH_RESULT.z = pz;
      return PUSH_RESULT;
    }
    const list = spatialHash3D.queryBox(
      px - r - 0.5, feetY + PHYSICS.stepHeight * 0.6, pz - r - 0.5,
      px + r + 0.5, feetY + h, pz + r + 0.5, colliderScratch
    );
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.active === false) continue;
      if (feetY >= c.maxY - PHYSICS.stepHeight || feetY + h <= c.minY) continue;
      const cx = clamp(px, c.minX, c.maxX);
      const cz = clamp(pz, c.minZ, c.maxZ);
      const dx = px - cx;
      const dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      PUSH_RESULT.hit = true;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        px += dx * push;
        pz += dz * push;
      } else {
        const left = Math.abs(px - c.minX);
        const right = Math.abs(c.maxX - px);
        const front = Math.abs(pz - c.minZ);
        const back = Math.abs(c.maxZ - pz);
        const minPen = Math.min(left, right, front, back);
        if (minPen === left) px = c.minX - r;
        else if (minPen === right) px = c.maxX + r;
        else if (minPen === front) pz = c.minZ - r;
        else pz = c.maxZ + r;
      }
    }
    PUSH_RESULT.x = px;
    PUSH_RESULT.z = pz;
    return PUSH_RESULT;
  }

  function tryAutoStep(nx, nz, colliderScratch) {
    if (!player.onGround) return null;
    const step = PHYSICS.stepHeight;
    for (let i = 1; i <= 3; i++) {
      const y = player.feetY + step * (i / 3);
      if (canOccupy(nx, y, nz, colliderScratch)) {
        const ground = terrain.heightAt(nx, nz);
        if (y >= ground - 0.1 && y <= ground + step + 0.1) return y;
      }
    }
    return null;
  }

  function getMoveBasis(outFwd, outRight) {
    outFwd.set(Math.sin(player.camYaw), 0, -Math.cos(player.camYaw));
    outRight.set(Math.cos(player.camYaw), 0, Math.sin(player.camYaw));
  }

  function setLookDelta(dx, dy) {
    player.yaw += dx * CAMERA.mouseSensitivity;
    player.pitch = clamp(player.pitch - dy * CAMERA.mouseSensitivity, -0.82, 0.86);
  }

  function setLookFromPad(padX, padY) {
    player.yaw += padX;
    player.pitch = clamp(player.pitch - padY, -0.82, 0.86);
  }

  function getForward(out) {
    const cp = Math.cos(player.pitch);
    return out.set(Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp).normalize();
  }

  function getPlanarForward(out) {
    return out.set(Math.sin(player.yaw), 0, -Math.cos(player.yaw)).normalize();
  }

  function beginDodge(inputX, inputY) {
    if (player.ridingCarpet) return false;
    if (player.dodgeTimer > 0 || player.dodgeCooldown > 0 || player.stamina < COMBAT.dodgeCost) return false;
    // KBS_BATCH1_PC_V1: Allow defensive dodge cancel during startup or recovery
    if (player.attack) {
      if (player.attack.timer >= player.attack.hitEnd || player.attack.timer < player.attack.hitStart) {
        player.attack = null;
      } else {
        return false;
      }
    }
    player.stamina = Math.max(0, player.stamina - COMBAT.dodgeCost);
    player.staminaRegenDelay = COMBAT.staminaRegenDelay;
    player.dodgeTimer = COMBAT.dodgeDuration;
    player.dodgeCooldown = 0.55;
    player.invulnTimer = Math.max(player.invulnTimer, COMBAT.perfectEvadeWindow);
    getMoveBasis(SCRATCH_FWD, SCRATCH_RIGHT);
    SCRATCH_MOVE.set(0, 0, 0)
      .addScaledVector(SCRATCH_FWD, inputY)
      .addScaledVector(SCRATCH_RIGHT, inputX);
    if (SCRATCH_MOVE.lengthSq() < 0.001) SCRATCH_MOVE.copy(SCRATCH_FWD).multiplyScalar(-1);
    SCRATCH_MOVE.normalize();
    player.dodgeDir.copy(SCRATCH_MOVE);
    player.pose = 'dodge';
    return true;
  }

  function beginAttack(type) {
    if (player.attack || player.dodgeTimer > 0 || player.sailing || player.ridingCarpet) return false;
    const heavy = type === 'heavy';
    const cost = heavy ? 28 : 14;
    if (player.stamina < cost) return false;
    player.stamina = Math.max(0, player.stamina - cost);
    player.staminaRegenDelay = COMBAT.staminaRegenDelay;
    player.attack = {
      type,
      timer: 0,
      duration: heavy ? 0.72 : 0.42,
      hitStart: heavy ? 0.28 : 0.12,
      hitEnd: heavy ? 0.52 : 0.28,
      didHit: false,
      phase: 0,
      damage: heavy ? COMBAT.heavyDamage : COMBAT.lightDamage,
      range: heavy ? 2.6 : 2.1,
      radius: heavy ? 1.4 : 1.1
    };
    player.pose = heavy ? 'attack_heavy' : 'attack_light';
    return true;
  }

  function beginParry() {
    if (player.parryTimer > 0 || player.dodgeTimer > 0 || player.sailing || player.ridingCarpet) return false;
    if (player.attack) {
      if (player.attack.timer >= player.attack.hitEnd || player.attack.timer < player.attack.hitStart) {
        player.attack = null;
      } else {
        return false;
      }
    }
    player.parryTimer = COMBAT.parryCooldown;
    player.parryWindow = COMBAT.parryWindow * (player.parryWindowScale || 1);
    player.pose = 'parry';
    return true;
  }

  function applyDamage(amount, sourcePos = null) {
    if (player.invulnTimer > 0) return { hit: false, reason: 'invuln' };
    player.health = clamp(player.health - amount, 0, player.maxHealth);
    player.timeSinceDamage = 0;
    player.hurtTimer = 0.25;
    player.pose = 'hit';
    if (sourcePos) {
      SCRATCH_MOVE.copy(player.pos).sub(sourcePos).setY(0);
      if (SCRATCH_MOVE.lengthSq() > 0.0001) {
        SCRATCH_MOVE.normalize().multiplyScalar(4.5);
        player.vel.x += SCRATCH_MOVE.x;
        player.vel.z += SCRATCH_MOVE.z;
      }
    }
    return { hit: true, health: player.health };
  }

  function canInteract() { return player.interactCooldown <= 0 && !player.attack && !player.ridingCarpet; }

  function consumeInteract() { player.interactCooldown = 0.25; player.pose = 'interact'; }

  function update(dt, input, colliderScratch) {
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    const scratchColliders = colliderScratch || COLLIDER_SCRATCH;
    player.animTime += dt;
    player.camYaw = player.yaw;
    player.camPitch = player.pitch;
    if (player.hitStop > 0) {
      player.hitStop = Math.max(0, player.hitStop - dt);
      updateAvatar(dt * 0.15);
      return;
    }

    // Timers & resource regeneration
    if (player.staminaRegenDelay > 0) player.staminaRegenDelay = Math.max(0, player.staminaRegenDelay - dt);
    else player.stamina = clamp(player.stamina + COMBAT.staminaRegen * (player.staminaRegenMultiplier || 1) * dt, 0, player.maxStamina);
    player.focus = clamp(player.focus + COMBAT.focusRegen * dt * 0.25, 0, player.maxFocus);
    player.timeSinceDamage += dt;
    if (player.timeSinceDamage > 6 && player.health < player.maxHealth) {
      player.health = Math.min(player.maxHealth, player.health + COMBAT.healthRegenOutOfCombat * dt);
    }
    if (player.dodgeTimer > 0) player.dodgeTimer = Math.max(0, player.dodgeTimer - dt);
    if (player.dodgeCooldown > 0) player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);
    if (player.parryWindow > 0) player.parryWindow = Math.max(0, player.parryWindow - dt);
    if (player.parryTimer > 0) player.parryTimer = Math.max(0, player.parryTimer - dt);
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    if (player.hurtTimer > 0) player.hurtTimer = Math.max(0, player.hurtTimer - dt);
    if (player.interactCooldown > 0) player.interactCooldown = Math.max(0, player.interactCooldown - dt);

    const moveX = input.moveX !== undefined ? input.moveX
      : ((input.heldAction?.(ACTIONS.moveRight) ? 1 : 0) - (input.heldAction?.(ACTIONS.moveLeft) ? 1 : 0));
    const moveY = input.moveY !== undefined ? input.moveY
      : ((input.heldAction?.(ACTIONS.moveForward) ? 1 : 0) - (input.heldAction?.(ACTIONS.moveBackward) ? 1 : 0));
    const sprintHeld = input.heldAction ? input.heldAction(ACTIONS.sprint) : !!input.sprint;
    const crouchInput = input.heldAction ? input.heldAction(ACTIONS.crouch) : !!input.crouch;
    const jumpPressed = input.pressedAction ? input.pressedAction(ACTIONS.jump) : !!input.jumpPressed;
    // KBS_CROUCH_V1: quick tap toggles crouch (C), hold keeps crouch (Ctrl/C), with ceiling check
    if (player._kbsCrouchInit === undefined) {
      player._kbsCrouchInit = true;
      player.crouchToggled = false;
      player._crouchPrev = false;
      player._crouchHoldTime = 0;
      player.crouching = false;
      player.crouchBlend = 0;
    }
    if (crouchInput) {
      if (!player._crouchPrev) player._crouchHoldTime = 0;
      player._crouchHoldTime += dt;
    } else if (player._crouchPrev) {
      if (player._crouchHoldTime < 0.30 && !player.ridingCarpet) player.crouchToggled = !player.crouchToggled;
      else player.crouchToggled = false;
      player._crouchHoldTime = 0;
    }
    player._crouchPrev = crouchInput;
    if (player.crouchToggled && !player.inWater && (jumpPressed || (sprintHeld && (moveX !== 0 || moveY !== 0)))) {
      player.crouchToggled = false;
    }
    let crouchHeld = (crouchInput || player.crouchToggled) && !player.sailing && !player.ridingCarpet && !player.inWater;
    let _kbsCeilingBlocked = false;
    if (!crouchHeld && player.crouching && spatialHash3D && !player.inWater) {
      const standH = PHYSICS.playerHeight;
      const cr = player.radius * 0.85;
      const ceilList = spatialHash3D.queryBox(
        player.pos.x - cr, player.feetY + standH * 0.52, player.pos.z - cr,
        player.pos.x + cr, player.feetY + standH - 0.05, player.pos.z + cr,
        scratchColliders
      );
      for (let i = 0; i < ceilList.length; i++) {
        const c = ceilList[i];
        if (!c || c.active === false) continue;
        if (player.feetY + standH * 0.52 < c.maxY && player.feetY + standH > c.minY &&
            c.minY > player.feetY + PHYSICS.stepHeight) {
          crouchHeld = true;
          _kbsCeilingBlocked = true;
          break;
        }
      }
    }
    player.crouching = crouchHeld;
    player.crouchBlend = lerp(player.crouchBlend, crouchHeld ? 1 : 0, clamp(dt * 12, 0, 1));
    player.height = lerp(PHYSICS.playerHeight, PHYSICS.playerHeight * 0.56, player.crouchBlend);

    // Lock-on camera orbit
    if (player.lockOn && !player.ridingCarpet && player.lockTarget && player.lockTarget.alive !== false) {
      SCRATCH_LOOK.copy(player.lockTarget.position || player.lockTarget.pos).sub(player.pos);
      SCRATCH_LOOK.y = 0;
      if (SCRATCH_LOOK.lengthSq() > 0.001) {
        const desiredYaw = Math.atan2(SCRATCH_LOOK.x, -SCRATCH_LOOK.z);
        let dy = desiredYaw - player.yaw;
        dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        player.yaw += clamp(dy, -dt * 2.8, dt * 2.8);
        player.pitch = lerp(player.pitch, 0.08, clamp(dt * 3, 0, 1));
      }
    }

    if (player.attack) {
      const a = player.attack;
      a.timer += dt;
      a.phase = clamp(a.timer / a.duration, 0, 1);
      if (a.timer >= a.duration) player.attack = null;
    }

    getMoveBasis(SCRATCH_FWD, SCRATCH_RIGHT);
    if (player.ridingCarpet) {
      // Smooth yaw steering (A/D) + mouse look heading; D turns right (+yaw).
      const turnInput = clamp(moveX, -1, 1);
      player.yaw += turnInput * 1.95 * dt;
      let dYaw = player.yaw - carpetPrevYaw;
      dYaw = ((dYaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      carpetPrevYaw = player.yaw;
      const steerSignal = clamp(dYaw / Math.max(dt, 0.001) / 2.4, -1, 1);
      carpetSteer = lerp(carpetSteer, steerSignal, clamp(dt * 8, 0, 1));

      // Speed: W forward up to 20 m/s, S reverse up to 8 m/s, coast down smoothly.
      const targetSpeed = moveY > 0.04 ? 20 * clamp(moveY, 0, 1)
        : (moveY < -0.04 ? -8 * clamp(-moveY, 0, 1) : 0);
      const accelRate = targetSpeed === 0 ? 9 : (Math.abs(targetSpeed) > Math.abs(carpetSpeed) ? 10.5 : 13);
      const maxDelta = accelRate * dt;
      carpetSpeed += clamp(targetSpeed - carpetSpeed, -maxDelta, maxDelta);
      if (targetSpeed === 0 && Math.abs(carpetSpeed) < 0.02) carpetSpeed = 0;

      const fx = Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      player.pos.x = clamp(player.pos.x + fx * carpetSpeed * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);
      player.pos.z = clamp(player.pos.z + fz * carpetSpeed * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);

      // Altitude clamps above ground / sea level; smooth summon lift to ~1.2m.
      const groundY = terrain.heightAt(player.pos.x, player.pos.z);
      const minAlt = Math.max(groundY + 1.0, WORLD.seaLevel + 1.2);
      const maxAlt = Math.max(groundY, WORLD.seaLevel) + 34;
      const ascend = input.heldAction ? input.heldAction(ACTIONS.jump) : false;
      const descendKey = input.heldAction
        ? (input.heldAction(ACTIONS.sprint) || input.heldAction(ACTIONS.crouch))
        : false;
      if (ascend || descendKey) {
        carpetLiftTimer = 0;
        const vyTarget = (ascend && !descendKey) ? 11.5 : ((descendKey && !ascend) ? -11.5 : 0);
        player.vel.y = lerp(player.vel.y, vyTarget, clamp(dt * 7.5, 0, 1));
        player.feetY += player.vel.y * dt;
      } else if (carpetLiftTimer > 0) {
        carpetLiftTimer = Math.max(0, carpetLiftTimer - dt);
        const liftGoal = clamp(Math.max(carpetSummonAlt, minAlt), minAlt, maxAlt);
        player.feetY = lerp(player.feetY, liftGoal, clamp(dt * 5.0, 0, 1));
        player.vel.y = 0;
      } else {
        player.vel.y *= Math.max(0, 1 - dt * 8);
      }
      const activeFloor = carpetLiftTimer > 0
        ? Math.max(groundY + 0.05, WORLD.seaLevel + 0.08)
        : minAlt;
      if (player.feetY < activeFloor) { player.feetY = activeFloor; if (player.vel.y < 0) player.vel.y = 0; }
      if (player.feetY > maxAlt) { player.feetY = maxAlt; if (player.vel.y > 0) player.vel.y = 0; }

      player.onGround = false;
      player.inWater = false;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
      player.vel.x = fx * carpetSpeed;
      player.vel.z = fz * carpetSpeed;
      player.moveSpeed = Math.abs(carpetSpeed);
      if (Math.abs(carpetSpeed) > 0.2) {
        const sgn = carpetSpeed >= 0 ? 1 : -1;
        player.lastMoveDir.set(fx * sgn, 0, fz * sgn);
      } else {
        player.lastMoveDir.set(fx, 0, fz);
      }

      // Hover bob, banking roll, subtle pitch and handlebar steering rotation.
      const spdNorm = clamp(Math.abs(carpetSpeed) / 20, 0, 1);
      carpetBob = Math.sin(player.animTime * 2.6) * 0.05 + Math.sin(player.animTime * 4.3) * 0.018;
      carpetRoll = lerp(carpetRoll, -carpetSteer * 0.34, clamp(dt * 6, 0, 1));
      carpetPitchAngle = lerp(carpetPitchAngle, -Math.sign(carpetSpeed) * spdNorm * 0.05, clamp(dt * 5, 0, 1));
      handlebarPivot.rotation.y = -carpetSteer * 0.52;
      carpetGroup.position.set(player.pos.x, player.feetY + carpetBob, player.pos.z);
      carpetGroup.rotation.set(carpetPitchAngle, Math.atan2(-fx, -fz), carpetRoll);

      // Cloth vertex ripple in-place (no buffer allocations).
      const t = player.animTime;
      const arr = deckPosAttr.array;
      for (let i = 0; i < deckVertCount; i++) {
        const j = i * 3;
        const vx = arr[j], vz = arr[j + 2];
        arr[j + 1] = 0.014 + Math.sin(vz * 3.1 - t * 4.4 + vx * 1.4) * 0.014 + Math.sin(vx * 5.2 + t * 2.9) * 0.006;
      }
      deckPosAttr.needsUpdate = true;
      deckGeo.computeVertexNormals();

      // Rune pulse, tassel flutter & pooled aura animation (zero allocations).
      cyanRuneMat.emissiveIntensity = 1.35 + Math.sin(t * 3.2) * 0.35;
      gripMat.emissiveIntensity = 1.7 + Math.sin(t * 4.1) * 0.4;
      for (let i = 0; i < runeGlyphs.length; i++) {
        const gs = 1 + Math.sin(t * 3.6 + i * 0.9) * 0.14;
        runeGlyphs[i].scale.set(gs, 1, gs);
      }
      for (let i = 0; i < tassels.length; i++) {
        tassels[i].rotation.x = -spdNorm * 0.38 + Math.sin(t * 4.2 + i * 1.7) * 0.09;
        tassels[i].rotation.z = Math.cos(t * 3.5 + i) * 0.07;
      }
      const pulse = 1 + Math.sin(t * 3.4) * 0.06;
      auraRingCyan.scale.set(0.82 * pulse, 1, 1.32 * pulse);
      const goldPulse = 2 - pulse;
      auraRingGold.scale.set(0.66 * goldPulse, 1, 1.12 * goldPulse);
      auraCyanMat.opacity = 0.42 + Math.sin(t * 3.4) * 0.14;
      auraGoldMat.opacity = 0.3 + Math.cos(t * 2.8) * 0.1;
      auraDiscMat.opacity = 0.42 + spdNorm * 0.22 + Math.sin(t * 3.4) * 0.08;
      for (let i = 0; i < motes.length; i++) {
        const ang = t * 1.5 + i * (Math.PI * 2 / motes.length);
        const m = motes[i];
        m.position.set(Math.cos(ang) * 0.95, -0.14 + Math.sin(t * 2.8 + i) * 0.1, Math.sin(ang) * 1.5);
        const ms = 0.75 + Math.sin(t * 5 + i * 1.9) * 0.3;
        m.scale.set(ms, ms, ms);
      }
      carpetLight.intensity = 7 + Math.sin(t * 3.4) * 2;

      resolvePose();
      updateAvatar(dt);
      return;
    }
    if (player.sailing) {
      const spdN = clamp(Math.hypot(player.vel.x, player.vel.z) / Math.max(1, PHYSICS.skiffMaxSpeed), 0, 1);
      wakeMat.opacity = 0.14 + spdN * 0.55;
      const wScale = 0.55 + spdN * 1.15;
      wakeL.scale.set(1, wScale, 1); wakeR.scale.set(1, wScale, 1);
      SCRATCH_MOVE.set(0, 0, 0)
        .addScaledVector(SCRATCH_FWD, moveY)
        .addScaledVector(SCRATCH_RIGHT, moveX);
      if (SCRATCH_MOVE.lengthSq() > 1) SCRATCH_MOVE.normalize();
      player.vel.x = lerp(player.vel.x, SCRATCH_MOVE.x * PHYSICS.skiffMaxSpeed, clamp(dt * 3, 0, 1));
      player.vel.z = lerp(player.vel.z, SCRATCH_MOVE.z * PHYSICS.skiffMaxSpeed, clamp(dt * 3, 0, 1));
      player.pos.x = clamp(player.pos.x + player.vel.x * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);
      player.pos.z = clamp(player.pos.z + player.vel.z * dt, -WORLD.halfSize + 20, WORLD.halfSize - 20);
      const wave = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
      player.feetY = wave + 0.32;
      player.pos.y = player.feetY + PHYSICS.eyeHeight;
      player.moveSpeed = Math.hypot(player.vel.x, player.vel.z);
      if (player.moveSpeed > 0.4) {
        player.lastMoveDir.set(player.vel.x / player.moveSpeed, 0, player.vel.z / player.moveSpeed);
      }
      skiffGroup.position.set(player.pos.x, wave, player.pos.z);
      skiffGroup.rotation.set(0, Math.atan2(player.lastMoveDir.x, -player.lastMoveDir.z), 0);
      const slopeX = terrain.gerstnerHeight(player.pos.x + 2, player.pos.z, player.animTime) -
        terrain.gerstnerHeight(player.pos.x - 2, player.pos.z, player.animTime);
      const slopeZ = terrain.gerstnerHeight(player.pos.x, player.pos.z + 2, player.animTime) -
        terrain.gerstnerHeight(player.pos.x, player.pos.z - 2, player.animTime);
      skiffGroup.rotation.z = clamp(-slopeX * 0.09, -0.18, 0.18);
      skiffGroup.rotation.x = clamp(slopeZ * 0.09, -0.18, 0.18);
      resolvePose();
      updateAvatar(dt);
      return;
    }

    const groundHere = terrain.heightAt(player.pos.x, player.pos.z);
    const waterHere = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
    player.inWater = waterHere > groundHere + 0.9 && player.feetY < waterHere - 0.1;

    if (player.dodgeTimer > 0) {
      const dodgeSpeed = 10.5;
      player.vel.x = player.dodgeDir.x * dodgeSpeed;
      player.vel.z = player.dodgeDir.z * dodgeSpeed;
    } else {
      SCRATCH_MOVE.set(0, 0, 0)
        .addScaledVector(SCRATCH_FWD, moveY)
        .addScaledVector(SCRATCH_RIGHT, moveX);
      const hasMove = SCRATCH_MOVE.lengthSq() > 0.0001;
      if (hasMove) {
        SCRATCH_MOVE.normalize();
        player.lastMoveDir.copy(SCRATCH_MOVE);
      }
      const sprinting = sprintHeld && !crouchHeld && !player.inWater && player.stamina > 2 && hasMove && !player.attack;
      if (sprinting) {
        player.stamina = Math.max(0, player.stamina - 10 * dt);
        player.staminaRegenDelay = 0.35;
      }
      const maxSpeed = player.inWater ? PHYSICS.swimSpeed
        : (crouchHeld ? PHYSICS.crouchSpeed : (sprinting ? PHYSICS.sprintSpeed : PHYSICS.walkSpeed));
      const accel = (player.onGround || player.inWater) ? PHYSICS.acceleration
        : PHYSICS.acceleration * PHYSICS.airControl;
      const desiredX = hasMove ? SCRATCH_MOVE.x * maxSpeed : 0;
      const desiredZ = hasMove ? SCRATCH_MOVE.z * maxSpeed : 0;
      player.vel.x += clamp(desiredX - player.vel.x, -accel * dt, accel * dt);
      player.vel.z += clamp(desiredZ - player.vel.z, -accel * dt, accel * dt);
      if (!hasMove && (player.onGround || player.inWater)) {
        const friction = Math.max(0, 1 - PHYSICS.groundFriction * dt);
        player.vel.x *= friction;
        player.vel.z *= friction;
      }
      if (jumpPressed && player.onGround && !player.inWater && !player.attack && !_kbsCeilingBlocked) {
        player.vel.y = PHYSICS.jumpVelocity;
        player.onGround = false;
      }
    }

    // Horizontal integration with generous slope limit, contour sliding & step-up.
    // Sub-step long moves (sprint/dodge) to avoid tunneling through steep walls.
    const totalDx = player.vel.x * dt;
    const totalDz = player.vel.z * dt;
    const moveDist = Math.hypot(totalDx, totalDz);
    const maxStep = 0.55;
    const steps = Math.max(1, Math.ceil(moveDist / maxStep));
    const stepDt = dt / steps;
    for (let si = 0; si < steps; si++) {
      const nx = player.pos.x + totalDx / steps;
      const nz = player.pos.z + totalDz / steps;
      const slope = sampleSlope(nx, nz);
      const stepDx = nx - player.pos.x;
      const stepDz = nz - player.pos.z;
      const uphillDot = stepDx * slope.gx + stepDz * slope.gz;
      const slopeOk = !player.onGround || player.inWater || uphillDot <= 0.0001 || slope.cos >= SLOPE_MIN_COS;
      if (slopeOk && canOccupy(nx, player.feetY, nz, scratchColliders)) {
        player.pos.x = nx; player.pos.z = nz;
      } else {
        const stepped = slopeOk ? tryAutoStep(nx, nz, scratchColliders) : null;
        if (stepped !== null && canOccupy(nx, stepped, nz, scratchColliders)) {
          player.pos.x = nx; player.pos.z = nz; player.feetY = stepped; player.pos.y = player.feetY + PHYSICS.eyeHeight;
        } else if (slopeOk && canOccupy(nx, player.feetY, player.pos.z, scratchColliders)) {
          player.pos.x = nx; player.vel.z = 0;
        } else if (slopeOk && canOccupy(player.pos.x, player.feetY, nz, scratchColliders)) {
          player.pos.z = nz; player.vel.x = 0;
        } else if (!slopeOk && (player.onGround || player.inWater)) {
          const len = Math.hypot(slope.gx, slope.gz);
          if (len > 1e-4) {
            const ux = slope.gx / len, uz = slope.gz / len;
            const into = player.vel.x * ux + player.vel.z * uz;
            if (into > 0) { player.vel.x -= ux * into; player.vel.z -= uz * into; player.vel.x *= 0.45; player.vel.z *= 0.45; }
            player.vel.x -= ux * 2.4 * stepDt; player.vel.z -= uz * 2.4 * stepDt;
          } else { player.vel.x = 0; player.vel.z = 0; }
        } else { player.vel.x = 0; player.vel.z = 0; break; }
      }
    }
    const pushed = resolveColliders(player.pos.x, player.feetY, player.pos.z, scratchColliders);
    player.pos.x = pushed.x;
    player.pos.z = pushed.z;
    if (pushed.hit) {
      player.vel.x *= 0.85;
      player.vel.z *= 0.85;
    }

    // Vertical / buoyancy — include walkable bridge/ramp collider tops as floor.
    let ground = terrain.heightAt(player.pos.x, player.pos.z);
    let floorSurface = null;
    if (spatialHash3D) {
      const rFloor = player.radius * 0.7;
      const floorList = spatialHash3D.queryBox(
        player.pos.x - rFloor, player.feetY - 1.8, player.pos.z - rFloor,
        player.pos.x + rFloor, player.feetY + PHYSICS.stepHeight + 0.4, player.pos.z + rFloor,
        scratchColliders
      );
      for (let i = 0; i < floorList.length; i++) {
        const c = floorList[i];
        if (!c || c.active === false || !c.walkable) continue;
        if (c.maxY <= ground || c.maxY > player.feetY + PHYSICS.stepHeight + 0.35) continue;
        const cx = clamp(player.pos.x, c.minX, c.maxX);
        const cz = clamp(player.pos.z, c.minZ, c.maxZ);
        const dx = player.pos.x - cx;
        const dz = player.pos.z - cz;
        if (dx * dx + dz * dz <= rFloor * rFloor) {
          ground = c.maxY;
          const ck = c.kind || '';
          if (ck === 'miravel_shard_bridge' || ck === 'miravel_shard_dock' ||
              /wood|dock|plank|deck|timber/i.test(ck)) {
            floorSurface = 'wood';
          } else if (!floorSurface &&
              /stone|marble|plaza|spire|arcadia|temple|ruin|citadel|gate|obelisk/i.test(ck)) {
            floorSurface = 'stone';
          }
        }
      }
    }
    const waterH = WORLD.seaLevel + terrain.gerstnerHeight(player.pos.x, player.pos.z, player.animTime);
    const inWaterNow = waterH > ground + 0.9 && player.feetY < waterH - 0.1;
    player.inWater = inWaterNow;
    if (inWaterNow) {
      player.vel.y += PHYSICS.buoyancy * dt * 1.6;
      if (input.heldAction?.(ACTIONS.jump)) player.vel.y += PHYSICS.buoyancy * dt * 2.4;
      if (input.heldAction?.(ACTIONS.crouch)) player.vel.y -= PHYSICS.buoyancy * dt * 1.2;
      player.vel.y *= Math.max(0, 1 - PHYSICS.waterDrag * dt);
      player.vel.y = clamp(player.vel.y, -8, 6);
      player.feetY += player.vel.y * dt;
      const buoyantFloor = Math.max(ground, waterH - 1.35);
      if (player.feetY < buoyantFloor) {
        player.feetY = buoyantFloor;
        player.vel.y = Math.max(0, player.vel.y);
      }
      if (player.feetY > waterH - 0.95) {
        player.feetY = waterH - 0.95;
        player.vel.y = Math.min(0, player.vel.y);
      }
      player.onGround = false;
    } else {
      player.vel.y = Math.max(PHYSICS.terminalVelocity, player.vel.y + PHYSICS.gravity * dt);
      player.feetY += player.vel.y * dt;
      if (player.feetY <= ground) {
        if (!player.onGround && player.vel.y < -10) {
          player.camShake = Math.min(0.6, (-player.vel.y - 10) * 0.03);
        }
        player.feetY = ground;
        player.vel.y = 0;
        player.onGround = true;
        // Never stick on a steep landing: slide smoothly downhill off the face.
        const landSlope = sampleSlope(player.pos.x, player.pos.z);
        if (landSlope.cos < SLOPE_MIN_COS) {
          const len = Math.hypot(landSlope.gx, landSlope.gz);
          if (len > 1e-4) {
            player.vel.x -= (landSlope.gx / len) * 3.2 * dt;
            player.vel.z -= (landSlope.gz / len) * 3.2 * dt;
          }
        }
      } else {
        player.onGround = false;
      }
    }
    // Hard clamp to exact rendered surface (never sink into slopes/roads).
    const exactGround = (typeof terrain.heightAtExact === 'function')
      ? terrain.heightAtExact(player.pos.x, player.pos.z)
      : ground;
    const finalGround = exactGround > ground ? exactGround : ground;
    if (player.feetY < finalGround) {
      player.feetY = finalGround;
      if (player.vel.y < 0) player.vel.y = 0;
      player.onGround = true;
    }
    player.pos.y = player.feetY + lerp(PHYSICS.eyeHeight, PHYSICS.playerHeight * 0.56, player.crouchBlend);
    player.moveSpeed = Math.hypot(player.vel.x, player.vel.z);
    const surfaceKingdom = getKingdomAt(player.pos.x, player.pos.z);
    const surfaceId = surfaceKingdom ? surfaceKingdom.id : '';
    player.surface = floorSurface ||
      (surfaceId === 'varion' ? 'snow'
        : surfaceId === 'zahir' ? 'sand'
        : surfaceId === 'arcadia' ? 'stone' : 'grass');
    resolvePose();
    updateAvatar(dt);
  }

  function resolvePose() {
    if (player.ridingCarpet) { player.pose = 'idle'; return; }
    if (player.hurtTimer > 0) { player.pose = 'hit'; return; }
    if (player.attack) { player.pose = player.attack.type === 'heavy' ? 'attack_heavy' : 'attack_light'; return; }
    if (player.dodgeTimer > 0) { player.pose = 'dodge'; return; }
    if (player.parryWindow > 0) { player.pose = 'parry'; return; }
    if (player.inWater) { player.pose = 'swim'; return; }
    if (player.sailing) { player.pose = 'idle'; return; }
    if (!player.onGround) { player.pose = player.vel.y > 0.5 ? 'jump' : 'fall'; return; }
    if (player.moveSpeed > 5.2) { player.pose = 'sprint'; return; }
    if (player.moveSpeed > 0.25) { player.pose = 'walk'; return; }
    if (player.interactCooldown > 0.05) { player.pose = 'interact'; return; }
    player.pose = 'idle';
  }

  function updateAvatar(dt) {
    if (!player.avatar || !player.rig) return;
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    player.avatar.position.set(player.pos.x, player.feetY + (player.ridingCarpet ? carpetBob : 0), player.pos.z);
    let faceYaw;
    if (player.ridingCarpet) {
      faceYaw = Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw));
    } else if (player.lockOn && player.lockTarget) {
      const tp = player.lockTarget.position || player.lockTarget.pos;
      faceYaw = Math.atan2(tp.x - player.pos.x, tp.z - player.pos.z);
    } else if (player.moveSpeed > 0.4) {
      faceYaw = Math.atan2(player.lastMoveDir.x, player.lastMoveDir.z);
    } else {
      faceYaw = Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw));
    }
    setRigFacing(player.rig, faceYaw, dt, 10);
    ANIM_STATE.time = player.animTime;
    ANIM_STATE.pose = player.pose;
    ANIM_STATE.moveSpeed = player.ridingCarpet ? 0 : player.moveSpeed;
    ANIM_STATE.grounded = player.onGround || player.sailing || player.ridingCarpet;
    ANIM_STATE.inWater = player.inWater;
    ANIM_STATE.attackPhase = player.attack ? player.attack.phase : 0;
    animateRig(player.rig, dt, ANIM_STATE);
    if (player.avatar._kbsBaseScaleX === undefined) {
      player.avatar._kbsBaseScaleX = player.avatar.scale.x;
      player.avatar._kbsBaseScaleY = player.avatar.scale.y;
      player.avatar._kbsBaseScaleZ = player.avatar.scale.z;
    }
    const _cb = player.crouchBlend || 0;
    player.avatar.scale.set(
      player.avatar._kbsBaseScaleX * (1 + _cb * 0.08),
      player.avatar._kbsBaseScaleY * (1 - _cb * 0.34),
      player.avatar._kbsBaseScaleZ * (1 + _cb * 0.08)
    );
  }

  // Segment-vs-AABB slab test: returns entry t in [0,1] or -1.
  function segmentBoxT(ox, oy, oz, dx, dy, dz, c) {
    let tMin = 0;
    let tMax = 1;
    const invX = dx !== 0 ? 1 / dx : 0;
    let t1 = (c.minX - ox) * invX;
    let t2 = (c.maxX - ox) * invX;
    if (invX === 0) {
      if (ox < c.minX || ox > c.maxX) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    const invY = dy !== 0 ? 1 / dy : 0;
    t1 = (c.minY - oy) * invY;
    t2 = (c.maxY - oy) * invY;
    if (invY === 0) {
      if (oy < c.minY || oy > c.maxY) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    const invZ = dz !== 0 ? 1 / dz : 0;
    t1 = (c.minZ - oz) * invZ;
    t2 = (c.maxZ - oz) * invZ;
    if (invZ === 0) {
      if (oz < c.minZ || oz > c.maxZ) return -1;
    } else {
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
    return tMin;
  }

  function adjustZoom(deltaY) {
    if (!Number.isFinite(deltaY)) return;
    player.desiredCamDist = clamp(
      (player.desiredCamDist || CAMERA.distance) + deltaY * CAMERA.zoomSpeed,
      CAMERA.minDistance,
      CAMERA.maxDistance
    );
  }

  function updateCamera(dt, cameraRef, terrainRef) {
    dt = clamp(dt || 0, 0, PHYSICS.maxDt);
    const terrainNow = terrainRef || terrain;

    // Auto-clear invalid/out-of-range lock target & smoothly steer camera toward locked enemy
    if (player.lockOn && !player.ridingCarpet) {
      const lt = player.lockTarget;
      const tp = lt && (lt.position || lt.pos);
      if (!lt || lt.alive === false || lt.dead || !tp || tp.distanceTo(player.pos) > COMBAT.lockOnRange * 1.35) {
        player.lockOn = false;
        player.lockTarget = null;
      } else {
        const ldx = tp.x - player.pos.x;
        const ldz = tp.z - player.pos.z;
        if (ldx * ldx + ldz * ldz > 0.25) {
          const desiredYaw = Math.atan2(ldx, -ldz);
          let diff = desiredYaw - player.yaw;
          diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          player.yaw += diff * clamp(dt * 7.5, 0, 1);
        }
        const horiz = Math.max(2.2, Math.hypot(ldx, ldz));
        const desiredPitch = clamp(Math.atan2((tp.y + 1.25) - (player.feetY + CAMERA.height), horiz) - 0.14, -0.55, 0.35);
        player.pitch = lerp(player.pitch, desiredPitch, clamp(dt * 5.0, 0, 1));
      }
    }

    const baseDist = player.desiredCamDist || CAMERA.distance;
    const targetDist = player.ridingCarpet
      ? baseDist + 3.2
      : (player.lockOn ? Math.max(CAMERA.minDistance, baseDist * 0.90) : baseDist);
    player.camDistance = lerp(player.camDistance, targetDist, clamp(dt * 6, 0, 1));

    const cp = Math.cos(player.pitch);
    const sp = Math.sin(player.pitch);
    SCRATCH_FWD.set(Math.sin(player.yaw) * cp, sp, -Math.cos(player.yaw) * cp).normalize();
    SCRATCH_RIGHT.set(Math.cos(player.yaw), 0, Math.sin(player.yaw));
    SCRATCH_CAM_PIVOT.set(
      player.pos.x,
      player.feetY + CAMERA.height - (player.crouchBlend || 0) * 0.68 + (player.ridingCarpet ? 0.55 : 0),
      player.pos.z
    );
    if (player.lockOn && player.lockTarget) {
      const tp = player.lockTarget.position || player.lockTarget.pos;
      SCRATCH_CAM_PIVOT.y = lerp(
        SCRATCH_CAM_PIVOT.y,
        (player.feetY + (tp.y || player.feetY + 1.2)) * 0.5 + 0.85,
        0.25
      );
    }

    SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT)
      .addScaledVector(SCRATCH_FWD, -player.camDistance)
      .addScaledVector(SCRATCH_RIGHT, CAMERA.shoulderOffset);
    SCRATCH_CAM_POS.y += 0.35;

    const camGroundY = terrainNow.heightAt(SCRATCH_CAM_POS.x, SCRATCH_CAM_POS.z);
    const minY = (player.ridingCarpet ? Math.max(camGroundY, WORLD.seaLevel) : camGroundY) + 1.1;
    if (SCRATCH_CAM_POS.y < minY) SCRATCH_CAM_POS.y = minY;

    // Pull the spring arm in immediately when a static collider blocks the pivot->camera line.
    let wallBlocked = false;
    if (spatialHash3D) {
      const dx = SCRATCH_CAM_POS.x - SCRATCH_CAM_PIVOT.x;
      const dy = SCRATCH_CAM_POS.y - SCRATCH_CAM_PIVOT.y;
      const dz = SCRATCH_CAM_POS.z - SCRATCH_CAM_PIVOT.z;
      const minX = Math.min(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_POS.x) - 0.5;
      const maxX = Math.max(SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_POS.x) + 0.5;
      const minYBox = Math.min(SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_POS.y) - 0.5;
      const maxYBox = Math.max(SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_POS.y) + 0.5;
      const minZ = Math.min(SCRATCH_CAM_PIVOT.z, SCRATCH_CAM_POS.z) - 0.5;
      const maxZ = Math.max(SCRATCH_CAM_PIVOT.z, SCRATCH_CAM_POS.z) + 0.5;
      const list = spatialHash3D.queryBox(minX, minYBox, minZ, maxX, maxYBox, maxZ, COLLIDER_SCRATCH);
      let bestT = 1;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || c.active === false) continue;
        const t = segmentBoxT(
          SCRATCH_CAM_PIVOT.x, SCRATCH_CAM_PIVOT.y, SCRATCH_CAM_PIVOT.z,
          dx, dy, dz, c
        );
        if (t > 0.04 && t < bestT) bestT = t;
      }
      if (bestT < 1) {
        wallBlocked = true;
        SCRATCH_CAM_POS.copy(SCRATCH_CAM_PIVOT).addScaledVector(
          SCRATCH_MOVE.set(dx, dy, dz), Math.max(0.14, bestT - 0.12)
        );
        const camMinY = terrainNow.heightAt(SCRATCH_CAM_POS.x, SCRATCH_CAM_POS.z) + 1.0;
        if (SCRATCH_CAM_POS.y < camMinY) SCRATCH_CAM_POS.y = camMinY;
      }
    }

    if (player.camShake > 0) {
      player.camShake = Math.max(0, player.camShake - dt * 1.8);
      const s = player.camShake * 0.12;
      SCRATCH_CAM_POS.x += Math.sin(player.animTime * 40) * s;
      SCRATCH_CAM_POS.y += Math.cos(player.animTime * 35) * s;
    }

    // Fast snap inward on wall hit (prevents clipping), smooth ease back outward
    cameraRef.position.lerp(SCRATCH_CAM_POS, wallBlocked ? clamp(dt * 30, 0, 1) : clamp(dt * 10, 0, 1));
    SCRATCH_LOOK.copy(SCRATCH_CAM_PIVOT).addScaledVector(SCRATCH_FWD, 18);
    cameraRef.lookAt(SCRATCH_LOOK);
  }

  function getAttackHitbox(outPos, outRadius) {
    if (!player.attack) return null;
    const a = player.attack;
    if (a.timer < a.hitStart || a.timer > a.hitEnd || a.didHit) return null;
    getPlanarForward(SCRATCH_FWD);
    outPos.copy(player.pos).addScaledVector(SCRATCH_FWD, a.range * 0.55);
    outPos.y = player.feetY + 1.1;
    outRadius.value = a.radius;
    return a;
  }

  function markAttackHit() { if (player.attack) player.attack.didHit = true; }

  function dispose() {
    if (player.rig) disposeRig(player.rig);
    scene.remove(skiffGroup);
    hull.geometry.dispose();
    deck.geometry.dispose();
    mast.geometry.dispose();
    sail.geometry.dispose();
    bow.geometry.dispose();
    hullMat.dispose();
    trimMat.dispose();
    sailMat.dispose();
    scene.remove(carpetGroup);
    const geos = new Set();
    const mats = new Set();
    carpetGroup.traverse((obj) => {
      if (obj.geometry) geos.add(obj.geometry);
      if (obj.material) mats.add(obj.material);
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    carpetTex.dispose();
    auraGlowTex.dispose();
  }

  return {
    player,
    setRig,
    setSailing,
    setCarpetRiding,
    snapToTerrain,
    teleportTo,
    update,
    updateCamera,
    adjustZoom,
    setLookDelta,
    setLookFromPad,
    beginDodge,
    beginAttack,
    beginParry,
    applyDamage,
    canInteract,
    consumeInteract,
    getForward,
    getPlanarForward,
    getAttackHitbox,
    markAttackHit,
    dispose
  };
}
