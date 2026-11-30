import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CharacterData, GameData } from "../model/types";
import { buildIndex, ascensionForLevel } from "../sources/goodFormat";
import { evaluateTeam, EMPTY_TEAM } from "./teamBuffs";
import { computeRotation, memberRows, migrateRotation, parseRotationText, EMPTY_ROTATION, type RotationStep } from "./rotation";
import { DEFAULT_ENEMY, TRANSFORMATIVE, transformativeDamage } from "./damageFormula";
import type { BuildState } from "./evaluateBuild";

const read = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, "utf8"));
const data: GameData = {
  characters: read("characters.json"), weapons: read("weapons.json"), sets: read("artifactSets.json"),
  monsters: read("monsters.json"), meta: read("meta.json"),
};
const index = buildIndex(data);
const byName = (n: string) => data.characters.find((c) => c.name === n)!;
const def = (c: CharacterData): BuildState => ({
  charId: c.id, level: 90, ascension: ascensionForLevel(90), constellation: 0,
  talents: { normal: 10, skill: 10, burst: 10 }, weaponId: null, weaponLevel: 90, weaponAscension: 6, refinement: 1,
  artifacts: {}, effectState: {}, customBuffs: {},
});

describe("Team", () => {
  const ids = ["Hu Tao", "Bennett", "Xiangling", "Furina"].map((n) => byName(n).id);
  const team = { ...EMPTY_TEAM, members: ids };
  const members = evaluateTeam(team, {}, def, data, index, new Map());

  it("Pyro-Resonanz und Bennett-Buff erhöhen Hu Taos ATK", () => {
    const hu = members[0];
    expect(hu.teamEffects.some((e) => e.id === "res:pyro")).toBe(true);
    const bennett = hu.teamEffects.find((e) => e.sourceName === "Bennett")!;
    // Bennett-Basis-ATK ohne Waffe ≈ 191 auf Lv. 90, Ratio 100,8 % auf Talentstufe 10
    expect(bennett.stats.atk).toBeGreaterThan(150);
    const own = hu.result.ownStats.atk_total;
    expect(hu.result.stats.atk_total).toBeGreaterThan(own * 1.2);
  });

  it("Furina-Buff: DMG + 300 Fanfare × Ratio", () => {
    const furinaBuff = members[0].teamEffects.find((e) => e.sourceName === "Furina")!;
    expect(furinaBuff.stats.all_dmg_).toBeGreaterThan(50);
  });

  it("Alle Charaktere haben einen Aufstiegswert auf Lv. 90", () => {
    const missing = data.characters.filter((c) => c.ascensionStat && !c.stats.find((r) => r[0] === 90)?.[5]);
    expect(missing.map((c) => c.name)).toEqual([]);
  });

  it("Nahida-Buff nutzt die höchste Team-EM", () => {
    const nahidaTeam = evaluateTeam({ ...EMPTY_TEAM, members: [byName("Alhaitham").id, byName("Nahida").id, null, null] }, {}, def, data, index, new Map());
    const buff = nahidaTeam[0].teamEffects.find((e) => e.sourceName === "Nahida")!;
    expect(buff.stats.eleMas).toBeCloseTo(0.25 * 115, 0);
  });

  it("Unveröffentlichte Charaktere haben Werte und Talente", () => {
    const beta = data.characters.filter((c) => c.unreleased);
    for (const c of beta) {
      expect(c.stats.find((r) => r[0] === 90)?.[3]).toBeGreaterThan(0);
      expect(memberRows({ slot: 0, char: c, build: def(c) } as never).length).toBeGreaterThan(0);
    }
  });

  it("Lauma: Pale Hymn erhöht Bloom/Hyperbloom flach, Fertigkeit senkt Dendro/Hydro-RES", () => {
    const team = evaluateTeam({ ...EMPTY_TEAM, members: [byName("Nahida").id, byName("Lauma").id, null, null] }, {}, def, data, index, new Map());
    const nahida = team[0];
    const pale = nahida.teamEffects.find((e) => e.sourceName === "Lauma" && e.stats.bloom_dmgInc)!;
    const laumaEm = team[1].result.ownStats.eleMas;
    expect(pale.stats.bloom_dmgInc).toBeCloseTo(laumaEm * 4.9997, 0);
    expect(nahida.result.stats.dendro_res_).toBe(25);
    const bloom = TRANSFORMATIVE.find((d) => d.key === "bloom")!;
    const ctx = { charLevel: 90, enemy: DEFAULT_ENEMY, swirlElement: "pyro" as const };
    const withBuff = transformativeDamage(bloom, { ...ctx, stats: nahida.result.stats }).nonCrit;
    const without = transformativeDamage(bloom, { ...ctx, stats: { ...nahida.result.stats, bloom_dmgInc: 0 } }).nonCrit;
    expect(withBuff).toBeGreaterThan(without);
  });

  it("Gegnerdaten enthalten RES und HP", () => {
    const m = data.monsters.find((x) => x.name === "Ruin Scout")!;
    expect(m.res.physical).toBe(50);
    expect(m.hp[89]).toBeGreaterThan(0);
  });
});

