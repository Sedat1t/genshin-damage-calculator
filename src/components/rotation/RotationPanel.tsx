import { useMemo, useState } from "react";
import type { Element } from "../../model/types";
import { ELEMENTS } from "../../model/types";
import type { TeamMember } from "../../calc/teamBuffs";
import { AMP_LABELS, SPECIAL_DMG, TRANSFORMATIVE, type AmpReaction, type Enemy, type SpecialDmgType } from "../../calc/damageFormula";
import { computeRotation, memberRows, newActionId, rotationFromKqm, suggestRotation, type RotationAction, type RotationState } from "../../calc/rotation";
import { matchingRotations, type KqmData } from "../../sources/kqmGuides";
import { Info } from "../common/Info";
import { ELEMENT_COLORS, ELEMENT_LABELS } from "../../model/statKeys";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const TALENT_SHORT = { normal: "N", skill: "E", burst: "Q", passive: "P" } as const;

export function RotationPanel({
  members,
  rotation,
  enemy,
  onChange,
  kqm,
  charName,
}: {
  members: TeamMember[];
  rotation: RotationState;
  enemy: Enemy;
  onChange: (r: RotationState) => void;
  kqm: KqmData | null;
  charName: (id: string) => string;
}) {
  const matches = useMemo(() => matchingRotations(kqm, members.map((m) => m.char.id)), [kqm, members]);
  const [pick, setPick] = useState(0);
  const [applied, setApplied] = useState<{ skipped: string[]; unmapped: string[]; text: string } | null>(null);
  const chosen = matches[Math.min(pick, Math.max(0, matches.length - 1))];
  const applyKqm = () => {
    if (!chosen) return;
    const r = rotationFromKqm(chosen.rot, members);
    onChange({ ...rotation, actions: r.actions });
    setApplied({ skipped: r.skipped.map(charName), unmapped: r.unmapped, text: chosen.rot.text });
  };
  const guideUrl = (id: string) => kqm?.guides[id]?.quick ?? kqm?.guides[id]?.full;
  const result = useMemo(() => computeRotation(members, rotation, enemy), [members, rotation, enemy]);
  const rowsBySlot = useMemo(() => new Map(members.map((m) => [m.slot, memberRows(m)])), [members]);
  const maxMember = Math.max(1, ...result.perMember.map((p) => p.total));

  const update = (id: string, patch: Partial<RotationAction>) =>
    onChange({ ...rotation, actions: rotation.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const remove = (id: string) => onChange({ ...rotation, actions: rotation.actions.filter((a) => a.id !== id) });
  const move = (id: string, dir: -1 | 1) => {
    const i = rotation.actions.findIndex((a) => a.id === id);
    const j = i + dir;
    if (j < 0 || j >= rotation.actions.length) return;
    const next = [...rotation.actions];
    [next[i], next[j]] = [next[j], next[i]];
    onChange({ ...rotation, actions: next });
  };
  const add = () => {
    const m = members[0];
    if (!m) return;
    const row = rowsBySlot.get(m.slot)?.[0];
    onChange({ ...rotation, actions: [...rotation.actions, { id: newActionId(), slot: m.slot, kind: "talent", rowId: row?.id, reaction: "none", count: 1 }] });
  };

  if (!members.length) {
    return (
      <section className="panel">
        <h2>Rotation & DPS</h2>
        <p className="muted">Build a team on the left to calculate a rotation.</p>
      </section>
    );
  }

  return (
    <section className="panel rotation">
      <h2>Rotation & DPS <Info text="List which attacks land how often in one rotation. Damage per hit comes from the talent multipliers (lunaris.moe) and the team's stats. There is no frame data, so you set the rotation length yourself." /></h2>

      <div className="summary">
        <div className="big">
          <span className="muted small">DPS</span>
          <b>{fmt(result.dps)}</b>
        </div>
        <div className="big">
          <span className="muted small">Damage / rotation</span>
          <b>{fmt(result.total)}</b>
        </div>
        <label className="big">
          <span className="muted small">Duration (s)</span>
          <input type="number" className="num" min={1} step={0.5} value={rotation.duration}
            onChange={(e) => onChange({ ...rotation, duration: Math.max(0.5, Number(e.target.value) || 1) })} />
        </label>
        <div className="big">
          <span className="muted small">Time to kill</span>
          <b>{result.timeToKill ? `${result.timeToKill.toFixed(1)} s` : "–"}</b>
          {enemy.hp && <span className="muted small">{fmt(enemy.hp)} HP</span>}
        </div>
      </div>

      <div className="bars">
        {result.perMember.map((p) => (
          <div key={p.slot} className="barrow">
            <span>{p.name}</span>
            <div className="bar"><div style={{ width: `${(p.total / maxMember) * 100}%`, background: ELEMENT_COLORS[p.element] }} /></div>
            <span className="r">{result.total ? ((p.total / result.total) * 100).toFixed(1) : "0"} %</span>
            <span className="r muted">{fmt(p.total / rotation.duration)} DPS</span>
          </div>
        ))}
      </div>

      <table className="rot">
        <thead>
          <tr>
            <th>Character</th>
            <th>Attack</th>
            <th>Reaction</th>
            <th>Element</th>
            <th className="r">Count</th>
            <th className="r">Avg per use</th>
            <th className="r">Total</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {result.actions.map(({ action: a, perUse, total, element, valid }) => {
            const rows = rowsBySlot.get(a.slot) ?? [];
            const castOnly = a.kind === "talent" && !!rows.find((r) => r.id === a.rowId)?.castOnly;
            return (
              <tr key={a.id} className={valid ? "" : "dim"}>
                <td>
                  <select value={a.slot} onChange={(e) => {
                    const slot = Number(e.target.value);
                    update(a.id, { slot, rowId: rowsBySlot.get(slot)?.[0]?.id, element: undefined });
                  }}>
                    {members.map((m) => <option key={m.slot} value={m.slot}>{m.char.name}</option>)}
                  </select>
                </td>
                <td>
                  <select className="wide" value={a.kind === "talent" ? `t:${a.rowId}` : `r:${a.reactionKey}`} onChange={(e) => {
                    const [k, ...rest] = e.target.value.split(":");
                    const v = rest.join(":");
                    update(a.id, k === "t" ? { kind: "talent", rowId: v, element: undefined } : { kind: "transformative", reactionKey: v, element: undefined });
                  }}>
                    <optgroup label="Talents">
                      {rows.map((r) => <option key={r.id} value={`t:${r.id}`}>{TALENT_SHORT[r.talent]} · {r.label}{r.hits.length > 1 ? ` (${r.hits.length} hits)` : ""}</option>)}
                    </optgroup>
                    <optgroup label="Transformative reactions">
                      {TRANSFORMATIVE.map((d) => <option key={d.key} value={`r:${d.key}`}>{d.label}</option>)}
                    </optgroup>
                  </select>
                </td>
                <td>
                  {castOnly ? (
                    <span className="muted small">buff</span>
                  ) : a.kind === "talent" ? (
                    <select
                      value={(() => {
                        const detected = rows.find((r) => r.id === a.rowId)?.special;
                        const lunar = a.special ?? detected ?? "normal";
                        return lunar === "normal" ? a.reaction : lunar;
                      })()}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v in SPECIAL_DMG) update(a.id, { special: v as SpecialDmgType, reaction: "none" });
                        else update(a.id, { special: "normal", reaction: v as AmpReaction });
                      }}
                    >
                      {Object.entries(AMP_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      <optgroup label="Counts as Lunar / Stellar DMG">
                        {(Object.keys(SPECIAL_DMG) as SpecialDmgType[]).map((t) => <option key={t} value={t}>{SPECIAL_DMG[t].label}</option>)}
                      </optgroup>
                    </select>
                  ) : a.reactionKey === "swirl" ? (
                    <select value={rotation.swirlElement} onChange={(e) => onChange({ ...rotation, swirlElement: e.target.value as Element })}>
                      {(["pyro", "hydro", "electro", "cryo"] as Element[]).map((el) => <option key={el} value={el}>{ELEMENT_LABELS[el]}</option>)}
                    </select>
                  ) : <span className="muted">–</span>}
                </td>
                <td>
                  {castOnly ? (
                    <span className="muted">–</span>
                  ) : a.kind === "talent" && element ? (
                    <select className="elsel" style={{ color: ELEMENT_COLORS[element] }} value={element}
                      onChange={(e) => update(a.id, { element: e.target.value as Element })}>
                      {ELEMENTS.map((el) => <option key={el} value={el}>{ELEMENT_LABELS[el]}</option>)}
                    </select>
                  ) : element ? <span style={{ color: ELEMENT_COLORS[element] }}>{ELEMENT_LABELS[element]}</span> : null}
                </td>
                <td className="r">
                  <input type="number" className="num small" min={0} step={1} value={a.count} onChange={(e) => update(a.id, { count: Math.max(0, Number(e.target.value) || 0) })} />
                </td>
                <td className="r">{castOnly ? <span className="muted small">no damage</span> : fmt(perUse)}</td>
                <td className="r strong">{castOnly ? <span className="muted">–</span> : fmt(total)}</td>
                <td className="nowrap">
                  <button className="ghost x" onClick={() => move(a.id, -1)} title="Move up">↑</button>
                  <button className="ghost x" onClick={() => move(a.id, 1)} title="Move down">↓</button>
                  <button className="ghost x" onClick={() => remove(a.id)} title="Remove">✕</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="kqm">
        <h3>Starter rotation from KQM guides</h3>
        {matches.length > 0 && chosen ? (
          <>
            <div className="row tight">
              <select value={pick} onChange={(e) => { setPick(Number(e.target.value)); setApplied(null); }}>
                {matches.slice(0, 80).map((m, i) => (
                  <option key={i} value={i}>
                    {m.overlap}/{members.length} match · {charName(m.rot.guide)} guide · {m.rot.section !== "Example Teams" ? `${m.rot.section} · ` : ""}{m.rot.title || m.rot.team}
                  </option>
                ))}
              </select>
              <button onClick={applyKqm}>Use this rotation</button>
            </div>
            <div className="kqmtext">
              {chosen.rot.team && <div className="muted small">Team: {chosen.rot.team}</div>}
              <code>{chosen.rot.text}</code>
              {guideUrl(chosen.rot.guide) && (
                <a href={guideUrl(chosen.rot.guide)} target="_blank" rel="noreferrer" className="small">{charName(chosen.rot.guide)} guide ↗</a>
              )}
            </div>
            {applied && applied.text === chosen.rot.text && (
              <p className="hint small">
                Imported.{applied.skipped.length > 0 && ` Skipped: ${applied.skipped.join(", ")}.`}
                {applied.unmapped.length > 0 && ` Not mapped: ${applied.unmapped.join(", ")}.`}{" "}
                <Info text="Counts are button presses from the notation. Summons, DoTs and coordinated attacks that hit several times need their count raised. Set the rotation length above." />
              </p>
            )}
          </>
        ) : (
          <p className="muted small">No matching KQM rotation for this team.</p>
        )}
      </div>

      <div className="row">
        <button onClick={add}>+ Action</button>
        <button className="ghost" onClick={() => onChange({ ...rotation, actions: suggestRotation(members) })}
          title="Skill + Burst for each member, plus 3× normal combo for slot 1">
          Generic starter (E + Q each)
        </button>
        {rotation.actions.length > 0 && <button className="ghost" onClick={() => onChange({ ...rotation, actions: [] })}>Clear</button>}
      </div>
    </section>
  );
}
