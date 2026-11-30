import type { AttackType, CharacterData, Element } from "../model/types";
import type { LunarType } from "./damageFormula";

export type ScalingStat = "atk" | "hp" | "def" | "eleMas";

export interface Hit {
  /** Skalierungen dieses Treffers, Werte als Faktor (1.2 = 120 %) */
  terms: { stat: ScalingStat; value: number }[];
  flat: number;
  /** Element-Überschreibung aus dem Text (z. B. "Cryo + Physical" bei Freminet) */
  element?: Element;
}

export interface TalentRow {
  id: string;
  label: string;
  talent: "normal" | "skill" | "burst";
  attackType: AttackType;
  hits: Hit[];
  /** Hinweis, z. B. "pro Stack" – die Zeile zeigt dann den Schaden für 1 Einheit */
  note?: string;
  raw: string;
  /** damage that counts as Lunar-Bloom/-Charged/-Crystallize DMG (own formula, see directLunarDamage) */
  lunar?: LunarType;
}

/**
 * Talent parts that the game treats as Lunar DMG but whose label doesn't say so.
 * Sources: talent descriptions (lunaris) and the KQM guides (e.g. Nefer: "the damage dealt by the shade is
 * considered Lunar-Bloom DMG").
 */
const LUNAR_ROWS: Record<string, { talent: TalentRow["talent"]; label: RegExp; type: LunarType }[]> = {
  Lauma: [{ talent: "skill", label: /^2-Hit Hold DMG$/i, type: "lunarbloom" }],
  Nefer: [{ talent: "skill", label: /^Phantasm Performance .*\(Shades\)/i, type: "lunarbloom" }],
  Columbina: [{ talent: "normal", label: /^Moondew Cleanse/i, type: "lunarbloom" }],
  Flins: [{ talent: "burst", label: /Phase|Thunderous Symphony DMG$/i, type: "lunarcharged" }],
};

export function lunarTypeOf(charName: string, talent: TalentRow["talent"], label: string): LunarType | undefined {
  const fromLabel = label.match(/Lunar-(Bloom|Charged|Crystallize) DMG/i);
  if (fromLabel && !/bonus|increase/i.test(label)) return `lunar${fromLabel[1].toLowerCase()}` as LunarType;
  return LUNAR_ROWS[charName]?.find((r) => r.talent === talent && r.label.test(label))?.type;
}

const STAT_WORDS: [RegExp, ScalingStat][] = [
  [/max\s*hp|\bhp\b/i, "hp"],
  [/\bdef\b/i, "def"],
  [/elemental mastery|\bem\b/i, "eleMas"],
  [/\batk\b/i, "atk"],
];

const ELEMENT_WORDS: Record<string, Element> = {
  physical: "physical", cryo: "cryo", pyro: "pyro", hydro: "hydro", electro: "electro", anemo: "anemo", geo: "geo", dendro: "dendro",
};

/** Zeilen, die keinen Schaden beschreiben, obwohl "DMG" im Namen steht */
const NON_DAMAGE = /bonus|increase|absorption|interval|reduction|ratio|conversion|healing|duration|cd\b|cost|stamina|regenerat|heal\b|shield/i;

function parseTerm(s: string, inherit: ScalingStat | null): { term?: { stat: ScalingStat; value: number }; flat?: number; element?: Element; repeat: number; explicit: boolean } {
  let repeat = 1;
  const rep = s.match(/[x×*]\s*(\d+)\s*$/i);
  if (rep) {
    repeat = Number(rep[1]);
    s = s.slice(0, rep.index);
  }
  const pct = s.match(/(-?[\d.]+)\s*%/);
  if (!pct) {
    const flat = s.match(/^\s*(-?[\d.]+)\s*$/);
    return { flat: flat ? Number(flat[1]) : undefined, repeat, explicit: false };
  }
  const rest = s.slice((pct.index ?? 0) + pct[0].length);
  let stat: ScalingStat | null = null;
  for (const [re, st] of STAT_WORDS) if (re.test(rest)) { stat = st; break; }
  let element: Element | undefined;
  const ew = rest.trim().toLowerCase().split(/\s+/)[0];
  if (ELEMENT_WORDS[ew]) element = ELEMENT_WORDS[ew];
  return { term: { stat: stat ?? inherit ?? "atk", value: Number(pct[1]) / 100 }, element, repeat, explicit: stat !== null };
}

