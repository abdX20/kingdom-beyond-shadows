/* src/systems/quests_dialogue.js
 * Main quest state machine + branching Arabic RTL dialogue overlay.
 * Triggered via engine interactions (F) near NPCs/story triggers.
 */
import { t } from '../data/locale_ar.js';

const SAVE_KEY = 'kbs_m4_save_v1';

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

const QUESTS = Object.freeze([
  {
    id: 'q_rayan',
    titleKey: 'q_mq01_title',
    objKey: 'obj_talk_rayan',
    kind: 'talk',
    targetId: 'rayan_workshop',
    next: 'q_abu'
  },
  {
    id: 'q_abu',
    titleKey: 'q_sq001_title',
    objKey: 'obj_talk_abu_salim',
    kind: 'talk',
    targetId: 'abu_salim',
    next: 'q_cave'
  },
  {
    id: 'q_cave',
    titleKey: 'q_mq02_title',
    objKey: 'obj_find_cave',
    kind: 'reach',
    // eastern cave / five-eyed portal area
    pos: { x: -610, z: -150 },
    radius: 60,
    next: 'q_echo'
  },
  {
    id: 'q_echo',
    titleKey: 'q_mq04_title',
    objKey: 'obj_echo_portal',
    kind: 'echo',
    targetId: 'five_eyed_portal',
    next: 'q_explore'
  },
  {
    id: 'q_explore',
    titleKey: 'q_mq06_title',
    objKey: 'obj_explore_landmarks',
    kind: 'visit',
    targets: ['memory_library', 'guardian_citadel', 'sunken_city', 'unsinkable_ship', 'heart_spire'],
    next: 'q_silence'
  },
  {
    id: 'q_silence',
    titleKey: 'q_mq05_title',
    objKey: 'obj_confront_silence',
    kind: 'talk',
    targetId: 'oren_chamber',
    next: 'q_fifth_gate'
  },
  // KBS_BATCH3_QUESTS_V1: Climax objective in Arcadia after Varion
  {
    id: 'q_fifth_gate',
    titleKey: 'q_mq39_title',
    objText: '\u062a\u0648\u062c\u0651\u0647 \u0625\u0644\u0649 \u0628\u0631\u062c \u0627\u0644\u0642\u0644\u0628 \u0641\u064a \u0623\u0631\u0643\u0627\u062f\u064a\u0627 \u0648\u062a\u0641\u0627\u0639\u0644 \u0645\u0639 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062e\u0627\u0645\u0633\u0629.',
    kind: 'talk',
    targetId: 'fifth_gate',
    next: null
  }
]);

// Coordinates mirror the actual architecture landmarks so proximity quests and
// wayfinding beacons agree with the built world.
const LANDMARKS = Object.freeze([
  ['memory_library', -860, 390],
  ['guardian_citadel', 640, -1280],
  ['sunken_city', 1280, 620],
  ['unsinkable_ship', -1450, 1750],
  ['heart_spire', 0, -60]
]);

const LANDMARK_NAME_KEYS = Object.freeze({
  memory_library: 'target_memory_library',
  guardian_citadel: 'target_guardian_citadel',
  sunken_city: 'target_sunken_city',
  unsinkable_ship: 'target_unsinkable_ship',
  heart_spire: 'target_heart_spire'
});

const TARGET_INFO = Object.freeze({
  rayan_workshop: { nameKey: 'target_rayan_workshop', x: -1263.8, z: -299.8 },
  abu_salim: { nameKey: 'target_abu_salim', x: -1148, z: -256.4 },
  five_eyed_portal: { nameKey: 'target_five_eyed_portal', x: -610, z: -150 },
  oren_chamber: { nameKey: 'target_oren_chamber', x: 622, z: -1284.8 },
  q_cave: { nameKey: 'target_eastern_cave', x: -610, z: -150 },
  fifth_gate: { nameKey: 'q_mq39_title', x: 100, z: -101 }
});

