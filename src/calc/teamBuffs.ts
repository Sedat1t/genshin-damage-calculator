// Team aus bis zu 4 Charakteren: Elementresonanz, Team-Effekte und Support-Buffs
import type { CharacterData, Effect, Element, GameData, GoodArtifact, Stats } from "../model/types";
import type { DataIndex } from "../sources/goodFormat";
import { evaluateBuild, withExtraEffects, type BuildResult, type BuildState, type EffectState } from "./evaluateBuild";
import { effectValue } from "./characterStats";
import { constellationTalentBoost } from "./talentMultipliers";
import { lunarisElement } from "../model/statKeys";

export interface TeamState {
  /** bis zu 4 Charakter-IDs (null = leerer Platz) */
  members: (string | null)[];
  /** an/aus bzw. Stacks für Resonanz- und Support-Buffs */
  effectState: EffectState;
}

export const EMPTY_TEAM: TeamState = { members: [null, null, null, null], effectState: {} };

export interface TeamMember {
  slot: number;
  char: CharacterData;
  build: BuildState;
  element: Element;
  /** finale Werte inklusive aller Team-Buffs */
  result: BuildResult;
  /** Buffs, die von außen kommen (Resonanz, Teammitglieder, Support-Kits) */
  teamEffects: TeamEffect[];
  /** current on/off/stack value of each team effect (by effect id) */
  teamState: EffectState;
}

export interface TeamEffect extends Effect {
  /** Wer gibt den Buff (Charakter-ID), "resonance" für Elementresonanz */
  source: string;
  sourceName: string;
  /** Wo der Schalter gespeichert ist: im Team oder im Build des Trägers */
  stateOwner: "team" | string;
  /** Schlüssel im jeweiligen effectState */
  stateKey: string;
  /** Time window in a rotation: starts when the owner uses one of the trigger talents and lasts `duration` s.
   *  Effects without timing are active for the whole rotation (while switched on). */
  timed?: { trigger: ("skill" | "burst")[]; duration: number };
}

/**
 * Buff windows of support kits. Durations are read from the support's talent data (lunaris labels);
 * the number is a fallback. Kazuha/Sucrose: their buffs follow the Swirl from Skill or Burst.
 */
const KIT_TIMING: Record<string, { trigger: ("skill" | "burst")[]; label?: RegExp; talent?: "skill" | "burst"; seconds: number }> = {
  "Bennett:q": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 12 },
  "Furina:q": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 18 },
  "Kaedehara Kazuha:a4": { trigger: ["skill", "burst"], seconds: 8 },
  "Zhongli:shield": { trigger: ["skill"], label: /^Shield Duration$/i, talent: "skill", seconds: 20 },
  "Shenhe:e": { trigger: ["skill"], label: /Duration/i, talent: "skill", seconds: 10 },
  "Shenhe:q": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 12 },
  "Yun Jin:q": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 12 },
  "Faruzan:q1": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 12 },
  "Faruzan:q2": { trigger: ["burst"], label: /^Duration$/i, talent: "burst", seconds: 12 },
  "Mona:omen": { trigger: ["burst"], label: /^Omen Duration$/i, talent: "burst", seconds: 5 },
  "Kujou Sara:e": { trigger: ["skill", "burst"], label: /^ATK Bonus Duration$/i, talent: "skill", seconds: 6 },
  "Xilonen:e": { trigger: ["skill"], label: /Activation Duration/i, talent: "skill", seconds: 15 },
  "Raiden Shogun:e": { trigger: ["skill"], label: /^Duration$/i, talent: "skill", seconds: 25 },
  "Gorou:e": { trigger: ["skill"], label: /^Duration$/i, talent: "skill", seconds: 10 },
  "Sucrose:a4": { trigger: ["skill", "burst"], seconds: 8 },
  "Sucrose:a1": { trigger: ["skill", "burst"], seconds: 8 },
  "Lauma:q": { trigger: ["burst"], label: /^Pale Hymn Duration$/i, talent: "burst", seconds: 15 },
  "Lauma:qlb": { trigger: ["burst"], label: /^Pale Hymn Duration$/i, talent: "burst", seconds: 15 },
  "Lauma:e": { trigger: ["skill"], label: /^Elemental RES Decrease Duration$/i, talent: "skill", seconds: 10 },
  "Lauma:a1": { trigger: ["skill"], seconds: 20 },
  "Columbina:q": { trigger: ["burst"], label: /Lunar Domain Duration/i, talent: "burst", seconds: 20 },
  "Nahida:q": { trigger: ["burst"], label: /^Base Duration$/i, talent: "burst", seconds: 15 },
};

