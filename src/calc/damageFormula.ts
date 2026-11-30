import type { AttackType, Element, Stats } from "../model/types";
import type { Hit } from "./talentMultipliers";

/** Level-Multiplikator für Reaktionen (Charakterlevel 1–90, Spieldaten). */
const LEVEL_MULT = [
  17.165606, 18.535048, 19.904854, 21.274902, 22.6454, 24.649612, 26.640642, 28.868587, 31.36768, 34.143345,
  37.201, 40.66, 44.446667, 48.56352, 53.74848, 59.081898, 64.420044, 69.72446, 75.12314, 80.58478,
  86.11203, 91.70374, 97.24463, 102.812645, 108.40956, 113.20169, 118.102905, 122.97932, 129.72733, 136.29291,
  142.67085, 149.02902, 155.41699, 161.8255, 169.10631, 176.51808, 184.07274, 191.70952, 199.55692, 207.38205,
  215.3989, 224.16566, 233.50217, 243.35057, 256.06308, 268.5435, 281.52606, 295.01364, 309.0672, 323.6016,
  336.75754, 350.5303, 364.4827, 378.61917, 398.6004, 416.39825, 434.387, 452.95105, 472.60623, 492.8849,
  513.56854, 539.1032, 565.51056, 592.53876, 624.4434, 651.47015, 679.4968, 707.79407, 736.67145, 765.64026,
  794.7734, 824.67737, 851.1578, 877.74207, 914.2291, 946.74677, 979.4114, 1011.223, 1044.7917, 1077.4437,
  1109.9976, 1142.9766, 1176.3695, 1210.1844, 1253.8357, 1288.9528, 1325.4841, 1363.4569, 1405.0974, 1446.8535,
];

/** Known values above Lv. 90 (KQM Lunar Reaction Guide); levels in between are interpolated. */
const LEVEL_MULT_HIGH: Record<number, number> = { 90: 1446.85, 95: 1561.47, 100: 1674.81 };

export function levelMultiplier(level: number): { value: number; estimated: boolean } {
  const l = Math.max(1, Math.min(100, Math.round(level)));
  if (l <= 90) return { value: LEVEL_MULT[l - 1], estimated: false };
  if (LEVEL_MULT_HIGH[l]) return { value: LEVEL_MULT_HIGH[l], estimated: false };
  const lo = l < 95 ? 90 : 95;
  const hi = lo + 5;
  const t = (l - lo) / 5;
  return { value: LEVEL_MULT_HIGH[lo] + (LEVEL_MULT_HIGH[hi] - LEVEL_MULT_HIGH[lo]) * t, estimated: true };
}

export interface Enemy {
  level: number;
  /** Resistenz in % pro Element (fehlt ein Element: 10 %) */
  res: Partial<Record<Element, number>>;
  /** Tatsächliche DEF; Standard 5·Level+500 */
  def?: number;
  /** Lunaris-Gegner-ID (leer = eigener Gegner) */
  monsterId?: string;
  name?: string;
  /** HP für die gewählte Spielerzahl */
  hp?: number;
  players?: number;
}

export const DEFAULT_ENEMY: Enemy = {
  level: 100,
  res: { physical: 10, anemo: 10, geo: 10, electro: 10, dendro: 10, hydro: 10, pyro: 10, cryo: 10 },
};

export function enemyDef(e: Enemy): number {
  return e.def ?? 5 * e.level + 500;
}

export type AmpReaction = "none" | "vaporize" | "melt" | "aggravate" | "spread";

export const AMP_LABELS: Record<AmpReaction, string> = {
  none: "None",
  vaporize: "Vaporize",
  melt: "Melt",
  aggravate: "Aggravate",
  spread: "Spread",
};

export function resMultiplier(resPct: number): number {
  const r = resPct / 100;
  if (r < 0) return 1 - r / 2;
  if (r < 0.75) return 1 - r;
  return 1 / (4 * r + 1);
}

/** enemyDef = tatsächliche DEF des Gegners (bei Standardgegnern 5·Level+500). */
export function defMultiplier(charLevel: number, enemyDefValue: number, defRedPct: number, defIgnorePct: number): number {
  const k = (1 - Math.min(defRedPct, 90) / 100) * (1 - Math.min(defIgnorePct, 100) / 100);
  return (charLevel + 100) / (charLevel + 100 + (enemyDefValue / 5) * k);
}

