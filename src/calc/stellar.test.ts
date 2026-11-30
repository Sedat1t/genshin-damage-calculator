import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CharacterData, GameData } from "../model/types";
import { DEFAULT_ENEMY, TRANSFORMATIVE, directSpecialDamage, polestarMultiplier, transformativeDamage } from "./damageFormula";
import { altLabels, talentRows } from "./talentMultipliers";
import { parseStatText } from "./setAndWeaponEffects";
import { evaluateTeam, EMPTY_TEAM } from "./teamBuffs";
import { buildIndex, ascensionForLevel } from "../sources/goodFormat";
import type { BuildState } from "./evaluateBuild";

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, "utf8"));
const data: GameData = { characters: read("characters.json"), weapons: read("weapons.json"), sets: read("artifactSets.json"), monsters: read("monsters.json"), meta: read("meta.json") };
const byName = (n: string, el?: string) => data.characters.find((c) => c.name === n && (!el || c.element === el))!;
const rows = (c: CharacterData) => talentRows(c, { normal: 10, skill: 10, burst: 10 });
const def = (c: CharacterData): BuildState => ({
  charId: c.id, level: 90, ascension: ascensionForLevel(90), constellation: 0, talents: { normal: 9, skill: 9, burst: 9 },
  weaponId: null, weaponLevel: 90, weaponAscension: 6, refinement: 1, artifacts: {}, effectState: {}, customBuffs: {},
});

describe("Stellar Glimmer (KQM Stellar Reaction Guide)", () => {
  it("Polestar multiplier: 0 hits ×1, 1 hit ×1.45, 12 hits ×2", () => {
    expect(polestarMultiplier(0)).toBe(1);
    expect(polestarMultiplier(1)).toBeCloseTo(1.45);
    expect(polestarMultiplier(12)).toBeCloseTo(2);
  });

  it("direct Stellar-Conduct uses Polestar multiplier, own bonuses, no DEF / regular DMG%", () => {
    const hit = { terms: [{ stat: "atk" as const, value: 1 }], flat: 0 };
    const stats = { atk_total: 1000, hp_total: 0, def_total: 0, eleMas: 0, critRate_: 0, critDMG_: 0, all_dmg_: 100 };
    const r0 = directSpecialDamage(hit, { stats, enemy: DEFAULT_ENEMY, element: "electro" }, "stellarconduct").nonCrit;
    expect(r0).toBeCloseTo(900); // 1000 × 1 × 0.9
    const r12 = directSpecialDamage(hit, { stats: { ...stats, polestar_hits: 12, stellar_dmg_: 50, stellarconduct_base_: 10 }, enemy: DEFAULT_ENEMY }, "stellarconduct").nonCrit;
    expect(r12).toBeCloseTo(1000 * 2 * 1.1 * 1.5 * 0.9);
  });

  it("Stellar Swirl reaction hits: 0.75 / 2 / 3 × level multiplier × 60 %", () => {
    const get = (k: string) => transformativeDamage(TRANSFORMATIVE.find((d) => d.key === k)!, { stats: { eleMas: 0 }, charLevel: 90, enemy: DEFAULT_ENEMY, swirlElement: "pyro" }).nonCrit;
    expect(get("stellarswirl_anemo")).toBeCloseTo(0.75 * 1446.8535 * 0.9 * 0.6, 0);
    expect(get("stellarswirl_vortex2")).toBeCloseTo(3 * 1446.8535 * 0.9 * 0.6, 0);
  });

  it("names and detects Stellar talent parts", () => {
    expect(altLabels("Coda at Dawn's Tolling Stellar-Conduct/Stellar Swirl DMG", 2)).toEqual([
      "Coda at Dawn's Tolling Stellar-Conduct DMG", "Coda at Dawn's Tolling Stellar Swirl DMG",
    ]);
    expect(altLabels("1-Hit Electro DMG/Stellar-Conduct DMG", 2)).toEqual(["1-Hit Electro DMG", "1-Hit Stellar-Conduct DMG"]);
    expect(altLabels("Low/High Plunge DMG", 2)).toEqual(["Low Plunge DMG", "High Plunge DMG"]);
    const odette = rows(byName("Odette"));
    expect(odette.find((r) => r.label === "Coda at Dawn's Tolling Stellar-Conduct DMG")?.special).toBe("stellarconduct");
    expect(odette.find((r) => r.label === "Coda at Dawn's Tolling Stellar Swirl DMG")?.special).toBe("stellarswirl");
    expect(rows(byName("Sandrone")).filter((r) => r.special).length).toBeGreaterThanOrEqual(6);
  });

  it("reads Stellar bonuses from texts", () => {
    expect(parseStatText("Triggering a Stellar Glimmer reaction increases their Stellar Glimmer reaction DMG dealt by 16% for 12s.")).toEqual({ stellar_dmg_: 16 });
    expect(parseStatText("their Stellar-Conduct and Stellar Swirl reaction DMG is increased by 16% for 5s.")).toEqual({ stellarconduct_dmg_: 16, stellarswirl_dmg_: 16 });
  });

  it("team with a linchpin gets Polestar Field and Stellar Jubilee base bonus", () => {
    const index = buildIndex(data);
    const team = evaluateTeam({ ...EMPTY_TEAM, members: [byName("Odette").id, byName("Danica").id, null, null] }, {}, def, data, index, new Map());
    const effects = team[0].teamEffects.map((e) => e.id);
    expect(effects.some((id) => id.startsWith("polestar:field"))).toBe(true);
    expect(team[0].result.stats.physical_res_).toBe(40);
    expect(team[0].result.stats.stellarconduct_base_).toBeGreaterThan(0);
    expect(team[0].result.stats.stellar_dmg_).toBeGreaterThan(0);
  });
});