// ---------- Elementresonanz ----------

function resonanceEffects(elements: Element[]): TeamEffect[] {
  const count = (e: Element) => elements.filter((x) => x === e).length;
  const make = (id: string, label: string, stats: Stats, defaultOn = true): TeamEffect => ({
    id: `res:${id}`, label, stats, defaultOn, source: "resonance", sourceName: "Elemental Resonance", stateOwner: "team", stateKey: `res:${id}`,
  });
  const out: TeamEffect[] = [];
  if (elements.length < 4) return out; // Resonanz nur mit vollem Team
  if (count("pyro") >= 2) out.push(make("pyro", "Pyro Resonance: ATK +25%", { atk_: 25 }));
  if (count("hydro") >= 2) out.push(make("hydro", "Hydro Resonance: HP +25%", { hp_: 25 }));
  if (count("cryo") >= 2) out.push(make("cryo", "Cryo Resonance: CRIT Rate +15% (vs. Cryo-affected)", { critRate_: 15 }));
  if (count("geo") >= 2) {
    out.push(make("geo", "Geo Resonance: DMG +15% (while shielded)", { all_dmg_: 15 }));
    out.push(make("geo2", "Geo Resonance: enemy Geo RES −20%", { geo_res_: 20 }, false));
  }
  if (count("dendro") >= 2) {
    out.push(make("dendro", "Dendro Resonance: EM +50", { eleMas: 50 }));
    out.push(make("dendro2", "Dendro Resonance: EM +30 (Burning/Quicken/Bloom)", { eleMas: 30 }, false));
    out.push(make("dendro3", "Dendro Resonance: EM +20 (Aggravate/Spread/Hyperbloom/Burgeon)", { eleMas: 20 }, false));
  }
  return out;
}

// ---------- Moonsign (KQM Lunar Reaction Guide + Moonsign Benediction passives) ----------

