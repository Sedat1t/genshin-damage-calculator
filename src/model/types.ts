// ---------- Lunaris-Daten (aus public/data, erzeugt von scripts/import-lunaris.mjs) ----------

export interface SkillData {
  name: string;
  icon: string;
  description: string;
  /** Label -> 15 Werte (Talentlevel 1–15) als Strings, z. B. "48.39%" oder "11.41% Max HP" */
  multipliers: Record<string, string[]>;
}

export interface TextEntry {
  name: string;
  description: string;
  params?: number[];
}

export interface CharacterData {
  id: string;
  name: string;
  element: string; // "Hydro", "Pyro", ...
  weapon: string; // "WEAPON_SWORD_ONE_HAND", ...
  rarity: number;
  icon: string;
  ascensionStat: string | null; // Lunaris-Schlüssel, z. B. "CRIT Rate%"
  /** [level, ascension, hp, atk, def, ascStatValue] */
  stats: [number, number, number, number, number, number][];
  skills: { normal: SkillData | null; skill: SkillData | null; burst: SkillData | null };
  passives: TextEntry[];
  constellations: TextEntry[];
  /** particle generation of the Elemental Skill (lunaris) */
  energy?: { source: string; particles: number; chance: number; cd: number }[];
  /** only in the newest lunaris beta version – data may still change */
  unreleased?: boolean;
}

export interface WeaponData {
  id: string;
  name: string;
  type: string;
  rarity: number;
  icon: string;
  subStat: string | null;
  /** [level, atk, subStatValue] */
  stats: [number, number, number][];
  passive: { name: string; refinements: Record<string, { description: string; params: number[] }> } | null;
  /** only in the newest lunaris beta version – data may still change */
  unreleased?: boolean;
}

export interface ArtifactSetData {
  id: string;
  name: string;
  icon: string;
  rarity: number;
  bonus2: { description: string; params: number[] } | null;
  bonus4: { description: string; params: number[] } | null;
  /** only in the newest lunaris beta version – data may still change */
  unreleased?: boolean;
}

export interface MonsterData {
  id: string;
  name: string;
  icon: string;
  type: string; // "BOSS", "HUMAN", ...
  res: Partial<Record<string, number>>;
  /** HP für 1 Spieler, Index = Level-1 (Level 1–200) */
  hp: number[];
  /** nur gesetzt, wenn DEF von 5·Level+500 abweicht */
  def?: number[];
  /** only in the newest lunaris beta version – data may still change */
  unreleased?: boolean;
}

export interface GameData {
  characters: CharacterData[];
  weapons: WeaponData[];
  sets: ArtifactSetData[];
  monsters: MonsterData[];
  meta: { version: string; betaVersion?: string; lang: string; importedAt: string };
}

// ---------- GOOD-Format (Genshin Open Object Description) ----------

export type SlotKey = "flower" | "plume" | "sands" | "goblet" | "circlet";
export const SLOTS: SlotKey[] = ["flower", "plume", "sands", "goblet", "circlet"];

export interface GoodSubstat {
  key: string;
  value: number;
}

export interface GoodArtifact {
  setKey: string;
  slotKey: SlotKey;
  level: number;
  rarity: number;
  mainStatKey: string;
  location: string;
  lock?: boolean;
  substats: GoodSubstat[];
  id?: string;
}

export interface GoodWeapon {
  key: string;
  level: number;
  ascension: number;
  refinement: number;
  location: string;
  lock?: boolean;
  id?: string;
}

export interface GoodCharacter {
  key: string;
  level: number;
  constellation: number;
  ascension: number;
  talent: { auto: number; skill: number; burst: number };
}

export interface GoodData {
  format: "GOOD";
  version: number;
  source: string;
  characters?: GoodCharacter[];
  artifacts?: GoodArtifact[];
  weapons?: GoodWeapon[];
}

// ---------- Rechenmodell ----------

/**
 * Stat-Schlüssel entsprechen den GOOD-Schlüsseln (Prozentwerte in Prozent, z. B. critRate_ = 5 bedeutet 5 %),
 * plus eigene Schlüssel für Schadensboni, Basisschaden, Resistenz- und Verteidigungsreduktion.
 */
export type Stats = Record<string, number>;

export type AttackType = "normal" | "charged" | "plunging" | "skill" | "burst";
export type Element = "physical" | "anemo" | "geo" | "electro" | "dendro" | "hydro" | "pyro" | "cryo";
export const ELEMENTS: Element[] = ["physical", "anemo", "geo", "electro", "dendro", "hydro", "pyro", "cryo"];

/** Ein Effekt, den der Nutzer an- oder ausschalten kann (Set-Bonus, Waffenpassiv). */
export interface Effect {
  id: string;
  label: string;
  /** Stats bei 1 Stack bzw. bei "an" */
  stats: Stats;
  /** Wenn gesetzt: Effekt hat Stacks (0..maxStacks) statt an/aus */
  maxStacks?: number;
  /** Standardzustand (true = an bzw. volle Stacks) */
  defaultOn: boolean;
  /** Dynamischer Effekt, der aus den finalen Stats berechnet wird (z. B. Emblem) */
  dynamic?: (total: Stats) => Stats;
  note?: string;
  /** Wirkt auf das ganze Team (z. B. Noblesse 4er, Wirbel-RES-Reduktion) */
  team?: boolean;
}
