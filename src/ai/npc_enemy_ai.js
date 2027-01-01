// ============================================================================
// src/ai/npc_enemy_ai.js — Companions, Landmark NPCs, Enemies & Boss AI
// Formation-following companions, grounded interactive NPCs, patrolling Shadow
// Stalkers, the Guardian of Silence boss, and the AI director.
// 100% procedural rigs/animation; zero per-frame allocations in update loops.
// ============================================================================

import * as THREE from 'three';
import { clamp, lerp } from '../core/math_noise.js';
import { animateRig, createCharacterRig, disposeRig, setRigFacing } from '../gameplay/character_rigs.js';
import { t } from '../data/locale_ar.js';

const TMP_A = new THREE.Vector3();
const TMP_B = new THREE.Vector3();
const TMP_C = new THREE.Vector3();
const TMP_D = new THREE.Vector3();
const SCRATCH_NPC = new THREE.Vector3();
const ANIM_STATE = {
  time: 0, pose: 'idle', moveSpeed: 0,
  grounded: true, inWater: false, attackPhase: 0, stealth: false
};

const NPC_NAME_KEYS = Object.freeze({
  rayan_workshop: 'char_rayan',
  abu_salim: 'char_abu_salim',
  sage_idris: 'char_idris',
  burhan: 'char_burhan',
  karim_observatory: 'char_karim',
  captain_tariq: 'char_tariq',
  dana_loft: 'char_dana',
  oren_chamber: 'char_oren',
  nader_cottage: 'char_nader',
  char_rayan: 'char_rayan',
  char_abu_salim: 'char_abu_salim',
  char_idris: 'char_idris',
  char_burhan: 'char_burhan',
  char_karim: 'char_karim',
  char_tariq: 'char_tariq',
  char_dana: 'char_dana',
  char_silence: 'char_silence'
});

function dist2D(a, b) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function moveTowards(pos, target, speed, dt) {
  TMP_A.copy(target).sub(pos);
  TMP_A.y = 0;
  const d = TMP_A.length();
  if (d < 0.0001) return 0;
  TMP_A.multiplyScalar(1 / d);
  const step = Math.min(d, speed * dt);
  pos.x += TMP_A.x * step;
  pos.z += TMP_A.z * step;
  return d - step;
}

function faceTowards(rig, targetPos, dt, turnSpeed = 8) {
  if (!rig || !rig.root) return;
  const dx = targetPos.x - rig.root.position.x;
  const dz = targetPos.z - rig.root.position.z;
  if (dx * dx + dz * dz < 0.0001) return;
  setRigFacing(rig, Math.atan2(dx, dz), dt, turnSpeed);
}

function groundSnap(pos, terrain) {
  const g = terrain.heightAt(pos.x, pos.z);
  pos.y = g;
  return g;
}

function setAnimState(time, pose, moveSpeed, attackPhase = 0) {
  ANIM_STATE.time = time;
  ANIM_STATE.pose = pose;
  ANIM_STATE.moveSpeed = moveSpeed;
  ANIM_STATE.attackPhase = attackPhase;
  ANIM_STATE.grounded = true;
  ANIM_STATE.inWater = false;
  ANIM_STATE.stealth = false;
  return ANIM_STATE;
}

// ---------------- Companion AI ----------------
export function createCompanion({ type, textures, terrain, scene, offset = new THREE.Vector3(-1.4, 0, 1.2) }) {
  const rig = createCharacterRig(type, textures);
  scene.add(rig.root);
  const actor = {
    type,
    rig,
    position: rig.root.position,
    velocity: new THREE.Vector3(),
    alive: true,
    radius: 0.5,
    state: 'follow',
    animTime: Math.random() * 10,
    pose: 'idle',
    moveSpeed: 0,
    groundY: 0,
    offset: offset.clone(),
    talkCooldown: 0
  };
  groundSnap(actor.position, terrain);

  function update(dt, playerPos, playerYaw, playerMoveSpeed) {
    dt = clamp(dt || 0, 0, 0.05);
    actor.animTime += dt;
    actor.talkCooldown = Math.max(0, actor.talkCooldown - dt);
    // Rotate formation offset into world space around the player's heading.
    const c = Math.cos(playerYaw), s = Math.sin(playerYaw);
    const ox = actor.offset.x * c - actor.offset.z * s;
    const oz = actor.offset.x * s + actor.offset.z * c;
    TMP_D.set(playerPos.x + ox, 0, playerPos.z + oz);

    const d = dist2D(actor.position, TMP_D);
    let speed = 0;
    if (d > 2.2) {
      speed = clamp(d * 1.8, 2.0, playerMoveSpeed > 6 ? 8.4 : 5.2);
      moveTowards(actor.position, TMP_D, speed, dt);
      faceTowards(rig, TMP_D, dt, 9);
      actor.pose = speed > 6.2 ? 'sprint' : 'walk';
    } else if (d > 0.8) {
      speed = 1.5;
      moveTowards(actor.position, TMP_D, speed, dt);
      faceTowards(rig, TMP_D, dt, 8);
      actor.pose = 'walk';
    } else {
      TMP_D.set(
        playerPos.x + Math.sin(playerYaw) * 2,
        0,
        playerPos.z - Math.cos(playerYaw) * 2
      );
      faceTowards(rig, TMP_D, dt, 4);
      actor.pose = 'idle';
    }
    // Teleport silently if stranded far behind (Section 7.1).
    if (d > 35) {
      actor.position.set(TMP_D.x, 0, TMP_D.z);
    }
    groundSnap(actor.position, terrain);
    actor.moveSpeed = speed;
    animateRig(rig, dt, setAnimState(actor.animTime, actor.pose, speed));
  }

  actor.update = update;
  return actor;
}

// ---------------- Interactive NPC ----------------
export function createNpc({ id, nameKey, rigType, textures, terrain, scene, pos, yaw = 0, radius = 1.6, idlePose = 'idle' }) {
  const rig = createCharacterRig(rigType, textures);
  rig.root.position.copy(pos);
  rig.root.rotation.y = yaw;
  scene.add(rig.root);
  groundSnap(rig.root.position, terrain);
  return {
    id, nameKey, rig, type: rigType,
    position: rig.root.position,
    alive: true,
    radius,
    yaw,
    animTime: Math.random() * 10,
    pose: idlePose,
    moveSpeed: 0,
    interactRadius: radius + 1.2,
    update(dt, playerPos) {
      dt = clamp(dt || 0, 0, 0.05);
      this.animTime += dt;
      if (dist2D(this.position, playerPos) < 4.5) faceTowards(rig, playerPos, dt, 2.5);
      animateRig(rig, dt, setAnimState(this.animTime, this.pose, 0));
    }
  };
}

function pickPatrolPoint(out, origin, radius, terrain) {
  const a = Math.random() * Math.PI * 2;
  const r = radius * (0.3 + Math.random() * 0.7);
  const x = origin.x + Math.cos(a) * r;
  const z = origin.z + Math.sin(a) * r;
  out.set(x, terrain.heightAt(x, z), z);
}