describe("Rotation v2 (steps, timeline, buff windows, reactions, energy)", () => {
  const team = evaluateTeam({ ...EMPTY_TEAM, members: ["Hu Tao", "Bennett", "Xingqiu", "Kaedehara Kazuha"].map((n) => byName(n).id) }, {}, def, data, index, new Map());
  const step = (slot: number, inputs: string, extra: Partial<RotationStep> = {}): RotationStep => ({ id: `${slot}${inputs}${Math.random()}`, slot, inputs, reaction: "none", share: 100, ...extra });
  const enemy = { ...DEFAULT_ENEMY, hp: 1_000_000 };

  it("parses text into steps and estimates durations", () => {
    const { steps, unknown } = parseRotationText("Bennett EQ > Kazuha tEP > Hu Tao E 3[N2C] Q > Nobody E", team);
    expect(steps.map((s) => [s.slot, s.inputs])).toEqual([[1, "EQ"], [3, "tEP"], [0, "E 3[N2C] Q"]]);
    expect(unknown).toEqual(["Nobody E"]);
    const r = computeRotation(team, { ...EMPTY_ROTATION, steps }, enemy);
    expect(r.computedLength).toBeGreaterThan(5);
    expect(r.dps).toBeCloseTo(r.total / r.computedLength);
    expect(r.timeToKill).toBeCloseTo(1_000_000 / r.dps);
  });

  it("Bennett's Burst only buffs hits inside its 12 s window", () => {
    const inside = computeRotation(team, { ...EMPTY_ROTATION, steps: [step(1, "Q"), step(0, "N1")] }, enemy);
    const outside = computeRotation(team, { ...EMPTY_ROTATION, steps: [step(1, "Q"), step(2, "N1", { duration: 15 }), step(0, "N1")] }, enemy);
    const huInside = inside.steps[1].total;
    const huOutside = outside.steps[2].total;
    expect(inside.windows.some((w) => w.effect.sourceName === "Bennett" && w.end - w.start === 12)).toBe(true);
    expect(huInside).toBeGreaterThan(huOutside * 1.05);
  });

  it("reaction share mixes reacted and unreacted hits", () => {
    const run = (share: number) => computeRotation(team, { ...EMPTY_ROTATION, steps: [step(0, "E N1", { reaction: "vaporize", share })] }, enemy).total;
    const none = run(0), half = run(50), all = run(100);
    expect(all).toBeGreaterThan(none);
    expect(half).toBeCloseTo((none + all) / 2, 0);
  });

  it("energy: particles from Skills, catcher on field, required ER", () => {
    const r = computeRotation(team, { ...EMPTY_ROTATION, steps: [step(1, "EQ"), step(0, "E N1"), step(1, "E"), step(0, "Q")] }, enemy);
    const bennett = r.energy.find((e) => e.slot === 1)!;
    const hu = r.energy.find((e) => e.slot === 0)!;
    expect(bennett.bursts).toBe(1);
    expect(hu.raw).toBeGreaterThan(0); // Bennett's Pyro particles also feed Hu Tao (same element)
    expect(bennett.requiredER).toBeGreaterThan(100);
  });

  it("cast-only Burst (Lauma) is a valid step with 0 damage", () => {
    const t2 = evaluateTeam({ ...EMPTY_TEAM, members: [byName("Lauma").id, null, null, null] }, {}, def, data, index, new Map());
    const r = computeRotation(t2, { ...EMPTY_ROTATION, steps: [step(0, "Q")] }, enemy);
    expect(r.steps[0].rows[0].row.castOnly).toBe(true);
    expect(r.total).toBe(0);
  });

  it("migrates rotations from the first version", () => {
    const m = migrateRotation({ duration: 20, swirlElement: "hydro", actions: [{ slot: 0, kind: "talent", rowId: "skill:x:0", reaction: "melt", count: 3 }, { slot: 1, kind: "transformative", reactionKey: "swirl", reaction: "none", count: 2 }] });
    expect(m.version).toBe(2);
    expect(m.steps[0]).toMatchObject({ slot: 0, reaction: "melt", extra: ["skill:x:0"], counts: { "skill:x:0": 3 } });
    expect(m.reactions[0]).toMatchObject({ reactionKey: "swirl", count: 2 });
    expect(m.lengthOverride).toBe(20);
  });
});