const DIALOGUES = {
  rayan_workshop: {
    speakerKey: 'char_rayan',
    start: 'r1',
    nodes: {
      r1: { textKey: 'dlg_rayan_intro_1', next: 'r2' },
      r2: { textKey: 'dlg_rayan_intro_2', choices: [
        { textKey: 'dlg_rayan_choice_ask', next: 'r3', trust: { rayan: 1 } },
        { textKey: 'dlg_rayan_choice_go', next: 'r3', trust: { rayan: 1 }, questAdvance: 'q_rayan' }
      ]},
      r3: { textKey: 'dlg_rayan_intro_3', end: true, questAdvance: 'q_rayan', echo: { id: 'echo_rayan', titleKey: 'char_rayan', noteKey: 'echo_note_rayan' } }
    }
  },
  abu_salim: {
    speakerKey: 'char_abu_salim',
    start: 'a1',
    nodes: {
      a1: { textKey: 'dlg_abu_intro_1', next: 'a2' },
      a2: { textKey: 'dlg_abu_intro_2', choices: [
        { textKey: 'dlg_abu_choice_bell', next: 'a3', trust: { lian: 0 } },
        { textKey: 'dlg_abu_choice_cave', next: 'a3', questAdvance: 'q_abu' }
      ]},
      a3: { textKey: 'dlg_abu_intro_3', end: true, questAdvance: 'q_abu', echo: { id: 'echo_abu', titleKey: 'char_abu_salim', noteKey: 'echo_note_abu' } }
    }
  },
  nader_cottage: {
    speakerKey: 'char_murad',
    start: 'm1',
    nodes: {
      m1: { textKey: 'dlg_murad_intro_1', next: 'm2' },
      m2: { textKey: 'dlg_murad_intro_2', choices: [
        { textKey: 'dlg_murad_choice_accept', next: 'm3', trust: { murad: 1 } }
      ]},
      m3: { textKey: 'dlg_murad_intro_3', end: true, echo: { id: 'echo_murad', titleKey: 'char_murad', noteKey: 'echo_note_murad' } }
    }
  },
  oren_chamber: {
    speakerKey: 'char_silence',
    start: 's1',
    nodes: {
      s1: { textKey: 'dlg_silence_1', next: 's2' },
      s2: { textKey: 'dlg_silence_2', choices: [
        { textKey: 'dlg_silence_choice_defy', next: 's3', trust: { silence: 1 }, questAdvance: 'q_silence' },
        { textKey: 'dlg_silence_choice_listen', next: 's3', trust: { silence: 1 }, questAdvance: 'q_silence' }
      ]},
      s3: { textKey: 'dlg_silence_3', end: true, questAdvance: 'q_silence', echo: { id: 'echo_silence', titleKey: 'char_silence', noteKey: 'echo_note_silence' } }
    }
  }
};