export function enemyRes(stats: Stats, enemy: Enemy, element: Element): number {
  return (enemy.res[element] ?? 10) - (stats.res_ ?? 0) - (stats[`${element}_res_`] ?? 0);
}

/** Verstärkende Reaktion: Multiplikator, falls das Element passt, sonst null. */
export function ampMultiplier(reaction: AmpReaction, element: Element, em: number, stats: Stats): number | null {
  const emBonus = (2.78 * em) / (em + 1400);
  if (reaction === "vaporize") {
    const base = element === "hydro" ? 2 : element === "pyro" ? 1.5 : null;
    return base && base * (1 + emBonus + (stats.vaporize_dmg_ ?? 0) / 100);
  }
  if (reaction === "melt") {
    const base = element === "pyro" ? 2 : element === "cryo" ? 1.5 : null;
    return base && base * (1 + emBonus + (stats.melt_dmg_ ?? 0) / 100);
  }
  return null;
}

/** Zusätzlicher Basisschaden durch Verschärfen/Ausbreiten, falls das Element passt. */
export function catalyzeBonus(reaction: AmpReaction, element: Element, em: number, charLevel: number, stats: Stats): number | null {
  const lm = levelMultiplier(charLevel).value;
  const emBonus = (5 * em) / (em + 1200);
  if (reaction === "aggravate" && element === "electro") return 1.15 * lm * (1 + emBonus + (stats.aggravate_dmg_ ?? 0) / 100);
  if (reaction === "spread" && element === "dendro") return 1.25 * lm * (1 + emBonus + (stats.spread_dmg_ ?? 0) / 100);
  return null;
}

export interface DamageResult {
  nonCrit: number;
  crit: number;
  avg: number;
  critRate: number;
  critDmg: number;
  reactionApplied: boolean;
}

export interface HitContext {
  stats: Stats; // finale Stats
  charLevel: number;
  enemy: Enemy;
  attackType: AttackType;
  element: Element;
  reaction: AmpReaction;
  /** talent-part tag, see rowTag() */
  tag?: string;
}

const tagMult = (s: Stats, tag?: string) => (tag ? 1 + (s[`${tag}_mult_`] ?? 0) / 100 : 1);

/** Berechnet den Schaden eines einzelnen Treffers nach der Standard-Schadensformel. */
export function hitDamage(hit: Hit, ctx: HitContext): DamageResult {
  const s = ctx.stats;
  const element = hit.element ?? ctx.element;
  const statVal = { atk: s.atk_total, hp: s.hp_total, def: s.def_total, eleMas: s.eleMas ?? 0 };
  // Base DMG Multiplier (KQM): multiplies only the talent scaling, before flat additions.
  // Examples: Xingqiu C4 (Skill ×1.5), Yoimiya Niwabi Fire-Dance, Wanderer Hanega (Normal Attacks).
  const baseMult = 1 + ((s.all_baseMult_ ?? 0) + (s[`${ctx.attackType}_baseMult_`] ?? 0)) / 100;
  let base = hit.terms.reduce((a, t) => a + t.value * statVal[t.stat], 0) * baseMult + hit.flat;
  base += (s.all_dmgInc ?? 0) + (s[`${ctx.attackType}_dmgInc`] ?? 0) + (s[`${element}_dmgInc`] ?? 0);

  const em = s.eleMas ?? 0;
  const cat = catalyzeBonus(ctx.reaction, element, em, ctx.charLevel, s);
  if (cat !== null) base += cat;

  const dmgBonus =
    (s.all_dmg_ ?? 0) +
    (s[`${element}_dmg_`] ?? 0) +
    (element !== "physical" ? s.elemental_dmg_ ?? 0 : 0) +
    (s[`${ctx.attackType}_dmg_`] ?? 0);

  const defMult = defMultiplier(ctx.charLevel, enemyDef(ctx.enemy), s.def_red_ ?? 0, s.def_ignore_ ?? 0);
  const resMult = resMultiplier(enemyRes(s, ctx.enemy, element));
  const amp = ampMultiplier(ctx.reaction, element, em, s);

  const nonCrit = base * (1 + dmgBonus / 100) * defMult * resMult * (amp ?? 1) * tagMult(s, ctx.tag);
  const critRate = Math.max(0, Math.min(100, (s.critRate_ ?? 0) + (s[`${ctx.attackType}_critRate_`] ?? 0)));
  const critDmg = s.critDMG_ ?? 0;
  const crit = nonCrit * (1 + critDmg / 100);
  return {
    nonCrit,
    crit,
    avg: nonCrit * (1 + (critRate / 100) * (critDmg / 100)),
    critRate,
    critDmg,
    reactionApplied: amp !== null || cat !== null,
  };
}