export function createEnemy({ type = 'shadow_stalker', textures, terrain, scene, pos, patrolRadius = 10 }) {
  const rig = createCharacterRig(type === 'guardian' ? 'guardian' : 'shadow_stalker', textures);
  rig.root.position.copy(pos);
  groundSnap(rig.root.position, terrain);
  scene.add(rig.root);

  const isBoss = type === 'guardian';
  const actor = {
    type,
    rig,
    position: rig.root.position,
    velocity: new THREE.Vector3(),
    alive: true,
    dead: false,
    radius: isBoss ? 0.8 : 0.65,
    health: isBoss ? 260 : 70,
    maxHealth: isBoss ? 260 : 70,
    damage: isBoss ? 18 : 10,
    state: 'patrol',
    stateTimer: 0,
    animTime: Math.random() * 10,
    pose: 'idle',
    moveSpeed: 0,
    home: pos.clone(),
    patrolTarget: new THREE.Vector3(),
    patrolRadius,
    aggroRange: isBoss ? 14 : 12,
    attackRange: isBoss ? 2.6 : 1.9,
    strikeCooldown: 0,
    staggerTimer: 0,
    telegraphDuration: isBoss ? 0.7 : 0.55,
    strikeDuration: isBoss ? 0.35 : 0.28,
    recoverDuration: isBoss ? 0.8 : 0.7,
    didStrike: false,
    flashTimer: 0,
    nameKey: isBoss ? 'char_silence' : null,
    isBoss
  };
  pickPatrolPoint(actor.patrolTarget, pos, patrolRadius, terrain);

  function setState(s, timer = 0) { actor.state = s; actor.stateTimer = timer; }

  function takeDamage(amount, sourcePos, opts) {
    if (!actor.alive || actor.dead) return;
    actor.health = Math.max(0, actor.health - amount);
    actor.flashTimer = 0.12;
    if (sourcePos) {
      TMP_A.copy(actor.position).sub(sourcePos).setY(0);
      if (TMP_A.lengthSq() > 0.0001) {
        TMP_A.normalize();
        const push = opts && opts.stagger ? 0.8 : 0.35;
        actor.position.x += TMP_A.x * push;
        actor.position.z += TMP_A.z * push;
      }
    }
    if (actor.health <= 0) {
      actor.alive = false;
      actor.dead = true;
      setState('dead', 2.0);
      actor.pose = 'death';
      return;
    }
    if ((opts && opts.stagger) || actor.state === 'telegraph') {
      setState('stagger', (opts && opts.stagger) || 0.35);
      actor.pose = 'hit';
    }
  }

  function onParried() {
    if (!actor.alive) return;
    setState('stagger', 1.0);
    actor.pose = 'hit';
  }

  actor.takeDamage = takeDamage;
  actor.onParried = onParried;
  actor.update = update;

  function update(dt, player, combat) {
    dt = clamp(dt || 0, 0, 0.05);
    actor.animTime += dt;
    actor.strikeCooldown = Math.max(0, actor.strikeCooldown - dt);
    actor.flashTimer = Math.max(0, actor.flashTimer - dt);
    let attackPhase = 0;

    if (actor.dead) {
      actor.stateTimer -= dt;
      actor.pose = 'death';
      // GLTF rigs play the bound Death clip in place: never tip rig.root or sink
      // external meshes. Only hide once the one-shot death animation has finished.
      rig.root.position.y = groundSnap(actor.position, terrain);
      animateRig(rig, dt, setAnimState(actor.animTime, 'death', 0));
      if (actor.stateTimer <= 0) rig.root.visible = false;
      return;
    }

    const px = player.pos.x, pz = player.pos.z;
    const ax = actor.position.x, az = actor.position.z;
    const dist = Math.sqrt((px - ax) * (px - ax) + (pz - az) * (pz - az));
    const playerAlive = (player.health || 0) > 0;

    if (actor.state === 'stagger') {
      actor.stateTimer -= dt;
      actor.pose = 'hit';
      actor.moveSpeed = 0;
      if (actor.stateTimer <= 0) setState('chase', 0);
    } else if (actor.state === 'telegraph') {
      actor.stateTimer -= dt;
      attackPhase = clamp(1 - actor.stateTimer / actor.telegraphDuration, 0, 0.42);
      faceTowards(rig, player.pos, dt, 6);
      actor.pose = 'attack_heavy';
      actor.moveSpeed = 0;
      if (actor.stateTimer <= 0) {
        setState('strike', actor.strikeDuration);
        actor.didStrike = false;
        actor.pose = 'attack_light';
      }
    } else if (actor.state === 'strike') {
      actor.stateTimer -= dt;
      attackPhase = clamp(0.42 + (1 - actor.stateTimer / actor.strikeDuration) * 0.58, 0.42, 1);
      faceTowards(rig, player.pos, dt, 4);
      TMP_D.copy(player.pos).sub(actor.position).setY(0);
      if (TMP_D.lengthSq() > 0.001) {
        TMP_D.normalize();
        actor.position.x += TMP_D.x * dt * (isBoss ? 2.8 : 2.2);
        actor.position.z += TMP_D.z * dt * (isBoss ? 2.8 : 2.2);
      }
      actor.pose = 'attack_light';
      actor.moveSpeed = 2.2;
      const strikeProgress = 1 - (actor.stateTimer / Math.max(actor.strikeDuration, 0.001));
      if (!actor.didStrike && strikeProgress > 0.35 && strikeProgress < 0.8 && dist < actor.attackRange + 0.7) {
        actor.didStrike = true;
        if (combat && combat.onEnemyAttack) combat.onEnemyAttack(actor, actor.damage);
      }
      if (actor.stateTimer <= 0) setState('recover', actor.recoverDuration);
    } else if (actor.state === 'recover') {
      actor.stateTimer -= dt;
      actor.pose = 'idle';
      actor.moveSpeed = 0;
      faceTowards(rig, player.pos, dt, 2);
      if (actor.stateTimer <= 0) setState(dist < actor.aggroRange * 1.3 ? 'chase' : 'patrol', 0);
    } else if (playerAlive && dist < actor.aggroRange) {
      setState('chase', 0);
      if (dist > actor.attackRange) {
        TMP_D.copy(player.pos);
        moveTowards(actor.position, TMP_D, isBoss ? 4.2 : 3.6, dt);
        faceTowards(rig, player.pos, dt, 8);
        actor.pose = 'walk';
        actor.moveSpeed = isBoss ? 4.2 : 3.6;
      } else {
        actor.moveSpeed = 0;
        faceTowards(rig, player.pos, dt, 8);
        if (actor.strikeCooldown <= 0) {
          setState('telegraph', actor.telegraphDuration);
          actor.strikeCooldown = isBoss ? 1.4 : 1.8;
          actor.pose = 'attack_heavy';
        } else {
          actor.pose = 'idle';
        }
      }
    } else {
      actor.state = 'patrol';
      const dPatrol = dist2D(actor.position, actor.patrolTarget);
      if (dPatrol < 0.8) {
        pickPatrolPoint(actor.patrolTarget, actor.home, actor.patrolRadius, terrain);
      } else {
        moveTowards(actor.position, actor.patrolTarget, 1.4, dt);
        faceTowards(rig, actor.patrolTarget, dt, 3);
        actor.pose = 'walk';
        actor.moveSpeed = 1.4;
      }
    }

    groundSnap(actor.position, terrain);
    const s = rig.stealthMaterials;
    if (s) {
      const p = actor.state === 'patrol' ? 0.28 : 1.0;
      for (let i = 0; i < s.length; i++) s[i].emissiveIntensity = p;
    }
    ANIM_STATE.stealth = actor.state === 'patrol';
    animateRig(rig, dt, setAnimState(actor.animTime, actor.pose, actor.moveSpeed, attackPhase));
  }

  return actor;
}

