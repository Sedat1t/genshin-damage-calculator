// Everything the app remembers in the browser (localStorage)
import { DEFAULT_ENEMY, type Enemy } from "../calc/damageFormula";
import { EMPTY_TEAM, type TeamState } from "../calc/teamBuffs";

export const STORAGE_KEYS = {
  good: "gdc.good", // raw GOOD export text
  builds: "gdc.builds", // per character: level, weapon, artifacts, toggles …
  enemy: "gdc.enemy",
  team: "gdc.team",
  rotation: "gdc.rotation",
  tab: "gdc.tab", // last opened main tab
  lastChar: "gdc.lastChar", // only used to migrate old saves
};

export function loadStored<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveStored(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

/** Converts old saves (one base RES for everything) to the per-element enemy format. */
export function loadEnemy(): Enemy {
  const e = loadStored<Partial<Enemy> & { baseRes?: number }>(STORAGE_KEYS.enemy, {});
  if (e.res) return e as Enemy;
  const res: Enemy["res"] = {};
  for (const k of Object.keys(DEFAULT_ENEMY.res)) res[k as keyof Enemy["res"]] = e.baseRes ?? 10;
  return { ...DEFAULT_ENEMY, level: e.level ?? DEFAULT_ENEMY.level, res };
}

export function loadTeam(): TeamState {
  const t = loadStored<TeamState | null>(STORAGE_KEYS.team, null);
  if (t?.members?.length === 4) return t;
  // migration: the last selected character of the single-character version goes to slot 1
  const last = localStorage.getItem(STORAGE_KEYS.lastChar);
  return { ...EMPTY_TEAM, members: [last, null, null, null] };
}
