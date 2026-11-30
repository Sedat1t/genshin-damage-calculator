import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CharacterData } from "../model/types";
import { parseKqmActions, inputsToRows, matchingRotations, type KqmData } from "./kqmGuides";
import { talentRows } from "../calc/talentMultipliers";

const chars: CharacterData[] = JSON.parse(readFileSync("public/data/characters.json", "utf8"));
const kqm: KqmData = JSON.parse(readFileSync("public/data/kqm.json", "utf8"));
const byName = (n: string) => chars.find((c) => c.name === n)!;
const rows = (n: string) => talentRows(byName(n), { normal: 10, skill: 10, burst: 10 });

describe("KQM notation", () => {
  it("parses combined inputs", () => {
    expect(parseKqmActions("tEPQ")).toMatchObject({ skillTap: 1, plunge: 1, burst: 1 });
    expect(parseKqmActions("hED")).toMatchObject({ skillHold: 1 });
    expect(parseKqmActions("C E C Q")).toMatchObject({ charged: 2, skillTap: 1, burst: 1 });
    expect(parseKqmActions("N2CD N2C").combos).toEqual({ 2: 2 });
    expect(parseKqmActions("N2CD N2C").charged).toBe(2);
  });
  it("handles repeat groups, ranges and comments", () => {
    expect(parseKqmActions("2[C]").charged).toBe(2);
    expect(parseKqmActions("3[hE] Q").skillHold).toBe(3);
    expect(parseKqmActions("1–2[E]").skillTap).toBe(1);
    expect(parseKqmActions("2[ECP ECP sQ] 2[CP]")).toMatchObject({ skillTap: 4, charged: 6, plunge: 6, burst: 2 });
    expect(parseKqmActions("hE combo First rotation only").skillHold).toBe(1);
  });
  it("maps inputs to talent rows", () => {
    const r = inputsToRows(parseKqmActions("N3 Q"), rows("Hu Tao"));
    expect(r.actions).toHaveLength(4);
    expect(r.unmapped).toEqual([]);
  });
});

describe("KQM data", () => {
  it("has guide links for most characters", () => {
    expect(Object.keys(kqm.guides).length).toBeGreaterThan(100);
    expect(kqm.guides[byName("Furina").id].quick).toMatch(/keqingmains\.com\/q\/furina-quickguide/);
  });
  it("finds Neuvillette/Furina/Kazuha rotations", () => {
    const team = ["Neuvillette", "Furina", "Kaedehara Kazuha", "Xilonen"].map((n) => byName(n).id);
    const m = matchingRotations(kqm, team);
    expect(m.length).toBeGreaterThan(0);
    expect(m[0].overlap).toBe(4);
  });
  it("almost every step maps to at least one talent row", () => {
    let steps = 0, mapped = 0;
    for (const rot of kqm.rotations) for (const s of rot.steps) {
      const c = chars.find((x) => x.id === s.charId)!;
      const inp = parseKqmActions(s.actions);
      const total = inp.skillTap + inp.skillHold + inp.burst + inp.charged + inp.plunge + Object.keys(inp.combos).length;
      if (!total) continue;
      steps++;
      if (inputsToRows(inp, talentRows(c, { normal: 10, skill: 10, burst: 10 })).actions.length) mapped++;
    }
    expect(mapped / steps).toBeGreaterThan(0.95);
  });
});

import { buildFor, erLowerBound, statKeysFromText } from "./kqmGuides";

describe("KQM build recommendations", () => {
  it("reads main stat keywords", () => {
    expect(statKeysFromText("HP% > Hydro DMG Bonus")).toEqual(["hp_", "hydro_dmg_"]);
    expect(statKeysFromText("ATK%, Energy Recharge* or Elemental Mastery**")).toEqual(["atk_", "enerRech_", "eleMas"]);
    expect(statKeysFromText("CRIT Rate or CRIT DMG")).toEqual(["critRate_", "critDMG_"]);
  });
  it("parses ER requirement lower bounds", () => {
    expect(erLowerBound("180–210%")).toBe(180);
    expect(erLowerBound("200%+")).toBe(200);
  });
  it("has Furina's build with weapons and sets matched to game data", () => {
    const b = buildFor(kqm, byName("Furina").id)!;
    expect(b.talentPriority?.[0]).toMatch(/Burst/);
    expect(b.weapons?.[0].name).toMatch(/Splendor/);
    expect(b.weapons?.[0].ids.length).toBeGreaterThan(0);
    expect(b.sets?.[0].name).toMatch(/Golden Troupe/);
    expect(b.er?.length).toBeGreaterThan(0);
  });
  it("matches most weapon and set rows to game data", () => {
    const rows = Object.values(kqm.builds!).flatMap((b) => [...(b.weapons ?? []), ...(b.sets ?? [])]);
    expect(rows.filter((r) => r.ids.length).length / rows.length).toBeGreaterThan(0.9);
  });
});

describe("Talents without damage (cast-only actions)", () => {
  it("Lauma's Burst exists as a cast action and KQM 'Q' maps to it", () => {
    const lauma = rows("Lauma");
    const cast = lauma.find((r) => r.talent === "burst");
    expect(cast?.castOnly).toBe(true);
    expect(cast?.hits).toHaveLength(0);
    const mapped = inputsToRows(parseKqmActions("EQ"), lauma);
    expect(mapped.unmapped).toEqual([]);
    expect(mapped.actions.map((a) => a.rowId)).toContain(cast!.id);
  });
  it("talents with damage get no extra cast action", () => {
    expect(rows("Furina").some((r) => r.castOnly)).toBe(false);
  });
});
