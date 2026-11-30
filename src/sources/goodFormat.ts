import type { CharacterData, GameData, GoodData, WeaponData, ArtifactSetData } from "../model/types";

/**
 * Wandelt einen englischen Namen in einen GOOD-Schlüssel um (PascalCase, ohne Sonderzeichen),
 * z. B. "Wolf's Gravestone" -> "WolfsGravestone", "Kamisato Ayaka" -> "KamisatoAyaka".
 */
export function toGoodKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’"“”]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
}

export function charGoodKey(c: CharacterData): string {
  // Traveler-Varianten: Lunaris-ID "10000005_ANEMO" -> GOOD "TravelerAnemo"
  const m = c.id.match(/_([A-Z]+)$/);
  const base = toGoodKey(c.name);
  if (m) return base + m[1][0] + m[1].slice(1).toLowerCase();
  return base;
}

export interface DataIndex {
  charByKey: Map<string, CharacterData>;
  weaponByKey: Map<string, WeaponData>;
  setByKey: Map<string, ArtifactSetData>;
}

export function buildIndex(data: GameData): DataIndex {
  const charByKey = new Map<string, CharacterData>();
  for (const c of data.characters) {
    const k = charGoodKey(c);
    if (!charByKey.has(k)) charByKey.set(k, c);
  }
  const weaponByKey = new Map<string, WeaponData>();
  for (const w of data.weapons) {
    const k = toGoodKey(w.name);
    if (!weaponByKey.has(k)) weaponByKey.set(k, w);
  }
  const setByKey = new Map<string, ArtifactSetData>();
  for (const s of data.sets) setByKey.set(toGoodKey(s.name), s);
  return { charByKey, weaponByKey, setByKey };
}

/** Findet den Charakter zu einem GOOD-Schlüssel (inkl. Traveler ohne Element-Suffix). */
export function findChar(index: DataIndex, key: string): CharacterData | undefined {
  return (
    index.charByKey.get(key) ??
    // manche Tools exportieren "TravelerAnemoF"/"TravelerAnemoM"
    index.charByKey.get(key.replace(/[FM]$/, "")) ??
    (key.startsWith("Traveler") ? [...index.charByKey.entries()].find(([k]) => k.startsWith("Traveler"))?.[1] : undefined)
  );
}

export function parseGood(text: string): GoodData {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const g = obj as GoodData;
  if (!g || typeof g !== "object" || g.format !== "GOOD") {
    throw new Error('Not a GOOD export: the field "format": "GOOD" is missing.');
  }
  // Ids must be unique strings: exporters often write numbers, but <select> and saved builds use strings
  const uniqueIds = <T extends { id?: string | number }>(list: T[], prefix: string) => {
    const seen = new Set<string>();
    return list.map((x, i) => {
      let id = x.id === undefined || x.id === null || x.id === "" ? `${prefix}${i}` : String(x.id);
      if (seen.has(id)) id = `${id}_${i}`;
      seen.add(id);
      return { ...x, id };
    });
  };
  g.artifacts = uniqueIds(g.artifacts ?? [], "a").map((a) => ({ ...a, substats: (a.substats ?? []).filter((s) => s.key) }));
  g.weapons = uniqueIds(g.weapons ?? [], "w");
  g.characters = g.characters ?? [];
  return g;
}

/** Leitet die Aufstiegsstufe aus dem Level ab, falls nicht angegeben (unaufgestiegen am Grenzlevel). */
export function ascensionForLevel(level: number): number {
  const caps = [20, 40, 50, 60, 70, 80];
  let a = 0;
  for (const c of caps) if (level > c) a++;
  return a;
}

export const ASC_CAPS = [20, 40, 50, 60, 70, 80, 90];
