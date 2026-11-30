// Rotation & DPS (methodology from the KQM Theorycrafting Library):
// - a rotation is a sequence of steps ("Bennett EQ", "Hu Tao E 3[N2C] Q"), each with a duration
// - rotation length = sum of step durations (can be overridden), DPS = damage per rotation / length
// - timed buffs (Bennett Q 12 s, Furina Q 18 s …) only apply to hits inside their window; a hit uses the buffs
//   active when its step starts (snapshot-like)
// - amplifying/additive reactions apply to a share of the eligible hits ("70 % vaporized")
// - energy: particles per Skill cast, same element 3 / other 1 / clear 2 energy, off-field ×0.6 (4-member party)
import type { Element } from "../model/types";
import type { TeamMember, TeamEffect } from "./teamBuffs";
import { withExtraEffects } from "./evaluateBuild";
import { constellationTalentBoost, defaultElement, rowTag, talentRows, type TalentRow } from "./talentMultipliers";
import { inputsToRows, parseKqmActions, type KqmInputs, type KqmRotation } from "../sources/kqmGuides";
import {
  TRANSFORMATIVE, directSpecialDamage, hitDamage, specialElement, sumResults, transformativeDamage,
  type AmpReaction, type Enemy, type SpecialDmgType,
} from "./damageFormula";

// ---------- State ----------

export interface RotationStep {
  id: string;
  /** team slot 0–3 */
  slot: number;
  /** inputs in KQM notation, e.g. "EQ", "tEP", "3[N2C]" */
  inputs: string;
  /** step length in seconds; undefined = estimated from the inputs */
  duration?: number;
  /** amplifying/additive reaction for the hits of this step */
  reaction: AmpReaction;
  /** share of eligible hits that react, 0–100 */
  share: number;
  /** per talent row: number of hits per rotation (overrides the count from the inputs, e.g. summons/DoTs) */
  counts?: Record<string, number>;
  /** talent rows added by hand (passive hits, summon ticks …) */
  extra?: string[];
  /** per talent row: element override */
  elements?: Record<string, Element>;
  /** per talent row: damage type override */
  specials?: Record<string, SpecialDmgType | "normal">;
  /** elemental infusion of normal/charged/plunging attacks in this step (e.g. Hu Tao after her Skill) */
  infusion?: Element;
}

export interface ReactionEntry {
  id: string;
  slot: number;
  reactionKey: string;
  count: number;
}

export interface RotationState {
  version: 2;
  steps: RotationStep[];
  /** transformative reactions per rotation (Swirl ×4 …) */
  reactions: ReactionEntry[];
  /** rotation length in seconds; undefined = sum of step durations */
  lengthOverride?: number;
  swirlElement: Element;
  /** clear particles from enemies per rotation (KQM often assumes some; 0 = none) */
  enemyParticles: number;
  /** per slot: particles per Skill cast (overrides the estimate from lunaris) */
  particles?: Record<number, number>;
}

export const EMPTY_ROTATION: RotationState = { version: 2, steps: [], reactions: [], swirlElement: "pyro", enemyParticles: 0 };

let uid = 0;
export const newId = () => `r${Date.now().toString(36)}${(uid++).toString(36)}`;
/** kept for older imports */
export const newActionId = newId;

/** Converts rotations saved by the first version (list of single actions) into steps. */
export function migrateRotation(raw: unknown): RotationState {
  const r = raw as Partial<RotationState> & { duration?: number; actions?: { slot: number; kind: string; rowId?: string; reactionKey?: string; reaction?: AmpReaction; count: number; special?: SpecialDmgType | "normal"; element?: Element }[] };
  if (r && r.version === 2 && Array.isArray(r.steps)) return { ...EMPTY_ROTATION, ...r } as RotationState;
  const steps: RotationStep[] = [];
  const reactions: ReactionEntry[] = [];
  for (const a of r?.actions ?? []) {
    if (a.kind === "transformative" && a.reactionKey) reactions.push({ id: newId(), slot: a.slot, reactionKey: a.reactionKey, count: a.count });
    else if (a.rowId)
      steps.push({
        id: newId(), slot: a.slot, inputs: "", reaction: a.reaction ?? "none", share: 100, extra: [a.rowId], counts: { [a.rowId]: a.count },
        elements: a.element ? { [a.rowId]: a.element } : undefined, specials: a.special ? { [a.rowId]: a.special } : undefined,
      });
  }
  return { ...EMPTY_ROTATION, steps, reactions, swirlElement: r?.swirlElement ?? "pyro", lengthOverride: r?.duration };
}

