// Loads the JSON files that the import scripts write to public/data
import type { GameData } from "../model/types";
import type { KqmData } from "../sources/kqmGuides";

const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`;

/** Game data from lunaris.moe (scripts/import-lunaris.mjs). Required. */
export async function loadGameData(): Promise<GameData> {
  const get = (f: string) =>
    fetch(dataUrl(f)).then((r) => {
      if (!r.ok) throw new Error(`${f} is missing – run "npm run data:lunaris".`);
      return r.json();
    });
  const [characters, weapons, sets, monsters, meta] = await Promise.all([
    get("characters.json"), get("weapons.json"), get("artifactSets.json"), get("monsters.json"), get("meta.json"),
  ]);
  return { characters, weapons, sets, monsters, meta };
}

/** KQM guide links, sample rotations and build advice (scripts/import-kqm.mjs). Optional. */
export async function loadKqmData(): Promise<KqmData | null> {
  try {
    const r = await fetch(dataUrl("kqm.json"));
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
