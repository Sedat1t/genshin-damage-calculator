import type { AttackType, CharacterData, Element } from "../model/types";
import type { SpecialDmgType } from "./damageFormula";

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
  /** "passive": extra hits from passive talents (e.g. Yae Miko's Stellar-Conduct strike) */
  talent: "normal" | "skill" | "burst" | "passive";
  attackType: AttackType;
  hits: Hit[];
  /** Hinweis, z. B. "pro Stack" – die Zeile zeigt dann den Schaden für 1 Einheit */
  note?: string;
  raw: string;
  /** damage that counts as Lunar / Stellar DMG (own formula, see directSpecialDamage) */
  special?: SpecialDmgType;
  /** extra reaction bonus in % that only applies to this row (e.g. Wriothesley: +30% Stellar-Conduct) */
  bonus?: number;
  /** a talent use without own damage (e.g. Lauma's Burst) – lets rotations contain it */
  castOnly?: boolean;
}

/**
 * Talent parts with own buffs (stats "<tag>_mult_" = DMG ×(1+x%), "<tag>_emBase_" = +x% EM to the Base DMG of
 * each Lunar hit), e.g. Nefer's Veil of Falsehood (+8% Phantasm Performance DMG per stack) and her C1.
 */
export function rowTag(row: Pick<TalentRow, "label">): string | undefined {
  return /Phantasm Performance/i.test(row.label) ? "phantasm" : undefined;
}

/**
 * Talent parts that the game treats as Lunar DMG but whose label doesn't say so.
 * Sources: talent descriptions (lunaris) and the KQM guides (e.g. Nefer: "the damage dealt by the shade is
 * considered Lunar-Bloom DMG").
 */
const SPECIAL_ROWS: Record<string, { talent: TalentRow["talent"]; label: RegExp; type: SpecialDmgType }[]> = {
  Lauma: [{ talent: "skill", label: /^2-Hit Hold DMG$/i, type: "lunarbloom" }],
  Nefer: [{ talent: "skill", label: /^Phantasm Performance .*\(Shades\)/i, type: "lunarbloom" }],
  Columbina: [{ talent: "normal", label: /^Moondew Cleanse/i, type: "lunarbloom" }],
  Flins: [{ talent: "burst", label: /Phase|Thunderous Symphony DMG$/i, type: "lunarcharged" }],
};

export function specialTypeOf(charName: string, talent: TalentRow["talent"], label: string): SpecialDmgType | undefined {
  if (/bonus|increase/i.test(label)) return undefined;
  const lunar = label.match(/Lunar-(Bloom|Charged|Crystallize) DMG/i);
  if (lunar) return `lunar${lunar[1].toLowerCase()}` as SpecialDmgType;
  if (/Stellar-Conduct\b.*DMG/i.test(label)) return "stellarconduct";
  if (/Stellar Swirl\b.*DMG/i.test(label)) return "stellarswirl";
  return SPECIAL_ROWS[charName]?.find((r) => r.talent === talent && r.label.test(label))?.type;
}

/**
 * Names for "/"-alternatives in a label:
 * "Low/High Plunge DMG"                          -> "Low Plunge DMG", "High Plunge DMG"
 * "Coda … Stellar-Conduct/Stellar Swirl DMG"      -> "Coda … Stellar-Conduct DMG", "Coda … Stellar Swirl DMG"
 * "1-Hit Electro DMG/Stellar-Conduct DMG"         -> "1-Hit Electro DMG", "1-Hit Stellar-Conduct DMG"
 */