// ---------- Helpers ----------

export function memberRows(m: TeamMember): TalentRow[] {
  const boost = constellationTalentBoost(m.char, m.build.constellation);
  return talentRows(m.char, {
    normal: m.build.talents.normal + boost.normal,
    skill: m.build.talents.skill + boost.skill,
    burst: m.build.talents.burst + boost.burst,
  });
}

/** Default step length from the inputs (seconds). Values follow typical animation times; edit per step for precision. */
export const ACTION_SECONDS = { tapE: 0.8, holdE: 1.6, burst: 1.6, normalHit: 0.38, charged: 1.1, plunge: 0.9, swap: 0.2, minimum: 0.5 };

export function estimateDuration(inp: KqmInputs): number {
  const hits = Object.entries(inp.combos).reduce((s, [n, times]) => s + Number(n) * times, 0);
  const t =
    inp.skillTap * ACTION_SECONDS.tapE +
    inp.skillHold * ACTION_SECONDS.holdE +
    inp.burst * ACTION_SECONDS.burst +
    hits * ACTION_SECONDS.normalHit +
    inp.charged * ACTION_SECONDS.charged +
    inp.plunge * ACTION_SECONDS.plunge +
    ACTION_SECONDS.swap;
  return Math.max(ACTION_SECONDS.minimum, Math.round(t * 10) / 10);
}

/** Expected particles per Skill cast (tap / hold), estimated from lunaris' particle data. */
export function particlesPerCast(m: TeamMember): { tap: number; hold: number; estimated: boolean } {
  const e = m.char.energy ?? [];
  if (!e.length) return { tap: 0, hold: 0, estimated: true };
  const groups = new Map<string, typeof e>();
  for (const x of e) groups.set(x.source, [...(groups.get(x.source) ?? []), x]);
  const expected = (g: typeof e) => g.reduce((s, x) => s + x.particles * x.chance, 0);
  const [first, second] = [...groups.values()];
  const allCertain = first.every((x) => x.chance >= 1) && first.length > 1;
  // several guaranteed entries in one group = press/hold variants (e.g. Kazuha 3/4)
  const tap = allCertain ? Math.min(...first.map((x) => x.particles)) : expected(first);
  const hold = second ? expected(second) : allCertain ? Math.max(...first.map((x) => x.particles)) : tap;
  // single particles per generation = produced over time by a summon/state (Fischl, Furina, Xiangling …):
  // lunaris only describes one generation, so the real number per cast is higher → mark as estimate
  return { tap: Math.round(tap * 100) / 100, hold: Math.round(hold * 100) / 100, estimated: first.every((x) => x.particles <= 1) };
}

export function burstCost(m: TeamMember): number {
  return Number(m.char.skills.burst?.multipliers["Energy Cost"]?.[0] ?? 0) || 0;
}

const memberName = (m: TeamMember) => (m.char.name === "Traveler" ? `${m.element[0].toUpperCase()}${m.element.slice(1)} Traveler` : m.char.name);

/** Aliases a member can be written as in notation ("Kazuha", "Raiden", "Hu Tao", "1" …). */
function aliases(m: TeamMember): string[] {
  const full = memberName(m).toLowerCase();
  const words = full.split(/\s+/).filter((w) => w.length >= 3);
  return [full, ...words, String(m.slot + 1)];
}

