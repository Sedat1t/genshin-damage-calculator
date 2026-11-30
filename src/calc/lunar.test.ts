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

  it("Nefer: Veil of Falsehood (+8%/stack) and C1 (+60% EM Base DMG) on Phantasm Performance", () => {
    const hit = { terms: [{ stat: "eleMas" as const, value: 1 }], flat: 0 };
    const stats = { atk_total: 0, hp_total: 0, def_total: 0, eleMas: 1000, critRate_: 0, critDMG_: 0 };
    const plain = directSpecialDamage(hit, { stats, enemy: DEFAULT_ENEMY, tag: "phantasm" }, "lunarbloom").nonCrit;
    const veil = directSpecialDamage(hit, { stats: { ...stats, phantasm_mult_: 24 }, enemy: DEFAULT_ENEMY, tag: "phantasm" }, "lunarbloom").nonCrit;
    expect(veil / plain).toBeCloseTo(1.24);
    // C1: base 1000 + 600 -> ×1.6
    const c1 = directSpecialDamage(hit, { stats: { ...stats, phantasm_emBase_: 60 }, enemy: DEFAULT_ENEMY, tag: "phantasm" }, "lunarbloom").nonCrit;
    expect(c1 / plain).toBeCloseTo(1.6);
    // other rows are not affected
    expect(directSpecialDamage(hit, { stats: { ...stats, phantasm_mult_: 24 }, enemy: DEFAULT_ENEMY }, "lunarbloom").nonCrit).toBeCloseTo(plain);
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

import type { GameData } from "../model/types";
import { buildIndex, ascensionForLevel } from "../sources/goodFormat";
import { evaluateTeam, EMPTY_TEAM } from "./teamBuffs";
import { computeRotation, parseRotationText, EMPTY_ROTATION } from "./rotation";
import type { BuildState } from "./evaluateBuild";

describe("Nefer team (Moonsign, Phantasm Performance)", () => {
  const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, "utf8"));
  const data: GameData = { characters: chars, weapons: read("weapons.json"), sets: read("artifactSets.json"), monsters: read("monsters.json"), meta: read("meta.json") };
  const index = buildIndex(data);
  const id = (n: string) => chars.find((c) => c.name === n)!.id;
  const def = (c: CharacterData): BuildState => ({
    charId: c.id, level: 90, ascension: ascensionForLevel(90), constellation: 0, talents: { normal: 9, skill: 9, burst: 9 },
    weaponId: null, weaponLevel: 90, weaponAscension: 6, refinement: 1, artifacts: {}, effectState: {}, customBuffs: c.name === "Nahida" ? { eleMas: 800 } : {},
  });
  const team = evaluateTeam({ ...EMPTY_TEAM, members: [id("Nefer"), id("Lauma"), id("Nahida"), id("Aino")] }, {}, def, data, index, new Map());

  it("Ascendant Gleam: benediction base bonus, non-Moonsign team bonus, Lauma A1, Nefer A1", () => {
    const s = team[0].result.stats;
    expect(s.lunarbloom_base_).toBeGreaterThan(0);
    expect(s.lunar_dmg_).toBeGreaterThan(0); // Nahida's Moonsign team bonus
    expect(s.lunarbloom_critRate_).toBe(10);
    expect(s.lunarbloom_critDMG_).toBe(20);
    expect(team[0].teamEffects.some((e) => /Veil of Falsehood stacks – EM \+100/.test(e.label))).toBe(true);
  });

  it("KQM combo 'E 3[CD] E CD CQ CD' = 18 Shade hits (Lunar-Bloom) and both Burst hits", () => {
    const { steps } = parseRotationText("Nefer E 3[CD] E CD CQ CD", team);
    const r = computeRotation(team, { ...EMPTY_ROTATION, steps }, DEFAULT_ENEMY);
    const shades = r.steps[0].rows.filter((x) => /Shades/.test(x.row.label));
    expect(shades.reduce((a, x) => a + x.count, 0)).toBe(18);
    expect(shades.every((x) => x.special === "lunarbloom")).toBe(true);
    expect(r.steps[0].rows.filter((x) => x.row.talent === "burst").map((x) => x.row.label)).toEqual(["1-Hit DMG", "2-Hit DMG"]);
  });

  it("a single Moonsign character is only Nascent Gleam (no team bonus)", () => {
    const solo = evaluateTeam({ ...EMPTY_TEAM, members: [id("Nefer"), id("Nahida"), null, null] }, {}, def, data, index, new Map());
    expect(solo[0].result.stats.lunar_dmg_ ?? 0).toBe(0);
    expect(solo[0].result.stats.lunarbloom_critRate_ ?? 0).toBe(0);
  });
});