export function altLabels(label: string, n: number): string[] {
  const parts = label.split("/");
  if (parts.length !== n) return Array.from({ length: n }, (_, i) => `${label} (${i + 1})`);
  const stellar = label.match(/^(.*?)\s*(Stellar-Conduct|Stellar Swirl)\/(Stellar-Conduct|Stellar Swirl)( DMG.*)$/i);
  if (stellar) return [`${stellar[1]} ${stellar[2]}${stellar[4]}`.trim(), `${stellar[1]} ${stellar[3]}${stellar[4]}`.trim()];
  if (/DMG$/i.test(parts[0])) {
    // full names on both sides: keep the leading "1-Hit" of the first part for the others
    const lead = parts[0].match(/^(\d+-Hit)\s/)?.[1];
    return parts.map((p, i) => (i === 0 || !lead || p.startsWith(lead) ? p : `${lead} ${p}`).trim());
  }
  const suffix = parts.at(-1)!.replace(/^\S+/, "");
  return parts.map((p, i) => (i === parts.length - 1 ? p : `${p}${suffix}`).trim());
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
      // most damage rows say "DMG"; some don't ("Aimed Shot", "Charged Attack", "DoT", Neuvillette's Equitable Judgment)
      const isDamage = /dmg/i.test(label) || /aimed shot|^charged attack|\bdot\b|riptide slash/i.test(label);
      if (!isDamage || NON_DAMAGE.test(label)) continue;
      const raw = values[lvl - 1] ?? values.at(-1) ?? "";
      if (!raw.includes("%")) continue;

      // "/"-Alternativen (Low/High Plunge, Clorinde-Varianten), aber nicht "/Stack" o. Ä.
      const alts = raw.split(/\/(?=\s*[\d(.-])/);
      const names = alts.length > 1 ? altLabels(label, alts.length) : [label];
      alts.forEach((alt, i) => {
        const altLabel = names[i];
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
          special: specialTypeOf(c.name, talent, altLabel),
        });
      });
    }
  }
  // Skill / Burst without any damage values (pure buffs like Lauma's Burst): add a "cast" action
  for (const talent of ["skill", "burst"] as const) {
    const sk = c.skills[talent];
    if (sk && !rows.some((r) => r.talent === talent)) {
      rows.push({
        id: `${talent}:cast`,
        label: `${sk.name} (cast, no damage)`,
        talent,
        attackType: talent,
        hits: [],
        raw: "buff / utility – no damage",
        castOnly: true,
      });
    }
  }
  return [...rows, ...passiveSpecialRows(c, rows, levels)];
}

// ---------- Passive talents that deal Lunar / Stellar damage ----------

