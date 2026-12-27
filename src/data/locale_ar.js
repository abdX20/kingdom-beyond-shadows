// ============================================================================
// src/data/locale_ar.js — [FROZEN NARRATIVE & UI DATA MODULE]
// Kingdom Beyond Shadows (مملكة ما وراء الظلال)
// All player-facing Arabic text, canonical Act 1 scripts, 50 main quest titles,
// 30 character profiles, UI labels, and RTL formatting helpers.
// ============================================================================

export const LOCALE_AR = {
  // --- Title Screen & Bootloader ---
  game_title: "مملكة ما وراء الظلال",
  game_subtitle: "الليلة التي نسيها العالم",
  boot_loading: "جارٍ نسج الشفق وتوليد الممالك...",
  boot_textures: "توليد الخامات الحجرية والنقوش القديمة...",
  boot_world: "بناء تضاريس الممالك الخمس...",
  boot_audio: "تهيئة الأوركسترا التفاعلية...",
  btn_start_journey: "ابدأ الرحلة",
  btn_continue: "متابعة المغامرة",
  btn_new_game: "رحلة جديدة",
  btn_load_game: "تحميل حفظ",
  btn_settings: "الإعدادات",
  btn_resume: "استئناف اللعب",
  btn_save_now: "حفظ التقدم الآن",
  btn_export_save: "تصدير ملف الحفظ (JSON)",
  btn_import_save: "استيراد ملف حفظ",
  btn_skip_hold: "اضغط مطولاً على (Space) للتخطي",

  // --- HUD & Compass ---
  hud_health: "الصحة",
  hud_stamina: "التحمل",
  hud_focus: "تركيز البصيرة",
  hud_echo_active: "بصيرة الأثر مفعّلة",
  hud_echo_ready: "بصيرة الأثر جاهزة (V)",
  hud_interact: "اضغط [F] للتفاعل",
  hud_talk: "اضغط [F] للتحدث مع {name}",
  hud_examine: "اضغط [F] للفحص",
  hud_ring_bell: "اضغط [F] لدق الجرس الخامس",
  hud_campfire: "اضغط [F] للراحة والحفظ عند الموقد",
  hud_sail: "اضغط [F] لقيادة السفينة",
  hud_dist_m: "{dist} م",
  compass_n: "ش",
  compass_s: "ج",
  compass_e: "ق",
  compass_w: "غ",
  hud_active_quest: "المهمة النشطة",
  hud_quest_started: "مهمة جديدة: {title}",
  hud_quest_updated: "تحديث المهمة: {objective}",
  hud_quest_completed: "اكتملت المهمة: {title}",
  hud_codex_unlocked: "تمت إضافة مخطوطة جديدة إلى الموسوعة: {title}",
  hud_sixth_clue: "اكتشفت شظية من العالم السادس ({count} / 5)",
  hud_save_success: "تم حفظ التقدم بنجاح",
  hud_parry_perfect: "صدّ رنّان!",
  hud_evade_perfect: "مراوغة مثالية!",

  // --- Dialogue Tones ---
  tone_inquiry: "استفسار",
  tone_empathy: "تعاطف",
  tone_doubt: "شك",
  tone_action: "حسم",
  choice_continue: "متابعة",

  // --- Menu Tabs ---
  tab_map: "خريطة العالم (M)",
  tab_quests: "سجل المهمات (J)",
  tab_codex: "موسوعة العالم",
  tab_skills: "شجرة المهارات (K)",
  tab_inventory: "الحقيبة والحدادة (I)",
  tab_settings: "الإعدادات (Esc)",
  filter_main: "رئيسية",
  filter_side: "جانبية",
  filter_secret: "سرية",
  filter_completed: "مكتملة",

  // --- Map UI ---
  map_title: "خريطة الممالك الخمس",
  map_layer_surface: "السطح",
  map_layer_depths: "الأعماق وأور-نور",
  map_fast_travel: "السفر السريع إلى {name}",
  map_waypoint_set: "تم وضع علامة توجيه ضوئية",
  map_fog_hint: "استكشف المناطق وأشعل المواقد لتبديد ضباب الخريطة",

  // --- Settings & Graphics ---
  set_graphics: "الرسوميات والأداء",
  set_audio: "الصوت والموسيقى",
  set_preset: "مستوى الجودة",
  preset_ultra: "فائق (Ultra)",
  preset_high: "عالي (High)",
  preset_medium: "متوسط (Medium)",
  preset_low: "منخفض (Low)",
  preset_potato: "أداء أقصى",
  set_res_scale: "دقة العرض",
  set_auto_drs: "تعديل الدقة التلقائي (60 FPS)",
  set_shadows: "جودة الظلال",
  set_reflections: "انعكاسات المياه",
  set_grass: "كثافة الأعشاب والغابات",
  set_volumetrics: "الأشعة الحجمية والضباب",
  set_ssao: "الظلال المحيطية (SSAO)",
  set_bloom: "التوهج السينمائي (HDR Bloom)",
  set_lut: "الطابع اللوني",
  lut_twilight: "شفق الظلال",
  lut_golden: "غسق ذهبي",
  lut_noir: "ليل نوار",
  lut_ornoor: "نور أور-نور",
  set_vol_master: "الصوت العام",
  set_vol_music: "الموسيقى التفاعلية",
  set_vol_sfx: "المؤثرات الصوتية",
  set_vol_ambience: "أجواء العالم ونبرة الحوار",
  set_voice_cadence: "نبرات صوتية مرافقة للترجمة",
  opt_off: "إيقاف",
  opt_on: "تفعيل",

  // --- Photo Mode ---
  photo_title: "وضع التصوير السينمائي",
  photo_fov: "زاوية العدسة (FOV)",
  photo_roll: "إمالة الكاميرا",
  photo_exposure: "التعريض الضوئي",
  photo_hide_ui: "إخفاء الواجهة (H)",
  photo_exit: "خروج (P / Esc)",

  // --- The Five Kingdoms & Sub-Realms ---
  kingdom_elora: "مملكة إيلورا",
  kingdom_elora_desc: "غابات الشفق العملاقة والأنهار، حيث ترقد مكتبة الذكريات وبرج الساعة.",
  kingdom_varion: "مملكة فاريون",
  kingdom_varion_desc: "قمم الثلج والبازلت الأسود، معقل قلعة الحراس وقسم الصمت القديم.",
  kingdom_zahir: "مملكة زاهير",
  kingdom_zahir_desc: "الصحارى الشاسعة والواحات، حيث تدفن الرمال مدينة الحضارة الأولى.",
  kingdom_miravel: "مملكة ميرافيل",
  kingdom_miravel_desc: "البحار العاصفة والجزر الضبابية، وموطن السفينة التي لا تغرق.",
  kingdom_arcadia: "مملكة أركاديا",
  kingdom_arcadia_desc: "العاصمة القديمة المدرّجة، حيث يتأرجح قلب النور فوق الأبواب الخمسة.",
  realm_ornoor: "أور-نور — المدينة المنسية",
  poi_ash_village: "قرية الرماد",
  poi_eastern_forest: "الغابة الشرقية",
  poi_eastern_cave: "الكهف القديم",
  poi_tavern: "حانة أبي سليم",
  poi_clocktower: "برج الساعة",
  poi_memory_library: "مكتبة الذكريات",
  poi_guardian_citadel: "قلعة الحراس",
  poi_sunken_city: "المدينة تحت الرمال",
  poi_unsinkable_ship: "السفينة التي لا تغرق (أثر الفجر)",
  poi_heart_spire: "برج قلب النور",

  // --- Rayan's Gadgets & Skills ---
  gadget_1_name: "المصباح الرنّان",
  gadget_1_desc: "يبدد الظلال الكثيفة ويكشف الحبر الخفي ويذيب أختام الصقيع.",
  gadget_2_name: "خطاف البكرة الآلي",
  gadget_2_desc: "يرتبط بالحلقات النحاسية القديمة للتسلق والعبور فوق الهوّات.",
  gadget_3_name: "بوصلة الأسطرلاب",
  gadget_3_desc: "تخترق سراب صحراء زاهير وتدلّ على الشظايا والآثار المخفية.",
  gadget_4_name: "جرس المرساة الطورية",
  gadget_4_desc: "يجمد المنصات المتحركة مؤقتاً ويبدد ضباب البحر المحظور.",
  skill_tree_seer: "مسار البصيرة",
  skill_tree_blade: "مسار النصل",
  skill_tree_artificer: "مسار الآثار",
  item_elixir: "إكسير الشفاء",
  item_tonic: "جرعة التركيز",
  item_spark_bomb: "قنبلة الشرر",
  item_echo_shard: "شظية الصدى",
  item_sixth_shard: "شظية العالم السادس",
  weapon_twilight_blade: "نصل الشفق",

  // --- The 30 Characters ---
  char_nader: "نادر",
  char_lian: "ليان",
  char_rayan: "ريان",
  char_murad: "مراد",
  char_silence: "حارس الصمت",
  char_abu_salim: "أبو سليم (صاحب الحانة)",
  char_umm_tala: "أم تالا",
  char_idris: "الحكيم إدريس",
  char_najm: "نجم",
  char_weeping_echo: "الظل الباكي",
  char_saron: "الشيخ سارون",
  char_yara: "يارا",
  char_burhan: "الحداد برهان",
  char_kamal: "الحارس المكسور كمال",
  char_layla: "ليلى الثلجية",
  char_karim: "كريم الفلكي",
  char_samira: "سميرة",
  char_zaydun: "التاجر زيدون",
  char_mansour: "شيخ الواحة منصور",
  char_salma: "المهندسة سلمى",
  char_tariq: "القبطان طارق",
  char_dana: "دانا",
  char_younes: "حارس المنارة يونس",
  char_maram: "مرام",
  char_nadim: "القبطان الشبح نديم",
  char_kinan: "الوزير كنان",
  char_noura: "القائدة نورة",
  char_jalal: "الأرشيفي الأكبر جلال",
  char_oren: "أورين",
  char_seline: "سيلين",
  char_unknown_woman: "صوت امرأة مجهولة",
  char_old_man: "الرجل العجوز",
  char_unknown_voice: "الصوت المجهول",

  // --- The 10 Chapters ---
  ch_01: "الفصل الأول: الليلة التي نسيها العالم",
  ch_02: "الفصل الثاني: مكتبة الذكريات",
  ch_03: "الفصل الثالث: مملكة الثلج",
  ch_04: "الفصل الرابع: مدينة تحت الرمال",
  ch_05: "الفصل الخامس: السفينة الأخيرة",
  ch_06: "الفصل السادس: خيانة في العاصمة",
  ch_07: "الفصل السابع: الأسماء المفقودة",
  ch_08: "الفصل الثامن: الباب الخامس",
  ch_09: "الفصل التاسع: الحقيقة القديمة",
  ch_10: "الفصل العاشر: نهاية الظلال",

  // --- All 50 Main Quest Titles & Key Act 1 Objectives ---
  q_mq01_title: "المهمة الرئيسية 01 – سر الحجر الأسود",
  q_mq01_obj1: "تحدث مع ريان.",
  q_mq01_obj2: "اذهب إلى الغابة الشرقية.",
  q_mq01_obj3: "ابحث عن الكهف القديم.",
  q_mq01_obj4: "اكتشف مصدر الضوء الغامض.",
  q_mq02_title: "المهمة الرئيسية 02 – همسات الجدران",
  q_mq02_obj1: "استخدم بصيرة الأثر [V] لكشف رموز الباب ذي العيون الخمس.",
  q_mq02_obj2: "أعد محاذاة الحلقات الحجرية لفتح الممر الداخلي.",
  q_mq03_title: "المهمة الرئيسية 03 – المدينة المدفونة",
  q_mq03_obj1: "اعبر الساحة السفلية للمدينة الغامضة وتصدّ لأطياف الظل.",
  q_mq04_title: "المهمة الرئيسية 04 – صدى الصوت المجهول",
  q_mq04_obj1: "تتبع الخيط الأزرق نحو القاعة المركزية.",
  q_mq05_title: "المهمة الرئيسية 05 – حارس الصمت",
  q_mq05_obj1: "واجه حارس الصمت واكتشف الحقيقة الصادمة.",
  q_mq06_title: "المهمة الرئيسية 06 – حقيقة العجوز",
  q_mq07_title: "المهمة الرئيسية 07 – الباحثة الغامضة",
  q_mq08_title: "المهمة الرئيسية 08 – برج الساعة",
  q_mq09_title: "المهمة الرئيسية 09 – أروقة الماء",
  q_mq10_title: "المهمة الرئيسية 10 – صدى الناقوس",
  q_mq11_title: "المهمة الرئيسية 11 – طريق الصقيع",
  q_mq12_title: "المهمة الرئيسية 12 – قرية الجمر",
  q_mq13_title: "المهمة الرئيسية 13 – التسلل إلى القلعة",
  q_mq14_title: "المهمة الرئيسية 14 – غرفة أورين المختومة",
  q_mq15_title: "المهمة الرئيسية 15 – نزال فوق الجليد",
  q_mq16_title: "المهمة الرئيسية 16 – هروب نحو الجنوب",
  q_mq17_title: "المهمة الرئيسية 17 – خريطة النجوم المفقودة",
  q_mq18_title: "المهمة الرئيسية 18 – سراب الصحراء",
  q_mq19_title: "المهمة الرئيسية 19 – خطيئة الحضارة الأولى",
  q_mq20_title: "المهمة الرئيسية 20 – عملاق الرمل",
  q_mq21_title: "المهمة الرئيسية 21 – ميناء المنارة",
  q_mq22_title: "المهمة الرئيسية 22 – جرس المرساة",
  q_mq23_title: "المهمة الرئيسية 23 – عبور البحر المحظور",
  q_mq24_title: "المهمة الرئيسية 24 – السفينة التي لا تغرق",
  q_mq25_title: "المهمة الرئيسية 25 – اعتراف ليان",
  q_mq26_title: "المهمة الرئيسية 26 – بوابات أركاديا",
  q_mq27_title: "المهمة الرئيسية 27 – مجلس الشفق",
  q_mq28_title: "المهمة الرئيسية 28 – أرشيف الظلال",
  q_mq29_title: "المهمة الرئيسية 29 – الفخ الذهبي",
  q_mq30_title: "المهمة الرئيسية 30 – الهروب عبر السراديب",
  q_mq31_title: "المهمة الرئيسية 31 – رماد الماضي",
  q_mq32_title: "المهمة الرئيسية 32 – آلة الأخت المفقودة",
  q_mq33_title: "المهمة الرئيسية 33 – اسم المدينة المنسية",
  q_mq34_title: "المهمة الرئيسية 34 – سقوط القناع",
  q_mq35_title: "المهمة الرئيسية 35 – نداء الممالك",
  q_mq36_title: "المهمة الرئيسية 36 – تحالف الشفق",
  q_mq37_title: "المهمة الرئيسية 37 – كسر الحصار",
  q_mq38_title: "المهمة الرئيسية 38 – صعود البرج الأدنى",
  q_mq39_title: "المهمة الرئيسية 39 – مفاتيح العيون الخمس",
  q_mq40_title: "المهمة الرئيسية 40 – عبور العتبة",
  q_mq41_title: "المهمة الرئيسية 41 – شوارع بلا زمن",
  q_mq42_title: "المهمة الرئيسية 42 – الدقائق السبع",
  q_mq43_title: "المهمة الرئيسية 43 – صوت سيلين",
  q_mq44_title: "المهمة الرئيسية 44 – طفل العتبة",
  q_mq45_title: "المهمة الرئيسية 45 – انكسار القلب",
  q_mq46_title: "المهمة الرئيسية 46 – القمة المتصدعة",
  q_mq47_title: "المهمة الرئيسية 47 – سقوط الوزير",
  q_mq48_title: "المهمة الرئيسية 48 – الأصل الصامت",
  q_mq49_title: "المهمة الرئيسية 49 – الخيار الأخير",
  q_mq50_title: "المهمة الرئيسية 50 – فجر ما وراء الظلال",

  // --- Flagship Side Quests ---
  q_sq001_title: "سر الجرس الخامس",
  q_sq001_obj1: "تحدث مع أبي سليم في حانة قرية الرماد حول المدينة المفقودة.",
  q_sq001_obj2: "اقترب من برج الساعة وقرر مصير الجرس الخامس.",
  q_sq002_title: "آلة شوربة الأحذية الهاربة",
  q_sq003_title: "أزهار الشفق لأم تالا",
  q_sq021_title: "اعتراف الحارس المكسور",
  q_sq041_title: "السماء الناقصة",
  q_sq061_title: "الجزيرة التي تتحرك كل قمر",
  q_sq081_title: "الرف المحظور في الأرشيف",

  // --- The Four Endings ---
  ending_1_title: "نهاية إعادة النور",
  ending_1_desc: "كسرت ختم النسيان وأعدت الفجر إلى الممالك الخمس؛ استعادت البشرية ذاكرتها لتواجه الحقيقة بشجاعة.",
  ending_2_title: "نهاية النسيان",
  ending_2_desc: "أبقيت سر المدينة مدفوناً رحمةً بالناس، وبقيت وحدك تحمل ذاكرة عالم لم يعد يتذكره أحد.",
  ending_3_title: "نهاية الحراس",
  ending_3_desc: "تقلّدت عباءة أورين وأصبحت الحارس الجديد للأبواب الخمسة، ساهراً إلى الأبد على توازن النور والظل.",
  ending_4_title: "النهاية السرية – العالم السادس",
  ending_4_desc: "انفتحت العين السادسة وراء السماء، لتكشف أفقاً لم ترسمه أي خريطة... وهذه لم تكن النهاية، بل بداية حكاية أكبر.",

  // --- Core Codex Entries ---
  codex_oren_message_title: "رسالة أورين داخل البرج القديم",
  codex_oren_message_body:
    "«عندما يعود الطفل الذي لا يتذكر اسمه، ستُفتح الأبواب الخمسة، وسيعرف العالم أن الظلام لم يكن عدوه الحقيقي قط.»",
  codex_seven_minutes_title: "الليلة التي غاب فيها الضوء سبع دقائق",
  codex_seven_minutes_body:
    "منذ تسعمئة عام، انطفأ قلب النور لسبع دقائق كاملة. وحين عاد الشفق، لم تبقَ من المدينة السادسة ولا من أهلها حتى ذكرى في قلوب الأحياء."
};