const clean = (d?: string) => (d ?? "").replace(/\{LINK#[^}]*\}|\{\/LINK\}/g, "").replace(/\\n|\n/g, " ");
const isMoonsign = (c: CharacterData) => c.passives.some((p) => /^Moonsign Benediction/i.test(p.name));
const STAT_KEY: Record<string, string> = { "elemental mastery": "eleMas", atk: "atk_total", def: "def_total", "max hp": "hp_total" };
const LUNAR_KEY: Record<string, string> = { "lunar-bloom": "lunarbloom", "lunar-charged": "lunarcharged", "lunar-crystallize": "lunarcrystallize" };

/** "with every 100 ATK that Flins has increasing Lunar-Charged's Base DMG by 0.7%, up to a maximum of 14%" */
function benedictionBase(c: CharacterData, stats: Stats): { key: string; value: number; text: string } | null {
  const p = c.passives.find((x) => /^Moonsign Benediction/i.test(x.name));
  const d = clean(p?.description);
  const m =
    d.match(/every (point|[\d,]+ points?|[\d,]+) of (Elemental Mastery|ATK|DEF|Max HP)[^.]*?increasing (Lunar-\w+)'s Base DMG by ([\d.]+)%, up to a maximum of ([\d.]+)%/i) ??
    d.match(/every ([\d,]+) (ATK|DEF|Elemental Mastery|Max HP)[^.]*?increasing (Lunar-\w+)'s Base DMG by ([\d.]+)%, up to a maximum of ([\d.]+)%/i);
  const all = d.match(/every ([\d,]+) points of (Max HP|ATK|DEF|Elemental Mastery), the Base DMG of Lunar reactions is increased by ([\d.]+)%, up to a maximum of ([\d.]+)%/i);
  const per = (x: string) => (/point$/i.test(x) ? 1 : Number(x.replace(/[^\d]/g, "")) || 1);
  if (m) {
    const value = Math.min(Number(m[5]), ((stats[STAT_KEY[m[2].toLowerCase()]] ?? 0) / per(m[1])) * Number(m[4]));
    return { key: `${LUNAR_KEY[m[3].toLowerCase()]}_base_`, value, text: `${m[3]} Base DMG` };
  }
  if (all) {
    const value = Math.min(Number(all[4]), ((stats[STAT_KEY[all[2].toLowerCase()]] ?? 0) / per(all[1])) * Number(all[3]));
    return { key: "lunar_base_", value, text: "Lunar Base DMG" };
  }
  return null;
}

/** Moonsign team bonus of a non-Moonsign member (Ascendant Gleam), max 36% Lunar Reaction DMG. */
function moonsignTeamBonus(element: Element, stats: Stats): number {
  switch (element) {
    case "pyro": case "electro": case "cryo": return Math.min(36, ((stats.atk_total ?? 0) / 100) * 0.9);
    case "hydro": return Math.min(36, ((stats.hp_total ?? 0) / 1000) * 0.6);
    case "geo": return Math.min(36, ((stats.def_total ?? 0) / 100) * 1);
    case "anemo": case "dendro": return Math.min(36, ((stats.eleMas ?? 0) / 100) * 2.25);
    default: return 0;
  }
}

function moonsignEffects(members: { char: CharacterData; element: Element; stats: Stats }[]): TeamEffect[] {
  const moon = members.filter((m) => isMoonsign(m.char));
  if (!moon.length) return [];
  const level = moon.length >= 2 ? "Ascendant Gleam" : "Nascent Gleam";
  const make = (id: string, e: Omit<TeamEffect, "id" | "source" | "sourceName" | "stateOwner" | "stateKey">): TeamEffect => ({
    ...e, id: `moonsign:${id}`, source: "moonsign", sourceName: `Moonsign: ${level}`, stateOwner: "team", stateKey: `moonsign:${id}`,
  });
  const out: TeamEffect[] = [];
  // Base DMG bonus per Lunar type: the highest Moonsign Benediction applies
  const best = new Map<string, { value: number; who: string; text: string }>();
  for (const m of moon) {
    const b = benedictionBase(m.char, m.stats);
    if (b && b.value > (best.get(b.key)?.value ?? 0)) best.set(b.key, { value: b.value, who: m.char.name, text: b.text });
  }
  for (const [key, b] of best) {
    out.push(make(`base:${key}`, { label: `${b.who}: ${b.text} +${b.value.toFixed(1)}% (Moonsign Benediction, highest applies)`, stats: { [key]: b.value }, defaultOn: true }));
  }
  if (moon.length >= 2) {
    const others = members.filter((m) => !isMoonsign(m.char));
    const top = others.map((m) => ({ m, v: moonsignTeamBonus(m.element, m.stats) })).sort((a, b) => b.v - a.v)[0];
    if (top && top.v > 0) {
      out.push(make("teambonus", {
        label: `${top.m.char.name} (non-Moonsign): Lunar Reaction DMG +${top.v.toFixed(1)}% after Skill/Burst (max 36%)`,
        stats: { lunar_dmg_: top.v }, defaultOn: true,
      }));
    }
  }
  return out;
}

// ---------- Stellar Glimmer: Polestar Field (KQM Stellar Glimmer Reaction Guide) ----------

/** Characters whose "Stellar Jubilee" passive turns Superconduct into Stellar-Conduct (creates a Polestar Field). */
const STELLAR_CONDUCT_LINCHPINS = ["Sandrone", "Odette", "Anastasya", "Danica", "Mitya"];

function isConductLinchpin(c: CharacterData) {
  return STELLAR_CONDUCT_LINCHPINS.includes(c.name) || (c.name === "Traveler" && lunarisElement(c.element) === "cryo");
}

function polestarEffects(members: CharacterData[]): TeamEffect[] {
  if (!members.some(isConductLinchpin)) return [];
  const make = (id: string, e: Omit<TeamEffect, "id" | "source" | "sourceName" | "stateOwner" | "stateKey">): TeamEffect => ({
    ...e, id: `polestar:${id}`, source: "polestar", sourceName: "Polestar Field (Stellar-Conduct)", stateOwner: "team", stateKey: `polestar:${id}`,
  });
  return [
    make("field", { label: "Field active: Cryo/Electro DMG +20%, enemy Physical RES −40%", stats: { cryo_dmg_: 20, electro_dmg_: 20, physical_res_: 40 }, defaultOn: true }),
    make("hits", {
      label: "Recorded Cryo/Electro hits (raise Stellar-Conduct ×1.45–2 and DMG bonus up to 40%)",
      stats: { polestar_hits: 1 }, defaultOn: false, maxStacks: 12,
    }),
    make("hitbonus", {
      label: "Extra Cryo/Electro DMG from recorded hits (+9% at 1 hit … +20% at 12)",
      stats: {}, defaultOn: true,
      dynamic: (t) => {
        const h = Math.max(0, Math.min(12, t.polestar_hits ?? 0));
        const extra = h > 0 ? 8 + h : 0;
        return { cryo_dmg_: extra, electro_dmg_: extra };
      },
    }),
  ];
}

/** "Stellar Jubilee": base DMG bonus for the party, based on the linchpin's ATK or EM (capped). */
function jubileeBase(c: SupportCtx, types: ("stellarconduct" | "stellarswirl")[], perPoint: number, per: number, cap: number, stat: "atk_total" | "eleMas", label: string): SupportEffect[] {
  const value = Math.min(cap, ((c.ownerStats[stat] ?? 0) / per) * perPoint);
  return [{
    key: "jubilee", includeSelf: true, defaultOn: true,
    stats: Object.fromEntries(types.map((t) => [`${t}_base_`, value])),
    label: `Stellar Jubilee: ${label} Base DMG +${value.toFixed(1)}% (max ${cap}%)`,
  }];
}

// ---------- Support-Buffs (Talent-Werte aus den lunaris-Daten) ----------

interface SupportCtx {
  owner: CharacterData;
  ownerBuild: BuildState;
  ownerStats: Stats;
  receiver: CharacterData;
  receiverIsOwner: boolean;
  teamElements: Element[];
  /** Zahl aus einem Talent-Multiplikator auf dem effektiven Level des Supports, z. B. "100.8%" -> 100.8 */
  mv: (talent: "normal" | "skill" | "burst", label: RegExp, index?: number) => number | null;
}

interface SupportEffect extends Omit<Effect, "id"> {
  key: string;
  includeSelf?: boolean;
  /** only for the owner (e.g. Nefer's own EM buff) */
  selfOnly?: boolean;
  /** needs Moonsign: Ascendant Gleam (2+ Moonsign characters) */
  ascendant?: boolean;
}

/** Wert aus den Daten, sonst bekannter Standardwert (Talentstufe 10) */
const pct = (v: number | null, fallback: number) => v ?? fallback;

const SUPPORTS: Record<string, (c: SupportCtx) => SupportEffect[]> = {
  Bennett: (c) => {
    const ratio = pct(c.mv("burst", /ATK Bonus Ratio/i), 100.8) + (c.ownerBuild.constellation >= 1 ? 20 : 0);
    const base = c.ownerStats.base_atk ?? 0;
    return [{
      key: "q", includeSelf: true, defaultOn: true, stats: { atk: (ratio / 100) * base },
      label: `Burst: ATK + ${ratio.toFixed(1)}% of Bennett's base ATK (${Math.round(base)})`,
    }];
  },
  Furina: (c) => {
    const ratio = pct(c.mv("burst", /Fanfare to DMG Increase/i), 0.25);
    const max = pct(c.mv("burst", /Maximum Fanfare/i), 300) + (c.ownerBuild.constellation >= 1 ? 100 : 0);
    return [{
      key: "q", includeSelf: true, defaultOn: true, stats: { all_dmg_: ratio * max },
      label: `Burst: DMG + ${(ratio * max).toFixed(1)}% (${max} Fanfare × ${ratio}%)`,
    }];
  },
  "Kaedehara Kazuha": (c) => {
    const em = c.ownerStats.eleMas ?? 0;
    const v = 0.04 * em;
    return (["pyro", "hydro", "electro", "cryo"] as Element[]).map((e) => ({
      key: `a4${e}`, includeSelf: true, defaultOn: e === lunarisElement(c.receiver.element),
      stats: { [`${e}_dmg_`]: v },
      label: `Swirl ${e[0].toUpperCase() + e.slice(1)}: +${v.toFixed(1)}% ${e[0].toUpperCase() + e.slice(1)} DMG (0.04% × ${Math.round(em)} EM)`,
    }));
  },
  Zhongli: () => [{ key: "shield", includeSelf: true, defaultOn: true, stats: { res_: 20 }, label: "Jade Shield: enemy RES −20% (all elements)" }],
  Shenhe: (c): SupportEffect[] => {
    const ratio = pct(c.mv("skill", /^DMG Bonus/i), 82.18);
    const atk = c.ownerStats.atk_total ?? 0;
    const shred = pct(c.mv("burst", /RES Decrease/i), 15);
    return [
      { key: "e", includeSelf: true, defaultOn: true, stats: { cryo_dmgInc: (ratio / 100) * atk },
        label: `Icy Quill: Cryo flat DMG + ${ratio}% of Shenhe's ATK (${Math.round(atk)})` },
      { key: "q", includeSelf: true, defaultOn: true, stats: { cryo_res_: shred, physical_res_: shred },
        label: `Burst: enemy Cryo/Physical RES −${shred}%` },
    ];
  },
  "Yun Jin": (c) => {
    const ratio = pct(c.mv("burst", /DMG Increase/i), 57.89);
    const def = c.ownerStats.def_total ?? 0;
    return [{ key: "q", includeSelf: true, defaultOn: true, stats: { normal_dmgInc: (ratio / 100) * def },
      label: `Burst: Normal Attack flat DMG + ${ratio}% of Yun Jin's DEF (${Math.round(def)})` }];
  },
  Faruzan: (c): SupportEffect[] => {
    const bonus = pct(c.mv("burst", /Anemo DMG Bonus/i), 32.4);
    const shred = pct(c.mv("burst", /Anemo RES Decrease/i), 30);
    return [
      { key: "q1", includeSelf: true, defaultOn: true, stats: { anemo_dmg_: bonus }, label: `Burst: Anemo DMG +${bonus}%` },
      { key: "q2", includeSelf: true, defaultOn: true, stats: { anemo_res_: shred }, label: `Burst: enemy Anemo RES −${shred}%` },
    ];
  },
  Mona: (c) => {
    const bonus = pct(c.mv("burst", /^DMG Bonus/i), 60);
    return [{ key: "omen", includeSelf: true, defaultOn: false, stats: { all_dmg_: bonus }, label: `Omen: DMG +${bonus}% (short window)` }];
  },
  "Kujou Sara": (c) => {
    const ratio = pct(c.mv("skill", /ATK Bonus Ratio/i), 77.33);
    const base = c.ownerStats.base_atk ?? 0;
    return [{ key: "e", includeSelf: false, defaultOn: true, stats: { atk: (ratio / 100) * base },
      label: `Tengu Juurai: ATK + ${ratio}% of Sara's base ATK (${Math.round(base)})` }];
  },
  Xilonen: (c) => {
    const shred = pct(c.mv("skill", /Elemental RES Decrease/i), 36);
    const els = new Set<Element>(["geo", ...c.teamElements.filter((e) => ["pyro", "hydro", "electro", "cryo"].includes(e))]);
    return [{ key: "e", includeSelf: true, defaultOn: true, stats: Object.fromEntries([...els].map((e) => [`${e}_res_`, shred])),
      label: `Source Samples: enemy RES −${shred}% (${[...els].join(", ")})` }];
  },
  Citlali: () => [{ key: "a1", includeSelf: true, defaultOn: false, stats: { pyro_res_: 20, hydro_res_: 20 },
    label: "After Frozen/Melt: enemy Pyro/Hydro RES −20%" }],
  "Raiden Shogun": (c) => {
    const per = pct(c.mv("skill", /Elemental Burst DMG Bonus/i), 0.3);
    const energy = Number(c.receiver.skills.burst?.multipliers["Energy Cost"]?.[0] ?? 0) || 0;
    return [{ key: "e", includeSelf: true, defaultOn: true, stats: { burst_dmg_: per * energy },
      label: `Eye of Stormy Judgment: Burst DMG +${(per * energy).toFixed(1)}% (${per}% × ${energy} Energy)` }];
  },
  Gorou: (c) => {
    const def = pct(c.mv("skill", /DEF Increase/i), 371);
    return [{ key: "e", includeSelf: true, defaultOn: true, stats: { def }, label: `Skill: DEF +${def}` }];
  },
  Sucrose: (c): SupportEffect[] => {
    const em = c.ownerStats.eleMas ?? 0;
    return [
      { key: "a4", includeSelf: false, defaultOn: true, stats: { eleMas: 0.2 * em }, label: `EM + 20% of Sucrose's EM (${Math.round(0.2 * em)})` },
      { key: "a1", includeSelf: false, defaultOn: false, stats: { eleMas: 50 }, label: "Swirl of matching element: EM +50" },
    ];
  },
  Lauma: (c): SupportEffect[] => {
    const em = c.ownerStats.eleMas ?? 0;
    const ratio = pct(c.mv("burst", /Bloom, Hyperbloom, and Burgeon DMG Increase/i), 499.97);
    const flat = (ratio / 100) * em;
    const shred = pct(c.mv("skill", /Elemental RES Decrease/i), 25);
    const lbRatio = pct(c.mv("burst", /^Lunar-Bloom DMG Increase/i), 400.03);
    const lbFlat = (lbRatio / 100) * em;
    return [
      {
        key: "q", includeSelf: true, defaultOn: true,
        stats: { bloom_dmgInc: flat, hyperbloom_dmgInc: flat, burgeon_dmgInc: flat },
        label: `Burst (Pale Hymn): Bloom/Hyperbloom/Burgeon +${Math.round(flat)} DMG per hit (${ratio}% of ${Math.round(em)} EM)`,
      },
      {
        key: "qlb", includeSelf: true, defaultOn: true,
        stats: { lunarbloom_dmgInc: lbFlat },
        label: `Burst (Pale Hymn): Lunar-Bloom +${Math.round(lbFlat)} DMG per hit (${lbRatio}% of ${Math.round(em)} EM)`,
      },
      { key: "e", includeSelf: true, defaultOn: true, stats: { dendro_res_: shred, hydro_res_: shred }, label: `Skill: enemy Dendro/Hydro RES −${shred}%` },
      {
        key: "a1", includeSelf: true, defaultOn: true, ascendant: true, stats: { lunarbloom_critRate_: 10, lunarbloom_critDMG_: 20 },
        label: "A1 (Ascendant Gleam): Lunar-Bloom CRIT Rate +10%, CRIT DMG +20% for 20s after Skill",
      },
    ];
  },
  Nefer: (c): SupportEffect[] => {
    const con = c.ownerBuild.constellation;
    const stacks = con >= 2 ? 5 : 3;
    const qBonus = pct(c.mv("burst", /^DMG Bonus/i), 40);
    const out: SupportEffect[] = [
      {
        // lunaris: "Each stack of Veil of Falsehood increases the DMG dealt by Nefer's Phantasm Performance by 8.0%"
        key: "veilpp", includeSelf: true, selfOnly: true, ascendant: true, defaultOn: true, maxStacks: stacks,
        stats: { phantasm_mult_: 8 },
        label: `A1 Veil of Falsehood: Phantasm Performance DMG +8% per stack (max ${stacks})`,
      },
      {
        key: "veil", includeSelf: true, selfOnly: true, defaultOn: true, maxStacks: stacks,
        stats: { burst_dmg_: qBonus },
        label: `Burst: DMG +${qBonus}% per Veil of Falsehood stack (consumed)`,
      },
      con >= 2
        ? { key: "a1", includeSelf: true, selfOnly: true, ascendant: true, defaultOn: true, stats: { eleMas: 200 }, label: "C2: 5 Veil of Falsehood stacks – EM +200" }
        : { key: "a1", includeSelf: true, selfOnly: true, ascendant: true, defaultOn: true, stats: { eleMas: 100 }, label: "A1 (Ascendant Gleam): 3 Veil of Falsehood stacks – EM +100" },
    ];
    if (con >= 1) out.push({ key: "c1", includeSelf: true, selfOnly: true, defaultOn: true, stats: { phantasm_emBase_: 60 }, label: "C1: Phantasm Performance Lunar-Bloom Base DMG + 60% EM" });
    if (con >= 4) out.push({ key: "c4", includeSelf: true, defaultOn: true, stats: { dendro_res_: 20 }, label: "C4: enemy Dendro RES −20% during Shadow Dance" });
    if (con >= 6) out.push({ key: "c6", includeSelf: true, selfOnly: true, ascendant: true, defaultOn: true, stats: { lunarbloom_elev_: 15 }, label: "C6 (Ascendant Gleam): Nefer's Lunar-Bloom DMG elevated by 15%" });
    return out;
  },
  Columbina: (c): SupportEffect[] => {
    const bonus = pct(c.mv("burst", /Lunar Reaction DMG Bonus/i), 40);
    return [{ key: "q", includeSelf: true, defaultOn: true, stats: { lunar_dmg_: bonus }, label: `Burst (Lunar Domain): Lunar Reaction DMG +${bonus}%` }];
  },
  Sandrone: (c) => jubileeBase(c, ["stellarconduct", "stellarswirl"], 0.7, 100, 14, "atk_total", "Stellar-Conduct/Stellar Swirl"),
  Odette: (c): SupportEffect[] => [
    ...jubileeBase(c, ["stellarconduct", "stellarswirl"], 0.7, 100, 14, "atk_total", "Stellar-Conduct/Stellar Swirl"),
    {
      key: "q", includeSelf: true, defaultOn: true, stats: { stellar_dmg_: pct(c.mv("burst", /Stellar Glimmer Reaction DMG Bonus/i), 50) },
      label: `Burst: Stellar Glimmer reaction DMG +${pct(c.mv("burst", /Stellar Glimmer Reaction DMG Bonus/i), 50)}%`,
    },
  ],
  Anastasya: (c): SupportEffect[] => [
    ...jubileeBase(c, ["stellarconduct", "stellarswirl"], 0.7, 100, 14, "atk_total", "Stellar-Conduct/Stellar Swirl"),
    {
      key: "q", includeSelf: true, defaultOn: true, stats: { stellar_dmg_: pct(c.mv("burst", /Stellar Glimmer Reaction DMG Increase/i), 30) },
      label: `Burst: Stellar Glimmer reaction DMG +${pct(c.mv("burst", /Stellar Glimmer Reaction DMG Increase/i), 30)}%`,
    },
  ],
  Danica: (c) => jubileeBase(c, ["stellarconduct"], 0.7, 100, 14, "atk_total", "Stellar-Conduct"),
  Vesna: (c) => jubileeBase(c, ["stellarswirl"], 0.7, 100, 14, "atk_total", "Stellar Swirl"),
  Mitya: (c) => jubileeBase(c, ["stellarconduct"], 0.028, 1, 14, "eleMas", "Stellar-Conduct"),
  Traveler: (c) =>
    lunarisElement(c.owner.element) === "cryo" ? jubileeBase(c, ["stellarconduct", "stellarswirl"], 0.35, 100, 7, "atk_total", "Stellar-Conduct/Stellar Swirl") : [],
  Nahida: () => [{
    key: "q", includeSelf: true, defaultOn: true, stats: {}, label: "Shrine of Maya: EM + 25% of the highest party EM (max 250)",
    // Wert wird in evaluateTeam aus der höchsten Team-EM berechnet
  }],
};

/** Liest einen Zahlenwert aus einem Talent-Multiplikator. */
function makeMv(char: CharacterData, build: BuildState) {
  const boost = constellationTalentBoost(char, build.constellation);
  return (talent: "normal" | "skill" | "burst", label: RegExp, index = 0): number | null => {
    const sk = char.skills[talent];
    if (!sk) return null;
    const entry = Object.entries(sk.multipliers).find(([k]) => label.test(k));
    if (!entry) return null;
    const lvl = Math.max(1, Math.min(15, build.talents[talent] + boost[talent]));
    const raw = entry[1][lvl - 1] ?? entry[1].at(-1) ?? "";
    const nums = raw.match(/-?[\d.]+/g);
    return nums ? Number(nums[index] ?? nums[0]) : null;
  };
}

export function hasSupportKit(c: CharacterData) {
  if (c.name === "Traveler") return lunarisElement(c.element) === "cryo";
  return c.name in SUPPORTS;
}

// ---------- Auswertung ----------

export function evaluateTeam(
  team: TeamState,
  builds: Record<string, BuildState>,
  defaultBuild: (c: CharacterData) => BuildState,
  data: GameData,
  index: DataIndex,
  artifactsById: Map<string, GoodArtifact>,
): TeamMember[] {
  const base = team.members
    .map((id, slot) => {
      const char = id ? data.characters.find((c) => c.id === id) : undefined;
      if (!char) return null;
      const build = builds[char.id] ?? defaultBuild(char);
      return { slot, char, build, element: lunarisElement(char.element), own: evaluateBuild(build, char, data, index, artifactsById) };
    })
    .filter(Boolean) as { slot: number; char: CharacterData; build: BuildState; element: Element; own: BuildResult }[];

  const elements = base.map((m) => m.element);
  const resonance = [
    ...resonanceEffects(elements),
    ...polestarEffects(base.map((m) => m.char)),
    ...moonsignEffects(base.map((m) => ({ char: m.char, element: m.element, stats: m.own.stats }))),
  ];
  const ascendant = base.filter((m) => isMoonsign(m.char)).length >= 2;
  const maxEm = Math.max(0, ...base.map((m) => m.own.stats.eleMas ?? 0));

  return base.map((recv) => {
    const teamEffects: TeamEffect[] = [...resonance];

    for (const owner of base) {
      const isSelf = owner.char.id === recv.char.id;
      // Team-Effekte aus Sets/Waffen der anderen (beim Träger sind sie schon eigene Effekte)
      if (!isSelf) {
        for (const e of owner.own.effects.filter((x) => x.team)) {
          teamEffects.push({
            ...e,
            id: `mate:${owner.char.id}:${e.id}`,
            source: owner.char.id,
            sourceName: owner.char.name,
            stateOwner: owner.char.id,
            stateKey: e.id,
            defaultOn: effectValue(e, owner.build.effectState) > 0,
            maxStacks: e.maxStacks,
          });
        }
      }
      // Support-Kits
      const kit = SUPPORTS[owner.char.name];
      if (kit) {
        const ctx: SupportCtx = {
          owner: owner.char, ownerBuild: owner.build, ownerStats: owner.own.stats, receiver: recv.char,
          receiverIsOwner: isSelf, teamElements: elements, mv: makeMv(owner.char, owner.build),
        };
        for (const se of kit(ctx)) {
          if (isSelf && !se.includeSelf) continue;
          if (se.selfOnly && !isSelf) continue;
          if (se.ascendant && !ascendant) continue;
          let stats = se.stats;
          if (owner.char.name === "Nahida") stats = { eleMas: Math.min(250, 0.25 * maxEm) };
          const key = `kit:${owner.char.id}:${se.key}`;
          // Kazuha's buffs are per element ("a4pyro") but share one timing entry ("a4")
          const timing = KIT_TIMING[`${owner.char.name}:${se.key}`] ?? KIT_TIMING[`${owner.char.name}:${se.key.replace(/(pyro|hydro|electro|cryo)$/, "")}`];
          const seconds = timing && ((timing.label && timing.talent ? ctx.mv(timing.talent, timing.label) : null) ?? timing.seconds);
          teamEffects.push({
            ...se, stats, id: key, source: owner.char.id, sourceName: owner.char.name, stateOwner: "team", stateKey: key,
            label: `${owner.char.name}: ${se.label}${timing ? ` (${seconds}s)` : ""}`,
            timed: timing ? { trigger: timing.trigger, duration: seconds! } : undefined,
          });
        }
      }
    }

    // Zustand der Team-Effekte zusammensuchen
    const extraState: EffectState = {};
    for (const te of teamEffects) {
      const st = te.stateOwner === "team" ? team.effectState : (builds[te.stateOwner] ?? base.find((b) => b.char.id === te.stateOwner)?.build)?.effectState ?? {};
      const v = st[te.stateKey];
      extraState[te.id] = v === undefined ? (te.defaultOn ? te.maxStacks ?? 1 : 0) : v;
    }
    const result = withExtraEffects(recv.own, recv.build, teamEffects, extraState);
    return { slot: recv.slot, char: recv.char, build: recv.build, element: recv.element, result, teamEffects, teamState: extraState };
  });
}

export function teamEffectValue(te: TeamEffect, team: TeamState, builds: Record<string, BuildState>): number {
  const st = te.stateOwner === "team" ? team.effectState : builds[te.stateOwner]?.effectState ?? {};
  const v = st[te.stateKey];
  return v === undefined ? (te.defaultOn ? te.maxStacks ?? 1 : 0) : v;
}

