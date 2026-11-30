import type { Element, Stats } from "./types";

/** Lunaris-Statnamen -> interne (GOOD-)Schlüssel */
export function lunarisStatKey(k: string | null): string | null {
  if (!k) return null;
  const map: Record<string, string> = {
    "ATK%": "atk_",
    "HP%": "hp_",
    "DEF%": "def_",
    "CRIT Rate%": "critRate_",
    "CRIT DMG%": "critDMG_",
    "Elemental Mastery": "eleMas",
    "Energy Recharge%": "enerRech_",
    "Healing Bonus%": "heal_",
    "Physical DMG Bonus%": "physical_dmg_",
  };
  if (map[k]) return map[k];
  const m = k.match(/^(\w+) DMG Bonus%$/);
  if (m) return `${m[1].toLowerCase()}_dmg_`;
  return null;
}

export function lunarisElement(e: string): Element {
  const map: Record<string, Element> = {
    Fire: "pyro", Water: "hydro", Wind: "anemo", Electric: "electro", Ice: "cryo", Rock: "geo", Grass: "dendro",
  };
  return (map[e] ?? e.toLowerCase()) as Element;
}

const PCT = (k: string) => k.endsWith("_");

export const STAT_LABELS: Record<string, string> = {
  hp: "HP",
  hp_: "HP%",
  atk: "ATK",
  atk_: "ATK%",
  def: "DEF",
  def_: "DEF%",
  eleMas: "Elemental Mastery",
  enerRech_: "Energy Recharge",
  heal_: "Healing Bonus",
  critRate_: "CRIT Rate",
  critDMG_: "CRIT DMG",
  physical_dmg_: "Physical DMG Bonus",
  anemo_dmg_: "Anemo DMG Bonus",
  geo_dmg_: "Geo DMG Bonus",
  electro_dmg_: "Electro DMG Bonus",
  dendro_dmg_: "Dendro DMG Bonus",
  hydro_dmg_: "Hydro DMG Bonus",
  pyro_dmg_: "Pyro DMG Bonus",
  cryo_dmg_: "Cryo DMG Bonus",
  all_dmg_: "DMG Bonus (all)",
  elemental_dmg_: "Elemental DMG Bonus (all elements)",
  normal_dmg_: "Normal Attack DMG Bonus",
  charged_dmg_: "Charged Attack DMG Bonus",
  plunging_dmg_: "Plunging Attack DMG Bonus",
  skill_dmg_: "Elemental Skill DMG Bonus",
  burst_dmg_: "Elemental Burst DMG Bonus",
  normal_critRate_: "CRIT Rate (Normal Attack)",
  charged_critRate_: "CRIT Rate (Charged Attack)",
  skill_critRate_: "CRIT Rate (Skill)",
  burst_critRate_: "CRIT Rate (Burst)",
  all_baseMult_: "Base DMG Multiplier (all)",
  normal_baseMult_: "Base DMG Multiplier (Normal Attack)",
  charged_baseMult_: "Base DMG Multiplier (Charged Attack)",
  plunging_baseMult_: "Base DMG Multiplier (Plunging Attack)",
  skill_baseMult_: "Base DMG Multiplier (Skill)",
  burst_baseMult_: "Base DMG Multiplier (Burst)",
  all_dmgInc: "Flat DMG (all)",
  normal_dmgInc: "Flat DMG (Normal Attack)",
  charged_dmgInc: "Flat DMG (Charged Attack)",
  plunging_dmgInc: "Flat DMG (Plunging Attack)",
  skill_dmgInc: "Flat DMG (Skill)",
  burst_dmgInc: "Flat DMG (Burst)",
  res_: "Enemy RES shred (all)",
  def_red_: "Enemy DEF reduction",
  def_ignore_: "DEF ignore",
  vaporize_dmg_: "Vaporize bonus",
  melt_dmg_: "Melt bonus",
  aggravate_dmg_: "Aggravate bonus",
  spread_dmg_: "Spread bonus",
  overloaded_dmg_: "Overloaded bonus",
  superconduct_dmg_: "Superconduct bonus",
  electrocharged_dmg_: "Electro-Charged bonus",
  shattered_dmg_: "Shatter bonus",
  swirl_dmg_: "Swirl bonus",
  burning_dmg_: "Burning bonus",
  bloom_dmg_: "Bloom bonus",
  hyperbloom_dmg_: "Hyperbloom bonus",
  burgeon_dmg_: "Burgeon bonus",
  lunar_dmg_: "Lunar Reaction DMG Bonus (all)",
  lunarbloom_dmg_: "Lunar-Bloom DMG Bonus",
  lunarcharged_dmg_: "Lunar-Charged DMG Bonus",
  lunarcrystallize_dmg_: "Lunar-Crystallize DMG Bonus",
  lunarbloom_base_: "Lunar-Bloom Base DMG Bonus",
  lunarcharged_base_: "Lunar-Charged Base DMG Bonus",
  lunarcrystallize_base_: "Lunar-Crystallize Base DMG Bonus",
  lunarbloom_dmgInc: "Flat Lunar-Bloom DMG",
  lunarcharged_dmgInc: "Flat Lunar-Charged DMG",
  lunarcrystallize_dmgInc: "Flat Lunar-Crystallize DMG",
  lunarbloom_elev_: "Lunar-Bloom Elevation",
  lunar_critRate_: "CRIT Rate (Lunar DMG)",
  lunar_critDMG_: "CRIT DMG (Lunar DMG)",
  stellar_dmg_: "Stellar Glimmer reaction DMG Bonus (all)",
  stellarconduct_dmg_: "Stellar-Conduct DMG Bonus",
  stellarswirl_dmg_: "Stellar Swirl DMG Bonus",
  stellar_base_: "Stellar Glimmer Base DMG Bonus (all)",
  stellarconduct_base_: "Stellar-Conduct Base DMG Bonus",
  stellarswirl_base_: "Stellar Swirl Base DMG Bonus",
  stellarconduct_dmgInc: "Flat Stellar-Conduct DMG",
  stellarswirl_dmgInc: "Flat Stellar Swirl DMG",
  stellar_elev_: "Stellar Glimmer Elevation",
  stellar_critRate_: "CRIT Rate (Stellar DMG)",
  stellar_critDMG_: "CRIT DMG (Stellar DMG)",
  polestar_hits: "Polestar Field hits",
  lunar_base_: "Lunar Base DMG Bonus (all)",
  lunar_elev_: "Lunar Elevation (all)",
  lunarcharged_elev_: "Lunar-Charged Elevation",
  lunarcrystallize_elev_: "Lunar-Crystallize Elevation",
  bloom_dmgInc: "Flat Bloom DMG",
  hyperbloom_dmgInc: "Flat Hyperbloom DMG",
  burgeon_dmgInc: "Flat Burgeon DMG",
};
for (const e of ["physical", "anemo", "geo", "electro", "dendro", "hydro", "pyro", "cryo"]) {
  const name = e[0].toUpperCase() + e.slice(1);
  STAT_LABELS[`${e}_res_`] = `Enemy ${name} RES shred`;
  STAT_LABELS[`${e}_dmgInc`] = `Flat DMG (${name} attacks)`;
}