export function sumResults(results: DamageResult[]): DamageResult {
  return results.reduce(
    (a, r) => ({
      nonCrit: a.nonCrit + r.nonCrit,
      crit: a.crit + r.crit,
      avg: a.avg + r.avg,
      critRate: r.critRate,
      critDmg: r.critDmg,
      reactionApplied: a.reactionApplied || r.reactionApplied,
    }),
    { nonCrit: 0, crit: 0, avg: 0, critRate: 0, critDmg: 0, reactionApplied: false },
  );
}

// ---------- Transformative Reaktionen ----------

export interface TransformativeDef {
  key: string;
  label: string;
  coef: number;
  /** Element, dessen Resistenz zählt; "swirl" = gewähltes Wirbel-Element */
  element: Element | "swirl";
  canCrit?: boolean;
  /** Formel für den EM-Bonus */
  em: "transformative" | "lunar";
  /** weight of the (single) contributor for lunar/stellar reactions (KQM: highest contributor counts 60 %) */
  weight?: number;
  /** which special bonuses apply (default: key) – e.g. all three Stellar Swirl hits use "stellarswirl" */
  bonusType?: SpecialDmgType;
  note?: string;
}

export const TRANSFORMATIVE: TransformativeDef[] = [
  { key: "overloaded", label: "Overloaded", coef: 2.75, element: "pyro", em: "transformative" },
  { key: "superconduct", label: "Superconduct", coef: 1.5, element: "cryo", em: "transformative" },
  { key: "electrocharged", label: "Electro-Charged (per tick)", coef: 2.0, element: "electro", em: "transformative" },
  { key: "shattered", label: "Shatter", coef: 3.0, element: "physical", em: "transformative" },
  { key: "swirl", label: "Swirl", coef: 0.6, element: "swirl", em: "transformative" },
  { key: "burning", label: "Burning (per tick)", coef: 0.25, element: "pyro", em: "transformative" },
  { key: "bloom", label: "Bloom", coef: 2.0, element: "dendro", em: "transformative" },
  { key: "hyperbloom", label: "Hyperbloom", coef: 3.0, element: "dendro", em: "transformative" },
  { key: "burgeon", label: "Burgeon", coef: 3.0, element: "dendro", em: "transformative" },
  {
    key: "lunarcharged",
    label: "Lunar-Charged (reaction)",
    coef: 3,
    weight: 0.6,
    element: "electro",
    canCrit: true,
    em: "lunar",
    note: "KQM: 3 × level multiplier × (1 + base bonus) × (1 + 6·EM/(EM+2000) + bonus), can crit. Shown for this character as the highest contributor (60 %); other contributors add 30 % / 5 % / 5 % of their own value.",
  },
  {
    key: "stellarswirl_anemo",
    label: "Stellar Swirl – Anemo hit",
    coef: 0.75,
    weight: 0.6,
    element: "anemo",
    canCrit: true,
    em: "lunar",
    bonusType: "stellarswirl",
    note: "KQM Stellar Glimmer Guide: initial Anemo hit, 0.75 × level multiplier. Needs a Stellar linchpin (e.g. Sandrone, Odette, Vesna, Anastasya, Cryo Traveler). Shown as the highest contributor (60 %).",
  },
  {
    key: "stellarswirl_vortex1",
    label: "Stellar Swirl – Vortex Lv. 1",
    coef: 2,
    weight: 0.6,
    element: "cryo",
    canCrit: true,
    em: "lunar",
    bonusType: "stellarswirl",
    note: "Cryo explosion of a level 1 Stellar Vortex (2 × level multiplier). Shown as the highest contributor (60 %).",
  },
  {
    key: "stellarswirl_vortex2",
    label: "Stellar Swirl – Vortex Lv. 2",
    coef: 3,
    weight: 0.6,
    element: "cryo",
    canCrit: true,
    em: "lunar",
    bonusType: "stellarswirl",
    note: "Cryo explosion of a level 2 Stellar Vortex (2+ triggers, 3 × level multiplier). Shown as the highest contributor (60 %).",
  },
  {
    key: "lunarcrystallize",
    label: "Lunar-Crystallize (reaction)",
    coef: 1.6,
    weight: 0.6,
    element: "geo",
    canCrit: true,
    em: "lunar",
    note: "KQM: like Lunar-Charged with 1.6 instead of 3. Shown as the highest contributor (60 %).",
  },
];