// KBS_SILENCE_FIX_V1: allow both 'oren_chamber' and 'char_silence' IDs to open the Silence dialogue
if (!DIALOGUES.char_silence && DIALOGUES.oren_chamber) DIALOGUES.char_silence = DIALOGUES.oren_chamber;
Object.assign(DIALOGUES, {
  sage_idris: {
    speakerKey: 'char_idris',
    start: 'i1',
    nodes: {
      i1: { text: '\u0623\u0647\u0644\u0627\u064b \u0628\u0643 \u0641\u064a \u0645\u0643\u062a\u0628\u0629 \u0627\u0644\u0630\u0643\u0631\u064a\u0627\u062a \u064a\u0627 \u0646\u0627\u062f\u0631. \u0643\u0644 \u0631\u0641\u0651 \u0647\u0646\u0627 \u064a\u062d\u0641\u0638 \u0635\u062f\u0649 \u0645\u0645\u0644\u0643\u0629 \u0645\u0646\u0633\u064a\u0651\u0629.', next: 'i2' },
      i2: {
        text: '\u0627\u0628\u062d\u062b \u0639\u0646 \u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633 \u0627\u0644\u062e\u0645\u0633 \u0627\u0644\u0645\u062e\u0641\u064a\u0629 \u0628\u064a\u0646 \u0627\u0644\u0645\u0645\u0627\u0644\u0643\u060c \u0641\u0627\u062c\u062a\u0645\u0627\u0639\u0647\u0627 \u064a\u0643\u0634\u0641 \u0627\u0644\u062d\u0642\u064a\u0642\u0629 \u0627\u0644\u0643\u0627\u0645\u0644\u0629.',
        choices: [{ text: '\u0641\u0647\u0645\u062a\u060c \u0633\u0623\u062c\u0645\u0639 \u0627\u0644\u0634\u0638\u0627\u064a\u0627 \u0645\u0646 \u0627\u0644\u0645\u0645\u0627\u0644\u0643.', next: 'i3' }]
      },
      i3: { text: '\u0644\u0627 \u062a\u0646\u0633\u064e \u0627\u0633\u062a\u062e\u062f\u0627\u0645 \u0628\u0635\u064a\u0631\u0629 \u0627\u0644\u0623\u062b\u0631 (V) \u0639\u0646\u062f \u0627\u0644\u062c\u062f\u0631\u0627\u0646 \u0648\u0627\u0644\u0623\u062c\u0631\u0627\u0633 \u0627\u0644\u0635\u0627\u0645\u062a\u0629.', end: true }
    }
  },
  burhan: {
    speakerKey: 'char_burhan',
    start: 'b1',
    nodes: {
      b1: { text: '\u0627\u0644\u062c\u0644\u064a\u062f \u0641\u064a \u0641\u0627\u0631\u064a\u0648\u0646 \u0644\u0627 \u064a\u0631\u062d\u0645\u060c \u0644\u0643\u0646 \u0646\u0627\u0631 \u0647\u0630\u0627 \u0627\u0644\u0645\u0648\u0642\u062f \u0635\u0645\u062f\u062a \u0645\u0646\u0630 \u0633\u0642\u0648\u0637 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062b\u0627\u0646\u064a\u0629.', next: 'b2' },
      b2: {
        text: '\u0641\u064a \u0633\u0627\u062d\u0629 \u0642\u0644\u0639\u0629 \u0627\u0644\u062d\u0631\u0627\u0633 \u062e\u0645\u0633\u0629 \u0623\u062c\u0631\u0627\u0633 \u0631\u0646\u0651\u0627\u0646\u0629\u061b \u0627\u0642\u0631\u0639\u0647\u0627 \u0628\u0627\u0644\u062a\u0631\u062a\u064a\u0628: \u0627\u0644\u062b\u0627\u0644\u062b \u2190 \u0627\u0644\u0623\u0648\u0644 \u2190 \u0627\u0644\u062e\u0627\u0645\u0633 \u2190 \u0627\u0644\u062b\u0627\u0646\u064a.',
        choices: [{ text: '\u0634\u0643\u0631\u0627\u064b \u064a\u0627 \u0628\u0631\u0647\u0627\u0646\u060c \u0633\u0623\u062c\u0631\u0651\u0628 \u0627\u0644\u0623\u062c\u0631\u0627\u0633.', next: 'b3' }]
      },
      b3: { text: '\u0648\u0627\u062d\u0630\u0631 \u0645\u0646 \u062d\u0627\u0631\u0633 \u0627\u0644\u0635\u0645\u062a \u0641\u064a \u0642\u0644\u0628 \u0627\u0644\u0633\u0627\u062d\u0629 \u2014 \u0631\u0627\u0642\u0628 \u062d\u0644\u0642\u0629 \u0627\u0644\u062a\u062d\u0630\u064a\u0631 \u0648\u0635\u062f\u0651 \u0636\u0631\u0628\u062a\u0647 \u0628\u0640 Q.', end: true }
    }
  },
  karim_observatory: {
    speakerKey: 'char_karim',
    start: 'k1',
    nodes: {
      k1: { text: '\u0627\u0644\u0631\u0645\u0627\u0644 \u0641\u064a \u0632\u0627\u0647\u064a\u0631 \u062a\u062e\u0641\u064a \u0645\u062f\u064a\u0646\u0629 \u0643\u0627\u0645\u0644\u0629 \u062a\u062d\u062a \u0627\u0644\u0643\u062b\u0628\u0627\u0646\u060c \u0648\u0627\u0644\u0645\u0631\u0627\u064a\u0627 \u0627\u0644\u0634\u0645\u0633\u064a\u0629 \u0647\u064a \u0645\u0641\u062a\u0627\u062d\u0647\u0627.', next: 'k2' },
      k2: {
        text: '\u0623\u062f\u0650\u0631 \u0645\u0631\u0627\u064a\u0627 \u0627\u0644\u0645\u062f\u064a\u0646\u0629 \u0627\u0644\u063a\u0627\u0631\u0642\u0629 \u062d\u062a\u0649 \u062a\u0644\u062a\u0642\u064a \u0627\u0644\u0623\u0634\u0639\u0629 \u0648\u062a\u0641\u062a\u062d \u0644\u0643 \u0645\u0641\u062a\u0627\u062d \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062b\u0627\u0644\u062b\u0629.',
        choices: [{ text: '\u0633\u0623\u062a\u0648\u062c\u0647 \u0644\u0644\u0645\u062f\u064a\u0646\u0629 \u0627\u0644\u063a\u0627\u0631\u0642\u0629 \u0627\u0644\u0622\u0646.', next: 'k3' }]
      },
      k3: { text: '\u0646\u062c\u0648\u0645 \u0627\u0644\u0635\u062d\u0631\u0627\u0621 \u062a\u0631\u0627\u0641\u0642 \u062e\u0637\u0627\u0643 \u064a\u0627 \u0646\u0627\u062f\u0631.', end: true }
    }
  },
  dana_loft: {
    speakerKey: 'char_dana',
    start: 'd1',
    nodes: {
      d1: { text: '\u0645\u064a\u0646\u0627\u0621 \u0627\u0644\u0644\u0647\u0628 \u0627\u0644\u0623\u0632\u0631\u0642 \u0647\u0648 \u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0628\u062d\u0631 \u0627\u0644\u0645\u0641\u062a\u0648\u062d\u061b \u062a\u062d\u062f\u0651\u062b \u0645\u0639 \u0627\u0644\u0642\u0628\u0637\u0627\u0646 \u0637\u0627\u0631\u0642 \u0644\u0644\u0625\u0628\u062d\u0627\u0631 \u0628\u0642\u0627\u0631\u0628\u0647.', next: 'd2' },
      d2: {
        text: '\u0648\u0627\u0644\u0633\u0641\u064a\u0646\u0629 \u0627\u0644\u062a\u064a \u0644\u0627 \u062a\u063a\u0631\u0642 \u064a\u0631\u0628\u0637\u0647\u0627 \u0628\u0627\u0644\u0645\u064a\u0646\u0627\u0621 \u062c\u0633\u0631 \u062e\u0634\u0628\u064a \u0645\u0636\u0627\u0621 \u0628\u0627\u0644\u0641\u0648\u0627\u0646\u064a\u0633 \u0627\u0644\u0632\u0631\u0642\u0627\u0621.',
        choices: [{ text: '\u0631\u0627\u0626\u0639\u060c \u0633\u0623\u0633\u062a\u0643\u0634\u0641 \u0627\u0644\u0645\u064a\u0646\u0627\u0621 \u0648\u0627\u0644\u0633\u0641\u064a\u0646\u0629.', next: 'd3' }]
      },
      d3: { text: '\u0631\u064a\u0627\u062d \u0645\u064a\u0631\u0627\u0641\u064a\u0644 \u062a\u0643\u0648\u0646 \u0644\u0635\u0627\u0644\u062d\u0643.', end: true }
    }
  },
  fifth_gate: {
    speaker: '\u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u062e\u0627\u0645\u0633\u0629 \u2014 \u0623\u0631\u0643\u0627\u062f\u064a\u0627',
    start: 'fg1',
    nodes: {
      fg1: { text: '\u062a\u062a\u0631\u062f\u0651\u062f \u0623\u0635\u062f\u0627\u0621 \u0627\u0644\u0645\u0645\u0627\u0644\u0643 \u0627\u0644\u062e\u0645\u0633 \u0639\u0628\u0631 \u0627\u0644\u0631\u062e\u0627\u0645 \u0627\u0644\u0645\u0636\u064a\u0621\u060c \u0648\u062a\u0646\u0641\u062a\u062d \u0623\u0645\u0627\u0645\u0643 \u0639\u062a\u0628\u0629 \u0623\u0648\u0631\u0646\u0648\u0631.', next: 'fg2' },
      fg2: {
        text: '\u0644\u0642\u062f \u0623\u062b\u0628\u062a\u0651 \u062c\u062f\u0627\u0631\u062a\u0643 \u064a\u0627 \u0646\u0627\u062f\u0631. \u0627\u0644\u0645\u0645\u0627\u0644\u0643 \u0643\u0644\u0647\u0627 \u0645\u0641\u062a\u0648\u062d\u0629 \u0623\u0645\u0627\u0645\u0643 \u0644\u0644\u0627\u0633\u062a\u0643\u0634\u0627\u0641 \u0648\u062c\u0645\u0639 \u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633.',
        choices: [{ text: '\u0639\u0628\u0648\u0631 \u0627\u0644\u0635\u062f\u0649 \u0648\u0645\u0648\u0627\u0635\u0644\u0629 \u0627\u0644\u0627\u0633\u062a\u0643\u0634\u0627\u0641', next: 'fg3', questAdvance: 'q_fifth_gate' }]
      },
      fg3: { text: '\u0623\u0635\u0628\u062d \u0627\u0644\u0623\u0641\u0642 \u0645\u0641\u062a\u0648\u062d\u0627\u064b \u0628\u064a\u0646 \u0627\u0644\u0638\u0644\u0627\u0644 \u0648\u0627\u0644\u0646\u0648\u0631.', end: true, questAdvance: 'q_fifth_gate' }
    }
  }
});