export const ELEMENT_LABELS: Record<Element, string> = {
  physical: "Physical",
  anemo: "Anemo",
  geo: "Geo",
  electro: "Electro",
  dendro: "Dendro",
  hydro: "Hydro",
  pyro: "Pyro",
  cryo: "Cryo",
};

export const ELEMENT_COLORS: Record<Element, string> = {
  physical: "#c8c8c8",
  anemo: "#74d6b5",
  geo: "#f0b232",
  electro: "#b98bf1",
  dendro: "#a6d34a",
  hydro: "#4cc2f1",
  pyro: "#ef7a35",
  cryo: "#9fe0ee",
};

export function isPercent(k: string) {
  return PCT(k);
}

export function fmtStat(k: string, v: number): string {
  if (PCT(k)) return `${v.toFixed(1)}%`;
  return Math.round(v).toLocaleString("en-US");
}

export function addStats(target: Stats, src: Stats, factor = 1): Stats {
  for (const [k, v] of Object.entries(src)) target[k] = (target[k] ?? 0) + v * factor;
  return target;
}

// ---------- Hauptwerte der Artefakte (linear zwischen +0 und Max., entspricht den Spieltabellen auf ±1) ----------

const MAIN_5: Record<string, [number, number]> = {
  hp: [717, 4780],
  atk: [47, 311],
  hp_: [7.0, 46.6],
  atk_: [7.0, 46.6],
  def_: [8.7, 58.3],
  eleMas: [28, 186.5],
  enerRech_: [7.8, 51.8],
  critRate_: [4.7, 31.1],
  critDMG_: [9.3, 62.2],
  heal_: [5.4, 35.9],
  physical_dmg_: [8.7, 58.3],
  elemental: [7.0, 46.6],
};
const MAIN_4: Record<string, [number, number]> = {
  hp: [645, 3571],
  atk: [42, 232],
  hp_: [6.3, 34.8],
  atk_: [6.3, 34.8],
  def_: [7.9, 43.5],
  eleMas: [25.2, 139.3],
  enerRech_: [7.0, 38.7],
  critRate_: [4.2, 23.2],
  critDMG_: [8.4, 46.4],
  heal_: [4.8, 26.8],
  physical_dmg_: [7.9, 43.5],
  elemental: [6.3, 34.8],
};

export function mainStatValue(key: string, rarity: number, level: number): number {
  const table = rarity >= 5 ? MAIN_5 : MAIN_4;
  const maxLvl = rarity >= 5 ? 20 : rarity * 4;
  const scale = rarity >= 4 ? 1 : rarity / 4; // grobe Näherung für 1–3★
  const entry = table[key] ?? (key.endsWith("_dmg_") ? table.elemental : undefined);
  if (!entry) return 0;
  const t = Math.min(level, maxLvl) / maxLvl;
  return (entry[0] + (entry[1] - entry[0]) * t) * scale;
}
