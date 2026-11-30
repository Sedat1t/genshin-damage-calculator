import { describe, expect, it } from "vitest";
import { parseExpression } from "./talentMultipliers";
import { defMultiplier, resMultiplier, hitDamage, ampMultiplier } from "./damageFormula";
import { parseStatText } from "./setAndWeaponEffects";
import { parseGood, toGoodKey } from "../sources/goodFormat";
import { mainStatValue } from "../model/statKeys";

describe("parseExpression", () => {
  it("einfacher ATK-Multiplikator", () => {
    expect(parseExpression("48.39%").hits).toEqual([{ terms: [{ stat: "atk", value: 0.4839 }], flat: 0, element: undefined }]);
  });
  it("mehrere Treffer und Wiederholung", () => {
    expect(parseExpression("159.94%+212.42%").hits).toHaveLength(2);
    expect(parseExpression("60.57%x3").hits).toHaveLength(3);
    expect(parseExpression("222.3%x2+119.7%x2").hits).toHaveLength(4);
  });
  it("gemischte Skalierung = ein Treffer", () => {
    const h = parseExpression("245.1% ATK+490.2% Elemental Mastery").hits;
    expect(h).toHaveLength(1);
    expect(h[0].terms.map((t) => t.stat)).toEqual(["atk", "eleMas"]);
  });
  it("Gruppe mit Wiederholung", () => {
    const h = parseExpression("(159.6% ATK+319.2% Elemental Mastery)x2").hits;
    expect(h).toHaveLength(2);
    expect(h[0].terms).toHaveLength(2);
  });
  it("HP/DEF und Einheiten", () => {
    expect(parseExpression("11.41% Max HP").hits[0].terms[0].stat).toBe("hp");
    expect(parseExpression("82.1%+82.1% DEF").hits.map((h) => h.terms[0].stat)).toEqual(["def", "def"]);
    const r = parseExpression("1.5%Max HP/Stack");
    expect(r.hits[0].terms[0]).toEqual({ stat: "hp", value: 0.015 });
    expect(r.note).toBe("per Stack");
  });
  it("Element pro Treffer", () => {
    const h = parseExpression("238.07% Cryo + 115.63% Physical").hits;
    expect(h.map((x) => x.element)).toEqual(["cryo", "physical"]);
  });
});

describe("Formeln", () => {
  it("DEF-Multiplikator Lv90 vs Lv90 = 0.5", () => {
    expect(defMultiplier(90, 5 * 90 + 500, 0, 0)).toBeCloseTo(0.5);
  });
  it("RES-Multiplikator", () => {
    expect(resMultiplier(10)).toBeCloseTo(0.9);
    expect(resMultiplier(-20)).toBeCloseTo(1.1);
    expect(resMultiplier(100)).toBeCloseTo(0.2);
  });
  it("Verdampfen Hydro mit 0 EM = 2.0", () => {
    expect(ampMultiplier("vaporize", "hydro", 0, {})).toBeCloseTo(2);
    expect(ampMultiplier("vaporize", "cryo", 0, {})).toBeNull();
  });
  it("Gesamter Treffer", () => {
    const r = hitDamage(
      { terms: [{ stat: "atk", value: 1 }], flat: 0 },
      {
        stats: { atk_total: 2000, hp_total: 0, def_total: 0, critRate_: 50, critDMG_: 100, pyro_dmg_: 50 },
        charLevel: 90, enemy: { level: 90, res: { pyro: 10 } }, attackType: "skill", element: "pyro", reaction: "none",
      },
    );
    // 2000 * 1.5 * 0.5 * 0.9 = 1350
    expect(r.nonCrit).toBeCloseTo(1350);
    expect(r.crit).toBeCloseTo(2700);
    expect(r.avg).toBeCloseTo(2025);
  });
});

