// KQM (keqingmains.com) guide links and sample rotations, see scripts/import-kqm.mjs
import type { TalentRow } from "../calc/talentMultipliers";

export interface KqmStep {
  charId: string;
  /** KQM notation for this character's part, e.g. "tEPQ", "ED N1", "2[C]" */
  actions: string;
}

export interface KqmRotation {
  /** character id of the guide the rotation comes from */
  guide: string;
  section: string;
  team: string;
  title: string;
  text: string;
  steps: KqmStep[];
}

export interface KqmData {
  importedAt: string;
  source: string;
  guides: Record<string, { quick?: string; full?: string }>;
  rotations: KqmRotation[];
  /** keyed by Quick Guide URL */
  builds?: Record<string, KqmBuild>;
}

/** Counted inputs of one character, parsed from KQM notation. */
export interface KqmInputs {
  skillTap: number;
  skillHold: number;
  burst: number;
  /** combo length -> how many times that combo was done (N3 = hits 1-3) */
  combos: Record<number, number>;
  charged: number;
  plunge: number;
}

const emptyInputs = (): KqmInputs => ({ skillTap: 0, skillHold: 0, burst: 0, combos: {}, charged: 0, plunge: 0 });

function addInputs(a: KqmInputs, b: KqmInputs, times = 1): KqmInputs {
  a.skillTap += b.skillTap * times;
  a.skillHold += b.skillHold * times;
  a.burst += b.burst * times;
  a.charged += b.charged * times;
  a.plunge += b.plunge * times;
  for (const [n, c] of Object.entries(b.combos)) a.combos[Number(n)] = (a.combos[Number(n)] ?? 0) + c * times;
  return a;
}

/** One "word" of KQM notation, e.g. "tEPQ", "N2CD", "shE", "sQ". Anything else (comments) is ignored. */
const WORD = /^(?:(?:sh|t|h|s)?E|s?Q|N\d+|C|D|J|P|W)+$/;

function parseWord(word: string, out: KqmInputs) {
  const re = /(sh|t|h|s)?E|s?Q|N(\d+)|C|P|D|J|W/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(word))) {
    const tok = m[0];
    if (tok.endsWith("E")) {
      if (m[1] === "h") out.skillHold++;
      else out.skillTap++;
    } else if (tok.endsWith("Q")) out.burst++;
    else if (tok.startsWith("N")) {
      const n = Number(m[2]);
      out.combos[n] = (out.combos[n] ?? 0) + 1;
    } else if (tok === "C") out.charged++;
    else if (tok === "P") out.plunge++;
  }
}