// ---------- Special damage: Lunar and Stellar Glimmer (KQM Lunar / Stellar Reaction Guides) ----------
// Talent hits that are "considered Lunar-… / Stellar-… DMG" use their own formula:
// (Stat × Multiplier × typeMult × (1 + Base DMG Bonus) × (1 + 6·EM/(EM+2000) + Reaction Bonus) + Additive)
//   × CRIT × RES × (1 + Elevation)   – no DEF multiplier, no regular DMG Bonus.

export type SpecialDmgType = "lunarbloom" | "lunarcharged" | "lunarcrystallize" | "stellarconduct" | "stellarswirl";
export type SpecialFamily = "lunar" | "stellar";

export const SPECIAL_DMG: Record<SpecialDmgType, { label: string; short: string; family: SpecialFamily; mult: number; elements: Element[] }> = {
  lunarbloom: { label: "Lunar-Bloom", short: "LB", family: "lunar", mult: 1, elements: ["dendro"] },
  lunarcharged: { label: "Lunar-Charged", short: "LC", family: "lunar", mult: 3, elements: ["electro"] },
  lunarcrystallize: { label: "Lunar-Crystallize", short: "LCr", family: "lunar", mult: 1.6, elements: ["geo"] },
  // multiplied by the Polestar Field reaction multiplier (1–2), see polestarMultiplier
  stellarconduct: { label: "Stellar-Conduct", short: "SC", family: "stellar", mult: 1, elements: ["cryo", "electro"] },
  stellarswirl: { label: "Stellar Swirl", short: "SSw", family: "stellar", mult: 1, elements: ["anemo", "cryo"] },
};

/** Element of a special hit: fixed for Lunar, Cryo/Electro or Anemo/Cryo for Stellar (first candidate that fits). */
export function specialElement(type: SpecialDmgType, ...candidates: (Element | undefined)[]): Element {
  const els = SPECIAL_DMG[type].elements;
  return candidates.find((c): c is Element => !!c && els.includes(c)) ?? els[0];
}

/** All "type:element" choices for selects, e.g. "stellarconduct:electro". */
export const SPECIAL_CHOICES: { value: string; type: SpecialDmgType; element: Element; label: string }[] = (Object.keys(SPECIAL_DMG) as SpecialDmgType[]).flatMap(
  (type) =>
    SPECIAL_DMG[type].elements.map((element) => ({
      value: `${type}:${element}`,
      type,
      element,
      label: SPECIAL_DMG[type].elements.length > 1 ? `${SPECIAL_DMG[type].label} (${element[0].toUpperCase() + element.slice(1)})` : SPECIAL_DMG[type].label,
    })),
);

/** Polestar Field: 0 recorded Cryo/Electro hits → ×1, then 1.45 + 0.05 per further hit, max ×2 at 12 hits. */
export function polestarMultiplier(hits: number): number {
  const h = Math.max(0, Math.min(12, Math.round(hits)));
  return h === 0 ? 1 : 1.4 + 0.05 * h;
}