describe("Base DMG Multiplier (KQM)", () => {
  it("scales only the talent part, not flat DMG", () => {
    const ctx = {
      charLevel: 90, enemy: { level: 90, res: { hydro: 0 } }, attackType: "skill" as const, element: "hydro" as const, reaction: "none" as const,
    };
    const hit = { terms: [{ stat: "atk" as const, value: 1 }], flat: 0 };
    const base = { atk_total: 1000, hp_total: 0, def_total: 0, critRate_: 0, critDMG_: 0 };
    const plain = hitDamage(hit, { ...ctx, stats: base }).nonCrit;
    const boosted = hitDamage(hit, { ...ctx, stats: { ...base, skill_baseMult_: 50 } }).nonCrit;
    const withFlat = hitDamage(hit, { ...ctx, stats: { ...base, skill_baseMult_: 50, skill_dmgInc: 500 } }).nonCrit;
    expect(boosted / plain).toBeCloseTo(1.5);
    // (1000 × 1.5 + 500) vs 1000
    expect(withFlat / plain).toBeCloseTo(2);
  });
});

describe("GOOD import", () => {
  it("turns numeric and duplicate ids into unique strings", () => {
    const art = { setKey: "GoldenTroupe", slotKey: "sands", level: 20, rarity: 5, mainStatKey: "hp_", location: "", substats: [] };
    const g = parseGood(JSON.stringify({ format: "GOOD", version: 2, source: "t", artifacts: [{ ...art, id: 7 }, { ...art, id: 7 }, { ...art }] }));
    const ids = g.artifacts!.map((a) => a.id);
    expect(ids.every((id) => typeof id === "string")).toBe(true);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe("7");
  });
});

describe("Hilfsfunktionen", () => {
  it("GOOD-Schlüssel", () => {
    expect(toGoodKey("Wolf's Gravestone")).toBe("WolfsGravestone");
    expect(toGoodKey('"The Catch"')).toBe("TheCatch");
    expect(toGoodKey("Primordial Jade Winged-Spear")).toBe("PrimordialJadeWingedSpear");
    expect(toGoodKey("Night of the Sky's Unveiling")).toBe("NightOfTheSkysUnveiling");
  });
  it("Hauptwerte", () => {
    expect(mainStatValue("critRate_", 5, 20)).toBeCloseTo(31.1);
    expect(mainStatValue("pyro_dmg_", 5, 20)).toBeCloseTo(46.6);
    expect(mainStatValue("hp", 5, 0)).toBe(717);
  });
  it("Text-Effekte", () => {
    expect(parseStatText("ATK +18%.")).toEqual({ atk_: 18 });
    expect(parseStatText("Normal and Charged Attack DMG +15%")).toEqual({ normal_dmg_: 15, charged_dmg_: 15 });
    expect(parseStatText("Increases Elemental Burst DMG by 16% and Elemental Burst CRIT Rate by 6%.")).toEqual({ burst_dmg_: 16, burst_critRate_: 6 });
    expect(parseStatText("Gain a 12% Elemental DMG Bonus for all elements")).toEqual({ elemental_dmg_: 12 });
    expect(parseStatText("Max HP increased by 1,000.")).toEqual({ hp: 1000 });
    expect(parseStatText("the equipping character's Max HP will be increased by 14% for 6s.")).toEqual({ hp_: 14 });
  });
});

import { readFileSync as readFile2 } from "node:fs";
import { talentRows } from "./talentMultipliers";
describe("Damage rows without 'DMG' in the label", () => {
  const chars = JSON.parse(readFile2("public/data/characters.json", "utf8"));
  const rowsOf = (n: string) => talentRows(chars.find((c: { name: string }) => c.name === n), { normal: 10, skill: 10, burst: 10 }).map((r) => r.label);
  it("includes aimed shots, charged attacks, DoTs and Equitable Judgment", () => {
    expect(rowsOf("Amber")).toEqual(expect.arrayContaining(["Aimed Shot", "Fully-Charged Aimed Shot"]));
    expect(rowsOf("Hu Tao")).toContain("Charged Attack");
    expect(rowsOf("Diluc")).toContain("DoT");
    expect(rowsOf("Neuvillette")).toContain("Charged Attack: Equitable Judgment");
    expect(rowsOf("Amber")).not.toContain("Inherited HP");
  });
});
