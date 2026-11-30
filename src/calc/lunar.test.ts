import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CharacterData } from "../model/types";
import { DEFAULT_ENEMY, TRANSFORMATIVE, directSpecialDamage, levelMultiplier, transformativeDamage } from "./damageFormula";
import { talentRows } from "./talentMultipliers";
import { parseStatText } from "./setAndWeaponEffects";

const chars: CharacterData[] = JSON.parse(readFileSync("public/data/characters.json", "utf8"));
const rows = (n: string) => talentRows(chars.find((c) => c.name === n)!, { normal: 10, skill: 10, burst: 10 });

describe("Lunar damage (KQM Lunar Reaction Guide)", () => {
  it("direct Lunar-Bloom: (stat × mult × (1 + 6·EM/(EM+2000) + bonus) + flat) × RES, no DEF", () => {
    const hit = { terms: [{ stat: "eleMas" as const, value: 1 }], flat: 0 };
    const stats = { atk_total: 0, hp_total: 0, def_total: 0, eleMas: 1000, critRate_: 0, critDMG_: 0 };
    // 1000 × (1 + 2) × 0.9 = 2700
    expect(directSpecialDamage(hit, { stats, enemy: DEFAULT_ENEMY }, "lunarbloom").nonCrit).toBeCloseTo(2700);
    // flat bonus (Lauma's Pale Hymn) and reaction bonus
    const buffed = { ...stats, lunarbloom_dmgInc: 1000, lunar_dmg_: 100 };
    // (1000 × (1 + 2 + 1) + 1000) × 0.9 = 4500
    expect(directSpecialDamage(hit, { stats: buffed, enemy: DEFAULT_ENEMY }, "lunarbloom").nonCrit).toBeCloseTo(4500);
    // regular DMG bonus must not count
    expect(directSpecialDamage(hit, { stats: { ...stats, all_dmg_: 100, dendro_dmg_: 50 }, enemy: DEFAULT_ENEMY }, "lunarbloom").nonCrit).toBeCloseTo(2700);
    // Lunar-Charged ×3, Lunar-Crystallize ×1.6
    expect(directSpecialDamage(hit, { stats, enemy: DEFAULT_ENEMY }, "lunarcharged").nonCrit).toBeCloseTo(8100);
    expect(directSpecialDamage(hit, { stats, enemy: DEFAULT_ENEMY }, "lunarcrystallize").nonCrit).toBeCloseTo(4320);
  });

  it("reaction Lunar-Charged: 3 × level mult × … × 60 % for the highest contributor", () => {
    const lc = TRANSFORMATIVE.find((d) => d.key === "lunarcharged")!;
    const r = transformativeDamage(lc, { stats: { eleMas: 0 }, charLevel: 90, enemy: DEFAULT_ENEMY, swirlElement: "pyro" });
    expect(r.nonCrit).toBeCloseTo(3 * 1446.8535 * 0.9 * 0.6, 0);
  });

  it("level multipliers above 90", () => {
    expect(levelMultiplier(95)).toEqual({ value: 1561.47, estimated: false });
    expect(levelMultiplier(100)).toEqual({ value: 1674.81, estimated: false });
    expect(levelMultiplier(92).estimated).toBe(true);
  });

  it("detects talent parts that count as Lunar DMG", () => {
    expect(rows("Lauma").find((r) => r.label === "2-Hit Hold DMG")?.special).toBe("lunarbloom");
    expect(rows("Lauma").find((r) => r.label === "Press DMG")?.special).toBeUndefined();
    expect(rows("Nefer").filter((r) => r.special === "lunarbloom").map((r) => r.label).every((l) => /Shades/.test(l))).toBe(true);
    expect(rows("Nefer").some((r) => r.special === "lunarbloom")).toBe(true);
    expect(rows("Columbina").find((r) => /Moondew/.test(r.label))?.special).toBe("lunarbloom");
    expect(rows("Columbina").find((r) => /Lunar-Crystallize/.test(r.label))?.special).toBe("lunarcrystallize");
    expect(rows("Flins").find((r) => /Final Phase/.test(r.label))?.special).toBe("lunarcharged");
  });

  it("reads Lunar bonuses from weapon/set texts", () => {
    expect(parseStatText("Bloom DMG is increased by 48%, and Lunar-Bloom DMG is increased by 12%.")).toEqual({ bloom_dmg_: 48, lunarbloom_dmg_: 12 });
    expect(parseStatText("When the equipping character is off-field, Lunar Reaction DMG is increased by 20%.")).toEqual({ lunar_dmg_: 20 });
  });
});
