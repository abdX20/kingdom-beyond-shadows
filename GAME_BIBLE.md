# GAME BIBLE — KINGDOM BEYOND SHADOWS (مملكة ما وراء الظلال)
**Master Narrative, Design, Technical Architecture & Cross-Engine Porting Blueprint**
**Part 1 (Sections 1–12): Lore, World, Systems & Original WebGL2 Specification · Part 2 (Sections 13–19): Engine-Agnostic Porting Blueprint for Godot 4 / Unreal Engine 5 / Unity 6**

---

## SECTION 1: CORE VISION, ARTISTIC PILLARS & ARABIC-FIRST TECHNICAL MANDATE

### 1.1 Identity & Genre
- **Title:** `Kingdom Beyond Shadows` / `مملكة ما وراء الظلال`
- **Genre:** Third-Person Cinematic Open-World Action-Adventure, Narrative Mystery-RPG, Exploration & Environmental Puzzle Game.
- **Platform & Runtime:** Native Desktop Web Browser via **Three.js (WebGL2)**, **Custom GLSL Shaders**, **HDR Post-Processing**, and **Procedural Web Audio API**.
- **Zero-External-Assets Rule:** 100% of 3D geometry, PBR textures, normal/roughness maps, shaders, foliage, architectural structures, characters, UI iconography, and adaptive orchestral/ambient music must be **procedurally generated in code** with zero external URLs, zero missing assets, zero placeholder boxes, and zero console errors.

### 1.2 Core Design Pillars
1. **The Mystery of Erasure (Show, Never Spoil):** The world feels subtly *incomplete* — bridges leading to empty air, pedestals with scratched-out inscriptions, elders finishing sentences about places that do not exist on any map. Secrets unfold organically across 10 chapters; never expose core twists early.
2. **Memory-Echo Exploration (Signature Mechanic):** Nader's innate power (**"بصيرة الأثر / Memory Echo"**) allows him to fracture the visual veil of ancient ruins, revealing ghostly blue-gold holographic reconstructions of events from 900 years ago, uncovering hidden doors, forgotten names, and environmental puzzle solutions.
3. **Consequential Relationships & Reactive Dialogue:** Characters remember Nader's choices, tone, and secrets kept or revealed. Campfire talks, walking banter, and NPC tavern conversations dynamically update as chapters progress.
4. **Data-Driven AAA Scale for Browser Delivery:** To support the studio-scale ambition (**10 Chapters, 5 Kingdoms, 30 Named Characters, 50 Main Quests, 100 Side Quests, 4 Endings**) cleanly inside a maintainable WebGL2 project, the engine MUST decouple all narrative, dialogue trees, quest states, codex lore entries, and world triggers into modular data registries (`quests_main_db.js`, `quests_side_db.js`, `dialogue_db.js`, `codex_db.js`, `locale_ar.js`). Act 1 and the Core Five-Kingdom Mainline Arc must be **100% fully playable end-to-end with full cinematic dialogue**, while the quest/dialogue architecture natively scales to house all 150 quests and 30 NPCs without structural rewrites.

### 1.3 Strict Arabic Language, RTL & Narrative Styling Mandate
- **Code & Documentation:** All source files, identifiers, comments, shaders, and developer debug logs (`F3`) are written in **English**.
- **All Player-Facing Content:** 100% of subtitles, branching dialogues, quest journals, codex manuscripts, kingdom names, map pins, HUD gauges, tutorials, and menus MUST be rendered in **Arabic (`dir="rtl"`)**, pulled exclusively from a centralized localization module (`src/data/locale_ar.js`).
- **Dual-Register Arabic Voice Direction (Critical for Authenticity):**
  - *Casual / Grounded Register:* Everyday camaraderie between Nader and Rayan, village chatter, and market banter use warm, natural, expressive Arabic with light colloquial flavor where appropriate (preserving canonical lines like `«مين؟»`, `«شو بدك؟»`, `«الساعة لسه ما صارت سبعة!»`).
  - *Cinematic / Literary Register:* Ancient prophecies, Oren's records, Murad's wisdom, Lian's scholarship, Guardian of Silence dialogues, and Arcadian politics use elevated, atmospheric Modern Standard Arabic (الفصحى السينمائية) with distinct cadence per speaker.
- **Technical RTL & Canvas2D Rendering Rule:**
  - All HTML/CSS UI containers MUST enforce `direction: rtl; text-align: right;` with clean Arabic system font fallbacks (`'Cairo', 'Tajawal', 'Segoe UI', 'Tahoma', sans-serif`).
  - All in-world procedural text textures (stone inscriptions, tavern signs, clocktower plaques, floating subtitles) rendered via `Canvas2D` MUST set `ctx.direction = 'rtl'` and draw complete Arabic strings natively (never split character-by-character, preventing broken ligatures or reversed glyphs).

---

## SECTION 2: WORLD LORE, COSMOLOGY & THE FIVE KINGDOMS

### 2.1 Cosmology — The Heart of Light & The Seven Minutes of Unmaking
- **Before the Dimming (Age of Radiance):** For millennia, the five kingdoms lived beneath an unbroken luminous sky powered by **قلب النور (The Heart of Light)** — an ancient suspended celestial prism hovering above the capital of **أركاديا (Arcadia)**. Historians believed it was a gift of nature. In truth, it was an ancient **Inter-Dimensional Anchor** constructed by the First Civilization to siphon radiant energy from a parallel realm — **العالم السادس (The Sixth World)** — while holding sealed **الأبواب الخمسة (The Five Gates)** that separated the two realities.
- **The Night the World Forgot (900 Years Ago):** The Heart of Light began destabilizing, threatening to tear reality apart. For **exactly seven minutes**, the sky went pitch black. When dim twilight finally returned, an entire sixth metropolis — the radiant bridge-city of **أور-نور (Or-Noor / المدينة المنسية)** — vanished completely from physical space *and* from the collective memory of every living soul across the five kingdoms.
- **The Price of Memory:** The erasure was not an accident. To prevent a catastrophic collapse of the Five Gates, the ancient Keepers executed a forbidden ritual ("ختم النسيان / The Seal of Oblivion") that anchored the collapsing city *outside* time and wiped all memory of its existence so human grief and curiosity would never reopen the rift.
- **Oren's Defiance (أورين):** The last Guardian of the vanished city refused to let the truth die completely. During the final seconds of the Seven Minutes, inside the Blue Spire, Oren smuggled a single infant across the closing threshold into the surviving world and carved a warning into the stone tower:
  > **«عندما يعود الطفل الذي لا يتذكر اسمه، ستُفتح الأبواب الخمسة، وسيعرف العالم أن الظلام لم يكن عدوه الحقيقي قط.»**
- **The Present Era (900 Years Later):** The sky no longer shines brightly; it rests in an eternal moody twilight — pale silver-indigo dawns, bruised amber dusks, and vast shadow-drenched nights. The Heart of Light in Arcadia flickers weakly, and strange "Memory Tremors" have begun shaking ruins across all five kingdoms.

### 2.2 The Five Kingdoms (History, Culture, Architecture & Hidden Truths)

| Kingdom (AR / EN) | Biome & Atmosphere | Culture & Governance | Signature Secret & Ancient Gate |
| :--- | :--- | :--- | :--- |
| **1. إيلورا (Elora)** | Colossal emerald-twilight forests, mist-veiled rivers, glowing fungal glades, Ash Village (`قرية الرماد`), ancient stone bridges, and the Eastern Cavern. | Communal herbalists, woodcarvers, and quiet storytellers who revere old trees and fear ringing bells after dusk. | **مكتبة الذكريات (Library of Memories)** & **برج الساعة (The Clocktower of the Fifth Bell)** — houses the **First Gate (باب الذاكرة)** and the buried subterranean outpost beneath the Eastern Cave. |
| **2. فاريون (Varion)** | Jagged obsidian-and-snow peaks, howling blizzards, frozen waterfalls, glacial crevasses, and wind-carved watchtowers. | Stoic mountain clans and the surviving monastic order of the **حراس البوابة (Gatekeepers)** bound by oaths of silence and iron discipline. | **قلعة الحراس (Citadel of the Guardians)** — holds the **Second Gate (باب القسم)**, Oren's sealed chamber, and the truth about why the Guardians monitor Nader. |
| **3. زاهير (Zahir)** | Endless dunes of pale gold and black star-sand, mirage-shrouded oases, wind-eroded monoliths, and deep subterranean sandstone canyons. | Nomadic astronomers, relic-traders, and glass-alchemists who navigate by the missing constellations where stars vanished 900 years ago. | **المدينة تحت الرمال (The Sunken City Beneath the Sands)** — relics of the First Civilization and the **Third Gate (باب الزمن)**, revealing that the Heart of Light was built, not born. |
| **4. ميرافيل (Miravel)** | Storm-tossed twilight seas, jagged basalt archipelagos, bioluminescent coves, towering lighthouses, and the shrouded **البحر المحظور (Forbidden Sea)**. | Seafaring guilds, tide-smugglers, cartographers, and shipwrights haunted by ghost currents that pull vessels toward empty coordinates. | **السفينة التي لا تغرق (The Unsinkable Ship — "أثر الفجر")** — a phase-shifted ancient vessel anchored between realms holding the **Fourth Gate (باب العبور)** and logs of travelers from beyond the veil. |
| **5. أركاديا (Arcadia)** | Monumental terraced marble-and-obsidian capital, suspended aqueducts, grand observatories, shadowed under-city catacombs, and the Spire of the Heart. | Rigid aristocratic **مجلس الشفق (Council of Dusk)**, scholars, spies, and armored Sentinels maintaining fragile order as the Heart of Light dims. | **حقيقة قلب النور (Truth of the Heart of Light)** — beneath the Grand Spire lies the **Fifth Gate (باب العيون الخمس)**, where the vanished city waits suspended in timeless twilight. |

---

SECTION 3: FULL 10-CHAPTER CAMPAIGN ARC, TWISTS & FOUR ENDINGS
3.1 Master 10-Chapter Narrative Progression
CHAPTER 1: الليلة التي نسيها العالم (The Night the World Forgot)
Region: Elora (قرية الرماد → Eastern Forest → Eastern Cavern).

Opening Cinematic: Pitch-black void, howling wind, the Old Man's voiceover about being forgotten, stars vanishing one by one, Oren and the Unknown Woman inside the glowing blue tower, white flash → "بعد 900 سنة...".

Gameplay Arc (Main Quests 01–05): Nader wakes to Rayan banging on his door. Rayan reveals a glowing black stone marked with the Five-Eyed Gate matching Nader's pendant. Exploration through Ash Village (meeting Murad briefly and optionally the Tavern Keeper who warns about the Fifth Bell), tracking ancient blue resonance pulses through the Eastern Forest, solving the first stone rune alignment puzzle, and entering the Eastern Cave.

Climax & Cliffhanger: Nader's pendant awakens a monumental stone portal revealing an impossible, sprawling subterranean city. An ethereal female voice calls out to Nader ("أخيراً... لقد عدت"). The Guardian of Silence steps from the shadows, blocking their path and dropping the chapter-ending bombshell: «أنك لم تولد في هذا العالم.»

CHAPTER 2: مكتبة الذكريات (The Library of Memories)
Region: Deep Elora, the Clocktower of Elora, and the Hidden Library.

Story Arc (Main Quests 06–10): Shaken by the Guardian's words, Nader confronts Murad at the forest edge. Murad admits he was once an Initiate Guardian who found Nader as an orphaned child near the Eloran monoliths with no past. Murad sends Nader and Rayan to find Lian (ليان), a sharp-witted scholar investigating the lost Library of Memories.

