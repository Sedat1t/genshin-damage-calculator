import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CharacterData, GameData } from "../model/types";
import { buildIndex, ascensionForLevel } from "../sources/goodFormat";
import { evaluateTeam, EMPTY_TEAM } from "./teamBuffs";
import { computeRotation, memberRows } from "./rotation";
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

  it("Rotation summiert Schaden und DPS", () => {
    const row = memberRows(members[0]).find((r) => r.talent === "normal")!;
    const r = computeRotation(members, {
      duration: 10, swirlElement: "pyro",
      actions: [{ id: "x", slot: 0, kind: "talent", rowId: row.id, reaction: "none", count: 4 }],
    }, { ...DEFAULT_ENEMY, hp: 1_000_000 });
    expect(r.total).toBeCloseTo(r.actions[0].perUse * 4);
    expect(r.dps).toBeCloseTo(r.total / 10);
    expect(r.timeToKill).toBeCloseTo(1_000_000 / r.dps);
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

describe("Rotation with cast-only actions", () => {
  it("counts as a valid action with 0 damage", () => {
    const team = evaluateTeam({ ...EMPTY_TEAM, members: [byName("Lauma").id, null, null, null] }, {}, def, data, index, new Map());
    const cast = memberRows(team[0]).find((r) => r.castOnly)!;
    const r = computeRotation(team, { duration: 10, swirlElement: "pyro", actions: [{ id: "q", slot: 0, kind: "talent", rowId: cast.id, reaction: "none", count: 1 }] }, DEFAULT_ENEMY);
    expect(r.actions[0].valid).toBe(true);
    expect(r.total).toBe(0);
  });
});
