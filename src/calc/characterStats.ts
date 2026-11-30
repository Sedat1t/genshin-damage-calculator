import type { CharacterData, Effect, GoodArtifact, Stats, WeaponData } from "../model/types";
import { addStats, lunarisStatKey, mainStatValue } from "../model/statKeys";

/**
 * Lunaris speichert pro Level nur die "natürliche" Aufstiegsstufe (Lv. 20 = 20/20, Lv. 21 = Phase 1).
 * Für aufgestiegene Grenzlevel (z. B. 20/40) leiten wir den Wert aus den Nachbarleveln ab:
 * Wert(L+1) minus Wachstum eines Levels.
 */
function ascendedValue(rows: number[][], level: number, field: number): number {
  const cur = rows.find((r) => r[0] === level);
  const next = rows.find((r) => r[0] === level + 1);
  const prev = rows.find((r) => r[0] === level - 1);
  if (cur && next && prev) return next[field] - (cur[field] - prev[field]);
  return (cur ?? rows.at(-1)!)[field];
}

/** Ist der Charakter auf diesem Level bereits über die natürliche Phase hinaus aufgestiegen? */
function isAscendedBoundary(level: number, asc: number): boolean {
  const caps = [20, 40, 50, 60, 70, 80];
  const natural = caps.filter((c) => level > c).length;
  return asc > natural;
}

export function characterBase(c: CharacterData, level: number, asc: number) {
  const boundary = isAscendedBoundary(level, asc);
  let hp: number, atk: number, def: number, ascVal: number;
  if (!boundary) {
    const row = c.stats.find((r) => r[0] === level) ?? c.stats.at(-1)!;
    [hp, atk, def, ascVal] = [row[2], row[3], row[4], row[5]];
  } else {
    [hp, atk, def] = [2, 3, 4].map((f) => ascendedValue(c.stats, level, f));
    const nextRow = c.stats.find((r) => r[0] === level + 1);
    ascVal = nextRow ? nextRow[5] : c.stats.at(-1)![5];
  }
  const stats: Stats = { base_hp: hp, base_atk: atk, base_def: def };
  const k = lunarisStatKey(c.ascensionStat);
  if (k) stats[k] = (stats[k] ?? 0) + ascVal;
  return stats;
}

export function weaponBase(w: WeaponData, level: number, asc: number) {
  const boundary = isAscendedBoundary(level, asc);
  let atk: number, sub: number;
  if (!boundary) {
    const row = w.stats.find((r) => r[0] === level) ?? w.stats.at(-1)!;
    [atk, sub] = [row[1], row[2]];
  } else {
    atk = ascendedValue(w.stats, level, 1);
    const nextRow = w.stats.find((r) => r[0] === level + 1);
    sub = nextRow ? nextRow[2] : w.stats.at(-1)![2];
  }
  const stats: Stats = { base_atk: atk };
  const k = lunarisStatKey(w.subStat);
  if (k) stats[k] = (stats[k] ?? 0) + sub;
  return stats;
}

export function artifactStats(a: GoodArtifact): Stats {
  const s: Stats = {};
  s[a.mainStatKey] = mainStatValue(a.mainStatKey, a.rarity, a.level);
  for (const sub of a.substats) s[sub.key] = (s[sub.key] ?? 0) + sub.value;
  return s;
}

export interface EffectState {
  /** an/aus oder Stack-Anzahl */
  [effectId: string]: number;
}

export function effectValue(e: Effect, state: EffectState): number {
  const v = state[e.id];
  if (v === undefined) return e.defaultOn ? e.maxStacks ?? 1 : 0;
  return v;
}

/** Fügt alles zusammen und berechnet die finalen HP/ATK/DEF. */
export function computeStats(parts: Stats[], effects: Effect[], state: EffectState): Stats {
  const s: Stats = { critRate_: 5, critDMG_: 50, enerRech_: 100 };
  for (const p of parts) addStats(s, p);
  for (const e of effects) {
    const n = effectValue(e, state);
    if (n > 0 && !e.dynamic) addStats(s, e.stats, n);
  }
  finalize(s);
  // Dynamische Effekte (abhängig von finalen Stats) zuletzt
  for (const e of effects) {
    const n = effectValue(e, state);
    if (n > 0 && e.dynamic) addStats(s, e.dynamic(s), n);
  }
  finalize(s);
  return s;
}

function finalize(s: Stats) {
  s.hp_total = (s.base_hp ?? 0) * (1 + (s.hp_ ?? 0) / 100) + (s.hp ?? 0);
  s.atk_total = (s.base_atk ?? 0) * (1 + (s.atk_ ?? 0) / 100) + (s.atk ?? 0);
  s.def_total = (s.base_def ?? 0) * (1 + (s.def_ ?? 0) / 100) + (s.def ?? 0);
}
