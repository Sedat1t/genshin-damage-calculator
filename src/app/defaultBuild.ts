// Starting build for a character: taken from the GOOD inventory if available, otherwise Lv. 90 / talents 9
import type { CharacterData, GameData, GoodData, SlotKey } from "../model/types";
import type { BuildState } from "../calc/evaluateBuild";
import { ascensionForLevel, charGoodKey, toGoodKey } from "../sources/goodFormat";

/** Traveler keys may come with or without a gender suffix ("TravelerAnemoF"). */
const sameCharKey = (goodKey: string, key: string) => goodKey === key || goodKey.replace(/[FM]$/, "") === key;

export function defaultBuild(c: CharacterData, data: GameData, good: GoodData | null): BuildState {
  const key = charGoodKey(c);
  const gc = good?.characters?.find((x) => sameCharKey(x.key, key));
  const gw = good?.weapons?.find((w) => w.location && sameCharKey(w.location, key));
  const weapons = data.weapons.filter((w) => w.type === c.weapon).sort((a, b) => b.rarity - a.rarity);
  const weaponFromGood = gw && weapons.find((w) => toGoodKey(w.name) === gw.key);
  const artifacts: Partial<Record<SlotKey, string>> = {};
  for (const a of good?.artifacts ?? []) {
    if (a.location && sameCharKey(a.location, key)) artifacts[a.slotKey] = a.id;
  }
  const level = gc?.level ?? 90;
  return {
    charId: c.id,
    level,
    ascension: gc?.ascension ?? ascensionForLevel(level),
    constellation: gc?.constellation ?? 0,
    talents: { normal: gc?.talent.auto ?? 9, skill: gc?.talent.skill ?? 9, burst: gc?.talent.burst ?? 9 },
    weaponId: weaponFromGood?.id ?? weapons[0]?.id ?? null,
    weaponLevel: gw?.level ?? 90,
    weaponAscension: gw?.ascension ?? ascensionForLevel(gw?.level ?? 90),
    refinement: gw?.refinement ?? 1,
    artifacts,
    effectState: {},
    customBuffs: {},
  };
}