// ============================================================================
// CANONICAL VERBATIM ARABIC SCRIPTS (ACT 1 + TAVERN + WALKING BANTER)
// Must be played verbatim by src/systems/dialogue_engine.js
// ============================================================================

export const SCENES_AR = {
  SCENE_00_PROLOGUE: {
    id: "SCENE_00_PROLOGUE",
    title: "الليلة التي نسيها العالم",
    cinematic: true,
    lines: [
      { cue: "black_screen_wind", speaker: "char_old_man", text: "«هل تعرف ما أصعب شيء يمكن أن يحدث للإنسان؟»", pause: 1.8 },
      { cue: "silence_beat", speaker: "char_old_man", text: "«أن يفقد شخصاً يحبه؟ لا...»", pause: 1.5 },
      { cue: "stars_appear", speaker: "char_old_man", text: "«أن ينسى أنه كان موجوداً من الأساس.»", pause: 2.2 },
      { cue: "stars_vanishing", speaker: "char_unknown_woman", text: "«أورين! لقد بدأت! يجب أن نغلق البوابة!»", pause: 1.6 },
      { cue: "blue_tower_reveal", speaker: "char_oren", text: "«لا يمكننا إغلاقها الآن!»", pause: 1.4 },
      { cue: "tower_surge", speaker: "char_unknown_woman", text: "«إذا بقيت مفتوحة، فلن يبقى شيء!»", pause: 1.6 },
      { cue: "tower_core_glow", speaker: "char_oren", text: "«وإذا أغلقناها، فلن يعرف أحد الحقيقة أبداً!»", pause: 1.9 },
      { cue: "tower_climax", speaker: "char_oren", text: "«سامحيني... ليس لدينا خيار آخر.»", pause: 2.0 },
      { cue: "white_flash_titlecard", speaker: null, text: "بعد 900 سنة...", pause: 3.0 }
    ]
  },

  SCENE_01_ASH_VILLAGE: {
    id: "SCENE_01_ASH_VILLAGE",
    title: "قرية الرماد",
    cinematic: false,
    lines: [
      { cue: "door_knock", speaker: "char_nader", text: "«مين؟»" },
      { speaker: "char_rayan", text: "«أنا! افتح قبل ما أقرر إن الباب ملكي!»" },
      { speaker: "char_nader", text: "«ريان، الساعة لسه ما صارت سبعة!»" },
      { speaker: "char_rayan", text: "«ممتاز! يعني عندك وقت كافي لتسمع أعظم اكتشاف في تاريخ البشرية!»" },
      { speaker: "char_nader", text: "«آخر مرة قلت هيك، صنعت آلة بتعمل شوربة من الأحذية.»" },
      { speaker: "char_rayan", text: "«كانت تجربة علمية غير مفهومة من قبل المجتمع.»" },
      { cue: "door_open", speaker: "char_rayan", text: "«صباح الخير!»" },
      { speaker: "char_nader", text: "«شو بدك؟»" },
      { speaker: "char_rayan", text: "«أولاً، أنا صديقك، ثانياً، عندي خبر، وثالثاً، لا تسألني عن الآلة القديمة.»" },
      { speaker: "char_nader", text: "«يعني أنت جاي بسبب الآلة القديمة؟»" },
      { speaker: "char_rayan", text: "«خلينا نعتبر إننا لم نلتقِ اليوم.»" },
      { speaker: "char_nader", text: "«احكي.»" },
      { speaker: "char_rayan", text: "«وجدت شيئاً في الغابة الشرقية. حجر أسود، عليه نفس العلامة الموجودة على القلادة التي تحملها.»" },
      { speaker: "char_nader", text: "«أي علامة؟»" },
      { speaker: "char_rayan", text: "«علامة الباب ذي العيون الخمس.»" },
      { speaker: "char_nader", text: "«من أين حصلت على الحجر؟»" },
      { speaker: "char_rayan", text: "«من كهف قديم. لكن في مشكلة صغيرة.»" },
      { speaker: "char_nader", text: "«ما هي؟»" },
      { speaker: "char_rayan", text: "«الحجر بدأ يضيء عندما اقتربت منه.»" },
      { speaker: "char_nader", text: "«ريان... أنت لم تلمسه، صحيح؟»" },
      { speaker: "char_rayan", text: "«طبعاً لا.»" },
      { speaker: "char_rayan", text: "«حسناً، لم ألمسه كثيراً.»" }
    ],
    onComplete: { startQuest: "MQ_01" }
  },

  SCENE_02_EASTERN_CAVE: {
    id: "SCENE_02_EASTERN_CAVE",
    title: "المشهد الأول داخل الكهف",
    cinematic: true,
    lines: [
      { cue: "cave_runes_glow", speaker: "char_rayan", text: "«لا أعرف لماذا، لكن المكان يجعلني أشعر أن أحداً يراقبنا.»" },
      { speaker: "char_nader", text: "«أنت تقول هذا عن كل مكان ندخله.»" },
      { speaker: "char_rayan", text: "«لأن كل مكان ندخله يحاول قتلنا... مجازياً، طبعاً.»" },
      { cue: "ethereal_whisper", speaker: "char_nader", text: "«ريان... هل تسمع هذا؟»" },
      { speaker: "char_rayan", text: "«أسمع ماذا؟»" },
      { cue: "voice_echo", speaker: "char_unknown_voice", text: "«أخيراً... لقد عدت.»" },
      { speaker: "char_nader", text: "«مين أنت؟»" },
      { speaker: "char_unknown_voice", text: "«لا تتذكرني؟»" },
      { speaker: "char_nader", text: "«لا أعرف من تكونين!»" },
      { speaker: "char_unknown_voice", text: "«بالطبع... لقد أخذوا منك كل شيء.»" },
      { cue: "stone_gate_opens", speaker: "char_nader", text: "«هذا... مستحيل.»" },
      { cue: "underground_city_pan", speaker: "char_rayan", text: "«لا توجد مدينة بهذا الحجم على أي خريطة أعرفها!»" },
      { speaker: "char_nader", text: "«شو هذا المكان؟»" },
      { cue: "guardian_steps_out", speaker: "char_silence", text: "«كان يجب ألا تأتي إلى هنا.»" },
      { speaker: "char_nader", text: "«من أنت؟»" },
      { speaker: "char_silence", text: "«الشخص الذي يحاول حمايتك من الحقيقة.»" },
      { speaker: "char_nader", text: "«أي حقيقة؟»" },
      { cue: "chapter1_cliffhanger_blackout", speaker: "char_silence", text: "«أنك لم تولد في هذا العالم.»", pause: 2.8 }
    ],
    onComplete: { completeChapter: 1, unlockCodex: "codex_oren_message" }
  },

  SCENE_SIDE_TAVERN_BELL: {
    id: "SCENE_SIDE_TAVERN_BELL",
    title: "حوار مع صاحب الحانة",
    cinematic: false,
    lines: [
      { speaker: "char_nader", text: "«هل سمعت شيئاً عن المدينة المفقودة؟»" },
      { speaker: "char_abu_salim", text: "«المدينة المفقودة؟ من أين سمعت بهذا الاسم؟»" },
      { speaker: "char_nader", text: "«وجدت رسماً قديماً في الغابة.»" },
      { speaker: "char_abu_salim", text: "«اسمع يا بني، هناك قصص لا يجب أن تبحث خلفها.»" },
      { speaker: "char_nader", text: "«لماذا؟»" },
      { speaker: "char_abu_salim", text: "«لأن جدي كان يقول إن المدينة لم تختفِ، بل العالم هو الذي اختفى منها.»" },
      { speaker: "char_nader", text: "«هذا لا معنى له.»" },
      { speaker: "char_abu_salim", text: "«لم أفهمه أنا أيضاً، حتى اختفى أخي قبل عشرين سنة.»" },
      { speaker: "char_nader", text: "«هل كان يبحث عنها؟»" },
      { speaker: "char_abu_salim", text: "«كان يبحث عن شخص اسمه أورين.»" },
      { speaker: "char_nader", text: "«أورين؟!»" },
      { speaker: "char_abu_salim", text: "«يبدو أنك تعرف الاسم.»" },
      { speaker: "char_nader", text: "«لا، لكنني قرأته في رسالة قديمة.»" },
      { speaker: "char_abu_salim", text: "«إذن اسمعني جيداً. إذا وصلت إلى برج الساعة، لا تدق الجرس الخامس.»" },
      { speaker: "char_nader", text: "«ماذا يحدث إذا دق؟»" },
      { speaker: "char_abu_salim", text: "«ستسمع صوت شخص تعرفه... حتى لو لم تقابله في حياتك.»" }
    ],
    onComplete: { startQuest: "SQ_001" }
  }
};

export const BANTER_AR = {
  elora_forest: [
    { speaker: "char_rayan", text: "«لو شفت حجر ثاني بيلمع بالأزرق، رح أتركه إلك المرة الجاية!»" },
    { speaker: "char_nader", text: "«ريان، أنت ما بتعرف تترك مسمار قديم بدون ما تفكّه.»" }
  ],
  clocktower_near: [
    { speaker: "char_nader", text: "«هذا هو برج الساعة اللي حذرني منه أبو سليم... الجرس الخامس فوق.»" }
  ],
  varion_cold: [
    { speaker: "char_rayan", text: "«تذكّرني ليش تركنا دفء قرية الرماد وجينا نتجمد هون؟»" },
    { speaker: "char_lian", text: "«لأن الجليد يحفظ ما تحرقه المدن... قلعة الحراس أمامنا.»" }
  ]
};

/**
 * Safe Arabic string lookup with placeholder interpolation: t("hud_dist_m", { dist: 140 })
 */
export function t(key, vars = null) {
  let str = LOCALE_AR[key];
  if (str === undefined) {
    console.warn(`[locale_ar] Missing localization key: ${key}`);
    return key;
  }
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}