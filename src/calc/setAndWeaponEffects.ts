import type { ArtifactSetData, Effect, Stats, WeaponData } from "../model/types";
import type { DataIndex } from "../sources/goodFormat";

// ---------- Generischer Text-Parser für einfache Stat-Effekte ----------

const NUM = "(\\d[\\d,]*(?:\\.\\d+)?)";
/** "+18%", "by 18%", "increased by", "is increased by", "will be increased by" */
const INC = "(?:\\+|by |(?:is |will be |are )?increased by )";
type Pattern = [RegExp, (n: number, m: RegExpMatchArray) => Stats];

const pct = (k: string) => (n: number): Stats => ({ [k]: n });
const multi = (...ks: string[]) => (n: number): Stats => Object.fromEntries(ks.map((k) => [k, n]));

/** Reihenfolge wichtig: spezifische Muster zuerst, Treffer werden danach aus dem Text entfernt. */
const PATTERNS: Pattern[] = [
  // Lunar damage first, so "Lunar-Bloom DMG is increased" is not read as Bloom or general DMG
  [new RegExp(`Lunar-(Bloom|Charged|Crystallize) (?:reaction )?DMG (?:is |will be )?${INC}${NUM}%`, "i"), (_n, m) => ({ [`lunar${m[1].toLowerCase()}_dmg_`]: num(m[2]) })],
  [new RegExp(`Lunar Reaction DMG (?:is |will be )?${INC}${NUM}%`, "i"), pct("lunar_dmg_")],
  [new RegExp(`Stellar Glimmer reaction CRIT DMG (?:is |will be )?${INC}${NUM}%`, "i"), pct("stellar_critDMG_")],
  [new RegExp(`Stellar-Conduct and Stellar Swirl reaction DMG (?:dealt )?(?:is |will be )?${INC}${NUM}%`, "i"), multi("stellarconduct_dmg_", "stellarswirl_dmg_")],
  [new RegExp(`Stellar Glimmer reaction DMG (?:dealt )?(?:is |will be )?${INC}${NUM}%`, "i"), pct("stellar_dmg_")],
  [new RegExp(`Stellar-Conduct (?:reaction )?DMG (?:dealt )?(?:is |will be )?${INC}${NUM}%`, "i"), pct("stellarconduct_dmg_")],
  [new RegExp(`Stellar Swirl (?:reaction )?DMG (?:dealt )?(?:is |will be )?${INC}${NUM}%`, "i"), pct("stellarswirl_dmg_")],
  [new RegExp(`(?<!-)\\b(Bloom|Hyperbloom|Burgeon) DMG (?:is |will be )?${INC}${NUM}%`, "i"), (_n, m) => ({ [`${m[1].toLowerCase()}_dmg_`]: num(m[2]) })],
  [new RegExp(`Elemental Burst CRIT Rate (?:by |\\+)${NUM}%`, "i"), pct("burst_critRate_")],
  [new RegExp(`Elemental Skill CRIT Rate (?:by |\\+)${NUM}%`, "i"), pct("skill_critRate_")],
  [new RegExp(`Normal and Charged Attack DMG ${INC}${NUM}%`, "i"), multi("normal_dmg_", "charged_dmg_")],
  [new RegExp(`Normal Attack DMG ${INC}${NUM}%`, "i"), pct("normal_dmg_")],
  [new RegExp(`Charged Attack DMG ${INC}${NUM}%`, "i"), pct("charged_dmg_")],
  [new RegExp(`Plunging Attack DMG ${INC}${NUM}%`, "i"), pct("plunging_dmg_")],
  [new RegExp(`Elemental Skill DMG (?:dealt )?${INC}${NUM}%`, "i"), pct("skill_dmg_")],
  [new RegExp(`Elemental Burst DMG (?:dealt )?${INC}${NUM}%`, "i"), pct("burst_dmg_")],
  [new RegExp(`${NUM}% (?:All )?Elemental DMG Bonus`, "i"), pct("elemental_dmg_")],
  [new RegExp(`All Elemental DMG Bonus (?:\\+|by )${NUM}%`, "i"), pct("elemental_dmg_")],
  [new RegExp(`(Pyro|Hydro|Cryo|Electro|Anemo|Geo|Dendro) DMG Bonus ${INC}${NUM}%`, "i"), (_n, m) => ({ [`${m[1].toLowerCase()}_dmg_`]: num(m[2]) })],
  [new RegExp(`${NUM}% (Pyro|Hydro|Cryo|Electro|Anemo|Geo|Dendro) DMG Bonus`, "i"), (_n, m) => ({ [`${m[2].toLowerCase()}_dmg_`]: num(m[1]) })],
  [new RegExp(`Physical DMG (?:Bonus )?${INC}${NUM}%`, "i"), pct("physical_dmg_")],
  [new RegExp(`CRIT Rate ${INC}${NUM}%`, "i"), pct("critRate_")],
  [new RegExp(`CRIT DMG ${INC}${NUM}%`, "i"), pct("critDMG_")],
  [new RegExp(`Energy Recharge ${INC}${NUM}%`, "i"), pct("enerRech_")],
  [new RegExp(`Elemental Mastery ${INC}${NUM}(?!%)`, "i"), pct("eleMas")],
  [new RegExp(`Healing Bonus (?:\\+|by )${NUM}%`, "i"), pct("heal_")],
  [new RegExp(`(?:Max )?HP ${INC}${NUM}(%?)`, "i"), (n, m) => ({ [m[2] ? "hp_" : "hp"]: n })],
  [new RegExp(`\\bATK ${INC}${NUM}(%?)`, "i"), (n, m) => ({ [m[2] ? "atk_" : "atk"]: n })],
  [new RegExp(`\\bDEF ${INC}${NUM}(%?)`, "i"), (n, m) => ({ [m[2] ? "def_" : "def"]: n })],
  [new RegExp(`\\bDMG (?:dealt )?(?:by [^.]*? )?(?:is |will be )?increased by ${NUM}%`, "i"), pct("all_dmg_")],
];