const ELEMENT_RE = /(Pyro|Hydro|Electro|Cryo|Anemo|Geo|Dendro|Physical) DMG/g;
const SCALING_RE = /(\d[\d,]*(?:\.\d+)?)% of (?:[A-Z][\w' ]*?'s |her |his |their |its )?(ATK|Max HP|DEF|Elemental Mastery)/g;
const SPECIAL_RE = /considered (?:as )?(Stellar-Conduct|Stellar Swirl|Lunar-Bloom|Lunar-Charged|Lunar-Crystallize)(?: reaction)? DMG/;
const TYPE_OF: Record<string, SpecialDmgType> = {
  "Stellar-Conduct": "stellarconduct",
  "Stellar Swirl": "stellarswirl",
  "Lunar-Bloom": "lunarbloom",
  "Lunar-Charged": "lunarcharged",
  "Lunar-Crystallize": "lunarcrystallize",
};
const STAT_OF: Record<string, ScalingStat> = { ATK: "atk", "Max HP": "hp", DEF: "def", "Elemental Mastery": "eleMas" };
const lastMatch = (re: RegExp, text: string) => [...text.matchAll(re)].at(-1);

/**
 * Reads hits like "… dealing Electro DMG at 200% of his ATK. This DMG is considered Stellar-Conduct DMG."
 * from the passive descriptions. Wriothesley's hits refer to his own attacks and are defined by hand.
 */
function passiveSpecialRows(c: CharacterData, talentRowsOfChar: TalentRow[], levels: { normal: number; skill: number; burst: number }): TalentRow[] {
  const out: TalentRow[] = [];
  c.passives.forEach((p, pi) => {
    if (c.name === "Wriothesley") return; // handled below
    const text = (p.description ?? "").replace(/\{LINK#[^}]*\}|\{\/LINK\}/g, "").replace(/\\n|\n/g, " ");
    const sentences = text.split(/(?<=[.!?])\s+/);
    sentences.forEach((sentence, si) => {
      const m = sentence.match(SPECIAL_RE);
      if (!m) return;
      // the hit is described in this or the two sentences before
      const passage = sentences.slice(Math.max(0, si - 2), si + 1).join(" ");
      const before = passage.slice(0, passage.lastIndexOf(m[0]));
      const scaling = lastMatch(SCALING_RE, before);
      if (!scaling) return;
      const element = lastMatch(ELEMENT_RE, before)?.[1]?.toLowerCase() as Element | undefined;
      const count = Number(before.match(/\b(\d+) (?:[A-Z][\w'-]* )*?(?:Bolts?|instances|strikes|projectiles)\b/)?.[1] ?? 1);
      const hit: Hit = { terms: [{ stat: STAT_OF[scaling[2]], value: Number(scaling[1].replace(/,/g, "")) / 100 }], flat: 0, element };
      out.push({
        id: `passive:${pi}:${si}`,
        label: `${p.name}${/Radiance/.test(passage) ? " (Radiance)" : ""}`,
        talent: "passive",
        attackType: "skill",
        hits: Array.from({ length: count }, () => hit),
        raw: `${scaling[0]}${count > 1 ? ` ×${count}` : ""}`,
        special: TYPE_OF[m[1]],
      });
    });
  });

  // Wriothesley: 3rd/5th enhanced Repelling Fist strike deal 60%/80% of their original Cryo DMG as Stellar-Conduct,
  // Vaulting Fist 100%; he deals 30% more Stellar-Conduct DMG.
  if (c.name === "Wriothesley" && c.passives.some((p) => /considered as Stellar-Conduct DMG/.test(p.description ?? ""))) {
    const enhanceRaw = c.skills.skill?.multipliers["Enhanced Repelling Fist DMG"]?.[Math.max(1, Math.min(15, levels.skill)) - 1];
    const enhance = Number(enhanceRaw?.match(/[\d.]+/)?.[0] ?? 100) / 100;
    const scaled = (row: TalentRow | undefined, factor: number): Hit[] =>
      (row?.hits ?? []).map((h) => ({ ...h, element: "cryo" as Element, terms: h.terms.map((t) => ({ ...t, value: t.value * factor })) }));
    const find = (re: RegExp) => talentRowsOfChar.find((r) => r.talent === "normal" && re.test(r.label));
    const parts: [string, Hit[]][] = [
      ["Repelling Fist 3rd strike (60%)", scaled(find(/^3-Hit/), 0.6 * enhance)],
      ["Repelling Fist 5th strike (80%)", scaled(find(/^5-Hit/), 0.8 * enhance)],
      ["Luster: Vaulting Fist (100% of Charged Attack)", scaled(find(/^Charged Attack DMG$/), 1)],
    ];
    parts.forEach(([label, hits], i) => {
      if (hits.length) out.push({ id: `passive:wrio:${i}`, label, talent: "passive", attackType: "normal", hits, raw: label, special: "stellarconduct", bonus: 30 });
    });
  }
  return out;
}

/** Standard-Element eines Angriffs: Normal-/Aufgeladen/Sturz physisch (außer Katalysator, voll aufgeladene Bogenschüsse, Infusion). */
export function defaultElement(row: TalentRow, char: CharacterData, charEl: Element, infusion: Element | "none"): Element {
  const hitEl = row.hits.find((h) => h.element)?.element;
  if (hitEl) return hitEl;
  if (row.talent !== "normal") return charEl;
  if (char.weapon === "WEAPON_CATALYST") return charEl;
  if (char.weapon === "WEAPON_BOW" && /charge level|fully-charged|fully charged|level \d aimed/i.test(row.label)) return charEl;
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