/** Bonuses for one type: own keys plus the family-wide keys (lunar_… / stellar_…). */
function specialBonuses(s: Stats, type: SpecialDmgType) {
  const f = SPECIAL_DMG[type]?.family ?? (type.startsWith("stellar") ? "stellar" : "lunar");
  const sum = (suffix: string) => (s[`${type}${suffix}`] ?? 0) + (s[`${f}${suffix}`] ?? 0);
  return {
    reaction: sum("_dmg_") / 100,
    base: sum("_base_") / 100,
    flat: s[`${type}_dmgInc`] ?? 0,
    elevation: sum("_elev_") / 100,
    critRate: sum("_critRate_"),
    critDmg: sum("_critDMG_"),
  };
}

export const specialEmBonus = (em: number) => (6 * em) / (em + 2000);

export function directSpecialDamage(hit: Hit, ctx: { stats: Stats; enemy: Enemy; element?: Element; extraBonus?: number; tag?: string }, type: SpecialDmgType): DamageResult {
  const s = ctx.stats;
  const def = SPECIAL_DMG[type];
  const statVal = { atk: s.atk_total, hp: s.hp_total, def: s.def_total, eleMas: s.eleMas ?? 0 };
  // e.g. Nefer C1: Phantasm Performance Lunar-Bloom Base DMG + 60% of her EM
  const tagEm = ctx.tag ? ((s[`${ctx.tag}_emBase_`] ?? 0) / 100) * (s.eleMas ?? 0) : 0;
  const base = hit.terms.reduce((a, t) => a + t.value * statVal[t.stat], 0) + hit.flat + tagEm;
  const b = specialBonuses(s, type);
  b.reaction += (ctx.extraBonus ?? 0) / 100;
  const typeMult = type === "stellarconduct" ? polestarMultiplier(s.polestar_hits ?? 0) : def.mult;
  const element = specialElement(type, hit.element ?? ctx.element);
  const resMult = resMultiplier(enemyRes(s, ctx.enemy, element));
  const nonCrit = (base * typeMult * (1 + b.base) * (1 + specialEmBonus(s.eleMas ?? 0) + b.reaction) + b.flat) * resMult * (1 + b.elevation) * tagMult(s, ctx.tag);
  const critRate = Math.max(0, Math.min(100, (s.critRate_ ?? 0) + b.critRate));
  const critDmg = (s.critDMG_ ?? 0) + b.critDmg;
  return {
    nonCrit,
    crit: nonCrit * (1 + critDmg / 100),
    avg: nonCrit * (1 + (critRate / 100) * (critDmg / 100)),
    critRate,
    critDmg,
    reactionApplied: true,
  };
}

export function transformativeDamage(def: TransformativeDef, ctx: { stats: Stats; charLevel: number; enemy: Enemy; swirlElement: Element }): DamageResult {
  const s = ctx.stats;
  const em = s.eleMas ?? 0;
  const emBonus = def.em === "lunar" ? (6 * em) / (em + 2000) : (16 * em) / (em + 2000);
  const lm = levelMultiplier(ctx.charLevel).value;
  const element = def.element === "swirl" ? ctx.swirlElement : def.element;
  const resMult = resMultiplier(enemyRes(s, ctx.enemy, element));
  // flat bonus (e.g. Lauma's Pale Hymn: +X% of her EM per hit) is added before RES
  const flat = s[`${def.key}_dmgInc`] ?? 0;
  let nonCrit: number;
  if (def.em === "lunar") {
    const b = specialBonuses(s, (def.bonusType ?? def.key) as SpecialDmgType);
    nonCrit = (def.coef * lm * (1 + b.base) * (1 + emBonus + b.reaction) + b.flat) * resMult * (1 + b.elevation) * (def.weight ?? 1);
  } else {
    nonCrit = (def.coef * lm * (1 + emBonus + (s[`${def.key}_dmg_`] ?? 0) / 100) + flat) * resMult;
  }
  const critRate = def.canCrit ? Math.max(0, Math.min(100, s.critRate_ ?? 0)) : 0;
  const critDmg = def.canCrit ? s.critDMG_ ?? 0 : 0;
  return {
    nonCrit,
    crit: nonCrit * (1 + critDmg / 100),
    avg: nonCrit * (1 + (critRate / 100) * (critDmg / 100)),
    critRate,
    critDmg,
    reactionApplied: true,
  };
}
