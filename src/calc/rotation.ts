// Rotation und DPS: Liste von Aktionen (Talent-Treffer oder Reaktionen) über eine feste Dauer
import type { Element } from "../model/types";
import type { TeamMember } from "./teamBuffs";
import { constellationTalentBoost, defaultElement, talentRows, type TalentRow } from "./talentMultipliers";
import { inputsToRows, parseKqmActions, type KqmRotation } from "../sources/kqmGuides";
import { TRANSFORMATIVE, directSpecialDamage, specialElement, hitDamage, sumResults, transformativeDamage, type AmpReaction, type Enemy, type SpecialDmgType } from "./damageFormula";

export interface RotationAction {
  id: string;
  /** Team-Platz 0–3 */
  slot: number;
  kind: "talent" | "transformative";
  /** TalentRow.id bei kind = "talent" */
  rowId?: string;
  /** Reaktionsschlüssel bei kind = "transformative" */
  reactionKey?: string;
  reaction: AmpReaction;
  /** Element-Überschreibung (sonst Standard) */
  element?: Element;
  /** Lunar DMG type; undefined = as detected for the talent row, "normal" = force regular damage */
  special?: SpecialDmgType | "normal";
  count: number;
}

export interface RotationState {
  /** Dauer der Rotation in Sekunden */
  duration: number;
  actions: RotationAction[];
  swirlElement: Element;
}

export const EMPTY_ROTATION: RotationState = { duration: 20, actions: [], swirlElement: "pyro" };

export function memberRows(m: TeamMember): TalentRow[] {
  const boost = constellationTalentBoost(m.char, m.build.constellation);
  return talentRows(m.char, {
    normal: m.build.talents.normal + boost.normal,
    skill: m.build.talents.skill + boost.skill,
    burst: m.build.talents.burst + boost.burst,
  });
}

export interface ActionResult {
  action: RotationAction;
  label: string;
  element: Element | null;
  /** Durchschnittsschaden aller Wiederholungen */
  total: number;
  perUse: number;
  valid: boolean;
}

export interface RotationResult {
  actions: ActionResult[];
  perMember: { slot: number; name: string; total: number; element: Element }[];
  total: number;
  dps: number;
  /** Sekunden bis der Gegner besiegt ist (falls HP bekannt) */
  timeToKill: number | null;
}

export function computeRotation(members: TeamMember[], rot: RotationState, enemy: Enemy): RotationResult {
  const rowCache = new Map<number, TalentRow[]>();
  const rowsOf = (m: TeamMember) => {
    if (!rowCache.has(m.slot)) rowCache.set(m.slot, memberRows(m));
    return rowCache.get(m.slot)!;
  };

  const actions: ActionResult[] = rot.actions.map((a) => {
    const m = members.find((x) => x.slot === a.slot);
    if (!m) return { action: a, label: "(empty slot)", element: null, total: 0, perUse: 0, valid: false };
    const stats = m.result.stats;
    if (a.kind === "transformative") {
      const def = TRANSFORMATIVE.find((d) => d.key === a.reactionKey);
      if (!def) return { action: a, label: "?", element: null, total: 0, perUse: 0, valid: false };
      const r = transformativeDamage(def, { stats, charLevel: m.build.level, enemy, swirlElement: rot.swirlElement });
      const el = def.element === "swirl" ? rot.swirlElement : def.element;
      return { action: a, label: def.label, element: el, total: r.avg * a.count, perUse: r.avg, valid: true };
    }
    const row = rowsOf(m).find((r) => r.id === a.rowId);
    if (!row) return { action: a, label: "(attack not found)", element: null, total: 0, perUse: 0, valid: false };
    const lunarChoice = a.special ?? row.special ?? "normal";
    const lunar = lunarChoice === "normal" ? undefined : lunarChoice;
    const baseElement = a.element ?? defaultElement(row, m.char, m.element, "none");
    const element = lunar ? specialElement(lunar, a.element, m.element, baseElement) : baseElement;
    const res = sumResults(row.hits.map((hit) =>
      lunar
        ? directSpecialDamage(hit, { stats, enemy, element, extraBonus: row.bonus }, lunar)
        : hitDamage(hit, { stats, charLevel: m.build.level, enemy, attackType: row.attackType, element, reaction: a.reaction }),
    ));
    return { action: a, label: row.label, element, total: res.avg * a.count, perUse: res.avg, valid: true };
  });

  const perMember = members.map((m) => ({
    slot: m.slot,
    name: m.char.name,
    element: m.element,
    total: actions.filter((r) => r.action.slot === m.slot).reduce((s, r) => s + r.total, 0),
  }));
  const total = perMember.reduce((s, p) => s + p.total, 0);
  const dps = rot.duration > 0 ? total / rot.duration : 0;
  return { actions, perMember, total, dps, timeToKill: enemy.hp && dps > 0 ? enemy.hp / dps : null };
}

let uid = 0;
export const newActionId = () => `a${Date.now().toString(36)}${(uid++).toString(36)}`;

/** Einfache Startrotation: pro Mitglied Fertigkeit + Explosion, beim ersten zusätzlich eine Normal-Kombo. */
export function suggestRotation(members: TeamMember[]): RotationAction[] {
  const out: RotationAction[] = [];
  members.forEach((m, i) => {
    const rows = memberRows(m);
    const first = (t: TalentRow["talent"]) => rows.find((r) => r.talent === t);
    for (const t of ["skill", "burst"] as const) {
      const r = first(t);
      if (r) out.push({ id: newActionId(), slot: m.slot, kind: "talent", rowId: r.id, reaction: "none", count: 1 });
    }
    if (i === 0) {
      for (const r of rows.filter((x) => x.talent === "normal" && /^\d-Hit/i.test(x.label))) {
        out.push({ id: newActionId(), slot: m.slot, kind: "talent", rowId: r.id, reaction: "none", count: 3 });
      }
    }
  });
  return out;
}

/** Turns a KQM sample rotation into rotation actions for the members that are in the team. */
export function rotationFromKqm(rot: KqmRotation, members: TeamMember[]): { actions: RotationAction[]; skipped: string[]; unmapped: string[] } {
  const actions: RotationAction[] = [];
  const skipped = new Set<string>();
  const unmapped = new Set<string>();
  for (const step of rot.steps) {
    const m = members.find((x) => x.char.id === step.charId);
    if (!m) {
      skipped.add(step.charId);
      continue;
    }
    const mapped = inputsToRows(parseKqmActions(step.actions), memberRows(m));
    mapped.unmapped.forEach((u) => unmapped.add(`${m.char.name}: ${u}`));
    for (const a of mapped.actions) {
      // merge with an identical action directly before (e.g. "E" twice in a row)
      const prev = actions.at(-1);
      if (prev && prev.slot === m.slot && prev.rowId === a.rowId) prev.count += a.count;
      else actions.push({ id: newActionId(), slot: m.slot, kind: "talent", rowId: a.rowId, reaction: "none", count: a.count });
    }
  }
  return { actions, skipped: [...skipped], unmapped: [...unmapped] };
}