Key Set-Piece: Reaching the Clocktower (برج الساعة) — players face a major optional/branching choice: ring the Fifth Bell (triggering an eerie Memory-Echo vision of the Tavern Keeper's lost brother and a mysterious woman's voice calling Nader's forgotten name) or obey the warning. Inside the flooded Library of Memories, Nader unlocks his full Memory-Echo Vision, reconstructing a 900-year-old debate proving the five kingdoms actively conspired to erase history.

CHAPTER 3: مملكة الثلج (Kingdom of Snow)
Region: Varion Mountain Passes & the Citadel of the Guardians.

Story Arc (Main Quests 11–15): Following coordinates etched into Library scrolls, the trio crosses into blizzard-swept Varion. Surviving freezing winds and shadow-corrupted mountain beasts, they infiltrate the Citadel of the Guardians.

Revelations: The Gatekeepers are divided — Elder سارون (Saron) wants Nader detained to keep the Five Gates sealed forever, while dissident voices fear the dimming Heart of Light will soon kill the world anyway. Nader encounters the Guardian of Silence in a dramatic duel/confrontation atop the frozen ramparts; rather than killing Nader, the Guardian protects him from an ambush by Arcadian assassins and opens the Second Gate memory seal.

CHAPTER 4: مدينة تحت الرمال (City Beneath the Sands)
Region: Zahir Desert, Star-Oases, and the Sunken First-Civilization Metropolis.

Story Arc (Main Quests 16–20): With Arcadian spies hunting them, the party flees south to Zahir. Aided by desert astronomer كريم (Karim) and nomad guide سميرة (Samira), they navigate mirage storms using Rayan's newly crafted Astrolabe Compass to unearth the sunken city beneath the dunes.

Major Discovery: Deep inside the sunless sandstone halls, Nader triggers a colossal Memory-Echo revealing the First Civilization's Sin: the Heart of Light was never a natural sun — it is a parasitic siphon draining light from another realm, and the "Shadows" creeping across the world are actually the natural balance trying to reclaim stolen energy.

CHAPTER 5: السفينة الأخيرة (The Last Ship)
Region: Miravel Islands & The Forbidden Sea.

Story Arc (Main Quests 21–25): To unlock the Fourth Gate, the crew charters passage across Miravel's treacherous twilight waters with smuggler-captain طارق (Tariq). Sailing into the fog-choked Forbidden Sea, gravity and time distort as they board السفينة التي لا تغرق (The Unsinkable Ship).

Emotional Climax: The ship is frozen mid-voyage from the exact night 900 years ago, populated by looping Memory-Echoes of its vanished passengers. Here, Lian breaks down and confesses half her secret: her bloodline carries the genetic key of the Erased City's chroniclers, and she joined Nader initially under orders from a secret benefactor in Arcadia — though she has grown genuinely loyal to him. Player choice: Forgive Lian or Distrust Her (directly alters Act 2/3 branches).

CHAPTER 6: خيانة في العاصمة (Betrayal in the Capital)
Region: Arcadia (Grand Terraces, Archives & Shadow Catacombs).

Story Arc (Main Quests 26–30): Entering the magnificent yet decaying capital of Arcadia to confront the Council of Dusk, the party negotiates with الوزير كنان (Regent Kinan) and القائدة نورة (Commander Noura).

The Betrayal Twist: During a formal archive presentation of the Four Gate Keys, a deadly trap springs. Suspicion initially falls on Lian (especially if the player distrusted her), but the true architect is revealed: Regent Kinan — who secretly murdered the High Archivist years ago — intends to shatter the Heart of Light's containment to seize absolute dominion over the raw Shadow energy, while Murad sacrifices his freedom (or gets gravely wounded depending on player choices) to buy Nader and Rayan time to escape into the under-city catacombs.

CHAPTER 7: الأسماء المفقودة (The Lost Names)
Region: Arcadian Catacombs → Hidden Sanctuary beneath Elora.

Story Arc (Main Quests 31–35): Stripped of allies and branded fugitives, the group regroups in the deep ruins beneath the Eastern Cave from Chapter 1. Every companion faces their hidden past:

Rayan's Past: Reveals his "quirky inventions" were built from fragments left behind by his missing older sister who vanished investigating an ancient machine.

Lian's Full Truth: Reveals the erased city's true name — أور-نور (Or-Noor) — and that the voice calling Nader in the cave belongs to سيلين (Seline), the woman seen beside Oren in the opening cinematic.

The Guardian of Silence Unmasked: In an unforgettable quiet scene, the Guardian removes their mask — revealing they are an age-frozen echo/vessel of أورين (Oren) himself (or his chosen twin-bound successor carrying Oren's consciousness), cursed to walk between worlds without speaking his true name until all Five Eyes open.

CHAPTER 8: الباب الخامس (The Fifth Gate)
Region: Multi-Kingdom Rally → Assault on Arcadia's Lower Spire.

Story Arc (Main Quests 36–40): Allies earned through side quests and kingdom choices (Varion's Gatekeepers, Zahir's Astronomers, Miravel's Fleet, and Ash Village's Militia) converge to break Regent Kinan's siege around the Spire. Nader aligns all four resonant keys to unseal الباب الخامس (The Fifth Gate) beneath Arcadia, stepping across the threshold into the frozen twilight ruins of the Vanished City.

CHAPTER 9: الحقيقة القديمة (The Ancient Truth)
Region: The Suspended Ruins of Or-Noor (The Vanished City).

Story Arc (Main Quests 41–45): Exploring the eerily preserved, floating-stone metropolis frozen in the exact seven-minute instant of erasure, Nader relives the complete unbroken memory of the night 900 years ago:

The Ultimate Revelation: The woman in the Blue Spire (سيلين) was Nader's mother, and أورين was his father (or protector-kin). Nader was born inside the threshold connected to the Sixth World — making him a living bridge between Light and Shadow. The Shadows are not monsters of malice; they are the displaced consciousness and unspent memories of the erased city and the drained Sixth World screaming to be remembered.

CHAPTER 10: نهاية الظلال (The End of Shadows)
Region: The Heart of Light Sanctum (Apex of Arcadia & Dimensional Rift).

Story Arc (Main Quests 46–50): Final multi-phase confrontation against Regent Kinan (empowered by the fractured Heart) and the Awakened Veil Sentinel (الأصل الصامت) — a colossal construct guarding the dimensional seam. After victory, Nader stands before the destabilizing Heart of Light with all five gates open, facing the ultimate irreversible choice that determines the fate of the world.

3.2 Choice & Consequence System (Tracked Persistent Flags)
Track 4 hidden/visible narrative axes across all chapters (SaveState.narrative):

trustLian (-10 to +10), trustRayan (-10 to +10), trustMurad (-10 to +10), trustSilence (-10 to +10).

truthVsMercy (Does Nader expose painful truths to citizens, or shield them with comforting silence?).

bellRung (Whether Nader rang the Fifth Bell in Elora's Clocktower).

sixthWorldClues (0 to 5 — hidden non-map relics discovered in each kingdom's secret zone; collecting all 5 unlocks the Secret 4th Ending).

3.3 The Four Distinct Endings
نهاية إعادة النور (Ending 1 — Restoration of Light): Nader shatters the Seal of Oblivion and harmonizes the Heart of Light without siphoning the other realm. Dawn breaks across all five kingdoms for the first time in 900 years; the Vanished City re-emerges in memory and stone, and humanity must confront its true history with courage.

نهاية النسيان (Ending 2 — Mercy of Oblivion): Believing the world would tear itself apart in guilt and war over the truth, Nader reseals the Five Gates permanently. The twilight remains gentle and stable; the lost city stays buried forever, and even Nader's companions slowly forget the forbidden names — leaving only Nader carrying the quiet burden alone.

نهاية الحراس (Ending 3 — Oath of the Guardians): Accepting Oren's mantle, Nader steps into the threshold between Light and Shadow to become the new Guardian of the Five Gates, parting ways with Rayan and Lian in a bittersweet cinematic farewell to watch eternally over the balance of both worlds.

النهاية السرية — العالم السادس (Ending 4 — Secret Ending: The Sixth World): Unlocked only if sixthWorldClues == 5, bellRung == true, and high alliance trust. Instead of sealing or merely restoring the Heart, Nader opens the hidden Sixth Eye inside the Five-Eyed Gate. The sky parts to reveal an uncharted horizon beyond all five kingdoms — a vast untouched Sixth World calling out, as Nader, Rayan, and Lian step across the threshold together into a brand-new saga.

SECTION 4: THE 30-CHARACTER ROSTER, DIALOGUE ENGINE & CANONICAL SCENES
4.1 The Five Core Protagonists & Antagonists (Full Profiles)
نادر (Nader) — The Protagonist

Role: Orphaned youth of Ash Village; wielder of Memory-Echo Vision (بصيرة الأثر) and bearer of the Five-Eyed Pendant.

Personality: Observant, loyal, dryly humorous with Rayan, quietly haunted by dreams of a glowing blue tower. Evolves via player dialogue choices (Inquisitive / Compassionate / Pragmatic).

Secret: Born at the dimensional seam during the Seven Minutes and smuggled forward through time by Oren.

ليان (Lian) — Keeper of Secrets (حافظة الأسرار)

Role: Brilliant young archaeologist and historian of lost civilizations.

Speech Style: Articulate, rapid-fire analytical thoughts, defensive when pressed on personal matters, softens into deep sincerity once trust is earned.

Secret: Descendant of Or-Noor's memory-scribes; initially funded by an Arcadian patron to locate the Gate Keys before choosing Nader's side.

ريان (Rayan) — The Inventor (المخترع)

Role: Nader's childhood best friend, eccentric mechanical genius who repurposes ancient relics into functional gadgets (Grapple-Reel, Resonance Lantern, Astrolabe Compass).

Speech Style: Fast-talking, sarcastic, warm Levantine/conversational wit even when staring down ancient monsters ("لأن كل مكان ندخله يحاول قتلنا... مجازياً، طبعاً.").

Secret: Hides grief over his vanished older sister behind relentless humor; stays fiercely loyal even when terrified.

مراد (Murad) — The Old Man of the Forest Edge (الرجل العجوز)

Role: Reclusive woodcutter near Ash Village; secretly a retired veteran of Varion's Gatekeepers.

Speech Style: Slow, gravelly, aphoristic, speaks in careful half-truths early on to protect Nader.

Secret: Personally vowed to Oren's order to watch over Nader from afar until the pendant awakened.

حارس الصمت (The Guardian of Silence)

Role: Cloaked, masked sentinel appearing across all five kingdoms at critical turning points.

Speech Style: Minimal, chillingly calm, weighted with ancient grief; never wastes a syllable.

Secret: The time-bound echo of أورين (Oren) — appearing antagonistic only to test whether Nader is strong enough to bear the truth without breaking the world.

4.2 The 25 Key Supporting & Faction Characters (Completing the 30-Character Roster)
Elora (إيلورا):
6. أبو سليم — صاحب الحانة (Tavern Keeper of Ash Village): Haunted elder whose brother vanished 20 years ago searching for Oren; warns Nader never to ring the Clocktower's Fifth Bell.
7. أم تالا (Umm Tala): Ash Village herbalist who raised Nader after Murad left him at the village gate.
8. الحكيم إدريس (Sage Idris): Blind archivist guarding the outer entrance of the Library of Memories.
9. نجم (Najm): Young forest scout who runs errands and unlocks Elora's hidden hunting trails.
10. الظل الباكي — شبح البرج (The Weeping Echo): Non-hostile memory apparition inside the Clocktower repeating the lost brother's final words.

Varion (فاريون):
11. الشيخ سارون (Elder Saron): Rigid High Commander of the Citadel of Guardians; believes secrecy is the only shield against apocalypse.
12. يارا (Yara): Rebellious young Gatekeeper apprentice who secretly feeds Nader intel about Arcadia's interference.
13. الحداد برهان (Blacksmith Burhan): Master smith of Varion who reforges ancient relic alloys for Nader's blade and tools.
14. الحارس المكسور — كمال (Broken Guardian Kamal): Exiled sentry living in a glacial cave who witnessed the snow-shadows speaking human names.
15. ليلى الثلجية (Snow-Seer Layla): Mountain mystic who reads star-reflections in frozen lakes.

Zahir (زاهير):
16. كريم الفلكي (Karim the Astronomer): Eccentric desert scholar mapping the exact "blank void" in the sky where stars vanished 900 years ago.
17. سميرة (Samira): Fearless oasis caravan leader and swordswoman; commands respect across the dunes.
18. التاجر زيدون (Merchant Zaydun): Cunning black-market relic broker dealing in forbidden First-Civilization artifacts.
19. شيخ الواحة — منصور (Oasis Elder Mansour): Keeper of Zahir's oral folktales about the city swallowed by sand.
20. المهندسة سلمى (Alchemist Salma): Glass-crafter who builds solar-prism lenses needed for Zahir's light-mirror puzzles.

Miravel (ميرافيل):
21. القبطان طارق (Captain Tariq): Weather-beaten smuggler-captain willing to sail into the Forbidden Sea for the right price — or the truth about his lost crew.
22. دانا (Dana): Miravel's sharpest cartographer, obsessed with drawing the "island that moves every moon".
23. حارس المنارة — يونس (Lighthouse Keeper Younes): Lonely veteran maintaining Miravel's blue flame against fog phantoms.
24. مرام (Maram): Diver and salvage hunter who uncovers sunken manuscripts from the abyssal coves.
25. القبطان الشبح — نديم (Phantom Captain Nadim): Memory-echo commander of the Unsinkable Ship, endlessly trying to complete a 900-year-old evacuation.

Arcadia & The Ancient Past (أركاديا والماضي القديم):
26. الوزير كنان (Regent Kinan): Smooth-tongued, ruthless political mastermind of the Council of Dusk and primary human antagonist.
27. القائدة نورة (Commander Noura): Honorable captain of Arcadia's Royal Guard who can be convinced to turn against Kinan if Nader presents proof from Chapters 4–6.
28. الأرشيفي الأكبر — جلال (Archivist Jalal): Secret whistleblower inside Arcadia's Grand Library (Lian's former mentor).
29. أورين (Oren — Past Memory): Last Guardian of Or-Noor seen in the opening sequence and Memory-Echoes.
30. سيلين (Seline — The Voice in the Cave): The mysterious woman beside Oren in the Blue Spire whose voice calls out to Nader across nine centuries.

4.3 Multi-Context Dialogue System Specification
The Dialogue Engine (src/systems/dialogue_engine.js) MUST support 5 distinct conversational contexts so the world feels alive at all times:

Cinematic Cutscenes: Letterboxed camera pans, timed subtitle sequencing, voice-pitch procedural audio cues, and dramatic lighting shifts.

Branching Interactive Conversations: 2–4 player response options (labeled by tone icons: Inquiry / Empathy / Doubt / Action) that set persistent memory flags referenced chapters later.

Walking & Exploration Banter: Non-intrusive lower-screen subtitles triggered automatically while exploring biomes, solving puzzles, or discovering ruins (e.g., Rayan joking about ancient traps, Lian commenting on architecture).

Campfire & Rest Conversations: Optional deep character bonding scenes triggered at Sanctuary Campfires where companions discuss recent plot twists and reveal personal backstories.

Combat & Danger Callouts: Dynamic context-aware lines during enemy ambushes, low health, or boss phase shifts.

4.4 Canonical Preserved Arabic Scripts (Mandatory Exact Inclusion in locale_ar.js)
Devin / OpenCode MUST preserve these exact canonical scenes verbatim inside src/data/locale_ar.js as the narrative anchor of Act 1:

SCENE_00_PROLOGUE ("الليلة التي نسيها العالم"): The Old Man's opening reflection («هل تعرف ما أصعب شيء يمكن أن يحدث للإنسان؟ ... أن ينسى أنه كان موجوداً من الأساس»), disappearing stars, Oren & Seline's argument at the Blue Spire, white flash, and "بعد 900 سنة...".

SCENE_01_ASH_VILLAGE ("قرية الرماد"): Nader waking to Rayan knocking before 7 AM, the "shoe-soup machine" joke, the glowing black stone marked with the Five-Eyed Gate (علامة الباب ذي العيون الخمس), launching Main Quest 01 — سر الحجر الأسود.

SCENE_02_EASTERN_CAVE ("المشهد الأول داخل الكهف"): Blue glowing cave runes, the giant stone gate opening to the underground city, Rayan's nervous humor, the mysterious female voice («أخيراً... لقد عدت»), and the Guardian of Silence's cliffhanger reveal («أنك لم تولد في هذا العالم»).

SCENE_SIDE_TAVERN_BELL ("حوار صاحب الحانة وبرج الساعة"): The complete chilling exchange about the brother who vanished seeking Oren and the warning: «إذا وصلت إلى برج الساعة، لا تدق الجرس الخامس... ستسمع صوت شخص تعرفه... حتى لو لم تقابله في حياتك.»

SECTION 5: WORLD GEOGRAPHY, LEVEL DESIGN & HIDDEN SECRETS

5.1 Seamless Macro-World Layout (4.0 km × 4.0 km + Sub-Realms)
The playable world is engineered as a continuous 4,000m × 4,000m open continent and surrounding sea divided into a 16 × 16 spatial chunk grid (250m × 250m per chunk) with dynamic LOD streaming, plus 2 seamlessly instanced dimensional/subterranean vaults (The Underground City beneath Elora's Eastern Cave, and the Suspended Ruins of Or-Noor / أور-نور accessed through the Fifth Gate).
| World Quadrant | Kingdom | Approximate World Bounds (X, Z) | Elevation Profile (Y) | Travel / Entry Mode |
| :--- | :--- | :--- | :--- | :--- |
| Northwest / Center-West | إيلورا (Elora) | X: -1800 to -200, Z: -1200 to +600 | +5m to +140m (rivers, hills, deep cavern at -60m) | Starting zone (On-foot / Fast Travel) |
| North / Northeast | فاريون (Varion) | X: -400 to +1600, Z: -1900 to -600 | +120m to +480m (glacial ridges & Citadel peaks) | Mountain Pass Gate (Unlocked Ch. 2–3) |
| Southeast | زاهير (Zahir) | X: +300 to +1900, Z: -400 to +1600 | +10m to +180m (dunes & sunken canyon -85m) | Canyon Crossing (Unlocked Ch. 3–4) |
| Southwest | ميرافيل (Miravel) | X: -1900 to +200, Z: +600 to +1950 | -35m seabed to +90m cliff islands | Coastal Harbor & Sailing Skiff (Ch. 4–5) |
| Central Plateau | أركاديا (Arcadia) | X: -350 to +350, Z: -450 to +350 | +160m to +420m Spire Apex (-50m catacombs) | Grand Bridge & Catacomb Sewers (Ch. 5–6) |

5.2 Detailed Regional Blueprints & Points of Interest (POIs)
إيلورا (Elora — The Twilight Canopy):
قرية الرماد (Ash Village): Nader's cottage, Rayan's cluttered invention workshop (steam pipes, half-built clockwork contraptions), حانة أبي سليم (Abu Salim's Tavern), Umm Tala's herb garden, and the village notice board.
الغابة الشرقية والكهف القديم (Eastern Forest & Ancient Cave): Towering twilight oaks, glowing blue moss trails, stone waymarkers, the Black Stone Ruin, and the massive Five-Eyed stone portal opening into the breathtaking Subterranean Outpost.
برج الساعة (The Clocktower of Elora): A half-sunken stone belfry rising from a misty lake with 5 bronze bells suspended along a spiral ascent; ringing the 5th bell permanently flips bellRung = true.
مكتبة الذكريات (Library of Memories): A circular submerged rotunda with tiered stone bookshelves, floating dust motes, and water-mirrored ceilings where Sage Idris awaits.
فاريون (Varion — The Frozen Oath):
ممر الرياح الصامتة (Pass of Silent Winds): Narrow wind-blasted ledges requiring shelter behind rock pillars during periodic blizzard gusts.
قرية الجمر الجليدي (Frost-Ember Outpost): Blacksmith Burhan's geothermal forge, mountain tavern, and supply caravan.
قلعة الحراس (Citadel of the Guardians): Fortified black-basalt monastery carved into a twin peak, featuring suspension bridges, training courtyards, the Sealed Chamber of Oren, and the Second Gate (باب القسم).
زاهير (Zahir — The Starless Dunes):
واحة المرايا (Oasis of Mirrors): Trade hub, Karim's brass rooftop observatory, Salma's glass-prism kiln, and Zaydun's shadowy relic tent.
وادي النجوم المفقودة (Valley of Missing Stars): Monumental broken sandstone obelisks casting geometric shadows that point toward hidden underground vents.
المدينة تحت الرمال (The Sunken City): Multi-level subterranean First-Civilization complex featuring giant sand-clocks, crystal power conduits, and the Third Gate (باب الزمن).
ميرافيل (Miravel — The Shrouded Archipelago):
ميناء المنارة الزرقاء (Blue-Flame Harbor): Bustling wooden piers, Captain Tariq's moored vessel, Dana's cartography loft, and Younes's towering lighthouse.
جزر الصدى (Echo Isles): Three volcanic islands connected by tide-dependent stone causeways and submerged ruins.
البحر المحظور والسفينة التي لا تغرق (Forbidden Sea & The Unsinkable Ship "أثر الفجر"): Fog-enveloped ocean region where gravity ripples, compass needles spin, and the colossal 900-year-old vessel hovers half-phased above black waves, housing the Fourth Gate (باب العبور).
أركاديا (Arcadia — The Fading Crown) & أور-نور (Or-Noor):
شرفات الشفق (Terraces of Dusk): White-marble avenues, aqueducts, royal markets, and the flickering golden-blue Heart of Light (قلب النور) suspended overhead.
الأرشيف الأعظم وسراديب الظلال (Grand Archive & Shadow Catacombs): Stealth-focused underground tunnels used during the Chapter 6 betrayal escape.
برج القلب والباب الخامس (The Spire & Fifth Gate): Leads into Or-Noor (المدينة المنسية) — a surreal, emotionally haunting metropolis of suspended stone streets, mid-air rain droplets frozen in time, and luminous blue memory silhouettes of its vanished citizens.

5.3 Progression-Gated Zones (Metroidvania World Discovery)
To ensure exploration rewards story progress and curiosity, specific zones remain physically unreachable until key tools or abilities are earned:
Shattered Bridges & Deep Chasms: Require Memory-Echo Vision Tier 2 (solidifies ghostly 900-year-old stone bridges for 15 seconds) or Rayan's Mechanical Grapple-Reel.
Varion Frozen Seal & Zahir Mirage Wall: Require the Resonance Lantern (melts shadow-frost seals) and Astrolabe Compass (reveals true paths through desert mirages).
The Forbidden Sea Fog Wall: Requires Captain Tariq's Ship fitted with Rayan's Phase-Anchor Bell (Chapter 5).
Arcadia's Inner Spire & Or-Noor: Require all Four Gate Keys aligned at the Fifth Gate (Chapter 8).

5.4 Five Signature Environmental Puzzle Archetypes
Five-Eyed Rune Resonance: Rotate concentric stone rings using Memory-Echo Vision to spot the invisible ancient alignment marks before activating the central pedestal.
Temporal Echo Bridges: Trigger a Memory-Echo pulse to reconstruct collapsed stairways or platforms from 900 years ago, requiring timed parkour traversal before the echo fades.
Solar-Prism Mirror Relays (Zahir & Arcadia): Rotate crystal mirror pedestals to redirect faint twilight/prism beams across cavernous rooms onto dormant receptors.
Acoustic Bell & Chime Sequences (Elora & Varion): Strike ancient bronze chimes in the exact tonal order heard inside a nearby Memory-Echo flashback.
Phase-Tide Weight Locks (Miravel & Or-Noor): Shift physical crates and glowing energy prisms between the "Present" and "Memory" layers to weigh down ancient pressure gates.

5.5 Secret Unmarked Quests & The 5 "Sixth World Clues" (sixthWorldClues)
Scattered across hidden, unmapped locations in each kingdom lie 5 Ancient Hexagonal Shards (شظايا العالم السادس).
They never appear on the main map until discovered through environmental clues, tavern rumors, or Memory-Echo tracking:
Elora Secret: Hidden behind a waterfall accessible only after ringing the Fifth Bell at midnight (برج الساعة).
Varion Secret: Inside Broken Guardian Kamal's ice cavern behind a false frozen wall revealed by the Resonance Lantern.
Zahir Secret: At the bottom of a sinkhole aligned with the "empty constellation" found via Karim's observatory coordinates.
Miravel Secret: On "The Moving Island" mapped by Dana, which appears only during low fog-tide in the southern sea.
Arcadia Secret: Inside Archivist Jalal's locked secret vault behind the false bookcase in the Grand Archive catacombs.

SECTION 6: GAMEPLAY MECHANICS, MEMORY-ECHO VISION & PHYSICS ENGINE

6.1 Agile Third-Person Locomotion & Camera System
Movement States: Smooth analog/digital Walk (Alt toggle), Jog (WASD), Sprint (Shift, consumes Stamina), Jump & Double-Step Vault (Space), Ledge Climbing & Auto-Mantling on rocky outcrops/ruins, Crouch/Stealth (Ctrl / C), Swimming on water surfaces, and Sailing Mode aboard Tariq's Skiff in Miravel (rudder steering + wind-sail boost).
Cinematic Smart Camera Rig:
Spring-damped third-person orbit camera with smooth sphere-cast obstacle collision (never clips behind walls or terrain).
Dynamic framing: widens FOV slightly when sprinting or gazing over vistas; tightens subtly inside interiors and ruins; smoothly shifts to Over-the-Shoulder Dialogue Framing and Letterboxed Cutscene Rail Curves during story scenes.

6.2 Signature Mechanic: Memory-Echo Vision (بصيرة الأثر — Key V / Right-Click Pulse)Nader's defining supernatural gift is woven into exploration, puzzles, stealth, and combat:
Visual Transformation (Custom GLSL): Activating بصيرة الأثر sends a sweeping cyan-gold spherical wave outward from Nader's pendant.
The modern world desaturates into deep indigo twilight while 900-year-old memory imprints glow vividly in ethereal luminous blue and gold.
Core Capabilities (Upgradeable across 3 Tiers):
Tier 1 (
Chapter 1 — Echo Sight): Highlights hidden inscriptions, ancient footprints, interactive mechanisms, secret loot, and plays spectral 3D Ghost Vignettes (silhouettes of past inhabitants re-enacting fragments of history with voiceover subtitles).
Tier 2 (
Chapter 2 — Echo Manifestation): Temporarily materializes ghostly collapsed bridges, ladders, and ancient stone ledges into solid collidable geometry for 15 seconds.
Tier 3 (
Chapter 5 — Echo Fracture): In combat, reveals hidden weak points on Shadow entities and allows Nader to unleash a Memory Burst, shattering Shadow shields and staggering bosses.
Resource Balance: Governed by a regenerating Focus Gauge (تركيز البصيرة) that drains while holding Vision active or manifesting bridges, encouraging tactical timing rather than permanent activation.

6.3 Rayan's Invented Gadget Suite (Hotkeys 1–4)
As the story progresses, Rayan crafts mechanical-relic tools from ancient scrap Nader recovers:
المصباح الرنان (Resonance Lantern — Ch. 1): Emits warm volumetric amber light in dark caves, repels minor Shadow wisps, reveals hidden ink on manuscripts, and melts shadow-frost barriers.
خطاف البكرة الآلي (Mechanical Grapple-Reel — Ch. 2): Latches onto glowing ancient brass rings, tree boughs, and high ruin beams for swift vertical zip-ascents and pendulum chasm swings.
بوصلة الأسطرلاب (Astrolabe Mirage Compass — Ch. 4): Projects a diegetic floating holographic needle that locks onto magnetic anomalies, cuts through Zahir desert mirages, and points toward nearby untracked relics.
جرس المرساة الطورية (Phase-Anchor Bell — Ch. 5): Emits a golden acoustic pulse that freezes unstable/moving platforms in time for 8 seconds and dissipates Miravel's impenetrable ghost-fog.

6.4 Fluid Action-Adventure Combat SystemDesigned to feel crisp, kinetic, and readable without bloating the game into a punishing souls-like:
Weaponry: Nader wields a forged relic blade (نصل الشفق / Twilight Blade) upgraded across chapters by Blacksmith Burhan.
Core Moveset:
Light Combo (Left-Click × 3): Fast, flowing slashes with luminous trailing sword ribbons.
Heavy Cleave (Hold Left-Click or Right-Click): Guard-breaking strike that shatters shields and knocks enemies back.
Directional Dodge / Perfect Evade (Shift / Space while locked): Timely evasion within 200ms of an enemy attack triggers a 0.35x slow-motion counter window (1.2s) and restores Focus.
Resonance Parry (Q): Timed deflection emitting crisp metallic sparks, 55ms hit-stop freeze-frame, and instant enemy posture break.
Memory-Burst Skill (E when Focus is at least 50%): Unleashes a radial cyan-gold shockwave from Nader's pendant, dispelling shadow shrouds and dealing heavy posture damage.
Target Lock-On (Tab / Middle-Click): Smoothly orbits around the locked threat with a subtle glowing diegetic reticle.
Human vs.
Shadow Ethic: Against misled human guards (e.g., Varion sentries or Arcadian patrols), Nader automatically uses non-lethal hilt-strikes/stuns when their HP reaches zero unless the player chooses aggressive dialogue escalations, preserving his grounded heroic identity.

6.5 Fixed 60Hz Physics & Unified Spatial-Hash Collision SystemDecouple simulation physics from render framerate using a fixed 1/60s accumulator (maxDt = 0.05s).
Unified Collision Pipeline:
Continuous bilinear heightfield sampling for terrain ground height and slope normals (preventing climbing surfaces steeper than 52°).
Fast 2D/3D Spatial Hash Grid indexing static building OBBs, trees, cliff walls, cave interiors, and dynamic materialized Echo-Bridges.
Capsule-vs-AABB/OBB sliding resolution with smooth step-up (0.45m max stair height) so Nader glides up village steps and temple staircases effortlessly without snagging.
Buoyancy physics for Miravel's sailing skiff synchronized with the ocean Gerstner wave height function.

SECTION 7: BESTIARY, BOSS ENCOUNTERS & AI ARCHITECTURE

7.1 Living Companion AI System (Rayan, Lian & Allies)During chapters where Rayan and/or Lian travel alongside Nader, they operate via a dedicated Companion Behavior Controller (src/ai/companion_ai.js):
Smart Formation Following: Dynamically trails 2.5m–4.5m behind or slightly beside Nader, avoids blocking doorways/cameras, leaps across small gaps, and automatically teleports silently out of camera view if stuck beyond 35m.
Utility Assistance:
Rayan: Throws improvised Flash-Spark Bombs during combat to stun flanked enemies, and physically runs over to inspect ancient mechanisms while offering verbal puzzle hints if the player stalls for over 45 seconds.
Lian: Translates glowing ancient murals on proximity, spots hidden lore manuscripts with a soft chime, and casts Resonance Ward bursts that slightly boost Nader's Focus regeneration.
Organic Idle & Banter: At campfires or village squares, companions sit, sketch maps (Lian), tinker with gears (Rayan), and trigger contextual Arabic dialogue lines.

7.2 Enemy Factions & Bestiary (3 Distinct Factions, 9 Archetypes)
Faction A: أطياف الظل (The Shadow Echoes — Displaced Memory Manifestations)
همس الظل (Whisper Stalker): Nimble, smoke-veiled humanoid silhouettes that fade partially invisible in darkness (exposed by the Resonance Lantern or Memory-Echo Vision) and lunge with sweeping shadow claws.
كلب الصدع (Rift Hound): Fast four-legged dark-obsidian beasts hunting in packs of 2–3 in caves and forests; telegraph pounces with glowing violet eyes and audible growls.
الحارس الأجوف (Hollow Sentinel): Towering armored echoes of ancient forgotten soldiers wielding phantom halberds; slow devastating overhead slams that reward timed parries.
Faction B: حرس أركاديا (Regent Kinan's Arcadian Council Forces)
4. جندي الشفق (Dusk Halberdier): Disciplined royal infantry with brass-and-slate shields; coordinate formations to flank Nader.
5. رامي المنشور (Prism Crossbowman): Ranged marksmen firing luminous amber bolts with visible aim telegraph lines.
6. مفتش الظلال (Shadow Inquisitor): Elite cloaked enforcers loyal directly to Kinan; teleport short distances in bursts of dark mist and wield twin blades.
Faction C: وحوش الممالك (Corrupted Regional Wildlife)
7. ذئب الصقيع (Varion Frost-Stalker): White-furred apex predators stalking snow passes with frost-breath cones.
8. حفار الرمال (Zahir Sand-Burrower): Armored scorpion-like burrowers that tunnel beneath desert dunes (visible via moving sand ripples) before erupting upward.
9. شبح الأعماق (Miravel Abyssal Wraith): Floating bioluminescent sea-phantoms hovering near the Forbidden Sea ruins, firing slow homing resonance orbs.

7.3 Five Signature Multi-Phase Boss Encounters
ChapterBoss Name (AR / EN)Arena & Visual SpectacleMulti-Phase Mechanics
Ch. 2صدى الناقوس (The Bell-Keeper Echo)
Flooded Library Rotunda / Clocktower InteriorPhase 1: Sweeping bronze censer slams and shockwave rings on shallow water.
Phase 2: Plunges arena into shadow; player must use Memory-Echo Vision to spot the true silhouette among 3 phantom decoys and parry its lunge.
Ch. 3حارس الصمت (The Guardian of Silence)
Blizzard-Swept Ramparts of Varion CitadelHonor Duel: Blindingly fast swordplay, teleport-dashes through snow squalls, and counter-parries.
Cannot be button-mashed; requires reading rhythm and landing 3 Resonance Parries.
Ends cinematically when Arcadian assassins interrupt.
Ch. 4عملاق الرمل (The Sand-Clock Colossus)
Sunken City Grand Hall beneath ZahirPuzzle-Boss: Giant sandstone-and-gold automaton whose core is shielded.
Player uses Grapple-Reel and Solar-Prism Mirrors to burn away its armor plates before striking the exposed sand-crystal heart.
Ch. 6القائدة نورة والمفتشون (Commander Noura & Inquisitors)
Arcadia Grand Archive CourtyardDynamic Narrative Fight: High-tempo human duel against Noura and 2 Inquisitors.
If Nader unlocked enough evidence clues in Ch. 4–5, a mid-fight dialogue prompt lets Nader expose Kinan's lie, turning Noura into an ally!
Ch. 10الوزير كنان ← الأصل الصامت (Regent Kinan → Awakened Veil Sentinel)
The Heart of Light Sanctum (Floating Dimensional Rift)2-Act Climax: First defeat Shadow-Empowered Kinan (fast teleporting blade barrages & dark beams).
Then face the colossal Awakened Veil Sentinel floating over the Heart: use Echo-Bridges, Grapple anchors, and Memory-Burst to shatter its 5 Orbital Eyes before making the Final Ending Choice.

7.4 Living World NPC Schedules & Dynamic Random Events
Village Life Simulation: Town NPCs transition cleanly between daytime roles (market stalls, blacksmithing, fishing piers) and evening routines (gathering around Ash Village's tavern hearth, lighting street lanterns).
Procedural Dynamic Encounters (12 Event Templates): While traversing roads or seas between quests, the World Director triggers unscripted encounters:
Memory Tremors: Brief sky-flickers where an ancient phantom traveler walks across a road and drops a lore scroll before vanishing.
Caravan Ambushes: Rescue traveling merchants from Rift Hounds or bandits for discounts and rumors.
Mysterious Riddler / Wandering Bard: Offers cryptic folklore clues pointing toward one of the 5 Sixth World Clues.
Environmental Hazards: Sudden Varion whiteout blizzards, Zahir sandstorms, and Miravel ghost-fog squalls.

SECTION 8: DATA-DRIVEN QUEST ARCHITECTURE (50 MAIN + 100 SIDE), PROGRESSION & CODEX

8.1 Unified Data-Driven Quest Engine SchemaTo make 50 Main Quests + 100 Side Quests + Secret Quests genuinely playable, maintainable, and bug-free in a WebGL2 browser architecture, every quest is stored as a declarative object inside src/data/quests_main_db.js and src/data/quests_side_db.js referencing Arabic text keys in src/data/locale_ar.js:
JavaScript// Canonical Quest Definition Schema
export const QUEST_SCHEMA_EXAMPLE = {
  id: "MQ_01",
  type: "main", // "main" | "side" | "secret"
  chapter: 1,
  kingdom: "elora",
  hiddenOnMap: false, // true for Secret Quests until discovered
  titleKey: "q_mq01_title", // "سر الحجر الأسود"
  summaryKey: "q_mq01_summary",
  prerequisites: [],
  stages: [
    { id: "talk_rayan", type: "dialogue", targetNpc: "rayan", objectiveKey: "q_mq01_obj1", markerPos: [-1180, 18, 120] },
    { id: "reach_forest", type: "reach_zone", zoneId: "elora_eastern_forest", objectiveKey: "q_mq01_obj2", markerPos: [-920, 22, 40] },
    { id: "find_cave", type: "interact", targetId: "eastern_cave_stone", objectiveKey: "q_mq01_obj3", markerPos: [-780, 14, -60] },
    { id: "open_portal", type: "puzzle_or_cutscene", sceneId: "SCENE_02_EASTERN_CAVE", objectiveKey: "q_mq01_obj4" }
  ],
  choices: [
    { id: "c_trust_rayan", flagEffects: { trustRayan: +1 } }
  ],
  rewards: { xp: 250, shards: 15, unlockCodex: ["codex_five_eyes"], nextQuest: "MQ_02" }
};

8.2 Complete 50 Main Quests Blueprint (5 Quests × 10 Chapters)Every chapter consists of 5 tightly paced Main Quests combining exploration, full Arabic dialogue, puzzles, and set-piece encounters:
Chapter 1 — الليلة التي نسيها العالم (MQ_01 to MQ_05):
MQ_01 سر الحجر الأسود (Secret of the Black Stone — Wake up, talk to Rayan, reach Eastern Forest & Cave)
MQ_02 همسات الجدران (Whispers of the Walls — First Echo-Rune alignment inside the cave)
MQ_03 المدينة المدفونة (The Buried City — Cross the ancient subterranean plaza & survive first Whisper Stalkers)
MQ_04 صدى الصوت المجهول (Echo of the Unknown Voice — Follow Seline's resonance beam to the inner vault)
MQ_05 حارس الصمت (The Guardian of Silence — Confrontation, shocking reveal, escape back to Ash Village)
Chapter 2 — مكتبة الذكريات (MQ_06 to MQ_10):6.
MQ_06 حقيقة العجوز (The Old Man's Truth — Confront Murad at the forest edge)7.
MQ_07 الباحثة الغامضة (The Mysterious Scholar — Rescue & recruit Lian from ruins)8.
MQ_08 برج الساعة (The Clocktower — Ascend the belfry; critical choice regarding the Fifth Bell)9.
MQ_09 أروقة الماء (Halls of Water — Enter the Library of Memories & unlock Echo Vision Tier 2)10.
MQ_10 صدى الناقوس (Echo of the Bell — Defeat the Bell-Keeper Boss & claim the First Gate Key)
Chapter 3 — مملكة الثلج (MQ_11 to MQ_15):11.
MQ_11 طريق الصقيع (Road of Frost — Forge winter gear & cross the Pass of Silent Winds)12.
MQ_12 قرية الجمر (Frost-Ember Outpost — Meet Blacksmith Burhan & track Gatekeeper patrols)13.
MQ_13 التسلل إلى القلعة (Infiltrating the Citadel — Scale frozen battlements with Grapple-Reel & meet Yara)14.
MQ_14 غرفة أورين المختومة (Oren's Sealed Chamber — Uncover Oren's hidden journal & Elder Saron's confrontation)15.
MQ_15 نزال فوق الجليد (Duel Above the Ice — Boss duel with the Guardian of Silence & Second Gate Seal)
Chapter 4 — مدينة تحت الرمال (MQ_16 to MQ_20):16.
MQ_16 هروب نحو الجنوب (Flight South — Evade Arcadian hunters into Zahir's borders)17.
MQ_17 خريطة النجوم المفقودة (Map of Missing Stars — Aid Astronomer Karim & craft the Astrolabe Compass)18.
MQ_18 سراب الصحراء (Desert Mirage — Ride with Samira across shifting dunes to locate the sinkhole)19.
MQ_19 خطيئة الحضارة الأولى (Sin of the First Civilization — Solve the Solar-Prism halls & learn the Heart's truth)20.
MQ_20 عملاق الرمل (The Sand-Clock Colossus — Defeat the Sunken City boss & claim the Third Gate Key)
Chapter 5 — السفينة الأخيرة (MQ_21 to MQ_25):21.
MQ_21 ميناء المنارة (Harbor of the Lighthouse — Reach Miravel & negotiate with Captain Tariq)22.
MQ_22 جرس المرساة (The Phase-Anchor Bell — Retrieve sunken bronze relays with Maram for Rayan's device)23.
MQ_23 عبور البحر المحظور (Crossing the Forbidden Sea — Sail through ghost fog & Abyssal Wraiths)24.
MQ_24 السفينة التي لا تغرق (The Unsinkable Ship — Board "أثر الفجر", relive Phantom Captain Nadim's evacuation)25.
MQ_25 اعتراف ليان (Lian's Confession — Unlock the Fourth Gate & decisive Trust/Doubt choice with Lian)
Chapter 6 — خيانة في العاصمة (MQ_26 to MQ_30):26.
MQ_26 بوابات أركاديا (Gates of Arcadia — Enter the marble capital & witness the flickering Heart of Light)27.
MQ_27 مجلس الشفق (The Council of Dusk — Formal audience with Regent Kinan & Commander Noura)28.
MQ_28 أرشيف الظلال (Archive of Shadows — Secret meeting with Archivist Jalal to verify Kinan's conspiracy)29.
MQ_29 الفخ الذهبي (The Golden Trap — The Betrayal sequence, Murad's stand, and Commander Noura showdown)30.
MQ_30 الهروب عبر السراديب (Escape Through the Catacombs — Stealth flight beneath Arcadia back to Elora)
Chapter 7 — الأسماء المفقودة (MQ_31 to MQ_35):31.
MQ_31 رماد الماضي (Ashes of the Past — Regroup beneath the Eastern Cave; deep campfire reckonings)32.
MQ_32 آلة الأخت المفقودة (The Missing Sister's Machine — Rayan's personal quest & emotional breakthrough)33.
MQ_33 اسم المدينة المنسية (Name of the Vanished City — Lian reconstructs the map of Or-Noor)34.
MQ_34 سقوط القناع (Fall of the Mask — Unmasking the Guardian of Silence as Oren's Vessel)35.
MQ_35 نداء الممالك (Call of the Kingdoms — Dispatch beacons to rally allies from Elora, Varion, Zahir & Miravel)
Chapter 8 — الباب الخامس (MQ_36 to MQ_40):36.
MQ_36 تحالف الشفق (Alliance of Dusk — Coordinate the united assault on Arcadia's bridges)37.
MQ_37 كسر الحصار (Breaking the Siege — Fight through Inquisitor barricades alongside kingdom allies)38.
MQ_38 صعود البرج الأدنى (Ascent of the Lower Spire — Multi-gadget parkour & prism defense puzzle)39.
MQ_39 مفاتيح العيون الخمس (Keys of the Five Eyes — Align all four resonant keys at the sealed threshold)40.
MQ_40 عبور العتبة (Crossing the Threshold — Open the Fifth Gate into the frozen world of Or-Noor)
Chapter 9 — الحقيقة القديمة (MQ_41 to MQ_45):41.
MQ_41 شوارع بلا زمن (Timeless Streets — Explore Or-Noor frozen in the 7th minute of erasure)42.
MQ_42 الدقائق السبع (The Seven Minutes — Relive the 3 major memory shrines of the city's final moments)43.
MQ_43 صوت سيلين (Voice of Seline — Meet the unbroken Memory-Echo of Nader's mother at the Blue Spire)44.
MQ_44 طفل العتبة (Child of the Threshold — Discover Nader's true origin tied to the Sixth World)45.
MQ_45 انكسار القلب (Fracture of the Heart — Kinan breaches Or-Noor; race upward to the Sanctum)
Chapter 10 — نهاية الظلال (MQ_46 to MQ_50):46.
MQ_46 القمة المتصدعة (The Shattered Apex — Climb floating debris using Echo-Bridges & Grapple-Reel)47.
MQ_47 سقوط الوزير (Fall of the Regent — Boss battle against Shadow-Empowered Regent Kinan)48.
MQ_48 الأصل الصامت (The Awakened Veil Sentinel — Colossal final boss encounter above the Heart of Light)49.
MQ_49 الخيار الأخير (The Final Choice — Stand before the Five-Eyed Gate with companions; choose fate of the world)50.
MQ_50 فجر ما وراء الظلال (Dawn Beyond Shadows — Playable epilogue & full cinematic cutscene for Ending 1, 2, 3, or Secret Ending 4)

8.3 The 100 Side Quests & Unmarked Secret Quests ArchitectureAll 100 Side Quests (SQ_001 to SQ_100) are structurally organized across the 5 kingdoms (20 Side Quests per Kingdom, including 2 hidden unmarked Secret Quests per kingdom) and authored via rich multi-stage templates with unique Arabic dialogue, moral choices, and world consequences:
Elora (SQ_001–SQ_020): Includes The Tavern Keeper's Lost Brother (directly expands the canonical Tavern Bell conversation), Umm Tala's Twilight Bloom, Rayan's Runaway Soup-Machine, The Missing Woodcutter of East River, and hidden Clocktower mysteries.
Varion (SQ_021–SQ_040): Includes Broken Guardian Kamal's Confession, Burhan's Star-Iron Ore, Voices in the Snowdrift, Yara's Intercepted Cipher, and ancient mountain trial shrines.
Zahir (SQ_041–SQ_060): Includes Karim's Missing Star Chart, Merchant Zaydun's Cursed Vase (moral dilemma: return to oasis or sell for funds), The Oasis That Disappears at Noon, and buried tomb puzzles.
Miravel (SQ_061–SQ_080): Includes Captain Tariq's Lost First Mate, Dana's Moving Island, Younes's Failing Blue Flame, Sunken Letters of Or-Noor, and sea-monster bounty hunts.
Arcadia (SQ_081–SQ_100): Includes Archivist Jalal's Forbidden Shelf, The Beggar Who Remembers a Sixth Street, Commander Noura's Honor, Under-City Smugglers, and political intrigue quests that determine who joins Nader in Chapter 8.(Implementation Priority Rule for OpenCode/Devin: All 100 side quest definitions MUST be registered cleanly in quests_side_db.js with full Arabic titles, objectives, locations, and reward hooks; at minimum the first 15 Flagship Side Quests across all 5 kingdoms—including the Tavern Keeper's Bell Quest, Rayan's Workshop Quest, Burhan's Forge, Karim's Observatory, Tariq's Wreck, and Jalal's Vault—must feature extended multi-branch bespoke dialogue scenes in locale_ar.js, while the remaining 85 execute seamlessly via the structured narrative quest templates.)

8.4 Character Progression, Forging & Three-Branch Skill TreeEarning XP and Echo Shards (شظايا الصدى) from quests, puzzles, and exploration lets Nader invest in 3 distinct trees (K menu):
مسار البصيرة (Path of the Seer): Extends Memory-Echo range, lengthens Echo-Bridge solid duration, reveals treasure/lore through walls, and boosts Memory-Burst radius.
مسار النصل (Path of the Blade): Widens Resonance Parry timing window, unlocks aerial plunge strike, Perfect-Evade counter-slash, and increased stamina recovery.
مسار الآثار (Path of the Artificer): Upgrades Rayan's gadgets (longer Grapple reach, wider Lantern light, faster Phase-Anchor recharge), boosts potion crafting yield, and adds persuasion/insight checks in dialogue.
Crafting & Forging Workbenches: Located at Rayan's Workshop, Burhan's Forge, and Sanctuary Campfires — craft إكسير الشفاء (Healing Elixirs), جرعة التركيز (Focus Tonics), قنابل الشرر (Flash-Spark Bombs), and upgrade Nader's Twilight Blade & Cloak across 5 visual tiers.

8.5 Codex, Books, Manuscripts & Persistent Save ArchitectureThe Living Codex (J / Tabbed Journal): Houses 50+ collectible readable Arabic texts found on tables, ruins, and defeated captains, organized into 4 illuminated tabs:
تاريخ الممالك (History of the Five Kingdoms)
مذكرات أورين والمدينة المنسية (Oren's Notes & Or-Noor Fragments)
الأساطير والحكايات الشعبية (Folktales — e.g., The Fifth Bell, The Moving Island, The Starless Sky)
موسوعة الشخصيات والأعداء (Character Dossiers & Bestiary — dynamically updates as Nader uncovers secrets!)
Robust Save System: Automatic checkpoint saves at Campfires/Sanctuaries + manual save slots (3 slots) serialized to localStorage (kbs_save_v1_slot_X), recording player position, active/completed quests, all narrative trust/choice flags, discovered fog-of-war chunks, unlocked gadgets/skills, codex entries, and inventory — plus Export/Import JSON Save File buttons for desktop backup.

SECTION 9: RENDERING ENGINE, ATMOSPHERE & CUSTOM GLSL SHADERS

9.1 Multi-Pass HDR WebGL2 Pipeline
Color & Precision Workflow: Initialize THREE.
WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }) on WebGL2 with HalfFloatType (RGBA16F) offscreen render targets, physically calibrated lighting intensities, linear working color space, and THREE.
SRGBColorSpace final output.
Dynamic Resolution Scaling (DRS): Support manual Render Scale (0.5x to 2.0x) plus an optional Auto-DRS Controller that monitors a rolling 30-frame average and gently adjusts internal canvas pixel ratio to maintain a smooth 60 FPS on integrated laptop GPUs while unleashing full native resolution on discrete GPUs.

9.2 Perpetual Twilight Sky, Missing Constellations & Regional Weather Shaders
Physical Twilight Sky Dome (GLSL):
Implement real-time Rayleigh and Mie atmospheric scattering tuned to the world's iconic lore: the sky never reaches harsh noon glare, cycling smoothly across Silver-Indigo Dawn, Pale Amber Twilight, Bruised Violet Dusk, and Deep Starlit Night.
The Missing Constellation Gap: Render a multi-layered procedural starfield featuring an intentional, haunting circular starless void directly overhead in the southern sky — the astronomical clue referenced by Karim in Zahir where stars vanished 900 years ago.
The Distant Heart of Light (قلب النور): Render a persistent, subtly flickering golden-cyan celestial prism suspended high above Arcadia's central Spire, visible as a towering landmark beacon from across all five kingdoms (growing dimmer in Chapters 6–9 and blazing brightly during Ending 1).
Dynamic Regional Weather & Atmosphere Blending: Smoothly interpolate fog color, wind vector (uWindDir, uWindStrength), cloud cover, and GPU particle systems as Nader crosses kingdom borders:
Elora: Low-lying ground mist, drifting twilight spores, and soft shafts of pale light through canopy gaps.
Varion: Directional velocity-stretched blizzard snow streaks, frost haze, and periodic howling wind gusts.
Zahir: Golden drifting sand ribbons, horizon heat-shimmer distortion waves, and eerie shimmering mirage curtains.
Miravel: Heavy sea-spray rain, rolling silver ghost-fog banks, and distant lightning flashes over the Forbidden Sea.
Or-Noor (Chapter 9): Time-Frozen Rain — thousands of suspended crystalline raindrops hanging motionless in mid-air, catching specular blue light as Nader walks between them.

9.3 Signature Shader: Memory-Echo Vision (بصيرة الأثر — Custom GLSL)
This visual centerpiece seamlessly bridges world rendering and post-processing via shared global uniforms (uEchoOrigin, uEchoRadius, uEchoStrength, uTime):
Expanding Resonance Wave: Triggering بصيرة الأثر radiates a crisp luminous cyan-gold 3D spherical scan shell across terrain and architecture.
Dual-Layer Reality Grading: Inside the active sphere, modern stone, foliage, and wood desaturate into moody deep indigo shadows while ancient objects, Five-Eyed runes, footprints, secret doors, and Shadow weak points ignite with vibrant Fresnel edge-glow (pow(1.0 - max(dot(N, V), 0.0), 3.0)) and animated vertical scan-shimmer.
Ghostly Echo-Bridges & 3D Vignette Silhouettes: Spectral 900-year-old bridges and past citizen silhouettes use a custom translucent Holographic Memory Shader with soft edge dissolution, floating upward dust sparks, and animated vertex ripple when solidifying (Tier 2) or fading out.

9.4 Five-Biome Triplanar Terrain, Gerstner Ocean & GPU-Instanced Foliage
Multi-Biome Triplanar Terrain Shader:
Blends 5 distinct biome material weights passed via vertex attributes/splat maps (Elora Moss & Earth, Varion Snow & Basalt, Zahir Wind-Rippled Sand, Miravel Wet Coastal Slate, Arcadia Carved Marble).
Applies automatic slope-based triplanar projection on steep cliffs and canyon walls to guarantee crisp rocky strata with zero UV stretching.
Adds specular micro-sparkle glints (Worley/hash view-dependent sparkle) across Varion snowdrifts and Zahir star-sand.
Real-Time Interactive Ocean & Lakes (Miravel & Elora):6-octave Gerstner Wave Vertex/Fragment Shader synchronized identically between GPU rendering and CPU buoyancy calculations for Captain Tariq's sailing skiff.
Scalable offscreen Planar Reflection Pass (Off / 256 / 512 / 1024) with oblique near-plane clipping, Schlick Fresnel blending, depth-tinted Beer-Lambert turquoise-to-abyssal absorption, and animated coastal shoreline foam.
GPU-Instanced Living Flora (InstancedMesh):Renders 40,000 to 120,000+ tapered grass blades, twilight ferns, glowing mushrooms, and reeds across active chunks with zero CPU per-blade overhead.
Custom vertex shader applies layered simplex-noise wind waves AND real-time interactive trampling around Nader, companions, and Shadow blasts (uPlayerPos, uImpulsePos).
Procedural branching trees (Elora Twilight Oaks, Varion Snow Pines, Zahir Oasis Palms) rendered with instanced trunks and translucent backlit leaf canopies.

9.5 Procedural PBR Texture, Rune & Arabic Inscription Factory
Build a deterministic seeded synthesizer (src/core/textures_pbr.js) generating 512x512 to 1024x1024 Albedo, Sobel Normal, Roughness, Metalness, AO, and Emissive textures at boot time with an animated Arabic loading progress screen:
Architectural Materials: Weathered ash-village timber & stone thatch, mossy Eloran monoliths, frost-rimmed Varion black basalt, wind-carved Zahir sandstone, weathered sea-barnacle ship planks, and gold-inlaid Arcadian marble.
Hero & Relic PBR (MeshPhysicalMaterial): Nader's woven twilight cloak, leather-and-brass bracers, glowing Five-Eyed Pendant, and metallic Twilight Blade with clearcoat, micro-scratch roughness variation, and glowing runic edge veins.
Native RTL Arabic In-World Signage: Render tavern signs (حانة أبي سليم), village notice boards, stone monolith inscriptions, and Oren's tower plaque onto high-resolution Canvas2D textures with ctx.direction = 'rtl' and full connected Arabic typography before uploading as PBR decals.

9.6 Volumetric Lighting & Cinematic HDR Post-Processing Stack
Volumetric Light Cones & Beams (GLSL): Soft depth-faded, Fresnel-attenuated volumetric light shafts for Rayan's Resonance Lantern, Miravel's Blue-Flame Lighthouse beam, Elora Clocktower moonlight beams, Zahir Solar-Prism puzzle lasers, and glowing Fifth Gate sky-pillars.
Modular EffectComposer Stack:
HDR Main Scene Pass
Lightweight Screen-Space Ambient Occlusion (SSAO / GTAO) grounding ruins, foliage, and village interiors.
Selective Multi-Pass HDR Bloom tuned so Five-Eyed runes, Memory-Echo ghosts, lantern halos, the Heart of Light, and sword parries glow luminously without washing out skin tones or twilight skies.
Memory-Echo & Hit-Feedback Screen Shader (subtle radial chromatic pulse on Echo activation, Resonance Parry flash, and Perfect-Evade time-dilation tint).
ACES Filmic Tone Mapping, Subtle Animated Film Grain, Cinematic Vignette, and 4 Selectable LUT Moods (شفق الظلال / Twilight Mystique, غسق ذهبي / Golden Dusk, ليل نوار / Deep Shadow Noir, نور أور-نور / Ethereal Blue).

SECTION 10: PROCEDURAL WEB AUDIO ENGINE & ADAPTIVE MUSIC

10.1 Zero-External-Audio Graph & Clean Initialization
Initialize the AudioContext strictly on the first user click/keypress ("ابدأ الرحلة" atmospheric launch overlay) with zero browser autoplay warnings.
Provide 4 independent live gain buses controllable from the Esc menu: الصوت العام (Master), الموسيقى (Music), المؤثرات (SFX), and أجواء العالم والحوار (Ambience & Voice).

10.2 Seven-Stem Generative Adaptive Music Synthesizer
Compose real-time procedural music driven by a lightweight step/phrase scheduler using evocative modal scales (Dorian, Lydian, and subtle Hijaz inflections), smoothly crossfading stems (2.5s equal-power fades) based on current kingdom, exploration state, and combat intensity:
إيلورا (Elora — Wonder & Melancholy): Warm plucked harp/lute arpeggios, airy breathy flute lead synth, and soft sustained cello pads.
فاريون (Varion — Solitude & Oath): Sparse glacial metallic bell chimes, deep brass horn fifths, and whistling high-altitude wind harmonics.
زاهير (Zahir — Ancient Sands): Modal Hijaz plucked oud-like Karplus-Strong/FM strings layered over shimmering warm desert pads.
ميرافيل (Miravel — Forbidden Tides): Swaying low string harmonies, distant resonant fog-bells, and rhythmic wave-filtered noise beds.
أركاديا وأور-نور (Arcadia & Or-Noor — Fading Grandeur): Formant-filtered ethereal choir pads, faint hypnotic clockwork pulses, and crystalline piano-like harmonics.
القتال والزعماء (Combat & Bosses): Escalating procedural frame-drums and deep taiko percussion, tense bowed-bass ostinatos, and dramatic brass stabs synced to Boss Phase transitions.
بصيرة الأثر (Memory-Echo Overlay): Applies a gentle resonant low-pass veil over ambient music while swelling an eerie reversed-envelope crystalline shimmer choir.

10.3 Procedural Character Voice-Cadence & Subtitle Audio
To give all Arabic dialogue emotional presence without external voice MP3s, trigger subtle, tasteful procedural speech-cadence synth pulses synchronized with subtitle character typing (can be toggled on/off in Audio Settings):
نادر (Nader): Warm, balanced mid-register tone.
ريان (Rayan): Quick, energetic, slightly higher playful cadence.
ليان (Lian): Clear, crisp, articulate melodic tone.
مراد (Murad) & صاحب الحانة: Deep, slow, resonant low-pass gravelly pulses.
حارس الصمت (Guardian of Silence) & سيلين (Seline): Ethereal reverb-drenched whispered harmonics.

10.4 3D Spatialized Environmental & Action SFX
Surface-Aware Footsteps: Procedural filtered noise bursts + tonal thumps reacting dynamically to ground material (soft rustle on Elora grass, crisp crunch on Varion snow, dry hiss on Zahir sand, hollow echo on stone/ruins, splashes in shallow water).
Signature World Sounds:
The haunting, deep sub-bass bronze resonance of الجرس الخامس (The Fifth Bell) reverberating across Elora.
Resonant crystalline chord sweep when pulsing بصيرة الأثر and harmonic chime when an Echo-Bridge solidifies.
Crisp metallic sword whooshes, high-ringing Resonance Parry clang + 55ms bass drop, mechanical gear-ratchet of Rayan's Grapple-Reel, sizzling crackle of the Resonance Lantern, and roaring ocean sails.

SECTION 11: ARABIC-FIRST RTL UI, DIEGETIC HUD, INTERACTIVE MAP & MENUS

11.1 Strict Arabic RTL & Immutable Data Contract
Enforce dir="rtl" and lang="ar" at the root UI container level. All flex layouts, progress bars, notification toasts, quest trackers, and modal headers align cleanly right-to-left.
Strict Separation Rule: src/ui/ui_rtl_map.js MUST NEVER hardcode user-visible Arabic strings directly inside UI logic; every label, button, tooltip, quest step, and subtitle is fetched via t(key) from src/data/locale_ar.js (with safe fallback logging in English console if a key is ever missing).

11.2 Minimalist Cinematic Action-Adventure HUD
Design an atmospheric obsidian, antique-gold, and twilight-blue glassmorphic UI that gently fades out during peaceful exploration and wakes cleanly on combat, interaction, or objective updates:
Top-Center Compass Bar: Smoothly scrolling horizontal ribbon with Arabic cardinal directions (ش شمال، ج جنوب، ق شرق، غ غرب), active quest diamond pin, nearby Campfire sanctuaries, discovered landmarks, and live distance in meters (١٤٠ م).
Bottom-Right Status Cluster (RTL Primary Anchor): Sleek curved الصحة (Health) bar, التحمل (Stamina) arc, تركيز البصيرة (Echo Focus) blue-gold gauge, and equipped Rayan Gadget (1–4) quick-bar with cooldown overlays.
Top-Left Compact Quest Tracker: Shows active quest title + current objective bullet (e.g., المهمة الرئيسية 01 – سر الحجر الأسود → تحدث مع ريان).
Bottom-Center Cinematic Subtitles & Branching Choices:
Clear dark-translucent backing pill with high-contrast white Arabic dialogue text and gold speaker header (ريان: «...»).
Interactive branching choices slide in smoothly as 2–4 clean clickable/numbered (1–4) RTL cards tagged with subtle tone badges (استفسار / تعاطف / شك / حسم).
Cinematic cutscenes animate sleek black top/bottom letterbox bars (10vh) with a hold-to-skip (Space / Esc) indicator in the corner.
Boss Health Bar: Wide ornate gold-and-shadow bar at the top of the screen displaying the Boss's Arabic name, title, posture break meter, and phase notches.

11.3 Interactive Five-Kingdom Fog-of-War World Map (M)
Render an interactive high-resolution 2D Topographic Parchment-Twilight Canvas Map generated directly from the world heightfield and kingdom boundaries:
Dynamic Fog-of-War: Unexplored regions lie veiled beneath drifting painted shadow clouds that dissolve organically as Nader explores or kindles Sanctuary Campfires.
Controls: Smooth mouse-drag pan, scroll-wheel zoom, Kingdom Legend & Layer Toggle (السطح / الأعماق وأور-نور), hover tooltips over landmarks, Right-Click Custom Waypoint (spawns a tall vertical luminous cyan beam in the 3D world!), and One-Click Fast Travel (السفر السريع) to any unlocked Sanctuary Campfire.

11.4 Complete Menu Suite, Photo Mode & Developer Profiler
Tabbed Pause / RPG Suite (J Quests & Codex, K Skill Tree, I Inventory & Forging):
سجل المهمات (Quest Log): Filterable by رئيسية (Main), جانبية (Side), مكتملة (Completed), with full Arabic chapter summaries and objective history.
موسوعة العالم (Codex): Readable antique-scroll viewer for collected books, Oren's notes, folklore, and dynamically updating Character/Bestiary dossiers.
شجرة المهارات (Skill Tree): Interactive visual node graph across the 3 paths (مسار البصيرة, مسار النصل, مسار الآثار).
الحقيبة والحدادة (Inventory & Crafting): Manage relics, Sixth World Shards (0/5), potions, gadgets, and weapon upgrades.
Free-Fly Photo Mode (P): Freezes all world simulation, weather, cloth, and Memory-Echo particles mid-air; unlocks 6-DOF free camera orbit, FOV slider, camera roll, exposure, LUT mood selector, and hide-HUD toggle (H).
Live Graphics & Audio Settings (Esc): Changes apply instantly without page reload and cleanly dispose old GPU targets:
Presets: فائق (Ultra), عالي (High), متوسط (Medium), منخفض (Low), أداء أقصى (Potato) + Custom overrides (Resolution Scale, Auto-DRS, Shadow Map Size, Ocean Planar Reflections, Grass Density, Volumetric Quality, SSAO, HDR Bloom, LUT Mood, Volume Sliders, Save/Load/Export JSON slots).
Real-Time Engine Profiler (F3 — English Dev Overlay): Displays live FPS, frame-time sparkline graph (ms), WebGL draw calls, rendered triangles, active chunk ID, current kingdom, world coordinates (X, Y, Z), active quest ID, and key narrative flags for rapid debugging by OpenCode/Devin.

SECTION 12: 20-MODULE ES6 ARCHITECTURE, PERFORMANCE RULES & VERIFICATION PROTOCOL

12.1 Clean 20-Module ES6 Codebase Structure
The project uses Vite + Vanilla ES6 Modules + Three.js (zero bloated UI frameworks needed; crisp modular DOM/Canvas2D UI keeps memory lean and bundle startup instant).
Organize all source files cleanly into exactly 20 cohesive ES6 modules:kingdom-beyond-shadows/
├── index.html                  # RTL-ready shell, Google/system Arabic font stack, canvas & UI root
├── style.css                   # Glassmorphic obsidian-gold RTL styling, cutscenes, responsive HUD
├── package.json                # Vite + three dependency & dev/build scripts
├── GAME_BIBLE.md               # This master reference specification (read-only contract)
└── src/
    ├── core/
    │   ├── 01. config.js               # Graphics presets, 5-kingdom bounds, physics/combat tuning, keybindings
    │   ├── 02. math_noise.js           # Seeded PRNG, 2D/3D Simplex/FBM/Worley noise, spatial hash, math helpers
    │   ├── 03. textures_pbr.js         # Procedural PBR texture factory, Sobel normals, RTL Canvas2D Arabic signage
    │   ├── 04. shaders_world.js        # Twilight sky + missing stars, triplanar terrain, Gerstner ocean, GPU grass
    │   └── 05. shaders_echo_fx.js      # Memory-Echo Vision wave/ghost shader, volumetric cones, HDR post-processing
    ├── data/
    │   ├── 06. locale_ar.js            # [FROZEN] Master Arabic strings, canonical Act 1 scripts, UI labels, lore
    │   ├── 07. quests_main_db.js       # Complete 50 Main Quests registry (10 Chapters x 5 Quests)
    │   ├── 08. quests_side_db.js       # Complete 100 Side & Unmarked Secret Quests registry (20 per Kingdom)
    │   ├── 09. dialogue_db.js          # Branching dialogue trees, walking banter, campfire scenes, 4 endings logic
    │   └── 10. codex_db.js             # 50+ books, Oren's notes, folklore, 30-character dossiers, bestiary entries
    ├── world/
    │   ├── 11. terrain_foliage.js      # 4km heightfield, 16x16 LOD chunks, 5 biome masks, Gerstner sea, grass/trees/weather
    │   └── 12. architecture_puzzles.js # Ash Village, Eastern Cave, Clocktower, 5 kingdoms, Or-Noor, 5 puzzle types & secrets
    ├── gameplay/
    │   ├── 13. player_controller.js    # Procedural Nader rig + Verlet cloak, 60Hz locomotion, climbing, sailing, smart camera
    │   └── 14. combat_gadgets.js       # Twilight Blade combos, parry/hit-stop, perfect-evade, Echo Vision, Rayan's 4 gadgets
    ├── ai/
    │   ├── 15. companion_ai.js         # Rayan & Lian follower/utility AI, puzzle hints, village NPC schedules & routines
    │   └── 16. enemies_bosses.js       # 3 factions (9 archetypes), 5 multi-phase bosses, 12 dynamic world encounters
    ├── systems/
    │   └── 17. dialogue_engine.js      # 5-context dialogue & cutscene director, quest tracker, skills, crafting, localStorage save
    ├── audio/
    │   └── 18. audio_engine.js         # 7-stem adaptive procedural music, voice-cadence synth, 3D spatialized SFX
    ├── ui/
    │   └── 19. ui_rtl_map.js           # Full RTL HUD, compass, subtitles, Fog-of-War map, Codex/Skill/Settings/Photo, F3 profiler
    └── 20. main.js                     # Renderer & HDR EffectComposer, fixed 60Hz loop, Input + Gamepad API, lifecycle manager

12.2 Strict Performance, Memory & Agent Engineering Rules
Zero Per-Frame GC Allocations: Pre-allocate all scratch THREE.Vector3, THREE.Quaternion, THREE.Matrix4, THREE.Box3, THREE.Ray, and THREE.Color objects at module scope outside requestAnimationFrame.
Clean GPU Resource Lifecycle: Whenever graphics presets or planar reflection sizes change live, explicitly call .dispose() on obsolete WebGLRenderTarget, BufferGeometry, and Material instances.
Frozen Data File Protection (Cost & Safety Rule for OpenCode/Devin): Once src/data/locale_ar.js is populated, coding agents MUST import keys from it and NEVER rewrite or re-translate existing canonical Arabic scripts unless explicitly instructed in a dedicated narrative ticket.
Asynchronous Staged Bootloader: Yield briefly (await new Promise(r => setTimeout(r, 0))) between procedural texture baking, terrain chunk initialization, and foliage scattering so the browser UI thread never freezes during startup.
Strict Completeness Mandate: Zero // TODO placeholders, zero stubbed empty functions, zero broken ES imports, and zero truncated GLSL shaders.

12.3 Complete Input Controls (Keyboard/Mouse + Web Gamepad API)

| Action | Keyboard / Mouse | Gamepad |
| :--- | :--- | :--- |
| Move / Steer Skiff | W A S D / Arrow Keys | Left Stick |
| Camera Orbit / Aim | Mouse Movement | Right Stick |
| Sprint / Dodge / Perfect Evade | Shift | B / Circle |
| Jump / Vault / Climb | Space | A / Cross |
| Crouch / Stealth | Ctrl or C | Click Left Stick |
| Light Attack / Heavy Cleave | Left-Click / Hold Left or Right-Click | X / Y (or RB/RT) |
| Resonance Parry | Q | LB / L1 |
| Memory-Echo Vision (بصيرة الأثر) | V (Toggle/Pulse) | LT / L2 |
| Memory-Burst Skill | E (in combat with Focus) | LB + RB |
| Interact / Talk / Examine / Ring Bell | F (or E near prompts) | X / Square |
| Equip Rayan's Gadgets | 1 Lantern, 2 Grapple, 3 Compass, 4 Bell | D-Pad |
| Use Equipped Gadget | G / Middle-Click (or Right-Click aim) | RT / R2 |
| Target Lock-On | Tab / Middle-Click | Click Right Stick |
| Healing Elixir / Focus Tonic | R / T | D-Pad Down/Up |
| World Map / Journal / Skills / Bag | M / J / K / I | View / Back Tabs |
| Photo Mode / Profiler / Pause | P / F3 / Esc | Start / Menu |

12.4 Mandatory Self-Audit & Browser Verification Protocol (For OpenCode & Devin)
Before marking any milestone complete and running git commit, the coding agent MUST run npm run build (zero bundler errors) and verify in a real Chromium/browser session:
Zero Runtime Errors: Browser DevTools Console shows 0 uncaught exceptions, 0 WebGL shader compilation errors, and 0 missing import/404 warnings.
RTL & Arabic Integrity: All visible HUD elements, subtitles, choice cards, world map labels, and in-world Canvas2D signs render right-to-left with properly connected, legible Arabic text (zero reversed/disconnected letters and zero English placeholder keys like q_mq01_title).
Canonical Act 1 Playthrough: Clicking "ابدأ الرحلة" starts procedural audio cleanly without autoplay errors → plays the full Prologue Cinematic (الليلة التي نسيها العالم) → wakes Nader in Ash Village (قرية الرماد) → Rayan knocks and delivers the full shoe-soup / black-stone dialogue → player can visit Abu Salim's Tavern for the Fifth Bell conversation → follow the compass to the Eastern Forest & Cave → trigger بصيرة الأثر (V) → open the stone portal to the subterranean city → witness the Guardian of Silence reveal cleanly.
Cross-Kingdom & Ending Readiness: Fast-travel / sandbox debug anchors (accessible via F3 dev panel or progression) verify that all 5 distinct kingdom biomes, the Gerstner ocean, the Clocktower Fifth Bell flag, the Fog-of-War map, combat/parrying, and save/load persistence (localStorage) operate smoothly without geometry clipping or frame-rate collapse.

---

# PART 2 — GAME-ENGINE PORTING BLUEPRINT (Sections 13 to 19)

This part is the authoritative, engine-agnostic implementation contract for porting **Kingdom Beyond Shadows (مملكة ما وراء الظلال)** from the shipped Three.js / Vite browser build to **Godot 4**, **Unreal Engine 5**, or **Unity 6**. Part 1 defines the lore, narrative scale and visual ambition; Part 2 defines the concrete, shipped runtime contract — exact coordinate spaces, state schemas, input actions, audio graph, preset values, and acceptance gates — so a port reproduces the *actual shipped experience* before layering on the full 10-chapter / 150-quest content described in Part 1.

**Golden Rules for Every Port**
1. **Arabic-First, UTF-8 Everywhere:** Every player-facing string is Arabic (`dir="rtl"`, `lang="ar"`), sourced from a single frozen localization registry (`src/data/locale_ar.js` in the web build). Never hardcode Arabic in gameplay scripts; never ship replacement characters (`???`) or broken ligatures. In-world signage rendered to textures must use native RTL text layout (never per-character glyph placement).
2. **Zero External Media:** All geometry, PBR textures, shaders, UI iconography, and audio are generated procedurally. No streaming URLs, no downloaded sound banks, no missing-asset placeholders.
3. **Deterministic Simulation:** Fixed **60 Hz** physics (`dt = 1/60`, frame `maxDt = 0.05s`, max 3–5 substeps) decoupled from render framerate. Camera, HUD and VFX interpolate on render frames.
4. **Zero Per-Frame Allocations:** Scratch vectors, quaternions, matrices, bounding boxes, collider arrays, and temporary color objects are pre-allocated outside the simulation loop. No `new`, array literals, closures, or string concatenation inside `fixedUpdate()`/`_physics_process()`/`FixedUpdate()`.
5. **Clean Resource Lifecycle:** Dispose obsolete render targets, meshes, materials, textures, collision shapes, and audio voices immediately on preset swaps, level streaming, and teardown.

---

## SECTION 13: ENGINE MAPPING & PROJECT STRUCTURE

### 13.1 Concept Translation Table

| Web Build (Three.js + Vite) | Godot 4 (GDScript / C#) | Unreal Engine 5 (C++ / Blueprint) | Unity 6 (C#) |
| :--- | :--- | :--- | :--- |
| `THREE.Scene` + `Group` hierarchy | `Node3D` scene tree | `UWorld` + `AActor` hierarchy | `Scene` + `GameObject` hierarchy |
| `playerController.js` state object | `CharacterBody3D` + state machine | `ACharacter` + `UCharacterMovementComponent` / StateTree | `CharacterController` + state machine |
| `spatialHash3D` AABB colliders | `PhysicsDirectSpaceState3D` + `StaticBody3D` | Chaos `UBoxComponent` / `UStaticMeshComponent` | `BoxCollider` + custom spatial hash for echo bridges |
| `terrain.heightAt(x, z)` + Gerstner twin | `HeightMapShape3D` + CPU wave twin | Landscape + CPU Gerstner twin | Terrain / custom mesh + CPU Gerstner twin |
| Custom GLSL (`shaders_world.js`, `shaders_echo_fx.js`) | `ShaderMaterial` / `VisualShader` + `Compositor` | Material Graph / HLSL + Post Process Volume | Shader Graph / HLSL + URP/HDRP Renderer Feature |
| `EffectComposer` (bloom, SSAO, LUT, chromatic pulse) | `Compositor` / `WorldEnvironment` | Post Process Volume + Niagara | URP Volume / HDRP Volume stack |
| `InstancedMesh` foliage | `MultiMeshInstance3D` | `UInstancedStaticMeshComponent` / HISM | `Graphics.DrawMeshInstanced` / `MeshInstance` |
| `procedural_audio.js` (`AudioContext` graph) | `AudioStreamGenerator` / `AudioStreamPlayer3D` buses | `USoundWaveProcedural` + MetaSounds / Audio Mixer | `AudioClip.Create` + AudioMixer groups |
| DOM/Canvas2D RTL HUD (`menus_hud.js`) | `Control` nodes (`direction = RTL`) + `ViewportTexture` | UMG / Slate with RTL layout & `RichTextBlock` | UI Toolkit (`UXML`/`USS` `direction: rtl`) or uGUI `RectTransform` |
| `localStorage['kbs_m4_save_v1']` | `user://kbs_m4_save_v1.json` | `UGameplayStatics::SaveGameToSlot` | `Application.persistentDataPath/kbs_m4_save_v1.json` |
| `KEYBINDINGS` / `InputManager` | `InputMap` actions | Enhanced Input `UInputAction` / `UInputMappingContext` | Input System `InputActionAsset` |
| `Engine.dispose()` | `_exit_tree()` free + `RenderingServer` cleanup | `EndPlay()` / GC-safe teardown | `OnDestroy()` + `Release()` |

### 13.2 Recommended Module Layout (preserves web module boundaries)

```
KingdomBeyondShadows/
├── Config/            # config.js equivalents: kingdoms, physics, presets, keybindings
├── Data/              # Frozen Arabic locale, quests, dialogue, codex (import-only)
├── World/             # Terrain, ocean, kingdoms, landmarks, puzzles, campfires, fast travel
├── Gameplay/          # PlayerController, CombatGadgets, MagicCarpet, Skiff, CameraRig
├── AI/                # Companions (Rayan/Lian), NPCs, enemies, bosses, banter
├── Systems/           # Quest state machine, dialogue, skills, inventory, save/load
├── Audio/             # Procedural synth buses, ambience crossfade, surface footsteps, SFX
├── UI/                # RTL HUD, 3-slide intro, map, menus, finale overlay, profiler
└── Rendering/         # Shaders, post-processing, LUT moods, Auto-DRS controller
```

Keep the runtime data contracts (Section 17.4 save schema, Section 13.3 world units) byte-compatible with the web build so save files and design tooling remain portable across engines.

### 13.3 Coordinate & Unit Contract
- **World units:** 1 unit = 1 meter; **+Y is up**; player forward when `yaw = 0` is **-Z**.
- **Seeded spawn:** Ash Village, Elora at `(-1180, groundY, -350)`, `yaw = 1.9` rad, `pitch = 0.16` rad.
- **Sea level:** `WORLD.seaLevel` (shared by Gerstner ocean GPU shader and CPU buoyancy twin).
- **Fixed timestep:** `PHYSICS.fixedDt = 1/60`; capsule radius and `stepHeight` (0.45m) come from `src/core/config.js`.
- **Kingdom lookup:** `getKingdomAt(x, z)` checks Arcadia's central plateau **first** (it overlaps the outer quadrants), then Elora, Varion, Zahir, Miravel; returns `null` on open sea.

---

## SECTION 14: THE FIVE KINGDOMS — PORTING SPECIFICATION

### 14.1 Kingdom Parameter Table (authoritative values from `src/core/config.js`)

| ID | Arabic / EN | Bounds (X, Z) | Elevation (Y) | Biome | Fog Color | Accent Color | Ground Footstep Surface |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `elora` | إيلورا / Elora | -1800..-200, -1200..+600 | +5..+140 (cavern -60) | `twilight_forest` | `0x1b2738` | `0x6fa8dc` | `grass` |
| `varion` | فاريون / Varion | -400..+1600, -1900..-600 | +120..+480 | `glacial_ridges` | `0x2a3b54` | `0xa8d8f0` | `snow` |
| `zahir` | زاهير / Zahir | +300..+1900, -400..+1600 | +10..+180 (canyon -85) | `sunlit_dunes` | `0x4a3a2e` | `0xd9b26a` | `sand` |
| `miravel` | ميرافيل / Miravel | -1900..+200, +600..+1950 | -35..+90 | `coastal_islands` | `0x1d3442` | `0x7fe6ff` | `grass` / `wood` on docks |
| `arcadia` | أركاديا / Arcadia | -350..+350, -450..+350 | +160..+420 (catacombs -50) | `marble_spire` | `0x2b2740` | `0xf2d79f` | `stone` |

**Atmosphere Blending:** On render frames, lerp fog color/near-far, directional and hemisphere light colors/intensities, and weather particle density toward the active kingdom's palette (`_updateKingdomAtmosphere(dt)` in `src/main.js`). The transition is continuous across borders; trigger the audio crossfade only when `getKingdomAt()` returns a **different ID** (see Section 18.2).

### 14.2 Kingdom Landmarks, Puzzles & Gameplay Hooks

- **Elora (إيلورا — Twilight Canopy):** Ash Village (`قرية الرماد`) with Nader's cottage, Rayan's workshop (`rayan_workshop` at `-1263.8, -299.8`), Abu Salim's Tavern (`abu_salim` at `-1148, -256.4`), Sanctuary Campfire (`campfire_ash`), Eastern Cave / Five-Eyed Stone Portal (`five_eyed_portal` & `q_cave` at `-610, -150`), Clocktower Fifth Bell (`bellRung`), Library of Memories (`memory_library` at `-860, 390`), campfires, and the Elora Sixth World Shard behind the waterfall (requires `bellRung`). Puzzle: **Five-Eyed Rune Resonance** (3 concentric rings) unlocks `gateKeys.first`; **Acoustic Bell/Chime Sequence** and **Temporal Echo Bridge** also live in this region.
- **Varion (فاريون — Frozen Oath):** Pass of Silent Winds, Citadel of the Guardians (`guardian_citadel` at `640, -1280`), Oren's Sealed Chamber (`oren_chamber` at `622, -1284.8`), blacksmith Burhan, and the Varion Sixth World Shard. Snow-footstep surface and high-altitude wind ambience.
- **Zahir (زاهير — Starless Dunes):** Oasis of Mirrors, Karim's Observatory, Sunken City (`sunken_city` at `1280, 620`), **Solar-Prism Mirror Relay** puzzle (3 rotating mirrors) unlocking `gateKeys.third`, and the Zahir Sixth World Shard in the star-aligned sinkhole. Sand-footstep surface and desert-wind ambience.
- **Miravel (ميرافيل — Shrouded Archipelago):** Blue-Flame Harbor, lighthouse, **lantern-lit diagonal sea bridge** and its **lantern-lit wooden shard dock** (`kind: 'miravel_shard_bridge'` and `kind: 'miravel_shard_dock'` — both `walkable: true`, overlapping AABB floor colliders along the bridge centerline with blue-flame lanterns mounted on posts at regular intervals and at all four dock corners), the Miravel Sixth World Shard interactable hovering above the dock (`sixth_miravel`), **Phase-Tide Weight Lock** puzzle (2 crates toggling between Present/Memory layers) unlocking `gateKeys.fourth`, the Unsinkable Ship (`unsinkable_ship` at `-1450, 1750`), and **Captain Tariq's Skiff** (`captain_tariq` interactable at harbor; `hud_sail` prompt). The skiff is a procedural hull + deck + mast + sail + glowing wake ribbons with Gerstner buoyancy (`skiffMaxSpeed = 14.0 m/s`), roll/pitch from wave slope, and boarding/disembarking via `[E]`/`[F]` near Tariq or Dana. Bridge and dock planks produce **wood** footsteps.
- **Arcadia (أركاديا — Fading Crown):** Terraces of Dusk, Heart Spire, Grand Archive & Shadow Catacombs, Fifth Gate (`fifth_gate` at `100, -101`), Arcadia Sixth World Shard, and marble/stone footsteps.

**Sub-Realms:** `under_city` (beneath Elora's Eastern Cave) and `or_noor` (the Fifth Gate threshold, unlocked when all four `gateKeys` are true). The Fifth Gate supports the True Finale once all 5 `sixthWorldClues` shards are collected.

### 14.3 Fast-Travel Network (`src/core/fast_travel.js`)
Every map marker pairs a canonical `mapX/mapZ` pin with a verified open landing `x/z/yaw` on flat pads, courtyards, or roads. Teleport only after landing-spot validation **on activation** (never inside the per-frame loop); dismount the Magic Carpet first and warp companions to the landing point. Destinations include `ash_village`, `eastern_cave`, `clocktower`, `memory_library`, `guardian_citadel`, `oren_chamber`, `sunken_city`, `unsinkable_ship`, `heart_spire`, and Miravel's harbor/shard dock.

---

## SECTION 15: CORE SYSTEMS & CONTROLS

### 15.1 Authoritative Keyboard/Mouse Keybindings (`src/core/config.js` → `KEYBINDINGS`)

Use `KeyboardEvent.code` semantics on web; map 1:1 to engine input actions on port.

| Action | Codes | Notes |
| :--- | :--- | :--- |
| Move | `KeyW`/`ArrowUp`, `KeyS`/`ArrowDown`, `KeyA`/`ArrowLeft`, `KeyD`/`ArrowRight` | Analog via gamepad left stick (deadzone 0.18) |
| Sprint | `ShiftLeft`, `ShiftRight` | Consumes stamina; triggers quicker footsteps |
| Jump | `Space` | Vault / climb assist |
| Crouch | `ControlLeft`, `ControlRight` | Stealth & lower camera |
| **Magic Carpet** | `KeyC` | Summon / land-only dismount; airy whoosh + chime |
| Light Attack | `Mouse0` | 3-hit combo |
| Heavy Attack | `Mouse0Hold`, `Mouse1` | Guard-breaking cleave |
| **Perfect Parry** | `KeyQ` | Timed deflection; crisp metallic ring + hit-stop |
| **Dodge / Perfect Evade** | `KeyF` | Directional; 200ms window → 0.35× slow-mo counter |
| **Gadgets 1–4** | `Digit1`, `Digit2`, `Digit3`, `Digit4` | 1 Lantern, 2 Grapple-Reel, 3 Astrolabe Compass, 4 Phase-Anchor Bell |
| Use Gadget | `KeyG`, `Mouse2`, `Mouse1` | Context-dependent with aim |
| **Echo Vision** | `KeyV` | بصيرة الأثر — cyan-gold wave + Focus gauge |
| Interact / Trust Dialogue | `KeyE` (also `F` in 12.3 table) | NPCs, campfires, puzzles, skiff, shards |
| Memory Burst | `KeyE` (combat, Focus ≥ 50%) | Radial shockwave |
| Heal / Focus Tonic | `KeyR` / `KeyT` | Consumables |
| **World Map / Fast Travel** | `KeyM` | Fog-of-war map + safe landing teleport |
| **Journal / Inventory / Skills** | `KeyJ` / `KeyI` / `KeyK` | Tabbed RTL RPG menus |
| Controls Guide / Photo Mode | `KeyH` / `KeyP` | Freeze sim in Photo Mode |
| Profiler / Pause | `F3` / `Escape` | F3 English dev overlay |
| Debug LUT Moods | `F6`, `F7`, `F8`, `F9` | Deliberately off 1–4 so gadget keys never alter atmosphere |

**Gamepad:** Left stick move, right stick camera, A jump, B sprint/dodge, X interact/light attack, Y/RB heavy, LB parry, LT Echo Vision, RT use gadget, D-Pad gadgets, View/Back menu tabs, Start pause.

### 15.2 Locomotion & Camera State Machine
States: `idle`, `walk` (`moveSpeed > 0.25`), `sprint` (`> 5.2`), `crouch`, `jump`, `climb`/`vault`, `swim`, `sail`, `carpet`, `attack`, `parry`, `dodge`, `dialogue`. Pose selection uses pre-allocated state only.
- **Ground resolution:** Start with `terrain.heightAt(x, z)`; query walkable AABB colliders within `player.radius * 0.7` horizontally and `[feetY - 1.8, feetY + stepHeight + 0.4]` vertically, pick highest valid `maxY` ≤ `feetY + stepHeight + 0.35`. Store `player.surface` from collider `kind` (`wood`, `stone`) or kingdom default.
- **Smart camera:** Spring-damped third-person orbit with sphere-cast pull-in against terrain/colliders; widens FOV when sprinting, tightens in ruins/interiors, shifts to over-the-shoulder framing in dialogue and letterboxed rails in cutscenes.

### 15.3 Magic Carpet (`[C]`)
Procedural flying carpet with **animated brass/gold steering column, twin handlebars, and cyan crystal grips** (local frame: -Z forward, +Y up, +X rider's right). Summoning cancels skiff sailing, combat, and lock-on, smoothly lifts above ground/sea, warps companions nearby, shows `تم استدعاء البساط السحري`, and plays `playCarpet(true)` (airy whoosh + ascending airy chime). **Dismount is land-only:** if `terrain.heightAt(x, z) <= seaLevel + 0.5`, refuse with `لا يمكن النزول فوق الماء العميق — توجّه نحو اليابسة` and a soft UI tone; otherwise dismount, snap to terrain, clear `inWater`, warp companions, and play `playCarpet(false)` (descending whoosh + chime). Footsteps are suppressed while `ridingCarpet`.

### 15.4 Combat, Gadgets, Echo Vision & Campfires
- **Combat:** `combat_gadgets.js` drives light/heavy combos, aim-assist lunge, `[Q]` parry with 55ms hit-stop, `[F]` perfect evade with 0.35× slow-motion counter window, `[V]` Echo Vision (indigo desaturation + gold Fresnel reveal, regenerating Focus), and `[E]` Memory Burst. Parry/counter triggers `playResonantChime()` — a bright, crisp inharmonic steel transient plus metallic partial ring.
- **Gadgets (`[1–4]`):** Resonance Lantern (light, shadow-wisp repel, hidden ink, melts frost seals), Mechanical Grapple-Reel (zip-ascents/swings), Astrolabe Mirage Compass (cuts through Zahir mirages, points to relics), Phase-Anchor Bell (freezes moving platforms 8s, clears Miravel ghost-fog).
- **Campfires ([E]):** Heal/restore, save checkpoint, companion resting banter, and fast-travel unlock.
- **Puzzles:** Five-Eyed Rune Resonance, Temporal Echo Bridge, Solar-Prism Mirror Relay, Acoustic Bell/Chime Sequence, Phase-Tide Weight Lock — each persists progress and unlocks one of the four `gateKeys`.

---

## SECTION 16: COMPANIONS — RAYAN & LIAN

### 16.1 Formation, Activation & Banter
`src/ai/npc_enemy_ai.js` (`createAIDirector`) owns both companions:
- **Formation Following:** Trail 2.5m–4.5m behind or slightly beside Nader, avoid blocking doorways and camera, leap small gaps, and silently warp if stuck beyond 35m (`warpCompanionsTo(x, z, yaw)` is also called on carpet summon/dismount and fast travel).
- **Contextual Banter:** `BANTER_LINES` keyed by `kingdom_elora`, `kingdom_varion`, `kingdom_zahir`, `kingdom_miravel`, `kingdom_arcadia`, `shard`, `campfire`, `boss_defeated`, with a `lastBanterAt` debounce. Subtitles appear in Arabic RTL at bottom-center; dual-register voice (Rayan warm/playful colloquial, Lian articulate/literary).

### 16.2 Trust Dialogue (`[E]`) & Combat Support
- **Face-to-Face Trust Chats:** Approach Rayan or Lian and press `[E]` for branching trust dialogues (`cr_shards`/`cr_gear` for Rayan, `cl_lore`/`cl_tip` for Lian) that increment `quests.state.trust.rayan` / `trust.lian`. Also covered by `QUESTS` dialogue nodes (`dlg_rayan_*`, etc.).
- **Rayan in Combat:** Fires pooled resonance orbs / flash-spark bombs at enemies; `onSupportSfx('rayanHit')` → `playImpact(false)` and `onSupportSfx('rayanShot')` → `playUi()`.
- **Lian in Combat:** Emergency **Light of Memory** heal when `player.health < player.maxHealth * COMPANION_SUPPORT.lianHpThreshold`, restoring `player.maxHealth * COMPANION_SUPPORT.lianHealRatio`; pooled VFX, zero per-frame allocations.
- **Trust Persistence:** `trust: { rayan, lian, murad, silence }` is serialized in the save (Section 17.4) and gates narrative branches/endings.

---

## SECTION 17: PROGRESSION, QUESTS, UI & SAVE SCHEMA

### 17.1 Intro, Quests & True Finale
- **3-Slide Arabic Story Intro** (`INTRO_SLIDES` in `src/ui/menus_hud.js`): displayed over a dark radial backdrop with ornament, title, body text, dot indicators, `التالي` / `تخطي` buttons, and `1 / 3` counter; `introSeen` persisted in save (explicit `false` replays once; legacy saves default to `true`).
- **Shipped Quest Chain** (`src/systems/quests_dialogue.js`, all Arabic via `t()`): `q_rayan` → `q_abu` → `q_cave` → `q_echo` → `q_explore` (visit 5 kingdom landmarks: `memory_library`, `guardian_citadel`, `sunken_city`, `unsinkable_ship`, `heart_spire`) → `q_silence` → `q_fifth_gate`. Dialogue choices adjust trust flags and can advance quests directly.
- **5 Sixth World Shards / Clues (`sixthWorldClues`):** one per kingdom (`elora`, `varion`, `zahir`, `miravel`, `arcadia`). Elora's shard requires `bellRung`; all others are discovered via landmark/puzzle exploration. Finding a shard fires a discovery banner and companion banter.
- **True Finale:** At `fifth_gate` (`100, -101`), interacting with all **5 shards** collected reveals `عبور بوابة أورنور — البوابة الخامسة` and triggers `openFinaleSequence()`: advances `q_fifth_gate`, sets `finaleCompleted = true`, plays a 4.5s chromatic pulse + heal flash + `playQuest()`, shows the banner `عبور بوابة أورنور / اكتملت شظايا العالم السادس — نهاية الرحلة`, switches UI to the `finale` mode, pings wayfinding, and auto-saves. Part 1 Section 3.3 defines the four narrative endings for full content expansion.

### 17.2 RTL UI Shell & Menus
- Root `dir="rtl"`, `lang="ar"`; obsidian/antique-gold/twilight-blue glassmorphism; Arabic system font stack (`'Cairo', 'Tajawal', 'Segoe UI', 'Tahoma', sans-serif`).
- **HUD:** Compass ribbon with Arabic cardinals (ش / ج / ق / غ), quest diamond, campfire/landmark pins, distances in meters; bottom-right Health/Stamina/Echo Focus meters + gadget quick-bar; top-left compact quest tracker; bottom-center subtitles and numbered RTL choice cards; boss health bar; contextual `[E]` interact prompt; toast notifications with 450ms dedupe.
- **Menus (`Esc`):** Title (`ابدأ الرحلة` launch unlocks audio), Continue/New Game, Journal `[J]`, Inventory `[I]`, Skills `[K]`, World Map `[M]` (fog-of-war, pan/zoom, waypoint ping, fast travel), Audio/Graphics settings, Save/Load, Photo Mode `[P]`, F3 English profiler.

### 17.3 Full `localStorage` Save Schema (`kbs_m4_save_v1`)
Single JSON document written on manual save, campfire checkpoint, and finale. Port to `user://`, `SaveGame`, or `persistentDataPath` with identical field names.

```json
{
  "v": 1,
  "t": 1735689600000,
  "preset": "high",
  "lutMood": 0,
  "sensitivity": 1.0,
  "introSeen": true,
  "audio": { "master": 0.72, "music": 0.42, "sfx": 0.72, "muted": false, "ready": true },
  "quest": {
    "questIndex": 0,
    "completed": { "q_rayan": true },
    "visitedLandmarks": { "memory_library": true },
    "echoes": { "echo_rayan": true },
    "trust": { "rayan": 0, "lian": 0, "murad": 0, "silence": 0 }
  },
  "player": {
    "x": -1180.0, "y": 40.0, "z": -350.0,
    "yaw": 1.9, "pitch": 0.16,
    "health": 100, "stamina": 100, "focus": 100
  },
  "echoCount": 0,
  "companions": { "rayan": true, "lian": true },
  "architecture": {
    "bellRung": false,
    "finaleCompleted": false,
    "gateKeys": { "first": true, "second": true, "third": true, "fourth": true },
    "sixthWorldClues": { "elora": false, "varion": false, "zahir": false, "miravel": false, "arcadia": false },
    "puzzles": {
      "fiveEyed": { "solved": false, "rings": [0, 0, 0] },
      "solarPrism": { "solved": false, "mirrors": [0, 0, 0] },
      "acousticChimes": { "solved": false, "sequence": [] },
      "phaseTide": { "presentWeight": 0, "memoryWeight": 0, "solved": false, "crateVisible": [true, true] },
      "temporalBridge": { "active": false }
    }
  },
  "world": {
    "bellRung": false,
    "finaleCompleted": false,
    "gateKeys": { "first": true, "second": true, "third": true, "fourth": true },
    "sixthWorldClues": { "elora": false, "varion": false, "zahir": false, "miravel": false, "arcadia": false },
    "puzzles": {
      "fiveEyed": { "solved": false, "rings": [0, 0, 0] },
      "solarPrism": { "solved": false, "mirrors": [0, 0, 0] },
      "acousticChimes": { "solved": false, "sequence": [] },
      "phaseTide": { "presentWeight": 0, "memoryWeight": 0, "solved": false }
    }
  }
}
```
**Load rules:** `data.world` is the legacy fallback when `data.architecture` is absent; restore architecture puzzle/clue/key flags **before** clamping HP/Focus (shard passives scale max stats); explicitly `false` `introSeen` replays the 3-slide intro once; dismount the carpet before restoring player position; validate version `v` and clamp numeric fields (`sensitivity` 0.3–2.0).

---

## SECTION 18: AUDIO & GRAPHICS PRESETS

### 18.1 Procedural Audio Graph (`src/audio/procedural_audio.js`)
**Zero external audio files, zero network calls.** Initialize strictly on user gesture (` resume()` / `unlock()` on `ابدأ الرحلة` or first key/click), never at module import.

```
[One-shot SFX chain] ──> sfxBus ──┐
[Persistent drone + plucks] ──┐   ├──> master ──> destination
[5 persistent ambience beds] ─┴──> ambienceBus ─> musicBus ─┘
```
- **Buses & volumes:** `master = 0.72`, `music = 0.42`, `sfx = 0.72`; ambience bus `0.62` routed into `musicBus` so Master/Music/Mute control everything. Volume changes use `setTargetAtTime` (no clicks); mute ramps master + ambience to 0.
- **Persistent nodes:** One shared 2-second looping white-noise buffer, one drone oscillator pair, and 5 kingdom ambience layers (gain/filter/LFO nodes) created **once** on unlock and reused for the entire session. No per-frame node creation.
- **One-shot lifecycle:** Every oscillator/noise burst attaches a shared `onended` handler that disconnects every node in its chain and clears its reference. No leaked Web Audio nodes over long play sessions. Dispose all persistent nodes and close the context on teardown.

### 18.2 Five Crossfading Ambient Soundscapes (`setKingdom(id)`)
Called **only on kingdom ID change**; ramps the five persistent layer gains with `setTargetAtTime(1 or 0, now, 0.65)` (~2s crossfade):

| Kingdom | Ambient Bed Synthesis |
| :--- | :--- |
| `elora` | Low-passed forest breeze (~640 Hz LFO) + faint warm 392/587 Hz chime harmonic |
| `varion` | High-altitude bandpass whistling wind (~1050 Hz Q3 LFO) + airy high-pass hiss |
| `zahir` | Dry desert bandpass wind (~460 Hz LFO) + warm 98/147 Hz low fifth drone |
| `miravel` | Slow ocean wave swell (~900 Hz lowpass gain/frequency LFO) + low surf rumble |
| `arcadia` | Ethereal crystalline harmonic pad (293.66/440/587.33/880 Hz) + faint high air |

Music plucks use per-kingdom modal scales on an 1800 ms scheduler with kingdom tints (Varion gust hiss, Zahir low slide, Miravel wave wash).

### 18.3 Surface-Aware Footsteps & Signature SFX
`playFootstep(surface, sprint)` is driven by **horizontal distance traveled** in `_updateFootsteps()` (stride `1.85 m` walking, `2.35 m` sprinting; 0.28s/0.19s debounce). Suppressed when `!onGround`, `inWater`, `sailing`, or `ridingCarpet`. Surface resolved from walkable collider `kind` first, then kingdom default:

| Surface | Synthesis Recipe |
| :--- | :--- |
| `wood` | Hollow triangle knock 215→138 Hz + 430 Hz overtone + short 320–1900 Hz noise (Miravel bridge & shard dock) |
| `snow` | Crisp 2200–9500 Hz dual crunch burst + soft 105→60 Hz thud (Varion) |
| `sand` | Soft 700–3000 Hz rustle with 18 ms attack + 78→52 Hz body (Zahir) |
| `stone` | Tight 1200–5200 Hz tap + 720→560 Hz triangle ring + 135→75 Hz thud (Arcadia/stone ruins) |
| `grass` | Muted 160–1400 Hz rustle + 92→55 Hz thud (Elora & natural terrain default) |

**Carpet (`playCarpet(true/false)`):** Airy band-limited whoosh (350–4200 Hz, soft 90 ms attack) + high air sweep + ascending 4-note chime on summon / descending 3-note chime on dismount.
**Perfect Parry (`playResonantChime()`):** 5 harmonic partials (880/1320/1980/2640/3520 Hz) + crisp 2816 Hz triangle strike + 4224 Hz spark + 35 ms 3800–11000 Hz metallic transient, paired with 55 ms hit-stop.
Other one-shots: `playLightWhoosh`, `playHeavyWhoosh`, `playImpact`, `playDodge`, `playGadget(slot)`, `playEcho`, `playFastTravel`, `playQuest`, `playUi`.

### 18.4 Graphics Presets & Auto-DRS (`src/core/config.js`)
Normalized preset fields let one `applyPreset(name)` wire every subsystem uniformly (default `high`; live swaps must dispose obsolete render targets).

| Field | `ultra` (فائق) | `high` (عالي) | `medium` (متوسط) | `low` (منخفض) | `potato` (أداء أقصى) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `renderScale` | 1.0 | 1.0 | 0.9 | 0.8 | 0.65 |
| `maxPixelRatio` | 1.75 | 1.5 | 1.5 | 1.25 | 1.0 |
| `autoDRS` | true | true | true | false | false |
| `msaaSamples` | 4 | 2 | 0 | 0 | 0 |
| `shadows` / `shadowMapSize` | true / 4096 | true / 2048 | true / 1024 | false / 512 | false / 256 |
| `bloom` (strength / radius / threshold) | 0.72 / 0.48 / 0.85 | 0.68 / 0.45 / 0.88 | 0.6 / 0.4 / 0.95 | 0.45 / 0.3 / 1.05 | false |
| `terrainLOD` | 3 | 2 | 2 | 1 | 0 |
| `grassDensity` | 1.0 | 0.75 | 0.45 | 0.2 | 0.05 |
| `oceanReflections` | 512 | 384 | 256 | 0 | 0 |
| `volumetricQuality` | 3 | 2 | 1 | 0 | 0 |
| `ssao` | true | true | false | false | false |
| `particleDensity` | 1.0 | 0.8 | 0.5 | 0.25 | 0.1 |
| `anisotropy` | 16 | 8 | 4 | 2 | 1 |
| `exposure` | 1.05 | 1.05 | 1.0 | 1.0 | 1.0 |

- **Auto-DRS:** Rolling 30-frame average frame time with hysteresis and cooldown adjusts render scale within `0.5–2.0` to hold ~60 FPS.
- **4 LUT Moods:** `twilight`, `golden`, `noir`, `ornoor` (selectable in settings and via `F6–F9` debug keys).

---

## SECTION 19: BUILD, DEPLOYMENT & PORTING ACCEPTANCE GATES

### 19.1 Web Build & GitHub Pages Contract
- `vite.config.js` sets `base: './'` so hashed JS/CSS bundles, PBR textures, and `public/models/*.gltf` resolve under any `https://<user>.github.io/<repo>/` subpath.
- `index.html` uses relative `./style.css` and `./src/main.js`; `src/core/model_loader.js` resolves models as `${import.meta.env.BASE_URL}models/${key}.gltf` then `.glb` (HEAD probe) — never absolute `/models/...`.
- `.github/workflows/deploy.yml` triggers on push to `master`/`main` and `workflow_dispatch`, uses `actions/checkout@v4`, `actions/setup-node@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3` (`path: './dist'`), `actions/deploy-pages@v4`, with `npm ci || npm install` and `npm run build`.
- **Static verification only** for agent checkpoints: `npm run build` exits 0 with a clean `dist/`; verify UTF-8 Arabic integrity (zero `???` in user-facing strings), zero absolute asset paths, and zero headless-browser probing in automated checks.

### 19.2 Porting Acceptance Checklist (all engines)
- [ ] Fixed 60 Hz simulation with zero per-frame allocations in `fixedUpdate()` / `_physics_process()` / `FixedUpdate()`.
- [ ] All 5 kingdoms reachable with distinct fog/light/particle palettes, crossfading ambient beds, and surface-appropriate footsteps.
- [ ] Miravel's lantern-lit bridge, shard dock, Sixth World Shard, Phase-Tide puzzle, and Captain Tariq's Gerstner-buoyant skiff fully playable.
- [ ] `[C]` Magic Carpet with animated brass handlebars, airy whoosh/chime, and land-only dismount; `[Q]` parry with crisp metallic ring and hit-stop; `[F]` dodge; `[1–4]` gadgets; `[V]` Echo Vision; `[M]` fast travel; campfires.
- [ ] Rayan & Lian formation following, contextual Arabic banter, `[E]` trust dialogue, and combat support (Rayan orbs, Lian emergency heal).
- [ ] 3-slide Arabic intro, 5 shards + 5 puzzle archetypes, `[J]`/`[I]`/`[K]`/`[M]` RTL menus, True Finale, and full `kbs_m4_save_v1`-compatible save/load round-trip.
- [ ] Procedural audio only; persistent ambience nodes reused; every one-shot stops and disconnects on `onended`.
- [ ] Graphics presets + Auto-DRS + 4 LUT moods apply live with clean GPU resource disposal.
- [ ] Arabic UTF-8 with zero `???`/mojibake, `dir="rtl"` throughout, canonical Act 1 scripts preserved verbatim, and clean production build/deploy.