/** Zerlegt einen Ausdruck ohne "/"-Alternativen in Treffer. */
export function parseExpression(expr: string): { hits: Hit[]; note?: string } {
  let note: string | undefined;
  // Einheiten-Suffixe wie "/Stack", " per Paw", " each", "/Strike", " Per Verdant Dew"
  const unit = expr.match(/\s*(?:\/|\bper\b|\beach\b)\s*([A-Za-z][A-Za-z\s']*)$/i) ?? expr.match(/\s+(each)$/i);
  if (unit) {
    note = `per ${/^each$/i.test(unit[1] ?? "") ? "hit" : unit[1] ?? "unit"}`;
    expr = expr.slice(0, unit.index);
  }
  // "(A% ATK+B% EM)x2"
  const group = expr.match(/^\s*\((.*)\)\s*[x×*]\s*(\d+)\s*$/);
  if (group) {
    const inner = parseExpression(group[1]);
    const merged: Hit = { terms: inner.hits.flatMap((h) => h.terms), flat: inner.hits.reduce((a, h) => a + h.flat, 0) };
    return { hits: Array.from({ length: Number(group[2]) }, () => merged), note };
  }

  const parts = expr.split("+").map((p) => p.trim()).filter(Boolean);
  // Stat, den Terme ohne eigenen Stat erben (z. B. "82.1%+82.1% DEF" -> beide DEF)
  let inherit: ScalingStat | null = null;
  for (const p of parts) {
    const t = parseTerm(p, null);
    if (t.explicit && t.term) inherit = t.term.stat;
  }
  const parsed = parts.map((p) => parseTerm(p, inherit));
  const terms = parsed.filter((p) => p.term);
  const flat = parsed.reduce((a, p) => a + (p.flat ?? 0), 0);
  if (terms.length === 0) return { hits: [], note };

  const distinctStats = new Set(terms.map((t) => t.term!.stat));
  const hasElementSplit = terms.some((t) => t.element);
  // Unterschiedliche Stats ohne Elementangaben => ein Treffer mit mehreren Skalierungen (z. B. ATK + EM)
  if (distinctStats.size > 1 && !hasElementSplit) {
    const hit: Hit = { terms: terms.map((t) => t.term!), flat };
    const rep = Math.max(...terms.map((t) => t.repeat));
    return { hits: Array.from({ length: rep }, () => hit), note };
  }
  // Sonst: jeder Summand ist ein eigener Treffer (z. B. Kaeya "159.94%+212.42%")
  const hits: Hit[] = [];
  for (const t of terms) for (let i = 0; i < t.repeat; i++) hits.push({ terms: [t.term!], flat: 0, element: t.element });
  if (flat && hits.length) hits[0].flat += flat;
  return { hits, note };
}

function attackTypeFor(talent: "normal" | "skill" | "burst", label: string): AttackType {
  if (talent === "skill") return "skill";
  if (talent === "burst") return "burst";
  const l = label.toLowerCase();
  if (/plunge|plunging/.test(l)) return "plunging";
  if (/charged|aimed|charge level/.test(l)) return "charged";
  return "normal";
}

/** Erzeugt alle Schadenszeilen eines Charakters für die gegebenen (effektiven) Talentlevel. */
export function talentRows(c: CharacterData, levels: { normal: number; skill: number; burst: number }): TalentRow[] {
  const rows: TalentRow[] = [];
  for (const talent of ["normal", "skill", "burst"] as const) {
    const sk = c.skills[talent];
    if (!sk) continue;
    const lvl = Math.max(1, Math.min(15, levels[talent]));
    for (const [label, values] of Object.entries(sk.multipliers)) {
      if (!/dmg/i.test(label) || NON_DAMAGE.test(label)) continue;
      const raw = values[lvl - 1] ?? values.at(-1) ?? "";
      if (!raw.includes("%")) continue;

      // "/"-Alternativen (Low/High Plunge, Clorinde-Varianten), aber nicht "/Stack" o. Ä.
      const alts = raw.split(/\/(?=\s*[\d(.-])/);
      const labelParts = label.split("/");
      alts.forEach((alt, i) => {
        let altLabel = label;
        if (alts.length > 1) {
          if (labelParts.length === alts.length) {
            // "Low/High Plunge DMG" -> "Low Plunge DMG", "High Plunge DMG"
            const suffix = labelParts.at(-1)!.replace(/^\S+/, "");
            altLabel = i === alts.length - 1 ? labelParts[i] : `${labelParts[i]}${suffix}`;
          } else altLabel = `${label} (${i + 1})`;
        }
        const { hits, note } = parseExpression(alt);
        if (!hits.length) return;
        rows.push({
          id: `${talent}:${label}:${i}`,
          label: altLabel.trim(),
          talent,
          attackType: attackTypeFor(talent, altLabel),
          hits,
          note,
          raw: alt,
          lunar: lunarTypeOf(c.name, talent, label),
        });
      });
    }
  }
  return rows;
}

/** Standard-Element eines Angriffs: Normal-/Aufgeladen/Sturz physisch (außer Katalysator, voll aufgeladene Bogenschüsse, Infusion). */
export function defaultElement(row: TalentRow, char: CharacterData, charEl: Element, infusion: Element | "none"): Element {
  const hitEl = row.hits.find((h) => h.element)?.element;
  if (hitEl) return hitEl;
  if (row.talent !== "normal") return charEl;
  if (char.weapon === "WEAPON_CATALYST") return charEl;
  if (char.weapon === "WEAPON_BOW" && /charge level|fully-charged|fully charged/i.test(row.label)) return charEl;
  if (infusion !== "none") return infusion;
  return "physical";
}

/** +3 Talentlevel durch C3/C5: liest aus dem Konstellationstext, welches Talent erhöht wird. */
export function constellationTalentBoost(c: CharacterData, cons: number): { normal: number; skill: number; burst: number } {
  const boost = { normal: 0, skill: 0, burst: 0 };
  for (const idx of [2, 4]) {
    if (cons < idx + 1) continue;
    const d = c.constellations[idx]?.description ?? "";
    const m = d.match(/Increases the Level of (.+?) by 3/i);
    if (!m) continue;
    const name = m[1].trim();
    for (const t of ["normal", "skill", "burst"] as const) {
      if (c.skills[t]?.name && name.includes(c.skills[t]!.name)) boost[t] = 3;
    }
  }
  return boost;
}