/** Parses KQM notation like "ED N1 2[C] Q" into counted inputs. Ranges like "1–2[E]" use the lower bound. */
export function parseKqmActions(notation: string): KqmInputs {
  const out = emptyInputs();
  let s = notation.replace(/(\d+)\s*[–-]\s*\d+\s*\[/g, "$1[");
  // resolve repeat groups "k[ ... ]" from the inside out
  const groupRe = /(\d+)\[([^[\]]*)\]/;
  const groups: { times: number; inner: KqmInputs }[] = [];
  let g: RegExpMatchArray | null;
  while ((g = s.match(groupRe))) {
    groups.push({ times: Number(g[1]), inner: parseKqmActions(g[2]) });
    s = s.slice(0, g.index) + ` §${groups.length - 1}§ ` + s.slice((g.index ?? 0) + g[0].length);
  }
  for (const word of s.split(/[\s,+]+/)) {
    const ref = word.match(/^§(\d+)§$/);
    if (ref) addInputs(out, groups[Number(ref[1])].inner, groups[Number(ref[1])].times);
    else if (WORD.test(word)) parseWord(word, out);
  }
  return out;
}

export interface MappedAction {
  rowId: string;
  count: number;
}

/** Maps counted inputs to the character's talent rows (first matching damage instance of each input). */
export function inputsToRows(inputs: KqmInputs, rows: TalentRow[]): { actions: MappedAction[]; unmapped: string[] } {
  const counts = new Map<string, number>();
  const unmapped: string[] = [];
  const add = (row: TalentRow | undefined, n: number, what: string) => {
    if (n <= 0) return;
    if (!row) {
      unmapped.push(what);
      return;
    }
    counts.set(row.id, (counts.get(row.id) ?? 0) + n);
  };
  const skill = rows.filter((r) => r.talent === "skill");
  const burst = rows.filter((r) => r.talent === "burst");
  const normal = rows.filter((r) => r.talent === "normal");
  const hitRow = (i: number) => normal.find((r) => new RegExp(`^${i}-Hit`, "i").test(r.label));

  const tapRow = skill.find((r) => /press|tap/i.test(r.label)) ?? skill[0];
  const holdRow = skill.find((r) => /hold/i.test(r.label)) ?? tapRow;
  add(tapRow, inputs.skillTap, "Skill");
  add(holdRow, inputs.skillHold, "Hold Skill");
  // Bursts made of numbered hits ("1-Hit DMG", "2-Hit DMG") deal all of them per cast
  const burstHits = burst.filter((r) => /^\d+-Hit\b/i.test(r.label) && !r.castOnly);
  if (burstHits.length > 1) for (const r of burstHits) add(r, inputs.burst, "Burst");
  else add(burst.find((r) => /^skill dmg$/i.test(r.label)) ?? burst[0], inputs.burst, "Burst");

  for (const [nStr, times] of Object.entries(inputs.combos)) {
    const n = Number(nStr);
    const maxHit = Math.max(0, ...normal.map((r) => Number(r.label.match(/^(\d+)-Hit/i)?.[1] ?? 0)));
    if (n <= maxHit) {
      for (let i = 1; i <= n; i++) add(hitRow(i), times, `N${i}`);
    } else {
      // e.g. Ayato "N15": that many normal hits in a row → full combos plus the remainder
      for (let i = 1; i <= n; i++) add(hitRow(((i - 1) % Math.max(1, maxHit)) + 1), times, `N${n}`);
    }
  }
  // "C": the main charged attack – for bows the fully-charged shot, for Neuvillette Equitable Judgment.
  // Nefer: in Shadow Dance her Charged Attack is Phantasm Performance = her 2 hits + 3 Shade hits (Lunar-Bloom).
  const phantasm = skill.filter((r) => /^Phantasm Performance .*DMG/i.test(r.label));
  if (phantasm.length && inputs.charged > 0) {
    for (const r of phantasm) add(r, inputs.charged, "Phantasm Performance");
  } else {
    const charged = normal.filter((r) => r.attackType === "charged" && !/stamina|spirit/i.test(r.label));
    const mainCharged = charged.find((r) => /fully-charged|charge level 2|level 2 aimed|equitable judgment/i.test(r.label)) ?? charged[0];
    add(mainCharged, inputs.charged, "Charged Attack");
  }
  add(normal.find((r) => /high plunge/i.test(r.label)) ?? normal.find((r) => r.attackType === "plunging"), inputs.plunge, "Plunge");

  return { actions: [...counts.entries()].map(([rowId, count]) => ({ rowId, count })), unmapped: [...new Set(unmapped)] };
}

/** Rotations that fit the team best: all members that appear in the rotation must be in the team. */
export function matchingRotations(data: KqmData | null, teamIds: string[]): { rot: KqmRotation; overlap: number; missing: number }[] {
  if (!data) return [];
  const team = new Set(teamIds);
  const seen = new Set<string>();
  return data.rotations
    .map((rot) => {
      const ids = [...new Set(rot.steps.map((s) => s.charId))];
      return { rot, overlap: ids.filter((id) => team.has(id)).length, missing: ids.filter((id) => !team.has(id)).length };
    })
    .filter((x) => x.overlap >= Math.min(2, team.size) && x.overlap > 0)
    .filter((x) => {
      // the same rotation text appears in several guides – keep the first
      if (seen.has(x.rot.text)) return false;
      seen.add(x.rot.text);
      return true;
    })
    .sort((a, b) => b.overlap - a.overlap || a.missing - b.missing);
}

// ---------- Build recommendations ----------

export interface KqmRanked {
  name: string;
  /** matching lunaris weapon or artifact-set ids */
  ids: string[];
  note: string;
  pieces?: 2 | 4;
}

export interface KqmBuild {
  talentPriority?: string[];
  er?: { label: string; value: string }[];
  mainStats?: Record<string, string>[];
  substats?: string[];
  sets?: KqmRanked[];
  weapons?: KqmRanked[];
}


export function buildFor(data: KqmData | null, charId: string): KqmBuild | null {
  const url = data?.guides[charId]?.quick;
  return (url && data?.builds?.[url]) || null;
}

/** Stat keys mentioned in a recommendation like "HP% > Hydro DMG Bonus" or "ATK%, Energy Recharge or EM". */
export function statKeysFromText(text: string): string[] {
  const keys: string[] = [];
  const t = text.toLowerCase();
  const add = (k: string) => !keys.includes(k) && keys.push(k);
  if (/\bhp\s*%|\bhp%/.test(t)) add("hp_");
  if (/\batk\s*%|attack%/.test(t)) add("atk_");
  if (/\bdef\s*%/.test(t)) add("def_");
  if (/energy recharge|\ber\b/.test(t)) add("enerRech_");
  if (/elemental mastery|\bem\b/.test(t)) add("eleMas");
  if (/crit rate/.test(t)) add("critRate_");
  if (/crit dmg|crit damage/.test(t)) add("critDMG_");
  if (/\bcrit\b(?! rate| dmg| damage)/.test(t)) { add("critRate_"); add("critDMG_"); }
  if (/healing/.test(t)) add("heal_");
  for (const e of ["pyro", "hydro", "electro", "cryo", "anemo", "geo", "dendro", "physical"]) if (new RegExp(`${e} dmg`).test(t)) add(`${e}_dmg_`);
  return keys;
}

/** Lower bound of an ER requirement like "180–210%" or "200%+" (in %), null if none. */
export function erLowerBound(value: string): number | null {
  const m = value.match(/(\d{2,3})/);
  return m ? Number(m[1]) : null;
}