/** Parses "Furina ED Q > Bennett EQ > Hu Tao E 3[N2C] Q" into steps for the current team. */
export function parseRotationText(text: string, members: TeamMember[]): { steps: RotationStep[]; unknown: string[] } {
  const steps: RotationStep[] = [];
  const unknown: string[] = [];
  const all = members.flatMap((m) => aliases(m).map((a) => ({ a, m }))).sort((x, y) => y.a.length - x.a.length);
  for (const raw of text.split(/>|\n/)) {
    const seg = raw.replace(/[()¹²³⁴⁵⁶⁷⁸⁹⁰*]/g, " ").replace(/\s+/g, " ").trim();
    if (!seg) continue;
    const lower = seg.toLowerCase();
    const hit = all.find(({ a }) => lower === a || lower.startsWith(a + " ") || lower.startsWith(a + "'"));
    if (!hit) {
      // continuation of the previous character ("> 2[C]")
      if (steps.length && /^[\dtshEQNCPDJW[\]\s]+$/i.test(seg)) steps[steps.length - 1].inputs += ` ${seg}`;
      else unknown.push(seg);
      continue;
    }
    steps.push({ id: newId(), slot: hit.m.slot, inputs: seg.slice(hit.a.length).trim(), reaction: "none", share: 100 });
  }
  return { steps, unknown };
}

/** Steps → notation text (for the text box). */
export function rotationToText(steps: RotationStep[], members: TeamMember[]): string {
  return steps
    .map((s) => {
      const m = members.find((x) => x.slot === s.slot);
      return m ? `${memberName(m)} ${s.inputs}`.trim() : "";
    })
    .filter(Boolean)
    .join(" > ");
}

/** Steps from a KQM sample rotation (characters not in the team are skipped). */
export function stepsFromKqm(rot: KqmRotation, members: TeamMember[]): { steps: RotationStep[]; skipped: string[] } {
  const steps: RotationStep[] = [];
  const skipped = new Set<string>();
  for (const s of rot.steps) {
    const m = members.find((x) => x.char.id === s.charId);
    if (!m) skipped.add(s.charId);
    else steps.push({ id: newId(), slot: m.slot, inputs: s.actions, reaction: "none", share: 100 });
  }
  return { steps, skipped: [...skipped] };
}

/** Simple starter: Skill + Burst for every member, a normal-attack combo for slot 1. */
export function suggestSteps(members: TeamMember[]): RotationStep[] {
  const steps = members.slice(1).map((m) => ({ id: newId(), slot: m.slot, inputs: "EQ", reaction: "none" as AmpReaction, share: 100 }));
  if (members[0]) steps.push({ id: newId(), slot: members[0].slot, inputs: "EQ 3[N3]", reaction: "none", share: 100 });
  return steps;
}

// ---------- Evaluation ----------

export interface RowResult {
  row: TalentRow;
  count: number;
  /** from the inputs (before overrides) */
  inputCount: number;
  element: Element;
  special?: SpecialDmgType;
  perUse: number;
  total: number;
  reacts: boolean;
}

export interface StepResult {
  step: RotationStep;
  member?: TeamMember;
  start: number;
  duration: number;
  estimated: boolean;
  rows: RowResult[];
  unmapped: string[];
  total: number;
  /** names of timed buffs active during this step */
  buffs: string[];
}

export interface BuffWindow {
  effect: TeamEffect;
  ownerSlot: number;
  start: number;
  end: number;
}

export interface EnergyResult {
  slot: number;
  name: string;
  cost: number;
  bursts: number;
  /** energy per rotation at 100 % ER */
  raw: number;
  er: number;
  requiredER: number | null;
  particlesPerCast: number;
  estimated: boolean;
}

export interface RotationResult {
  steps: StepResult[];
  reactions: { entry: ReactionEntry; label: string; perUse: number; total: number; valid: boolean }[];
  windows: BuffWindow[];
  perMember: { slot: number; name: string; total: number; element: Element; fieldTime: number }[];
  total: number;
  length: number;
  computedLength: number;
  dps: number;
  timeToKill: number | null;
  energy: EnergyResult[];
}

const offFieldFactor = (partySize: number) => ({ 1: 1, 2: 0.8, 3: 0.7 } as Record<number, number>)[partySize] ?? 0.6;