// KBS_BATCH4_QUESTS_V1: Direct peaceful dialogues with Rayan & Lian
Object.assign(DIALOGUES, {
  companion_rayan: {
    speakerKey: 'char_rayan',
    start: 'cr1',
    nodes: {
      cr1: {
        text: '\u0645\u0627 \u0632\u0644\u062a\u064f \u0623\u0636\u0628\u0637 \u0623\u062f\u0648\u0627\u062a \u0627\u0644\u0631\u0646\u064a\u0646 \u064a\u0627 \u0646\u0627\u062f\u0631. \u0647\u0644 \u062a\u062d\u062a\u0627\u062c \u0645\u0634\u0648\u0631\u0629 \u0642\u0628\u0644 \u0623\u0646 \u0646\u0648\u0627\u0635\u0644\u061f',
        choices: [
          { text: '\u0643\u064a\u0641 \u0646\u062c\u062f \u0634\u0638\u0627\u064a\u0627 \u0627\u0644\u0639\u0627\u0644\u0645 \u0627\u0644\u0633\u0627\u062f\u0633\u061f', next: 'cr_shards', trust: { rayan: 1 } },
          { text: '\u0623\u062e\u0628\u0631\u0646\u064a \u0639\u0646 \u0623\u062f\u0648\u0627\u062a\u064a \u0648\u0628\u0635\u064a\u0631\u0629 \u0627\u0644\u0623\u062b\u0631.', next: 'cr_gear', trust: { rayan: 1 } },
          { text: '\u0644\u0646\u0648\u0627\u0635\u0644 \u0627\u0644\u0637\u0631\u064a\u0642 \u0627\u0644\u0622\u0646.', next: 'cr_end' }
        ]
      },
      cr_shards: {
        text: '\u0641\u064a \u0643\u0644 \u0645\u0645\u0644\u0643\u0629 \u0634\u0638\u064a\u0629 \u0645\u062e\u0641\u064a\u0629: \u0627\u0642\u0631\u0639 \u0627\u0644\u062c\u0631\u0633 \u0627\u0644\u062e\u0627\u0645\u0633 \u0641\u064a \u0625\u064a\u0644\u0648\u0631\u0627\u060c \u0648\u0627\u0641\u062d\u0635 \u0643\u0647\u0641 \u0643\u0645\u0627\u0644 \u0641\u064a \u0641\u0627\u0631\u064a\u0648\u0646\u060c \u0648\u0631\u0627\u0642\u0628 \u0627\u0644\u0628\u0648\u0635\u0644\u0629 \u0648\u0633\u062c\u0644 \u0627\u0644\u0645\u0647\u0627\u0645 [J].',
        end: true
      },
      cr_gear: {
        text: '\u0627\u0633\u062a\u062e\u062f\u0645 [V] \u0644\u0643\u0634\u0641 \u0627\u0644\u0623\u062b\u0631 \u0627\u0644\u062e\u0641\u064a\u060c \u0648\u0627\u0644\u0623\u0631\u0642\u0627\u0645 [1-4] \u0644\u0644\u062a\u0628\u062f\u064a\u0644 \u0628\u064a\u0646 \u0627\u0644\u0645\u0635\u0628\u0627\u062d \u0648\u0627\u0644\u062e\u0637\u0627\u0641 \u0648\u0627\u0644\u0628\u0648\u0635\u0644\u0629 \u0648\u0627\u0644\u062c\u0631\u0633.',
        end: true
      },
      cr_end: {
        text: '\u0623\u0646\u0627 \u062e\u0644\u0641\u0643 \u0645\u0628\u0627\u0634\u0631\u0629 \u064a\u0627 \u0635\u062f\u064a\u0642\u064a.',
        end: true
      }
    }
  },
  companion_lian: {
    speakerKey: 'char_lian',
    start: 'cl1',
    nodes: {
      cl1: {
        text: '\u0623\u0634\u0639\u0631 \u0628\u0646\u0628\u0636 \u0627\u0644\u0630\u0627\u0643\u0631\u0629 \u064a\u0632\u062f\u0627\u062f \u0642\u0648\u0629 \u0643\u0644\u0645\u0627 \u0627\u0642\u062a\u0631\u0628\u0646\u0627 \u0645\u0646 \u0627\u0644\u0628\u0648\u0627\u0628\u0627\u062a. \u0645\u0627 \u0627\u0644\u0630\u064a \u064a\u0634\u063a\u0644 \u0628\u0627\u0644\u0643\u061f',
        choices: [
          { text: '\u0645\u0627 \u0633\u0631\u0651 \u0627\u0644\u0645\u0645\u0627\u0644\u0643 \u0627\u0644\u062e\u0645\u0633 \u0648\u0623\u0648\u0631\u0646\u0648\u0631\u061f', next: 'cl_lore', trust: { lian: 1 } },
          { text: '\u0643\u064a\u0641 \u0646\u0633\u062a\u0639\u062f \u0644\u0644\u0645\u0648\u0627\u062c\u0647\u0627\u062a \u0627\u0644\u0635\u0639\u0628\u0629\u061f', next: 'cl_tip', trust: { lian: 1 } },
          { text: '\u0643\u0644 \u0634\u064a\u0621 \u0628\u062e\u064a\u0631\u060c \u0644\u0646\u0643\u0645\u0644 \u0627\u0644\u0631\u062d\u0644\u0629.', next: 'cl_end' }
        ]
      },
      cl_lore: {
        text: '\u0643\u0627\u0646\u062a \u0627\u0644\u0645\u0645\u0627\u0644\u0643 \u0639\u0627\u0644\u0645\u0627\u064b \u0648\u0627\u062d\u062f\u0627\u064b \u0642\u0628\u0644 \u0623\u0646 \u064a\u0641\u0631\u0651\u0642\u0647\u0627 \u0627\u0644\u0635\u0645\u062a. \u0643\u0644 \u0644\u063a\u0632 \u062a\u062d\u0644\u0651\u0647 \u064a\u0639\u064a\u062f \u062c\u0632\u0621\u0627\u064b \u0645\u0646 \u0635\u0648\u062a\u0647\u0627.',
        end: true
      },
      cl_tip: {
        text: '\u0627\u0633\u062a\u0631\u062d \u0639\u0646\u062f \u0646\u064a\u0631\u0627\u0646 \u0627\u0644\u0645\u062e\u064a\u0651\u0645 \u0644\u0627\u0633\u062a\u0639\u0627\u062f\u0629 \u0642\u0648\u0627\u0643 \u0648\u0627\u0644\u062d\u0641\u0638\u060c \u0648\u0627\u0646\u062a\u0638\u0631 \u0627\u0644\u062d\u0644\u0642\u0629 \u0627\u0644\u062d\u0645\u0631\u0627\u0621 \u0644\u0644\u0635\u062f \u0628\u0640 [Q] \u0623\u0648 \u0627\u0644\u062a\u0641\u0627\u062f\u064a \u0628\u0640 [F].',
        end: true
      },
      cl_end: {
        text: '\u0645\u0639\u0627\u064b \u0633\u0646\u0643\u0634\u0641 \u0645\u0627 \u0648\u0631\u0627\u0621 \u0627\u0644\u0638\u0644\u0627\u0644.',
        end: true
      }
    }
  }
});