function num(s: string) {
  return Number(s.replace(/,/g, ""));
}

export function parseStatText(text: string): Stats {
  let rest = text;
  const out: Stats = {};
  for (const [re, fn] of PATTERNS) {
    let m: RegExpMatchArray | null;
    while ((m = rest.match(re))) {
      const st = fn(num(m[1]), m);
      for (const [k, v] of Object.entries(st)) out[k] = (out[k] ?? 0) + v;
      rest = rest.slice(0, m.index) + " ◆ " + rest.slice((m.index ?? 0) + m[0].length);
    }
  }
  return out;
}

const CONDITIONAL = /\b(when|after|while|within|if|on hit|upon|for \d+(\.\d+)?s|stack|each|every|using|triggering|casting|following|during)\b/i;

function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Erkennt Effekte in einem Beschreibungstext. Unbedingte Sätze sind standardmäßig an. */
export function effectsFromText(idPrefix: string, labelPrefix: string, text: string, forceOn = false): Effect[] {
  const sentences = splitSentences(text);
  const out: Effect[] = [];
  sentences.forEach((s, i) => {
    const stats = parseStatText(s);
    if (!Object.keys(stats).length) return;
    const STACK_RE = /Max(?:imum)?(?: of)? (\d+) stacks/i;
    const next = sentences[i + 1] ?? "";
    // "Max 3 stacks" steht entweder im selben Satz oder als eigener Folgesatz
    const stacks = s.match(STACK_RE) ?? (/^Max/i.test(next) ? next.match(STACK_RE) : null);
    const conditional = CONDITIONAL.test(s);
    out.push({
      id: `${idPrefix}:${i}`,
      label: `${labelPrefix}: ${s.length > 140 ? s.slice(0, 137) + "…" : s}`,
      stats,
      maxStacks: stacks ? Number(stacks[1]) : undefined,
      defaultOn: forceOn || !conditional,
      team: /\b(all party members|all nearby party members|party members'|nearby party members|all characters in the party)\b/i.test(s) || undefined,
      note: "auto-detected from the description – please verify",
    });
  });
  return out;
}

// ---------- Artefakt-Sets ----------

type SetEffectBuilder = (ctx: { weaponType: string }) => Effect[];

const on = (id: string, label: string, stats: Stats, defaultOn = true, extra: Partial<Effect> = {}): Effect => ({ id, label, stats, defaultOn, ...extra });
const MELEE = ["WEAPON_SWORD_ONE_HAND", "WEAPON_CLAYMORE", "WEAPON_POLE"];

/** Handgepflegte 4er-Effekte (GOOD-Setschlüssel). Alles andere: Beschreibung + eigene Buffs. */
const SET_4PC: Record<string, SetEffectBuilder> = {
  GladiatorsFinale: ({ weaponType }) =>
    MELEE.includes(weaponType) ? [on("4", "Normal Attack +35% (sword/claymore/polearm)", { normal_dmg_: 35 })] : [],
  WanderersTroupe: ({ weaponType }) =>
    MELEE.includes(weaponType) ? [] : [on("4", "Charged Attack +35% (catalyst/bow)", { charged_dmg_: 35 })],
  CrimsonWitchOfFlames: () => [
    on("4a", "Overloaded/Burning/Burgeon +40%, Vaporize/Melt +15%", { overloaded_dmg_: 40, burning_dmg_: 40, burgeon_dmg_: 40, vaporize_dmg_: 15, melt_dmg_: 15 }),
    on("4b", "After Skill: Pyro DMG +7.5% per stack", { pyro_dmg_: 7.5 }, true, { maxStacks: 3 }),
  ],
  ThunderingFury: () => [
    on("4", "Overloaded/Electro-Charged/Superconduct/Hyperbloom +40%, Aggravate +20%, Lunar-Charged/Stellar-Conduct +20%", {
      overloaded_dmg_: 40, electrocharged_dmg_: 40, superconduct_dmg_: 40, hyperbloom_dmg_: 40, aggravate_dmg_: 20, lunarcharged_dmg_: 20, stellarconduct_dmg_: 20,
    }),
  ],
  ViridescentVenerer: () => [
    on("4a", "Swirl DMG +60%, Stellar Swirl +20%", { swirl_dmg_: 60, stellarswirl_dmg_: 20 }),
    on("4b", "Swirl: enemy RES −40% (Pyro/Hydro/Electro/Cryo)", {
      pyro_res_: 40, hydro_res_: 40, electro_res_: 40, cryo_res_: 40,
    }, false, { team: true }),
  ],
  NoblesseOblige: () => [on("4", "After Burst: party ATK +20%", { atk_: 20 }, false, { team: true })],
  BlizzardStrayer: () => [on("4", "Enemy affected by Cryo: CRIT Rate +20% (Frozen: +40%)", { critRate_: 20 }, false, { maxStacks: 2 })],
  HeartOfDepth: () => [on("4", "After Skill: Normal/Charged Attack +30%", { normal_dmg_: 30, charged_dmg_: 30 }, false)],
  EmblemOfSeveredFate: () => [
    on("4", "Burst DMG +25% of Energy Recharge (max 75%)", {}, true, {
      dynamic: (t) => ({ burst_dmg_: Math.min(75, 0.25 * (t.enerRech_ ?? 100)) }),
    }),
  ],
  ShimenawasReminiscence: () => [on("4", "After Skill: Normal/Charged/Plunging +50%", { normal_dmg_: 50, charged_dmg_: 50, plunging_dmg_: 50 }, false)],
  TenacityOfTheMillelith: () => [on("4", "Skill hits: party ATK +20%", { atk_: 20 }, false, { team: true })],
  PaleFlame: () => [
    on("4a", "Skill hits: ATK +9% per stack", { atk_: 9 }, true, { maxStacks: 2 }),
    on("4b", "At 2 stacks: Physical DMG +25%", { physical_dmg_: 25 }, true),
  ],
  HuskOfOpulentDreams: () => [on("4", "Curiosity: DEF +6% and Geo DMG +6% per stack", { def_: 6, geo_dmg_: 6 }, true, { maxStacks: 4 })],
  VermillionHereafter: () => [
    on("4a", "After Burst: ATK +8%", { atk_: 8 }, true),
    on("4b", "HP loss: ATK +10% per stack", { atk_: 10 }, true, { maxStacks: 4 }),
  ],
  EchoesOfAnOffering: () => [
    on("4", "Valley Rite: Normal Attack +70% ATK as flat DMG (proc)", {}, false, {
      dynamic: (t) => ({ normal_dmgInc: 0.7 * (t.atk_total ?? 0) }),
    }),
  ],
  DeepwoodMemories: () => [on("4", "Skill/Burst hits: enemy Dendro RES −30%", { dendro_res_: 30 }, false, { team: true })],
  GildedDreams: () => [
    on("4a", "EM +50 per party member of a different element", { eleMas: 50 }, true, { maxStacks: 3 }),
    on("4b", "ATK +14% per party member of the same element", { atk_: 14 }, false, { maxStacks: 3 }),
  ],
  DesertPavilionChronicle: () => [on("4", "Charged Attack hits: Normal/Charged/Plunging +40%", { normal_dmg_: 40, charged_dmg_: 40, plunging_dmg_: 40 }, false)],
  FlowerOfParadiseLost: () => [
    on("4a", "Bloom/Hyperbloom/Burgeon +40%, Lunar-Bloom +10%", { bloom_dmg_: 40, hyperbloom_dmg_: 40, burgeon_dmg_: 40, lunarbloom_dmg_: 10 }),
    on("4b", "Stacks: +25% of those bonuses each", { bloom_dmg_: 10, hyperbloom_dmg_: 10, burgeon_dmg_: 10, lunarbloom_dmg_: 2.5 }, true, { maxStacks: 4 }),
  ],
  NymphsDream: () => [on("4", "Mirrored Nymph (3 stacks): ATK +25%, Hydro DMG +15%", { atk_: 25, hydro_dmg_: 15 }, true)],
  VourukashasGlow: () => [
    on("4a", "Skill/Burst DMG +10%", { skill_dmg_: 10, burst_dmg_: 10 }),
    on("4b", "HP loss stacks: +8% Skill/Burst DMG each", { skill_dmg_: 8, burst_dmg_: 8 }, true, { maxStacks: 5 }),
  ],
  MarechausseeHunter: () => [on("4", "HP change: CRIT Rate +12% per stack", { critRate_: 12 }, true, { maxStacks: 3 })],
  GoldenTroupe: () => [
    on("4a", "Skill DMG +25%", { skill_dmg_: 25 }),
    on("4b", "Off-field: Skill DMG another +25%", { skill_dmg_: 25 }, true),
  ],
  NighttimeWhispersInTheEchoingWoods: () => [
    on("4a", "After Skill: Geo DMG +20%", { geo_dmg_: 20 }, true),
    on("4b", "With Crystallize shield: effect +150% (Geo DMG +30%)", { geo_dmg_: 30 }, false),
  ],
  FragmentOfHarmonicWhimsy: () => [on("4", "Bond of Life change: DMG +18% per stack", { all_dmg_: 18 }, true, { maxStacks: 3 })],
  UnfinishedReverie: () => [on("4", "Burning enemies nearby: DMG +10% per stack", { all_dmg_: 10 }, true, { maxStacks: 5 })],
  ObsidianCodex: () => [
    on("4a", "On-field in Nightsoul's Blessing: DMG +15%", { all_dmg_: 15 }, true),
    on("4b", "After consuming Nightsoul points: CRIT Rate +40%", { critRate_: 40 }, true),
  ],
  ScrollOfTheHeroOfCinderCity: () => [
    on("4a", "Party: Elemental DMG +12% (reaction element)", { elemental_dmg_: 12 }, false, { team: true }),
    on("4b", "Additionally in Nightsoul's Blessing: +28%", { elemental_dmg_: 28 }, false, { team: true }),
  ],
  NightOfTheSkysUnveiling: () => [
    on("4a", "Gleaming Moon: Intent – CRIT Rate +30% (Ascendant Gleam; 15% at Nascent)", { critRate_: 30 }, true),
    on("4b", "Party Lunar Reaction DMG +10% per different Gleaming Moon effect", { lunar_dmg_: 10 }, true, { maxStacks: 2, team: true }),
  ],
  SilkenMoonsSerenade: () => [
    on("4a", "Gleaming Moon: Devotion – party EM +120 (Ascendant Gleam; 60 at Nascent)", { eleMas: 120 }, true, { team: true }),
    on("4b", "Party Lunar Reaction DMG +10% per different Gleaming Moon effect", { lunar_dmg_: 10 }, true, { maxStacks: 2, team: true }),
  ],
  AubadeOfMorningstarAndMoon: () => [
    on("4a", "Off-field: Lunar Reaction DMG +20%", { lunar_dmg_: 20 }, true),
    on("4b", "Moonsign Ascendant Gleam: further +40%", { lunar_dmg_: 40 }, true),
  ],
  DisenchantmentInDeepShadow: () => [
    on("4a", "Superconduct +80%, Stellar-Conduct +40%", { superconduct_dmg_: 80, stellarconduct_dmg_: 40 }),
    on("4b", "Vs. Superconduct/Stellar-Conduct-affected enemies: CRIT Rate +16%", { critRate_: 16 }, true),
  ],
  ScarletProof: () => [on("4", "After Stellar Swirl: CRIT Rate +16%, Stellar Swirl +40%", { critRate_: 16, stellarswirl_dmg_: 40 }, true)],
  HeartOfTheFurnace: () => [
    on("4a", "After a Stellar Glimmer reaction: ATK +12%", { atk_: 12 }, true),
    on("4b", "Party Stellar Glimmer reaction DMG +50%", { stellar_dmg_: 50 }, true, { team: true }),
  ],
  EpochalAdvent: () => [
    on("4a", "Undying Radiance: Cryo CRIT Rate +20% (applied to all hits)", { critRate_: 20 }, true),
    on("4b", "Additional +20% CRIT Rate for Stellar Glimmer DMG", { stellar_critRate_: 20 }, true),
  ],
  Lavawalker: () => [on("4", "Vs. enemies affected by Pyro: DMG +35%", { all_dmg_: 35 }, false)],
  Thundersoother: () => [on("4", "Vs. enemies affected by Electro: DMG +35%", { all_dmg_: 35 }, false)],
  RetracingBolide: () => [on("4", "While shielded: Normal/Charged Attack +40%", { normal_dmg_: 40, charged_dmg_: 40 }, false)],
  BloodstainedChivalry: () => [on("4", "After defeating an enemy: Charged Attack +50%", { charged_dmg_: 50 }, false)],
  ArchaicPetra: () => [on("4", "Crystallize: party +35% DMG of that element (applied to all)", { elemental_dmg_: 35 }, false, { team: true })],
  Instructor: () => [on("4", "Reaction triggered: party EM +120", { eleMas: 120 }, false, { team: true })],
  Berserker: () => [on("4", "HP below 70%: CRIT Rate +24%", { critRate_: 24 }, false)],
};

export interface SetCount {
  key: string;
  set: ArtifactSetData;
  count: number;
}

export function setCounts(setKeys: string[], index: DataIndex): SetCount[] {
  const counts = new Map<string, number>();
  for (const k of setKeys) counts.set(k, (counts.get(k) ?? 0) + 1);
  const out: SetCount[] = [];
  for (const [key, count] of counts) {
    const set = index.setByKey.get(key);
    if (set) out.push({ key, set, count });
  }
  return out.sort((a, b) => b.count - a.count);
}

export interface SetEffectGroup {
  key: string;
  name: string;
  pieces: 2 | 4;
  description: string;
  effects: Effect[];
  automated: boolean;
}

export function setEffects(counts: SetCount[], weaponType: string): SetEffectGroup[] {
  const groups: SetEffectGroup[] = [];
  for (const { key, set, count } of counts) {
    if (count >= 2 && set.bonus2) {
      const effects = effectsFromText(`set:${key}:2`, `${set.name} (2)`, set.bonus2.description, true);
      groups.push({ key, name: set.name, pieces: 2, description: set.bonus2.description, effects, automated: effects.length > 0 });
    }
    if (count >= 4 && set.bonus4) {
      const builder = SET_4PC[key];
      const effects = (builder?.({ weaponType }) ?? []).map((e) => ({ ...e, id: `set:${key}:${e.id}`, label: `${set.name} (4): ${e.label}` }));
      groups.push({ key, name: set.name, pieces: 4, description: set.bonus4.description, effects, automated: !!builder });
    }
  }
  return groups;
}

// ---------- Waffenpassive ----------

const HOMA_LIKE: Record<string, (r: number) => Effect[]> = {
  // Bekannte HP-/EM-Umrechnungen, die der Textparser nicht abbilden kann
  StaffOfHoma: (r) => [
    {
      id: "homa", label: `ATK + ${(0.8 + 0.2 * (r - 1)).toFixed(1)}% of Max HP`, stats: {}, defaultOn: true,
      dynamic: (t) => ({ atk: ((0.8 + 0.2 * (r - 1)) / 100) * t.hp_total }),
    },
    {
      id: "homa50", label: `HP < 50%: additional ATK + ${(1 + 0.2 * (r - 1)).toFixed(1)}% of Max HP`, stats: {}, defaultOn: false,
      dynamic: (t) => ({ atk: ((1 + 0.2 * (r - 1)) / 100) * t.hp_total }),
    },
  ],
  PrimordialJadeWingedSpear: (r): Effect[] => [
    { id: "pjws", label: `ATK +${(3.2 + 0.7 * (r - 1)).toFixed(1)}% per stack`, stats: { atk_: 3.2 + 0.7 * (r - 1) }, defaultOn: true, maxStacks: 7 },
    { id: "pjws7", label: `At 7 stacks: DMG +${12 + 3 * (r - 1)}%`, stats: { all_dmg_: 12 + 3 * (r - 1) }, defaultOn: true },
  ],
};

export function weaponEffects(w: WeaponData | undefined, refinement: number, goodKey: string): { effects: Effect[]; description: string } {
  if (!w?.passive) return { effects: [], description: "" };
  const ref = w.passive.refinements[String(refinement)] ?? w.passive.refinements["1"];
  const description = ref?.description ?? "";
  const special = HOMA_LIKE[goodKey];
  const effects = special
    ? [
        ...effectsFromText(`weapon:${w.id}`, w.passive.name, description).filter((e) => !special(refinement).length || !/ATK|stack/i.test(e.label)),
        ...special(refinement).map((e) => ({ ...e, id: `weapon:${w.id}:${e.id}`, label: `${w.passive!.name}: ${e.label}` })),
      ]
    : effectsFromText(`weapon:${w.id}`, w.passive.name, description);
  return { effects, description };
}