export function createAIDirector({ scene, terrain, textures, architecture, combat, onToast, onLianHeal, onSupportSfx }) {
  const companions = [];
  const npcs = [];
  const enemies = [];
  let currentPrompt = '';
  let promptNpc = null;
  let promptTimer = 0;
  let rayanActive = false;
  let lianActive = false;
  void architecture;

  // Landmark NPCs positioned beside their architecture interactables.
  const rayanNpc = createNpc({
    id: 'rayan_workshop', nameKey: 'char_rayan', rigType: 'rayan',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1263.8, 0, -297.9), yaw: -0.6, radius: 1.8
  });
  npcs.push(rayanNpc);
  npcs.push(createNpc({
    id: 'abu_salim', nameKey: 'char_abu_salim', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1148, 0, -254.6), yaw: -0.2, radius: 2.0
  }));
  npcs.push(createNpc({
    id: 'sage_idris', nameKey: 'char_idris', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(-860, 0, 392.6), yaw: 2.8, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'burhan', nameKey: 'char_burhan', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(231, 0, -974), yaw: 1.1, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'karim_observatory', nameKey: 'char_karim', rigType: 'abu_salim',
    textures, terrain, scene,
    pos: new THREE.Vector3(1146, 0, 302), yaw: -1.4, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'captain_tariq', nameKey: 'char_tariq', rigType: 'rayan',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1012, 0, 1168), yaw: 2.2, radius: 1.8
  }));
  npcs.push(createNpc({
    id: 'dana_loft', nameKey: 'char_dana', rigType: 'lian',
    textures, terrain, scene,
    pos: new THREE.Vector3(-1110, 0, 1119.2), yaw: -2.4, radius: 1.8
  }));

  // Companions: Rayan & Lian follow Nader once met.
  const rayan = createCompanion({
    type: 'rayan', textures, terrain, scene,
    offset: new THREE.Vector3(-1.6, 0, 1.4)
  });
  const lian = createCompanion({
    type: 'lian', textures, terrain, scene,
    offset: new THREE.Vector3(1.6, 0, 1.8)
  });
  rayan.rig.root.visible = false;
  lian.rig.root.visible = false;
  companions.push(rayan, lian);

  // Enemies & boss at Act 1/3 landmarks.
  const stalkerSpawns = [
    { x: -700, z: -180 }, { x: -560, z: -130 }, { x: -940, z: -110 },
    { x: -1160, z: 100 }, { x: -180, z: -1240 }, { x: 610, z: -1250 },
    // Two eastern Ash Village scouts, clear of cottages and fixed NPC spots.
    { x: -1105, z: -315 }, { x: -1055, z: -285 },
    // KBS_ROAD_PATROLS_V1: 6 light inter-kingdom road patrols (clear of village, campfires, NPCs & oren_chamber)
    { x: -520, z: -180 },  // Elora -> Arcadia bridge road
    { x: -1140, z: -80 },  // Ash Village -> Clocktower road
    { x: 120, z: -420 },   // Arcadia -> Varion lower pass
    { x: 420, z: -1040 },  // Arcadia -> Varion upper pass
    { x: 560, z: 240 },    // Arcadia -> Zahir desert road
    { x: -520, z: 420 }    // Arcadia -> Miravel coastal road
  ];
  for (let i = 0; i < stalkerSpawns.length; i++) {
    const s = stalkerSpawns[i];
    enemies.push(createEnemy({
      type: 'shadow_stalker', textures, terrain, scene,
      pos: new THREE.Vector3(s.x, terrain.heightAt(s.x, s.z), s.z), patrolRadius: 9
    }));
  }
  // Guardian of Silence relocated to Varion Citadel courtyard (q_silence / oren_chamber area).
  const gx = 639, gz = -1282; // Open Varion Citadel central plaza (clear of Grand Hall & Oren shrine)
  enemies.push(createEnemy({
    type: 'guardian', textures, terrain, scene,
    pos: new THREE.Vector3(gx, terrain.heightAt(gx, gz), gz), patrolRadius: 5
  }));


  // KBS_KINGDOM_CROWD_V1_START
  // Living kingdom citizens, patrolling guards, merchants, sailors & scholars
  // Distance-culled (>120m paused, >185m hidden) with zero per-frame allocations.
  const _kbsCrowdOwnedMats = [];
  const _kbsCrowdOwnedGeos = [];
  const _kbsCrowdMatCache = new Map();
  const _kbsGuardGeos = {
    helmDome: new THREE.SphereGeometry(0.205, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmRim: new THREE.CylinderGeometry(0.215, 0.225, 0.05, 10),
    crest: new THREE.BoxGeometry(0.055, 0.19, 0.28),
    pauldron: new THREE.BoxGeometry(0.18, 0.13, 0.24),
    spearShaft: new THREE.CylinderGeometry(0.022, 0.024, 2.35, 6),
    spearTip: new THREE.ConeGeometry(0.068, 0.34, 4),
    pennant: new THREE.BoxGeometry(0.025, 0.34, 0.20),
    shield: new THREE.BoxGeometry(0.07, 0.56, 0.40),
    shieldBoss: new THREE.SphereGeometry(0.07, 8, 6)
  };
  for (const g of Object.values(_kbsGuardGeos)) _kbsCrowdOwnedGeos.push(g);
  function _getCachedCrowdMat(key, factory) {
    let m = _kbsCrowdMatCache.get(key);
    if (!m) {
      m = factory();
      _kbsCrowdMatCache.set(key, m);
      _kbsCrowdOwnedMats.push(m);
    }
    return m;
  }
  const _kbsCrowdTarget = new THREE.Vector3();

  const _kbsKingdomPalettes = {
    varion:  { primary: 0x1d4b78, secondary: 0x7398bd, accent: 0x8be2ff, armor: 0x3b485c },
    zahir:   { primary: 0xa82e2b, secondary: 0xd9b26a, accent: 0xf5cc6c, armor: 0x9c7442 },
    miravel: { primary: 0x1b4569, secondary: 0xdce4ec, accent: 0x62d9f5, armor: 0x2f5370 },
    arcadia: { primary: 0xd8d3e8, secondary: 0xdcb45a, accent: 0x7ef2ff, armor: 0xc2b8d6 },
    elora:   { primary: 0x2f5443, secondary: 0x7a593d, accent: 0xdcb66a, armor: 0x45565e }
  };

  const _kbsLines = {
    npc_varion_guard: [
      'رياح فاريون قارصة اليوم، لكن بوابة القلعة مفتوحة للضيوف.',
      'الحراس يراقبون القمم منذ سقوط الظلال الأولى.',
      'إن دخلت قاعة الحراس فاحترم الصمت القديم.'
    ],
    npc_varion_citizen: [
      'أخيراً هدأت العاصفة الثلجية فوق الساحة!',
      'دفء المشاعل هو كل ما يبقينا صامدين في هذا البرد.',
      'سمعت أن مسافراً من إيلورا وصل إلى قلعة الحراس.'
    ],
    npc_zahir_guard: [
      'شمس زاهير لا تنطفئ، ونحن نحرس مسلّاتها ليلاً ونهاراً.',
      'المعبد الشمسي مفتوح أمامك، تأمّل نقوشه الذهبية.',
      'احذر رمال الوادي خارج الساحة، فطرقها خادعة.'
    ],
    npc_zahir_merchant: [
      'أجود التوابل والحرير القرمزي من قلب المدينة الغارقة!',
      'القوافل عادت أخيراً إلى ساحة الشمس بعد سنوات طويلة.',
      'إن كنت تبحث عن أسرار زاهير، ابدأ من المعبد المدرّج.'
    ],
    npc_miravel_guard: [
      'منارة اللهب الأزرق تهدي كل السفن العائدة للميناء.',
      'الأمواج هادئة اليوم، والساحة عامرة بالبحّارة.',
      'أهلاً بك في ميرافيل، جوهرة الساحل الغربي.'
    ],
    npc_miravel_sailor: [
      'السفينة التي لا تغرق تلوح في الأفق البعيد كل مساء.',
      'ريحة البحر والفوانيس الزرقاء لا تُضاهى بأي مملكة.',
      'القوارب جاهزة للإبحار متى ما استدعانا القبطان طارق.'
    ],
    npc_arcadia_sentinel: [
      'مرحباً بك في ساحة أركاديا، قلب الممالك الخمس.',
      'الحلقات الفلكية فوقنا لم تتوقف عن الدوران منذ قرون.',
      'الأقواس الأربع مفتوحة؛ اتجه شمالاً نحو قدس البوابة الخامسة.'
    ],
    npc_arcadia_scholar: [
      'كل حلقة ذهبية في السماء تقيس نبضاً من نبضات الزمن.',
      'المخطوطات في الأرشيف الأعظم تتحدث عن العالم السادس.',
      'عجيب كيف تتناغم أركاديا مع ضوء الفجر والغسق.'
    ],
    npc_elora_villager: [
      'عادت الحياة إلى طرقات إيلورا منذ عودتك يا نادر.',
      'رائحة الخشب والدخان في القرية تبعث الطمأنينة.',
      'انتبه لنفسك إن عبرت الغابة الشرقية نحو الكهف.'
    ],
    npc_elora_keeper: [
      'عقارب برج الساعة تدور بانتظام، لكن الجرس الخامس يحمل السر.',
      'اقرع الأجراس حول الساحة واستمع لصدى الشلال.',
      'هذا البرج أقدم من كل بيوت قرية الرماد.'
    ],
    npc_elora_scholar: [
      'كل كتاب على هذه الرفوف يحفظ ذكرى منسية لعابر قديم.',
      'الحكيم إدريس ينتظرك عند منصّة الذكريات في الوسط.',
      'انظر إلى كرات الضوء تحت القبة، إنها أصداء الماضي.'
    ]
  };

  // KBS_GUARD_SILHOUETTE_V1: Shared per-kingdom materials + distinct guard armor/crest/spear/shield
  function tintCrowdRig(rig, kingdom, isGuard, seedIdx) {
    const pal = _kbsKingdomPalettes[kingdom] || _kbsKingdomPalettes.elora;
    const scaleVar = (isGuard ? 1.04 : 0.94) + ((seedIdx * 37) % (isGuard ? 7 : 13)) * 0.01;
    rig.root.scale.multiplyScalar(scaleVar);
    let partIdx = 0;
    rig.root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const nm = String(obj.name || '').toLowerCase();
      // Remove Nader's signature hood, Five-Eyed Pendant, and Twilight Blade from kingdom guards
      if (isGuard && /hood|pendant|fiveeyed|blade|sword|sheath|scabbard/.test(nm)) {
        obj.visible = false;
        return;
      }
      if (/head|face|eye|hair|beard|skin|hand|blade|sword|metal/.test(nm)) return;
      const orig = obj.material;
      if (!orig.color) return;
      const hsl = { h: 0, s: 0, l: 0 };
      orig.color.getHSL(hsl);
      if (hsl.h > 0.04 && hsl.h < 0.13 && hsl.l > 0.55 && hsl.s < 0.65) return;

      const slot = isGuard ? (partIdx % 3) : (partIdx % 2);
      const cacheKey = `${kingdom}_${isGuard ? 'g' : 'c'}_${slot}_${orig.map ? 'm' : 'n'}`;
      obj.material = _getCachedCrowdMat(cacheKey, () => {
        const mat = orig.clone();
        const pick = isGuard
          ? (slot === 0 ? pal.armor : (slot === 1 ? pal.primary : pal.secondary))
          : (slot === 0 ? pal.primary : pal.secondary);
        mat.color.lerp(new THREE.Color(pick), isGuard ? 0.85 : 0.72);
        if (isGuard && slot === 0 && 'metalness' in mat) {
          mat.metalness = Math.max(mat.metalness || 0, 0.58);
          mat.roughness = Math.min(mat.roughness || 0.6, 0.36);
        }
        return mat;
      });
      partIdx++;
    });

    if (isGuard && !rig.externalModel) {
      const armorMat = _getCachedCrowdMat(`${kingdom}_g_metal`, () => new THREE.MeshStandardMaterial({
        color: pal.armor, metalness: 0.72, roughness: 0.30
      }));
      const accentMat = _getCachedCrowdMat(`${kingdom}_g_accent`, () => new THREE.MeshStandardMaterial({
        color: pal.accent, metalness: 0.25, roughness: 0.42
      }));
      const primaryMat = _getCachedCrowdMat(`${kingdom}_g_primary`, () => new THREE.MeshStandardMaterial({
        color: pal.primary, metalness: 0.15, roughness: 0.58
      }));
      const woodMat = _getCachedCrowdMat('shared_spear_wood', () => new THREE.MeshStandardMaterial({
        color: 0x4b3626, metalness: 0.05, roughness: 0.82
      }));
      const steelMat = _getCachedCrowdMat('shared_spear_steel', () => new THREE.MeshStandardMaterial({
        color: 0xc8d2de, metalness: 0.88, roughness: 0.22
      }));

      const head = rig.root.getObjectByName('head');
      if (head) {
        const helm = new THREE.Mesh(_kbsGuardGeos.helmDome, armorMat);
        helm.name = 'guardHelm';
        helm.position.set(0, 0.21, 0);
        head.add(helm);
        const rim = new THREE.Mesh(_kbsGuardGeos.helmRim, accentMat);
        rim.name = 'guardHelmRim';
        rim.position.set(0, 0.215, 0);
        head.add(rim);
        const crest = new THREE.Mesh(_kbsGuardGeos.crest, accentMat);
        crest.name = 'guardCrest';
        crest.position.set(0, 0.40, -0.02);
        head.add(crest);
      }

      const chest = rig.root.getObjectByName('chest');
      if (chest) {
        for (const s of [-1, 1]) {
          const pd = new THREE.Mesh(_kbsGuardGeos.pauldron, armorMat);
          pd.name = s < 0 ? 'guardPauldronL' : 'guardPauldronR';
          pd.position.set(s * 0.28, 0.23, 0);
          pd.rotation.z = s * -0.22;
          chest.add(pd);
        }
        // Upright halberd/spear on guard's right side
        const spearGrp = new THREE.Group();
        spearGrp.name = 'guardSpear';
        spearGrp.position.set(0.36, 0.10, 0.14);
        spearGrp.rotation.x = 0.06;
        const shaft = new THREE.Mesh(_kbsGuardGeos.spearShaft, woodMat);
        shaft.position.y = 0.20;
        spearGrp.add(shaft);
        const tip = new THREE.Mesh(_kbsGuardGeos.spearTip, steelMat);
        tip.position.y = 1.50;
        spearGrp.add(tip);
        const pennant = new THREE.Mesh(_kbsGuardGeos.pennant, primaryMat);
        pennant.position.set(0, 1.15, -0.10);
        spearGrp.add(pennant);
        chest.add(spearGrp);

        // Realm kite shield on guard's left side
        const shGrp = new THREE.Group();
        shGrp.name = 'guardShield';
        shGrp.position.set(-0.34, -0.02, 0.10);
        shGrp.rotation.y = 0.25;
        const shBody = new THREE.Mesh(_kbsGuardGeos.shield, primaryMat);
        shGrp.add(shBody);
        const shBoss = new THREE.Mesh(_kbsGuardGeos.shieldBoss, accentMat);
        shBoss.position.set(-0.04, 0, 0);
        shGrp.add(shBoss);
        chest.add(shGrp);
      }
    }
  }

  function createCrowdNpc({ id, nameKey, rigType, kingdom, isGuard, waypoints, homeX, homeZ, wanderR, speed, seedIdx }) {
    const rig = createCharacterRig(rigType, textures);
    if (isGuard) rig._skipExternalModel = true;
        tintCrowdRig(rig, kingdom, isGuard, seedIdx);
    const startX = waypoints ? waypoints[0][0] : homeX;
    const startZ = waypoints ? waypoints[0][1] : homeZ;
    rig.root.position.set(startX, 0, startZ);
    groundSnap(rig.root.position, terrain);
    scene.add(rig.root);

    let rng = (seedIdx * 1103515245 + 12345) >>> 0;
    const nextRnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

    const lines = _kbsLines[nameKey] || ['أهلاً بك أيها المسافر.'];
    const npc = {
      id,
      nameKey,
      rig,
      type: rigType,
      isAmbientCrowd: true,
      lines,
      lineIdx: seedIdx % lines.length,
      position: rig.root.position,
      alive: true,
      radius: 0.9,
      interactRadius: 3.1,
      yaw: nextRnd() * Math.PI * 2,
      animTime: nextRnd() * 12,
      pose: 'idle',
      moveSpeed: 0,
      waypoints: waypoints || null,
      wpIndex: waypoints ? (seedIdx % waypoints.length) : 0,
      homeX,
      homeZ,
      wanderR: wanderR || 8,
      targetX: startX,
      targetZ: startZ,
      baseSpeed: speed || (isGuard ? 2.15 : 1.65),
      pauseTimer: nextRnd() * 3.5,
      talkingTimer: 0,
      update(dt, playerPos) {
        if (!playerPos) return;
        const dxp = playerPos.x - this.position.x;
        const dzp = playerPos.z - this.position.z;
        const d2 = dxp * dxp + dzp * dzp;
        if (d2 > 220 * 220) {
          this.rig.root.visible = false;
          return;
        }
        this.rig.root.visible = true;
        if (d2 > 145 * 145) return;

        dt = clamp(dt || 0, 0, 0.05);
        this.animTime += dt;
        if (this.talkingTimer > 0) this.talkingTimer = Math.max(0, this.talkingTimer - dt);

        // If Nader approaches closely, stop and greet/turn toward him naturally
        if (d2 < 4.4 * 4.4) {
          this.moveSpeed = 0;
          this.pose = this.talkingTimer > 0 ? 'interact' : 'idle';
          faceTowards(this.rig, playerPos, dt, 6.5);
          groundSnap(this.position, terrain);
          animateRig(this.rig, dt, setAnimState(this.animTime, this.pose, 0));
          return;
        }

        if (this.pauseTimer > 0) {
          this.pauseTimer -= dt;
          this.moveSpeed = 0;
          this.pose = 'idle';
          groundSnap(this.position, terrain);
          animateRig(this.rig, dt, setAnimState(this.animTime, 'idle', 0));
          if (this.pauseTimer <= 0) {
            if (this.waypoints && this.waypoints.length > 1) {
              this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
              this.targetX = this.waypoints[this.wpIndex][0];
              this.targetZ = this.waypoints[this.wpIndex][1];
            } else {
              const a = nextRnd() * Math.PI * 2;
              const r = (0.25 + nextRnd() * 0.75) * this.wanderR;
              this.targetX = this.homeX + Math.cos(a) * r;
              this.targetZ = this.homeZ + Math.sin(a) * r;
            }
          }
          return;
        }

        _kbsCrowdTarget.set(this.targetX, this.position.y, this.targetZ);
        const rem = moveTowards(this.position, _kbsCrowdTarget, this.baseSpeed, dt);
        faceTowards(this.rig, _kbsCrowdTarget, dt, 5.5);
        groundSnap(this.position, terrain);
        if (rem < 0.45) {
          this.moveSpeed = 0;
          this.pose = 'idle';
          this.pauseTimer = isGuard ? (2.0 + nextRnd() * 2.5) : (2.8 + nextRnd() * 4.5);
        } else {
          this.moveSpeed = this.baseSpeed;
          this.pose = 'walk';
        }
        animateRig(this.rig, dt, setAnimState(this.animTime, this.pose, this.moveSpeed));
      }
    };
    return npc;
  }

  function populateKingdomCrowds() {
    let idx = 1;
    const addPatrol = (kingdom, nameKey, rigType, isGuard, pts, speed) => {
      npcs.push(createCrowdNpc({
        id: `crowd_${kingdom}_${idx}`,
        nameKey, rigType, kingdom, isGuard,
        waypoints: pts, homeX: pts[0][0], homeZ: pts[0][1],
        speed, seedIdx: idx++
      }));
    };
    const addWanderer = (kingdom, nameKey, rigType, isGuard, x, z, r, speed) => {
      npcs.push(createCrowdNpc({
        id: `crowd_${kingdom}_${idx}`,
        nameKey, rigType, kingdom, isGuard,
        waypoints: null, homeX: x, homeZ: z, wanderR: r,
        speed, seedIdx: idx++
      }));
    };

    const G = 'nader';
    const C = 'rayan';
    const S = 'lian';
    const E = 'abu_salim';

    // 1. VARION - Citadel of Guardians (640, -1280) + Frost-Ember Outpost (240, -980)
    // Patrols/wanderers kept clear of Oren/Silence chamber interact at (622, -1284.8).
    addPatrol('varion', 'npc_varion_guard', G, true, [[634,-1250],[646,-1250],[646,-1272],[634,-1272]], 2.1);
    addPatrol('varion', 'npc_varion_guard', G, true, [[632,-1264],[632,-1276],[640,-1276],[640,-1264]], 2.0);
    addPatrol('varion', 'npc_varion_guard', G, true, [[656,-1268],[656,-1294],[646,-1294],[646,-1268]], 2.0);
    addPatrol('varion', 'npc_varion_guard', G, true, [[634,-1298],[644,-1298],[644,-1306],[634,-1306]], 1.8);
    addWanderer('varion', 'npc_varion_citizen', C, false, 640, -1274, 5, 1.5);
    addWanderer('varion', 'npc_varion_citizen', S, false, 648, -1268, 6, 1.6);
    addWanderer('varion', 'npc_varion_citizen', E, false, 646, -1262, 5, 1.4);
    addWanderer('varion', 'npc_varion_citizen', C, false, 644, -1304, 4, 1.4);
    addPatrol('varion', 'npc_varion_guard', G, true, [[234,-968],[246,-968],[246,-984],[234,-984]], 2.0);
    addWanderer('varion', 'npc_varion_citizen', C, false, 236, -980, 7, 1.5);
    addWanderer('varion', 'npc_varion_citizen', S, false, 246, -976, 7, 1.5);

    // 2. ZAHIR — Sunken Sun-City (1280, 620) + Oasis of Mirrors (1120, 320)
    addPatrol('zahir', 'npc_zahir_guard', G, true, [[1273,646],[1287,646],[1287,624],[1273,624]], 2.1);
    addPatrol('zahir', 'npc_zahir_guard', G, true, [[1268,630],[1268,604],[1276,604],[1276,630]], 2.0);
    addPatrol('zahir', 'npc_zahir_guard', G, true, [[1292,630],[1292,604],[1284,604],[1284,630]], 2.0);
    addPatrol('zahir', 'npc_zahir_guard', G, true, [[1276,602],[1284,602],[1284,595],[1276,595]], 1.8);
    addWanderer('zahir', 'npc_zahir_merchant', E, false, 1258, 622, 6, 1.4);
    addWanderer('zahir', 'npc_zahir_merchant', C, false, 1302, 622, 6, 1.5);
    addWanderer('zahir', 'npc_zahir_merchant', S, false, 1280, 632, 9, 1.6);
    addWanderer('zahir', 'npc_zahir_merchant', E, false, 1280, 612, 8, 1.4);
    addPatrol('zahir', 'npc_zahir_guard', G, true, [[1114,332],[1126,332],[1126,316],[1114,316]], 2.0);
    addWanderer('zahir', 'npc_zahir_merchant', E, false, 1116, 322, 7, 1.5);
    addWanderer('zahir', 'npc_zahir_merchant', S, false, 1126, 320, 7, 1.5);

    // 3. MIRAVEL — Blue-Flame Harbor (-1080, 1140)
    addPatrol('miravel', 'npc_miravel_guard', G, true, [[-1082,1118],[-1070,1118],[-1070,1138],[-1082,1138]], 2.1);
    addPatrol('miravel', 'npc_miravel_guard', G, true, [[-1092,1132],[-1064,1132],[-1064,1152],[-1092,1152]], 2.0);
    addPatrol('miravel', 'npc_miravel_guard', G, true, [[-1098,1134],[-1098,1146],[-1088,1146],[-1088,1134]], 1.9);
    addWanderer('miravel', 'npc_miravel_sailor', C, false, -1072, 1146, 9, 1.7);
    addWanderer('miravel', 'npc_miravel_sailor', S, false, -1062, 1136, 8, 1.6);
    addWanderer('miravel', 'npc_miravel_sailor', C, false, -1084, 1152, 8, 1.6);
    addWanderer('miravel', 'npc_miravel_sailor', E, false, -1076, 1126, 7, 1.4);
    addWanderer('miravel', 'npc_miravel_sailor', S, false, -1102, 1138, 6, 1.5);

    // 4. ARCADIA — Celestial Marble Capital (0, -60) + Spire (100, -120) + Archive (-180, 140)
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[-8,-40],[8,-40],[8,-80],[-8,-80]], 2.2);
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[-20,-66],[20,-66],[20,-54],[-20,-54]], 2.1);
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[-6,-96],[6,-96],[6,-112],[-6,-112]], 2.0);
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[26,-68],[66,-96],[84,-108],[46,-82]], 2.2);
    addWanderer('arcadia', 'npc_arcadia_scholar', E, false, -12, -52, 7, 1.4);
    addWanderer('arcadia', 'npc_arcadia_scholar', E, false, 12, -52, 7, 1.4);
    addWanderer('arcadia', 'npc_arcadia_scholar', S, false, -10, -72, 8, 1.5);
    addWanderer('arcadia', 'npc_arcadia_scholar', E, false, 10, -72, 8, 1.4);
    addWanderer('arcadia', 'npc_arcadia_scholar', C, false, 0, -104, 6, 1.4);
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[94,-114],[106,-114],[106,-126],[94,-126]], 2.0);
    addWanderer('arcadia', 'npc_arcadia_scholar', E, false, 100, -118, 7, 1.4);
    addPatrol('arcadia', 'npc_arcadia_sentinel', G, true, [[-186,148],[-174,148],[-174,134],[-186,134]], 1.9);
    addWanderer('arcadia', 'npc_arcadia_scholar', E, false, -180, 140, 7, 1.4);

    // 5. ELORA — Ash Village (-1220, -340) + Clocktower (-1040, 120) + Memory Library (-860, 390)
    addPatrol('elora', 'npc_elora_villager', G, true, [[-1230,-326],[-1208,-326],[-1208,-352],[-1230,-352]], 1.9);
    addWanderer('elora', 'npc_elora_villager', C, false, -1214, -334, 9, 1.5);
    addWanderer('elora', 'npc_elora_villager', S, false, -1228, -346, 9, 1.6);
    addWanderer('elora', 'npc_elora_villager', E, false, -1216, -354, 8, 1.4);
    addWanderer('elora', 'npc_elora_villager', C, false, -1232, -330, 8, 1.5);

    // Clocktower courtyard keepers & guards (clear of central piers r < 8)
    addPatrol('elora', 'npc_elora_keeper', G, true, [[-1050,130],[-1030,130],[-1030,110],[-1050,110]], 1.9);
    addWanderer('elora', 'npc_elora_keeper', E, false, -1040, 134, 6, 1.4);
    addWanderer('elora', 'npc_elora_keeper', S, false, -1028, 122, 6, 1.5);
    addWanderer('elora', 'npc_elora_keeper', C, false, -1050, 118, 5, 1.4);

    // Library of Memories scholars (inside rotunda & at southern portico)
    addPatrol('elora', 'npc_elora_scholar', E, false, [[-869,390],[-860,381],[-851,390],[-860,399]], 1.45);
    addWanderer('elora', 'npc_elora_scholar', E, false, -854, 386, 4.5, 1.3);
    addWanderer('elora', 'npc_elora_scholar', S, false, -866, 395, 4.5, 1.35);
    addWanderer('elora', 'npc_elora_scholar', E, false, -860, 410, 5.5, 1.4);
    addPatrol('elora', 'npc_elora_keeper', G, true, [[-867,412],[-853,412],[-853,418],[-867,418]], 1.8);
  }
  populateKingdomCrowds();
  // KBS_KINGDOM_CROWD_V1_END

  function nearestNpc(playerPos, eyeY, range) {
    SCRATCH_NPC.set(playerPos.x, eyeY, playerPos.z);
    let best = null;
    let bestD = range;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || !n.rig.root.visible) continue;
      const d = n.position.distanceTo(SCRATCH_NPC);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  function speak(id) {
    const key = NPC_NAME_KEYS[id];
    if (key && onToast) onToast(t(key));
  }

  function interactNpc(npc) {
    // KBS_CROWD_INTERACT_V1
    if (npc && npc.isAmbientCrowd) {
      const line = npc.lines[npc.lineIdx % npc.lines.length];
      npc.lineIdx = (npc.lineIdx + 1) % npc.lines.length;
      npc.pauseTimer = 4.5;
      npc.talkingTimer = 3.2;
      if (typeof onToast === 'function') {
        onToast(`${t(npc.nameKey)}: «${line}»`, 4200);
      }
      return { type: 'ambient', id: npc.id };
    }
    // KBS_CROWD_INTERACT_V1_END
    if (!npc) return;
    if (npc.id === 'rayan_workshop' && !rayanActive) {
      rayanActive = true;
      rayan.rig.root.visible = true;
      npc.rig.root.visible = false;
    }
    if (onToast) onToast(t(npc.nameKey));
  }

  function warpCompanion(comp, x, z, active) {
    if (!comp || !active) return;
    comp.position.set(x, 0, z);
    groundSnap(comp.position, terrain);
    comp.velocity.set(0, 0, 0);
    comp.moveSpeed = 0;
    comp.pose = 'idle';
    comp.state = 'follow';
    if (comp.rig && comp.rig.root) {
      comp.rig.root.visible = true;
      comp.rig.root.position.copy(comp.position);
    }
  }

  // Warp active companions beside the player after fast travel (keeps formation offsets).
  // KBS_BATCH4_COMPANION_BANTER_V1: Contextual companion banter + peaceful face-to-face chat lookup
  const BANTER_LINES = {
    kingdom_elora: [
      { who: 'rayan', text: '\u0631\u0627\u0626\u062d\u0629 \u0627\u0644\u0637\u062d\u0627\u0644\u0628 \u0648\u0627\u0644\u0645\u0637\u0631 \u0641\u064a \u0625\u064a\u0644\u0648\u0631\u0627 \u062a\u0630\u0643\u0651\u0631\u0646\u064a \u0628\u0628\u062f\u0627\u064a\u0629 \u0631\u062d\u0644\u062a\u0646\u0627.' },
      { who: 'lian', text: '\u0627\u0644\u0623\u062c\u0631\u0627\u0633 \u0627\u0644\u0642\u062f\u064a\u0645\u0629 \u0641\u064a \u0625\u064a\u0644\u0648\u0631\u0627 \u0645\u0627 \u0632\u0627\u0644\u062a \u062a\u062d\u0641\u0638 \u0635\u062f\u0649 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633.' }
    ],
    kingdom_varion: [
      { who: 'lian', text: '\u0627\u0644\u0628\u0631\u062f \u0647\u0646\u0627 \u064a\u062c\u0645\u0651\u062f \u0627\u0644\u0623\u0635\u0648\u0627\u062a\u060c \u0627\u0628\u0642\u064e \u0642\u0631\u064a\u0628\u0627\u064b \u0645\u0646 \u0627\u0644\u0645\u0648\u0627\u0642\u062f \u064a\u0627 \u0646\u0627\u062f\u0631.' },
      { who: 'rayan', text: '\u0642\u0644\u0639\u0629 \u0641\u0627\u0631\u064a\u0648\u0646 \u0645\u0644\u064a\u0626\u0629 \u0628\u0627\u0644\u0623\u0644\u063a\u0627\u0632 \u0627\u0644\u0635\u0648\u062a\u064a\u0629 \u2014 \u0631\u0627\u0642\u0628 \u0627\u0644\u0623\u062c\u0631\u0627\u0633!' }
    ],
    kingdom_zahir: [
      { who: 'rayan', text: '\u0643\u0644 \u0647\u0630\u0647 \u0627\u0644\u0631\u0645\u0627\u0644 \u0627\u0644\u0630\u0647\u0628\u064a\u0629\u060c \u0648\u062a\u062d\u062a\u0647\u0627 \u0645\u062f\u064a\u0646\u0629 \u0643\u0627\u0645\u0644\u0629 \u062a\u0646\u062a\u0638\u0631 \u0645\u0646 \u064a\u0648\u0642\u0638\u0647\u0627!' },
      { who: 'lian', text: '\u0627\u0644\u0645\u0631\u0627\u064a\u0627 \u0627\u0644\u0634\u0645\u0633\u064a\u0629 \u0641\u064a \u0632\u0627\u0647\u064a\u0631 \u062a\u0639\u0643\u0633 \u0623\u0643\u062b\u0631 \u0645\u0646 \u0645\u062c\u0631\u062f \u0636\u0648\u0621.' }
    ],
    kingdom_miravel: [
      { who: 'rayan', text: '\u0645\u064a\u0646\u0627\u0621 \u0627\u0644\u0644\u0647\u0628 \u0627\u0644\u0623\u0632\u0631\u0642! \u0647\u0644 \u0633\u0646\u0628\u062d\u0631 \u0628\u0642\u0627\u0631\u0628 \u0627\u0644\u0642\u0628\u0637\u0627\u0646 \u0637\u0627\u0631\u0642 \u0623\u0645 \u0646\u0635\u0639\u062f \u0627\u0644\u0633\u0641\u064a\u0646\u0629\u061f' },
      { who: 'lian', text: '\u0627\u0644\u0633\u0641\u064a\u0646\u0629 \u0627\u0644\u062a\u064a \u0644\u0627 \u062a\u063a\u0631\u0642 \u062a\u062d\u0645\u0644 \u0633\u0631\u0651 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0631\u0627\u0628\u0639\u0629.' }
    ],
    kingdom_arcadia: [
      { who: 'lian', text: '\u0623\u0631\u0643\u0627\u062f\u064a\u0627... \u0642\u0644\u0628 \u0627\u0644\u0645\u0645\u0627\u0644\u0643 \u0627\u0644\u062e\u0645\u0633 \u0648\u0639\u062a\u0628\u0629 \u0623\u0648\u0631\u0646\u0648\u0631.' },
      { who: 'rayan', text: '\u0627\u0644\u0631\u062e\u0627\u0645 \u0647\u0646\u0627 \u064a\u062a\u0648\u0647\u0651\u062c \u0645\u0639 \u0643\u0644 \u062e\u0637\u0648\u0629\u060c \u0646\u062d\u0646 \u0642\u0631\u064a\u0628\u0648\u0646 \u0645\u0646 \u0627\u0644\u062d\u0642\u064a\u0642\u0629.' }
    ],
    shard: [
      { who: 'lian', text: '\u0634\u0638\u064a\u0629 \u0623\u062e\u0631\u0649 \u0645\u0646 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633! \u0627\u0644\u0635\u0648\u0631\u0629 \u062a\u0643\u062a\u0645\u0644 \u0634\u064a\u0626\u0627\u064b \u0641\u0634\u064a\u0626\u0627\u064b.' },
      { who: 'rayan', text: '\u0639\u0645\u0644 \u0631\u0627\u0626\u0639 \u064a\u0627 \u0646\u0627\u062f\u0631! \u062f\u0639\u0646\u0627 \u0646\u062a\u062a\u0628\u0651\u0639 \u0627\u0644\u0634\u0638\u064a\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629 \u0639\u0628\u0631 \u0627\u0644\u0628\u0648\u0635\u0644\u0629.' }
    ],
    campfire: [
      { who: 'rayan', text: '\u0627\u0633\u062a\u0631\u0627\u062d\u0629 \u0642\u0635\u064a\u0631\u0629 \u0639\u0646\u062f \u0627\u0644\u0646\u0627\u0631 \u062a\u0639\u064a\u062f \u0644\u0646\u0627 \u0627\u0644\u0646\u0634\u0627\u0637 \u0642\u0628\u0644 \u0627\u0644\u0645\u0631\u062d\u0644\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629.' },
      { who: 'lian', text: '\u0627\u0644\u062f\u0641\u0621 \u0647\u0646\u0627 \u0645\u0631\u064a\u062d. \u062a\u0641\u0642\u0651\u062f \u0633\u062c\u0644 \u0627\u0644\u0645\u0647\u0627\u0645 [J] \u0645\u062a\u0649 \u0634\u0626\u062a.' }
    ],
    boss_defeated: [
      { who: 'rayan', text: '\u0644\u0642\u062f \u0641\u0639\u0644\u062a\u0647\u0627 \u064a\u0627 \u0646\u0627\u062f\u0631! \u0633\u0642\u0637 \u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a \u0623\u062e\u064a\u0631\u0627\u064b!' },
      { who: 'lian', text: '\u0627\u0646\u0643\u0633\u0631 \u0635\u0645\u062a \u0641\u0627\u0631\u064a\u0648\u0646. \u0627\u0644\u0637\u0631\u064a\u0642 \u0646\u062d\u0648 \u0623\u0631\u0643\u0627\u062f\u064a\u0627 \u0623\u0635\u0628\u062d \u0648\u0627\u0636\u062d\u0627\u064b.' }
    ]
  };
  let lastBanterAt = 0;

  function pickBanter(topicKey) {
    const list = BANTER_LINES[topicKey];
    if (!list || !list.length) return null;
    const now = performance.now();
    if (now - lastBanterAt < 7500) return null;
    const avail = list.filter((item) => (item.who === 'rayan' ? rayanActive : lianActive));
    const pool = avail.length ? avail : (rayanActive || lianActive ? list : []);
    if (!pool.length) return null;
    lastBanterAt = now;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return {
      who: pick.who,
      speaker: pick.who === 'rayan' ? '\u0631\u064a\u0627\u0646' : '\u0644\u064a\u0627\u0646',
      text: pick.text
    };
  }

  function findFacedCompanion(playerPos, playerYaw) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e && e.alive && !e.dead && dist2D(e.position, playerPos) < 14) return null;
    }
    const fx = Math.sin(playerYaw || 0);
    const fz = -Math.cos(playerYaw || 0);
    const candidates = [];
    if (rayanActive && rayan && rayan.rig && rayan.rig.root.visible) {
      candidates.push({ id: 'companion_rayan', name: '\u0631\u064a\u0627\u0646', actor: rayan });
    }
    if (lianActive && lian && lian.rig && lian.rig.root.visible) {
      candidates.push({ id: 'companion_lian', name: '\u0644\u064a\u0627\u0646', actor: lian });
    }
    let best = null, bestD = 2.4;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const dx = c.actor.position.x - playerPos.x;
      const dz = c.actor.position.z - playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d > bestD || d < 0.05) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot > 0.72) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  function warpCompanionsTo(x, z, yaw) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    if (rayanActive) {
      const ox = rayan.offset.x * c - rayan.offset.z * s;
      const oz = rayan.offset.x * s + rayan.offset.z * c;
      warpCompanion(rayan, x + ox, z + oz, true);
    }
    if (lianActive) {
      const ox = lian.offset.x * c - lian.offset.z * s;
      const oz = lian.offset.x * s + lian.offset.z * c;
      warpCompanion(lian, x + ox, z + oz, true);
    }
  }

  // KBS_COMPANION_SUPPORT_V1: Lian emergency heal & Rayan resonance orb support (pooled, zero per-frame allocs)
  const COMPANION_SUPPORT = Object.freeze({
    lianRadius: 18,
    lianHpThreshold: 0.35,
    lianHealRatio: 0.28,
    lianCooldownMax: 22,
    rayanRange: 16,
    rayanCooldownMax: 12,
    rayanDamage: 14,
    rayanStagger: 1.8,
    orbSpeed: 28,
    orbLifeMax: 2.5
  });
  const LIAN_HEAL_LINE = 'ليان: «لا تستسلم يا نادر، خذ من نور الذاكرة!»';
  const RAYAN_HIT_OPTS = Object.freeze({ stagger: COMPANION_SUPPORT.rayanStagger });
  let lianCooldown = 0;
  let rayanCooldown = 0;

  const _supportDir = new THREE.Vector3();
  const _supportOrigin = new THREE.Vector3();
  const companionOrbGeo = new THREE.SphereGeometry(0.24, 12, 10);
  const companionHaloGeo = new THREE.SphereGeometry(0.52, 12, 10);
  const companionBurstGeo = new THREE.SphereGeometry(0.55, 12, 8);
  const companionOrbMat = new THREE.MeshBasicMaterial({ color: 0xd8fbff, toneMapped: false });
  const companionHaloMat = new THREE.MeshBasicMaterial({
    color: 0x4fe3ff, transparent: true, opacity: 0.42,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const orbPool = [];
  for (let i = 0; i < 4; i++) {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(companionOrbGeo, companionOrbMat));
    grp.add(new THREE.Mesh(companionHaloGeo, companionHaloMat));
    grp.visible = false;
    scene.add(grp);
    orbPool.push({ group: grp, vel: new THREE.Vector3(), target: null, life: 0, active: false });
  }
  const burstPool = [];
  let burstCursor = 0;
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7fe6ff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const mesh = new THREE.Mesh(companionBurstGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    burstPool.push({ mesh, mat, timer: 0, maxTimer: 0.38, active: false });
  }

  function spawnCompanionBurst(x, y, z) {
    const b = burstPool[burstCursor];
    burstCursor = (burstCursor + 1) % burstPool.length;
    b.mesh.position.set(x, y, z);
    b.mesh.scale.setScalar(0.35);
    b.mat.opacity = 0.95;
    b.mesh.visible = true;
    b.timer = b.maxTimer;
    b.active = true;
  }

  function deactivateOrb(slot) {
    slot.active = false;
    slot.group.visible = false;
    slot.target = null;
    slot.life = 0;
  }

  function fireRayanOrb(target) {
    let slot = null;
    for (let i = 0; i < orbPool.length; i++) {
      if (!orbPool[i].active) { slot = orbPool[i]; break; }
    }
    if (!slot || !target || !target.position) return false;
    const useRayanPos = !!(rayan && rayan.position && rayan.rig && rayan.rig.root.visible);
    _supportOrigin.set(
      useRayanPos ? rayan.position.x : target.position.x,
      useRayanPos ? rayan.position.y + 1.35 : target.position.y + 1.4,
      useRayanPos ? rayan.position.z : target.position.z
    );
    slot.group.position.copy(_supportOrigin);
    _supportDir.set(
      target.position.x - _supportOrigin.x,
      target.position.y + 1.05 - _supportOrigin.y,
      target.position.z - _supportOrigin.z
    );
    if (_supportDir.lengthSq() > 0.000001) _supportDir.normalize();
    else _supportDir.set(0, 0, 1);
    slot.vel.copy(_supportDir).multiplyScalar(COMPANION_SUPPORT.orbSpeed);
    slot.target = target;
    slot.life = 0;
    slot.active = true;
    slot.group.visible = true;
    return true;
  }

  function updateCompanionSupport(dt, player) {
    if (lianCooldown > 0) lianCooldown = Math.max(0, lianCooldown - dt);
    if (rayanCooldown > 0) rayanCooldown = Math.max(0, rayanCooldown - dt);

    // Animate pooled burst flashes.
    for (let i = 0; i < burstPool.length; i++) {
      const b = burstPool[i];
      if (!b.active) continue;
      b.timer -= dt;
      if (b.timer <= 0) {
        b.active = false;
        b.mesh.visible = false;
        b.mat.opacity = 0;
      } else {
        const k = 1 - b.timer / b.maxTimer;
        b.mesh.scale.setScalar(0.35 + k * 2.3);
        b.mat.opacity = (1 - k) * 0.9;
      }
    }

    // Advance pooled Rayan orbs & resolve hits.
    for (let i = 0; i < orbPool.length; i++) {
      const slot = orbPool[i];
      if (!slot.active) continue;
      slot.life += dt;
      if (slot.life >= COMPANION_SUPPORT.orbLifeMax) {
        spawnCompanionBurst(slot.group.position.x, slot.group.position.y, slot.group.position.z);
        deactivateOrb(slot);
        continue;
      }
      const pos = slot.group.position;
      const tgt = slot.target;
      if (tgt && tgt.alive && !tgt.dead && tgt.position) {
        _supportDir.set(
          tgt.position.x - pos.x,
          tgt.position.y + 1.05 - pos.y,
          tgt.position.z - pos.z
        );
        if (_supportDir.lengthSq() > 0.000001) {
          _supportDir.normalize().multiplyScalar(COMPANION_SUPPORT.orbSpeed);
          slot.vel.copy(_supportDir);
        }
      }
      pos.x += slot.vel.x * dt;
      pos.y += slot.vel.y * dt;
      pos.z += slot.vel.z * dt;

      let hitEnemy = null;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (!e || !e.alive || e.dead || !e.position) continue;
        const dx = pos.x - e.position.x;
        const dy = pos.y - (e.position.y + 1.0);
        const dz = pos.z - e.position.z;
        if (dx * dx + dy * dy + dz * dz <= 2.1) { hitEnemy = e; break; }
      }
      if (hitEnemy) {
        hitEnemy.takeDamage(COMPANION_SUPPORT.rayanDamage, pos, RAYAN_HIT_OPTS);
        spawnCompanionBurst(pos.x, pos.y, pos.z);
        if (typeof onSupportSfx === 'function') onSupportSfx('rayanHit');
        deactivateOrb(slot);
      }
    }

    if (!player || !player.pos || !(player.health > 0)) return;

    // Active combat check: alive enemy within 18m (Rayan targeting uses 16m).
    let nearest18 = null, nearest18D2 = COMPANION_SUPPORT.lianRadius * COMPANION_SUPPORT.lianRadius;
    let nearest16 = null, nearest16D2 = COMPANION_SUPPORT.rayanRange * COMPANION_SUPPORT.rayanRange;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || !e.alive || e.dead || !e.position) continue;
      const dx = e.position.x - player.pos.x;
      const dz = e.position.z - player.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= nearest18D2) { nearest18D2 = d2; nearest18 = e; }
      if (d2 <= nearest16D2) { nearest16D2 = d2; nearest16 = e; }
    }

    // Lian: emergency light-of-memory heal when Nader drops below 35% HP in combat.
    if (lianActive && lianCooldown <= 0 && nearest18 && player.maxHealth > 0 &&
        player.health < player.maxHealth * COMPANION_SUPPORT.lianHpThreshold) {
      const healAmount = player.maxHealth * COMPANION_SUPPORT.lianHealRatio;
      player.health = Math.min(player.maxHealth, player.health + healAmount);
      lianCooldown = COMPANION_SUPPORT.lianCooldownMax;
      if (onToast) onToast(LIAN_HEAL_LINE);
      if (typeof onLianHeal === 'function') {
        onLianHeal(healAmount);
      } else if (typeof window !== 'undefined' && window.__KBS__ && window.__KBS__.engine &&
                 typeof window.__KBS__.engine.triggerHealFlash === 'function') {
        window.__KBS__.engine.triggerHealFlash();
      }
    }

    // Rayan: fires a glowing cyan resonance orb every 12s in active combat.
    if (rayanActive && rayanCooldown <= 0 && nearest16) {
      if (fireRayanOrb(nearest16)) {
        rayanCooldown = COMPANION_SUPPORT.rayanCooldownMax;
        if (typeof onSupportSfx === 'function') onSupportSfx('rayanShot');
      } else {
        rayanCooldown = 1.0;
      }
    }
  }

  function resetCompanionCooldowns() {
    lianCooldown = 0;
    rayanCooldown = 0;
    for (let i = 0; i < orbPool.length; i++) deactivateOrb(orbPool[i]);
    for (let i = 0; i < burstPool.length; i++) {
      burstPool[i].active = false;
      burstPool[i].timer = 0;
      burstPool[i].mesh.visible = false;
      burstPool[i].mat.opacity = 0;
    }
  }

  function setCompanionsActive(rayanOn, lianOn) {
    if (typeof rayanOn === 'boolean') {
      rayanActive = rayanOn;
      if (rayan && rayan.rig && rayan.rig.root) rayan.rig.root.visible = rayanActive;
      if (rayanNpc && rayanNpc.rig && rayanNpc.rig.root) rayanNpc.rig.root.visible = !rayanActive;
    }
    if (typeof lianOn === 'boolean') {
      lianActive = lianOn;
      if (lian && lian.rig && lian.rig.root) lian.rig.root.visible = lianActive;
    }
  }

  function getCompanionSupportState() {
    return {
      rayanActive: !!rayanActive,
      lianActive: !!lianActive,
      lianCooldown: Math.max(0, lianCooldown),
      rayanCooldown: Math.max(0, rayanCooldown),
      lianCooldownMax: COMPANION_SUPPORT.lianCooldownMax,
      rayanCooldownMax: COMPANION_SUPPORT.rayanCooldownMax,
      lianHealRatio: COMPANION_SUPPORT.lianHealRatio,
      lianHpThreshold: COMPANION_SUPPORT.lianHpThreshold,
      rayanDamage: COMPANION_SUPPORT.rayanDamage,
      rayanRange: COMPANION_SUPPORT.rayanRange
    };
  }

  function update(dt, player, input) {
    void input;
    dt = clamp(dt || 0, 0, 0.05);
    promptTimer -= dt;
    const playerYaw = player.yaw;
    const playerSpeed = player.moveSpeed || 0;

    // Companions join after meeting Rayan / reaching Library of Memories.
    if (rayan && rayan.rig && rayan.rig.root) rayan.rig.root.visible = rayanActive;
    if (rayanActive && rayan && typeof rayan.update === 'function') rayan.update(dt, player.pos, playerYaw, playerSpeed);
    const ldx = player.pos.x - (-860);
    const ldz = player.pos.z - 390;
    if (!lianActive && ldx * ldx + ldz * ldz < 35 * 35) {
      lianActive = true;
      if (onToast) onToast(t('char_lian'));
    }
    if (lian && lian.rig && lian.rig.root) lian.rig.root.visible = lianActive;
    if (lianActive && lian && typeof lian.update === 'function') lian.update(dt, player.pos, playerYaw, playerSpeed);

    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (npc && npc.rig && npc.rig.root && (npc.rig.root.visible || npc.isAmbientCrowd) && typeof npc.update === 'function') {
        npc.update(dt, player.pos);
      }
    }
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (enemy && typeof enemy.update === 'function') {
        enemy.update(dt, player, combat);
      }
    }

    // Phase-Anchor Bell lures nearby enemies toward Nader's position briefly.
    if (combat && combat.state && combat.state.bell && combat.state.bell.active) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.alive || e.state === 'stagger' || e.state === 'telegraph' || e.state === 'strike') continue;
        if (e.position.distanceTo(player.pos) < 35) {
          e.patrolTarget.copy(player.pos);
          e.state = 'chase';
        }
      }
    }

    updateCompanionSupport(dt, player);

    // Interactive prompt text (cached; all Arabic via t()).
    const npc = nearestNpc(player.pos, player.feetY + 1.2, 3.4);
    if (npc !== promptNpc || promptTimer <= 0) {
      promptNpc = npc;
      promptTimer = 0.25;
      currentPrompt = npc ? t('hud_talk', { name: t(npc.nameKey) }) : '';
    }
  }

  function getStats() {
    let alive = 0;
    let bossActive = false;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.alive) {
        alive++;
        if (e.isBoss) bossActive = true;
      }
    }
    return {
      companions: companions.length,
      npcs: npcs.length,
      enemies: alive,
      bossActive
    };
  }

  function dispose() {
    // KBS_CROWD_DISPOSE_V1
    for (let i = 0; i < _kbsCrowdOwnedMats.length; i++) {
      _kbsCrowdOwnedMats[i].dispose();
    }
    _kbsCrowdOwnedMats.length = 0;
    for (let i = 0; i < _kbsCrowdOwnedGeos.length; i++) _kbsCrowdOwnedGeos[i].dispose();
    _kbsCrowdOwnedGeos.length = 0;
    _kbsCrowdMatCache.clear();
    // KBS_CROWD_DISPOSE_V1_END
    for (let i = 0; i < companions.length; i++) disposeRig(companions[i].rig);
    for (let i = 0; i < npcs.length; i++) disposeRig(npcs[i].rig);
    for (let i = 0; i < enemies.length; i++) disposeRig(enemies[i].rig);
    for (let i = 0; i < orbPool.length; i++) scene.remove(orbPool[i].group);
    for (let i = 0; i < burstPool.length; i++) {
      scene.remove(burstPool[i].mesh);
      burstPool[i].mat.dispose();
    }
    companionOrbGeo.dispose();
    companionHaloGeo.dispose();
    companionBurstGeo.dispose();
    companionOrbMat.dispose();
    companionHaloMat.dispose();
    companions.length = 0;
    npcs.length = 0;
    enemies.length = 0;
  }

  return {
    pickBanter,
    findFacedCompanion,
    companions, npcs, enemies,
    nearestNpc, interactNpc, speak, update, getStats, dispose,
    warpCompanionsTo,
    resetCompanionCooldowns,
    setCompanionsActive,
    getCompanionSupportState,
    get isRayanActive() { return rayanActive; },
    get isLianActive() { return lianActive; },
    get currentPrompt() { return currentPrompt; }
  };
}