export function createQuestDialogueSystem({ onToast, onSaveRequest, audio }) {
  const overlay = document.createElement('div');
  overlay.id = 'dialogue-overlay';
  overlay.dir = 'rtl';
  overlay.style.cssText = 'position:fixed;inset:0;display:none;align-items:flex-end;justify-content:center;padding:24px;z-index:60;pointer-events:none;';
  overlay.innerHTML = `
    <div id="dlg-card" style="width:min(920px,94vw);background:rgba(10,14,24,.88);border:1px solid rgba(217,178,106,.45);border-radius:14px;padding:18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.45);pointer-events:auto;font-family:Cairo,Tahoma,sans-serif;color:#f2e7cf;">
      <div id="dlg-speaker" style="color:#f2d79f;font-size:15px;margin-bottom:8px;font-weight:700;"></div>
      <div id="dlg-text" style="min-height:56px;line-height:1.9;font-size:18px;white-space:pre-wrap;"></div>
      <div id="dlg-choices" style="display:flex;flex-direction:column;gap:8px;margin-top:14px;"></div>
      <div id="dlg-hint" style="margin-top:10px;font-size:12px;color:#b9c6d8;opacity:.85;">${t('dlg_hint_intro')}</div>
    </div>`;
  document.body.appendChild(overlay);
  const speakerEl = overlay.querySelector('#dlg-speaker');
  const textEl = overlay.querySelector('#dlg-text');
  const choicesEl = overlay.querySelector('#dlg-choices');
  const hintEl = overlay.querySelector('#dlg-hint');

  const objective = document.createElement('div');
  objective.id = 'quest-objective';
  objective.dir = 'rtl';
  objective.style.cssText = 'position:fixed;top:96px;right:18px;max-width:min(420px,88vw);padding:10px 14px;background:rgba(10,14,24,.62);border:1px solid rgba(217,178,106,.28);border-radius:10px;color:#f2e7cf;font:13px/1.8 Cairo,Tahoma,sans-serif;z-index:30;pointer-events:none;display:none;';
  const objectiveText = document.createElement('div');
  const objectiveHints = document.createElement('div');
  objectiveHints.textContent = t('hud_key_hints');
  objectiveHints.style.cssText = 'margin-top:5px;padding-top:5px;border-top:1px solid rgba(217,178,106,.2);font-size:11px;color:#9fb8d4;line-height:1.6;';
  objective.appendChild(objectiveText);
  objective.appendChild(objectiveHints);
  document.body.appendChild(objective);

  const state = {
    active: false,
    dialogueId: null,
    nodeId: null,
    fullText: '',
    shownChars: 0,
    typeTimer: 0,
    choices: [],
    selected: 0,
    questIndex: 0,
    completed: {},
    visitedLandmarks: {},
    echoes: {},
    trust: { rayan: 0, lian: 0, murad: 0, silence: 0 },
    pendingAdvance: null
  };

  function currentQuest() { return QUESTS[state.questIndex] || null; }

  function syncObjective() {
    const q = currentQuest();
    if (!q) { objective.style.display = 'none'; return; }
    objective.style.display = 'block';
    objectiveText.textContent = t('hud_active_quest') + ': ' + t(q.titleKey) + ' \u2014 ' + (q.objText || t(q.objKey));
    objectiveHints.textContent = t('hud_key_hints');
  }

  // Resolves the active quest destination for the compass, beacon and world map.
  function getTarget() {
    const q = currentQuest();
    if (!q) return null;
    if (q.kind === 'reach') {
      return {
        id: 'q_cave',
        nameKey: TARGET_INFO.q_cave.nameKey,
        x: q.pos.x,
        z: q.pos.z,
        kind: 'reach'
      };
    }
    if (q.kind === 'visit') {
      for (let i = 0; i < q.targets.length; i++) {
        const id = q.targets[i];
        if (state.visitedLandmarks[id]) continue;
        for (let j = 0; j < LANDMARKS.length; j++) {
          if (LANDMARKS[j][0] === id) {
            return { id, nameKey: LANDMARK_NAME_KEYS[id] || id, x: LANDMARKS[j][1], z: LANDMARKS[j][2], kind: 'visit' };
          }
        }
      }
      return null;
    }
    const info = TARGET_INFO[q.targetId];
    return {
      id: q.targetId,
      nameKey: info ? info.nameKey : 'hud_active_quest',
      x: info ? info.x : 0,
      z: info ? info.z : 0,
      kind: q.kind
    };
  }

  function showToast(msg) { if (onToast) onToast(msg); }

  function openDialogue(dialogueId) {
    const d = DIALOGUES[dialogueId];
    if (!d) return false;
    state.active = true;
    state.dialogueId = dialogueId;
    state.pendingAdvance = null;
    overlay.style.display = 'flex';
    setNode(d.start);
    if (audio) audio.playUi();
    return true;
  }

  function setNode(nodeId) {
    const d = DIALOGUES[state.dialogueId];
    if (!d) return closeDialogue();
    const node = d.nodes[nodeId];
    if (!node) return closeDialogue();
    state.nodeId = nodeId;
    state.fullText = node.text || t(node.textKey);
    state.shownChars = 0;
    state.typeTimer = 0;
    state.choices = Array.isArray(node.choices) ? node.choices : [];
    state.selected = 0;
    speakerEl.textContent = d.speaker || t(d.speakerKey);
    hintEl.textContent = state.choices.length ? t('dlg_hint_choice') : t('dlg_hint_advance');
    renderChoices();
    renderText();
  }

  function renderText() {
    textEl.textContent = state.fullText.slice(0, state.shownChars);
  }

  function renderChoices() {
    choicesEl.innerHTML = '';
    // Only show choices when text fully revealed
    if (state.shownChars < state.fullText.length) return;
    for (let i = 0; i < state.choices.length; i++) {
      const c = state.choices[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dir = 'rtl';
      const selected = i === state.selected;
      btn.style.cssText = 'text-align:right;padding:10px 12px;border-radius:10px;border:1px solid ' + (selected ? 'rgba(127,230,255,.85)' : 'rgba(217,178,106,.28)') + ';background:' + (selected ? 'rgba(40,70,100,.65)' : 'rgba(255,255,255,.04)') + ';color:#f2e7cf;font:15px Cairo,Tahoma,sans-serif;cursor:pointer;';
      btn.textContent = (i + 1) + '. ' + (c.text || t(c.textKey));
      btn.addEventListener('click', (e) => { e.preventDefault(); state.selected = i; chooseCurrent(); });
      btn.addEventListener('mouseenter', () => { state.selected = i; renderChoices(); });
      choicesEl.appendChild(btn);
    }
  }

  function revealAll() {
    if (state.shownChars < state.fullText.length) {
      state.shownChars = state.fullText.length;
      renderText();
      renderChoices();
      return true;
    }
    return false;
  }

  function applyChoice(choice) {
    if (!choice) return;
    if (choice.trust) {
      for (const k of Object.keys(choice.trust)) {
        if (typeof state.trust[k] === 'number') state.trust[k] += choice.trust[k];
      }
    }
    if (choice.questAdvance) tryAdvance(choice.questAdvance);
  }

  function finishNode(node) {
    if (node.questAdvance) tryAdvance(node.questAdvance);
    if (node.echo && !state.echoes[node.echo.id]) {
      state.echoes[node.echo.id] = node.echo;
      showToast(t('hud_codex_unlocked', { title: node.echo.title || t(node.echo.titleKey) }));
      if (audio) audio.playQuest();
    }
    closeDialogue();
  }

  function chooseCurrent() {
    if (!state.active) return;
    const d = DIALOGUES[state.dialogueId];
    const node = d && d.nodes[state.nodeId];
    if (!node) return closeDialogue();
    if (revealAll()) return;
    if (state.choices.length) {
      const choice = state.choices[state.selected] || state.choices[0];
      applyChoice(choice);
      if (choice && choice.next) setNode(choice.next);
      else closeDialogue();
      if (audio) audio.playUi();
      return;
    }
    if (node.end) {
      finishNode(node);
      return;
    }
    if (node.next) { setNode(node.next); if (audio) audio.playUi(); }
    else closeDialogue();
  }

  function closeDialogue() {
    state.active = false;
    state.dialogueId = null;
    state.nodeId = null;
    state.choices = [];
    overlay.style.display = 'none';
    syncObjective();
  }

  function tryAdvance(questId) {
    const q = currentQuest();
    if (!q || q.id !== questId) return false;
    state.completed[q.id] = true;
    state.questIndex = Math.min(QUESTS.length, state.questIndex + 1);
    showToast(t('hud_quest_completed', { title: t(q.titleKey) }));
    const next = currentQuest();
    if (next) showToast(t('hud_quest_updated', { objective: next.objText || t(next.objKey) }));
    syncObjective();
    if (audio) audio.playQuest();
    if (onSaveRequest) onSaveRequest('quest');
    return true;
  }

  // KBS_QUESTS_FLOW_V1: Landmark discovery toast/counter + smooth q_cave -> q_echo flow
  const _kbsLandmarkTargets = ['memory_library', 'guardian_citadel', 'sunken_city', 'unsinkable_ship', 'heart_spire'];
  const _kbsLandmarkNames = {
    memory_library: 'مكتبة الذكريات',
    guardian_citadel: 'قلعة الحراس',
    sunken_city: 'المدينة الغارقة',
    unsinkable_ship: 'السفينة التي لا تغرق',
    heart_spire: 'برج القلب'
  };

  function markLandmarkVisited(id) {
    if (!id) return;
    if (_kbsLandmarkTargets.includes(id) && !state.visitedLandmarks[id]) {
      state.visitedLandmarks[id] = true;
      const done = [];
      const left = [];
      for (let i = 0; i < _kbsLandmarkTargets.length; i++) {
        const key = _kbsLandmarkTargets[i];
        if (state.visitedLandmarks[key]) done.push(key);
        else left.push(_kbsLandmarkNames[key]);
      }
      const tail = left.length ? ' — المتبقي: ' + left.join('، ') : '';
      showToast(`تم اكتشاف: ${_kbsLandmarkNames[id]} (${done.length}/${_kbsLandmarkTargets.length})${tail}`);
      if (audio && typeof audio.playUi === 'function') audio.playUi();
      syncObjective();
    }
    const q = currentQuest();
    if (q && q.kind === 'visit') {
      let all = true;
      for (let i = 0; i < q.targets.length; i++) {
        if (!state.visitedLandmarks[q.targets[i]]) { all = false; break; }
      }
      if (all) tryAdvance(q.id);
    }
  }

  function notifyEchoUsed(origin) {
    if (!origin) return;
    let q = currentQuest();
    if (!q) return;
    const dx = origin.x - (-610);
    const dz = origin.z - (-150);
    if (dx * dx + dz * dz >= 90 * 90) return;
    if (q.id === 'q_cave') {
      tryAdvance('q_cave');
      q = currentQuest();
    }
    if (q && q.kind === 'echo') tryAdvance(q.id);
  }

  function notifyInteract(result, playerPos) {
    if (result) {
      const id = result.id || null;
      if (id && DIALOGUES[id]) {
        return openDialogue(id);
      }
      if (result.type === 'npc' && result.id && DIALOGUES[result.id]) {
        return openDialogue(result.id);
      }
      if (result.type === 'story' && result.id === 'SCENE_01_ASH_VILLAGE' && DIALOGUES['nader_cottage']) {
        return openDialogue('nader_cottage');
      }
      if (result.type === 'puzzleSolved' && result.targetId === 'five_eyed_portal') {
        const cq1 = currentQuest();
        if (cq1 && cq1.id === 'q_cave') tryAdvance('q_cave');
        const cq2 = currentQuest();
        if (cq2 && cq2.id === 'q_echo') tryAdvance('q_echo');
      }
      // Generic landmark visits by id
      if (id) markLandmarkVisited(id);
    }
    // Generic landmark visits by position
    if (playerPos) {
      for (let i = 0; i < LANDMARKS.length; i++) {
        const lm = LANDMARKS[i];
        const dx = playerPos.x - lm[1];
        const dz = playerPos.z - lm[2];
        if (dx * dx + dz * dz < 120 * 120) markLandmarkVisited(lm[0]);
      }
    }
    return false;
  }

  function update(dt, playerPos) {
    if (state.active) {
      if (state.shownChars < state.fullText.length) {
        state.typeTimer -= dt;
        const speed = 34; // chars per sec
        let changed = false;
        while (state.typeTimer <= 0 && state.shownChars < state.fullText.length) {
          state.shownChars++;
          state.typeTimer += 1 / speed;
          changed = true;
        }
        if (state.shownChars > state.fullText.length) { state.shownChars = state.fullText.length; changed = true; }
        if (changed) {
          renderText();
          if (state.shownChars >= state.fullText.length) renderChoices();
        }
      }
      return;
    }
    const q = currentQuest();
    if (!q || !playerPos) return;
    if (q.kind === 'reach') {
      const dx = playerPos.x - q.pos.x;
      const dz = playerPos.z - q.pos.z;
      if (dx * dx + dz * dz <= q.radius * q.radius) tryAdvance(q.id);
    } else if (q.kind === 'visit') {
      // also detect by proximity
      notifyInteract(null, playerPos);
    }
  }

  function handleAction(action) {
    if (!state.active) return false;
    if (action === 'advance' || action === 'interact') { chooseCurrent(); return true; }
    if (action === 'up') { if (state.choices.length) { state.selected = (state.selected + state.choices.length - 1) % state.choices.length; renderChoices(); } return true; }
    if (action === 'down') { if (state.choices.length) { state.selected = (state.selected + 1) % state.choices.length; renderChoices(); } return true; }
    if (action.startsWith('choice:')) {
      const idx = Number(action.split(':')[1]) - 1;
      if (idx >= 0 && idx < state.choices.length) { state.selected = idx; renderChoices(); chooseCurrent(); return true; }
    }
    return false;
  }

  function isActive() { return state.active; }

  function getSaveData() {
    return {
      questIndex: state.questIndex,
      completed: clone(state.completed),
      visitedLandmarks: clone(state.visitedLandmarks),
      echoes: clone(state.echoes),
      trust: clone(state.trust)
    };
  }

  function applySaveData(data) {
    if (!data || typeof data !== 'object') return;
    if (Number.isFinite(data.questIndex)) state.questIndex = clampInt(data.questIndex, 0, QUESTS.length);
    if (data.completed && typeof data.completed === 'object') state.completed = { ...data.completed };
    if (data.visitedLandmarks && typeof data.visitedLandmarks === 'object') state.visitedLandmarks = { ...data.visitedLandmarks };
    if (data.echoes && typeof data.echoes === 'object') state.echoes = { ...data.echoes };
    if (data.trust && typeof data.trust === 'object') state.trust = { ...state.trust, ...data.trust };
    syncObjective();
  }

  function clampInt(v, a, b) { v = v | 0; return v < a ? a : (v > b ? b : v); }

  function reset() {
    state.questIndex = 0;
    state.completed = {};
    state.visitedLandmarks = {};
    state.echoes = {};
    state.trust = { rayan: 0, lian: 0, murad: 0, silence: 0 };
    closeDialogue();
    syncObjective();
  }

  function getJournalData() {
    const q = currentQuest();
    const doneCount = QUESTS.filter((qq) => state.completed[qq.id]).length;
    return {
      activeTitle: q ? t(q.titleKey) : '',
      activeObj: q ? (q.objText || t(q.objKey)) : '',
      completed: QUESTS.filter((qq) => state.completed[qq.id]).map((qq) => t(qq.titleKey)),
      totalQuests: QUESTS.length,
      doneQuests: doneCount,
      echoes: Object.values(state.echoes),
      trust: { ...state.trust },
      visitedLandmarks: { ...state.visitedLandmarks }
    };
  }

  syncObjective();

  return {
    overlay,
    objective,
    update,
    notifyInteract,
    notifyEchoUsed,
    markLandmarkVisited,
    handleAction,
    isActive,
    openDialogue,
    tryAdvance,
    getSaveData,
    applySaveData,
    reset,
    getJournalData,
    getTarget,
    getTrustValue: (key) => Number(state.trust[key] || 0),
    SAVE_KEY
  };
}