export function computeRotation(members: TeamMember[], rot: RotationState, enemy: Enemy): RotationResult {
  const bySlot = new Map(members.map((m) => [m.slot, m]));
  const rowCache = new Map<number, TalentRow[]>();
  const rowsOf = (m: TeamMember) => {
    if (!rowCache.has(m.slot)) rowCache.set(m.slot, memberRows(m));
    return rowCache.get(m.slot)!;
  };

  // 1) timeline
  let t = 0;
  const timeline = rot.steps.map((step) => {
    const inp = parseKqmActions(step.inputs);
    const duration = step.duration ?? estimateDuration(inp);
    const entry = { step, inp, start: t, duration, estimated: step.duration === undefined };
    t += duration;
    return entry;
  });
  const computedLength = Math.round(t * 10) / 10;
  const length = rot.lengthOverride && rot.lengthOverride > 0 ? rot.lengthOverride : computedLength;

  // 2) buff windows of timed team effects (each trigger starts a new window)
  const windows: BuffWindow[] = [];
  const seen = new Set<string>();
  for (const m of members) {
    for (const te of m.teamEffects) {
      if (!te.timed || seen.has(te.id)) continue;
      // only buffs that are switched on for someone (e.g. Kazuha's Pyro bonus, not all four elements)
      if (!members.some((x) => (x.teamState[te.id] ?? 0) > 0)) continue;
      seen.add(te.id);
      const owner = members.find((x) => x.char.id === te.source);
      if (!owner) continue;
      for (const s of timeline) {
        if (s.step.slot !== owner.slot) continue;
        const usesSkill = s.inp.skillTap + s.inp.skillHold > 0;
        const usesBurst = s.inp.burst > 0;
        if ((te.timed.trigger.includes("skill") && usesSkill) || (te.timed.trigger.includes("burst") && usesBurst)) {
          windows.push({ effect: te, ownerSlot: owner.slot, start: s.start, end: s.start + te.timed.duration });
        }
      }
    }
  }
  const activeAt = (te: TeamEffect, time: number) => windows.some((w) => w.effect.id === te.id && time >= w.start && time < w.end);

  // stats per member and set of active timed buffs (cached)
  const statCache = new Map<string, ReturnType<typeof withExtraEffects>["stats"]>();
  const statsAt = (m: TeamMember, time: number) => {
    const inactive = m.teamEffects.filter((te) => te.timed && !activeAt(te, time));
    if (!inactive.length) return { stats: m.result.stats, active: m.teamEffects.filter((te) => te.timed && (m.teamState[te.id] ?? 0) > 0) };
    const key = `${m.slot}|${inactive.map((te) => te.id).join(",")}`;
    if (!statCache.has(key)) {
      const state = { ...m.teamState };
      for (const te of inactive) state[te.id] = 0;
      statCache.set(key, withExtraEffects(m.result, m.build, m.teamEffects, state).stats);
    }
    return { stats: statCache.get(key)!, active: m.teamEffects.filter((te) => te.timed && !inactive.includes(te) && (m.teamState[te.id] ?? 0) > 0) };
  };

  // 3) damage per step
  const steps: StepResult[] = timeline.map(({ step, inp, start, duration, estimated }) => {
    const m = bySlot.get(step.slot);
    if (!m) return { step, start, duration, estimated, rows: [], unmapped: [], total: 0, buffs: [] };
    const rows = rowsOf(m);
    const mapped = inputsToRows(inp, rows);
    const counts = new Map<string, number>();
    for (const a of mapped.actions) counts.set(a.rowId, (counts.get(a.rowId) ?? 0) + a.count);
    for (const id of step.extra ?? []) if (!counts.has(id)) counts.set(id, 1);
    const { stats, active } = statsAt(m, start);
    const share = Math.max(0, Math.min(100, step.share)) / 100;

    const rowResults: RowResult[] = [];
    for (const [rowId, inputCount] of counts) {
      const row = rows.find((r) => r.id === rowId);
      if (!row) continue;
      const count = step.counts?.[rowId] ?? inputCount;
      const chosen = step.specials?.[rowId] ?? row.special ?? "normal";
      const special = chosen === "normal" ? undefined : chosen;
      const baseElement = step.elements?.[rowId] ?? defaultElement(row, m.char, m.element, step.infusion ?? "none");
      const element = special ? specialElement(special, step.elements?.[rowId], m.element, baseElement) : baseElement;
      let perUse = 0;
      let reacts = false;
      if (!row.castOnly) {
        if (special) {
          perUse = sumResults(row.hits.map((h) => directSpecialDamage(h, { stats, enemy, element, extraBonus: row.bonus, tag: rowTag(row) }, special))).avg;
        } else {
          const ctx = { stats, charLevel: m.build.level, enemy, attackType: row.attackType, element, tag: rowTag(row) };
          const plain = sumResults(row.hits.map((h) => hitDamage(h, { ...ctx, reaction: "none" }))).avg;
          if (step.reaction !== "none") {
            const withR = sumResults(row.hits.map((h) => hitDamage(h, { ...ctx, reaction: step.reaction })));
            reacts = withR.reactionApplied;
            perUse = reacts ? share * withR.avg + (1 - share) * plain : plain;
          } else perUse = plain;
        }
      }
      rowResults.push({ row, count, inputCount, element, special, perUse, total: perUse * count, reacts });
    }
    return {
      step, member: m, start, duration, estimated, rows: rowResults, unmapped: mapped.unmapped,
      total: rowResults.reduce((s, r) => s + r.total, 0),
      buffs: active.map((te) => te.label),
    };
  });

  // 4) transformative reactions (full team buffs)
  const reactions = rot.reactions.map((entry) => {
    const m = bySlot.get(entry.slot);
    const def = TRANSFORMATIVE.find((d) => d.key === entry.reactionKey);
    if (!m || !def) return { entry, label: def?.label ?? "?", perUse: 0, total: 0, valid: false };
    const r = transformativeDamage(def, { stats: m.result.stats, charLevel: m.build.level, enemy, swirlElement: rot.swirlElement });
    return { entry, label: def.label, perUse: r.avg, total: r.avg * entry.count, valid: true };
  });

  // 5) totals
  const perMember = members.map((m) => ({
    slot: m.slot,
    name: memberName(m),
    element: m.element,
    total:
      steps.filter((s) => s.step.slot === m.slot).reduce((a, s) => a + s.total, 0) +
      reactions.filter((r) => r.entry.slot === m.slot).reduce((a, r) => a + r.total, 0),
    fieldTime: steps.filter((s) => s.step.slot === m.slot).reduce((a, s) => a + s.duration, 0),
  }));
  const total = perMember.reduce((a, p) => a + p.total, 0);
  const dps = length > 0 ? total / length : 0;

  // 6) energy (KQM energy table: same element 3, other 1, clear 2; off-field 0.6 in a 4-member party)
  const off = offFieldFactor(members.length);
  const raw = new Map<number, number>(members.map((m) => [m.slot, 0]));
  timeline.forEach(({ step, inp }, i) => {
    const m = bySlot.get(step.slot);
    if (!m) return;
    const ppc = particlesPerCast(m);
    const override = rot.particles?.[m.slot];
    const particles = override !== undefined ? override * (inp.skillTap + inp.skillHold) : inp.skillTap * ppc.tap + inp.skillHold * ppc.hold;
    if (!particles) return;
    // particles are caught by whoever is on the field next
    const catcherSlot = timeline.slice(i + 1).find((x) => bySlot.has(x.step.slot))?.step.slot ?? timeline.find((x) => bySlot.has(x.step.slot))?.step.slot ?? m.slot;
    for (const r of members) {
      const base = r.element === m.element ? 3 : 1;
      raw.set(r.slot, raw.get(r.slot)! + particles * base * (r.slot === catcherSlot ? 1 : off));
    }
  });
  const energy: EnergyResult[] = members.map((m) => {
    const field = computedLength > 0 ? (perMember.find((p) => p.slot === m.slot)?.fieldTime ?? 0) / computedLength : 0;
    const fromEnemies = rot.enemyParticles * (2 * field + 2 * off * (1 - field));
    const rawEnergy = raw.get(m.slot)! + fromEnemies;
    const bursts = timeline.filter((s) => s.step.slot === m.slot).reduce((a, s) => a + s.inp.burst, 0);
    const cost = burstCost(m);
    const ppc = particlesPerCast(m);
    return {
      slot: m.slot,
      name: memberName(m),
      cost,
      bursts,
      raw: rawEnergy,
      er: m.result.stats.enerRech_ ?? 100,
      requiredER: bursts > 0 && cost > 0 ? (rawEnergy > 0 ? (100 * cost * bursts) / rawEnergy : Infinity) : null,
      particlesPerCast: rot.particles?.[m.slot] ?? ppc.tap,
      estimated: rot.particles?.[m.slot] === undefined && ppc.estimated,
    };
  });

  return { steps, reactions, windows, perMember, total, length, computedLength, dps, timeToKill: enemy.hp && dps > 0 ? enemy.hp / dps : null, energy };
}
