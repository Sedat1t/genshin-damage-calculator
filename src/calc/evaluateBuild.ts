// Zentrale Zusammenführung: Build-Zustand -> finale Stats + Effektliste
import type { CharacterData, Effect, GameData, GoodArtifact, SlotKey, Stats, WeaponData } from "../model/types";
import { SLOTS } from "../model/types";
import { artifactStats, characterBase, computeStats, weaponBase, type EffectState } from "./characterStats";
export type { EffectState };
import { setCounts, setEffects, weaponEffects, type SetEffectGroup } from "./setAndWeaponEffects";
import { toGoodKey, type DataIndex } from "../sources/goodFormat";

export interface BuildState {
  charId: string;
  level: number;
  ascension: number;
  constellation: number;
  talents: { normal: number; skill: number; burst: number };
  weaponId: string | null;
  weaponLevel: number;
  weaponAscension: number;
  refinement: number;
  /** Artefakt-ID aus dem GOOD-Inventar pro Slot */
  artifacts: Partial<Record<SlotKey, string>>;
  effectState: EffectState;
  customBuffs: Stats;
}

export interface BuildResult {
  stats: Stats;
  /** Stats ohne Team-Buffs (Grundlage für Support-Buffs, die von eigenen Werten abhängen) */
  ownStats: Stats;
  /** Grundwerte der Basisstats (Char + Waffe), z. B. für Bennett */
  parts: Stats[];
  effects: Effect[];
  setGroups: SetEffectGroup[];
  weaponPassive: string;
  weapon: WeaponData | undefined;
  artifacts: GoodArtifact[];
}

export function evaluateBuild(
  b: BuildState,
  char: CharacterData,
  data: GameData,
  index: DataIndex,
  artifactsById: Map<string, GoodArtifact>,
): BuildResult {
  const weapon = data.weapons.find((w) => w.id === b.weaponId);
  // String(): builds saved by older versions may contain numeric ids
  const arts = SLOTS.map((s) => b.artifacts[s] != null && artifactsById.get(String(b.artifacts[s]))).filter(Boolean) as GoodArtifact[];

  const parts: Stats[] = [characterBase(char, b.level, b.ascension)];
  if (weapon) parts.push(weaponBase(weapon, b.weaponLevel, b.weaponAscension));
  for (const a of arts) parts.push(artifactStats(a));
  parts.push(b.customBuffs);

  const setGroups = setEffects(setCounts(arts.map((a) => a.setKey), index), char.weapon);
  const wp = weaponEffects(weapon, b.refinement, weapon ? toGoodKey(weapon.name) : "");
  const effects = [...setGroups.flatMap((g) => g.effects), ...wp.effects];
  const stats = computeStats(parts, effects, b.effectState);
  return { stats, ownStats: stats, parts, effects, setGroups, weaponPassive: wp.description, weapon, artifacts: arts };
}

/** Rechnet die Stats mit zusätzlichen (Team-)Effekten neu. */
export function withExtraEffects(r: BuildResult, b: BuildState, extra: Effect[], extraState: EffectState): BuildResult {
  if (!extra.length) return r;
  const stats = computeStats(r.parts, [...r.effects, ...extra], { ...b.effectState, ...extraState });
  return { ...r, stats };
}
