import { useEffect, useMemo, useState } from "react";
import type { Element } from "../../model/types";
import { ELEMENTS } from "../../model/types";
import type { TeamMember } from "../../calc/teamBuffs";
import { AMP_LABELS, SPECIAL_CHOICES, SPECIAL_DMG, TRANSFORMATIVE, type AmpReaction, type Enemy, type SpecialDmgType } from "../../calc/damageFormula";
import {
  ACTION_SECONDS, computeRotation, memberRows, newId, parseRotationText, rotationToText, stepsFromKqm, suggestSteps,
  type RotationState, type RotationStep,
} from "../../calc/rotation";
import { buildFor, matchingRotations, type KqmData } from "../../sources/kqmGuides";
import { ELEMENT_COLORS, ELEMENT_LABELS } from "../../model/statKeys";
import { Info } from "../common/Info";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const TALENT_SHORT = { normal: "N", skill: "E", burst: "Q", passive: "P" } as const;
const BUFF_COLORS = ["#e6b350", "#8fb8ff", "#7fd39b", "#d6a8ff", "#f08a8a", "#9fe0ee", "#f0b232", "#b98bf1"];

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
  const result = useMemo(() => computeRotation(members, rotation, enemy), [members, rotation, enemy]);
  const rowsBySlot = useMemo(() => new Map(members.map((m) => [m.slot, memberRows(m)])), [members]);
  const matches = useMemo(() => matchingRotations(kqm, members.map((m) => m.char.id)), [kqm, members]);
  const [pick, setPick] = useState(0);
  const [text, setText] = useState(() => rotationToText(rotation.steps, members));
  const [textMsg, setTextMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  // keep the text box in sync when steps change elsewhere
  useEffect(() => setText(rotationToText(rotation.steps, members)), [rotation.steps, members]);

  const setSteps = (steps: RotationStep[]) => onChange({ ...rotation, steps });
  const updateStep = (id: string, patch: Partial<RotationStep>) => setSteps(rotation.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const removeStep = (id: string) => setSteps(rotation.steps.filter((s) => s.id !== id));
  const moveStep = (id: string, dir: -1 | 1) => {
    const i = rotation.steps.findIndex((s) => s.id === id);
    const j = i + dir;
    if (j < 0 || j >= rotation.steps.length) return;
    const next = [...rotation.steps];
    [next[i], next[j]] = [next[j], next[i]];
    setSteps(next);
  };

  const applyText = () => {
    const { steps, unknown } = parseRotationText(text, members);
    setSteps(steps);
    setTextMsg(unknown.length ? `Not recognised (not in team?): ${unknown.join(", ")}` : `${steps.length} steps`);
  };

  const chosen = matches[Math.min(pick, Math.max(0, matches.length - 1))];
  const applyKqm = () => {
    if (!chosen) return;
    const { steps, skipped } = stepsFromKqm(chosen.rot, members);
    setSteps(steps);
    setTextMsg(skipped.length ? `Imported from KQM. Skipped (not in your team): ${skipped.map(charName).join(", ")}` : "Imported from KQM");
  };
  const guideUrl = (id: string) => kqm?.guides[id]?.quick ?? kqm?.guides[id]?.full;

  if (!members.length) {
    return (
      <section className="panel">
        <h2>Rotation & DPS</h2>
        <p className="muted">Build a team on the left to calculate a rotation.</p>
      </section>
    );
  }

  const scale = Math.max(result.length, result.computedLength, 1);
  const maxMember = Math.max(1, ...result.perMember.map((p) => p.total));
  const windowsByEffect = new Map<string, typeof result.windows>();
  for (const w of result.windows) windowsByEffect.set(w.effect.id, [...(windowsByEffect.get(w.effect.id) ?? []), w]);

  return (
    <section className="panel rotation">
      <h2>
        Rotation & DPS
        <Info text="Method of the KQM Theorycrafting Library: a rotation is a list of steps with durations. Rotation length = sum of the step durations (or your own value). DPS = damage per rotation ÷ length. Timed buffs only count for steps inside their window (taken when the step starts). Reactions apply to the chosen share of hits." />
      </h2>

      {/* summary */}
      <div className="summary">
        <div className="big">
          <span className="muted small">Team DPS</span>
          <b>{fmt(result.dps)}</b>
        </div>
        <div className="big">
          <span className="muted small">Damage / rotation</span>
          <b>{fmt(result.total)}</b>
        </div>
        <label className="big">
          <span className="muted small">
            Rotation length (s) <Info text={`Sum of step durations: ${result.computedLength} s. Enter a value to override it (e.g. to match a 20 s buff cycle).`} />
          </span>
          <input type="number" className="num" min={1} step={0.5} placeholder={String(result.computedLength)} value={rotation.lengthOverride ?? ""}
            onChange={(e) => onChange({ ...rotation, lengthOverride: e.target.value ? Math.max(0.5, Number(e.target.value)) : undefined })} />
        </label>
        <div className="big">
          <span className="muted small">Time to kill</span>
          <b>{result.timeToKill ? `${result.timeToKill.toFixed(1)} s` : "–"}</b>
          {enemy.hp ? <span className="muted small">{fmt(enemy.hp)} HP</span> : null}
        </div>
      </div>

      {/* fast input */}
      <div className="rotinput">
        <label className="muted small">
          Rotation as text <Info text={`One step per character, separated by ">". Inputs in KQM notation: E / tE (tap), hE (hold), Q, N1–N5 (normal combo), C (charged), P (plunge), D/J (dash/jump), 3[N2C] = three times. Characters can be written by name, short name or slot number. Example: Furina ED Q > Bennett EQ > Hu Tao E 3[N2C] Q`} />
        </label>
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Furina ED Q > Bennett EQ > Hu Tao E 3[N2C] Q" />
        <div className="row tight">
          <button onClick={applyText}>Apply text</button>
          <button className="ghost" onClick={() => setSteps(suggestSteps(members))} title="E + Q for every member, plus a normal combo for slot 1">Starter</button>
          {rotation.steps.length > 0 && <button className="ghost" onClick={() => setSteps([])}>Clear</button>}
          {textMsg && <span className="muted small">{textMsg}</span>}
        </div>
        {matches.length > 0 && chosen && (
          <div className="row tight kqmpick">
            <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {matches.slice(0, 80).map((m, i) => (
                <option key={i} value={i}>
                  KQM · {m.overlap}/{members.length} · {charName(m.rot.guide)} · {m.rot.title || m.rot.team}
                </option>
              ))}
            </select>
            <button className="ghost" onClick={applyKqm} title={chosen.rot.text}>Use KQM rotation</button>
            {guideUrl(chosen.rot.guide) && <a className="small" href={guideUrl(chosen.rot.guide)} target="_blank" rel="noreferrer">guide ↗</a>}
          </div>
        )}
      </div>

      {/* timeline */}
      {result.steps.length > 0 && (
        <div className="timeline">
          <div className="tl-ruler">
            {Array.from({ length: Math.floor(scale / 5) + 1 }, (_, i) => (
              <span key={i} style={{ left: `${((i * 5) / scale) * 100}%` }}>{i * 5}s</span>
            ))}
            {result.length < scale && <span className="tl-end" style={{ left: `${(result.length / scale) * 100}%` }}>end</span>}
          </div>
          {members.map((m) => (
            <div key={m.slot} className="tl-lane">
              <span className="tl-name" style={{ color: ELEMENT_COLORS[m.element] }}>{m.char.name}</span>
              <div className="tl-track">
                {result.steps.filter((s) => s.step.slot === m.slot).map((s) => (
                  <div key={s.step.id} className={`tl-step ${open === s.step.id ? "open" : ""}`}
                    style={{ left: `${(s.start / scale) * 100}%`, width: `${(s.duration / scale) * 100}%`, borderColor: ELEMENT_COLORS[m.element] }}
                    title={`${s.step.inputs || "(hits)"} · ${s.start.toFixed(1)}–${(s.start + s.duration).toFixed(1)} s · ${fmt(s.total)} DMG`}
                    onClick={() => setOpen(open === s.step.id ? null : s.step.id)}>
                    {s.step.inputs || "•"}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {[...windowsByEffect.entries()].map(([id, ws], i) => (
            <div key={id} className="tl-lane buff">
              <span className="tl-name" title={ws[0].effect.label}>{ws[0].effect.sourceName}</span>
              <div className="tl-track">
                {ws.map((w, j) => (
                  <div key={j} className="tl-buff" title={`${w.effect.label}: ${w.start.toFixed(1)}–${w.end.toFixed(1)} s`}
                    style={{ left: `${(w.start / scale) * 100}%`, width: `${(Math.min(w.end, scale) - w.start) / scale * 100}%`, background: BUFF_COLORS[i % BUFF_COLORS.length] }}>
                    {w.effect.label.replace(`${w.effect.sourceName}: `, "").split(":")[0]}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* damage share */}
      <div className="bars">
        {result.perMember.map((p) => (
          <div key={p.slot} className="barrow">
            <span>{p.name}</span>
            <div className="bar"><div style={{ width: `${(p.total / maxMember) * 100}%`, background: ELEMENT_COLORS[p.element] }} /></div>
            <span className="r">{result.total ? ((p.total / result.total) * 100).toFixed(1) : "0"} %</span>
            <span className="r muted">{fmt(result.length ? p.total / result.length : 0)} DPS</span>
          </div>
        ))}
      </div>

      {/* steps */}
      <h3>Steps</h3>
      <table className="rot steps">
        <thead>
          <tr>
            <th>#</th>
            <th>Character</th>
            <th>Inputs</th>
            <th className="r">Time (s)</th>
            <th>Reaction</th>
            <th className="r">Damage</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {result.steps.map((s, i) => {
            const rows = rowsBySlot.get(s.step.slot) ?? [];
            const usedIds = new Set(s.rows.map((r) => r.row.id));
            const isOpen = open === s.step.id;
            return [
              <tr key={s.step.id} className={s.member ? "" : "dim"}>
                <td className="muted">{i + 1}</td>
                <td>
                  <select value={s.step.slot} onChange={(e) => updateStep(s.step.id, { slot: Number(e.target.value), counts: undefined, extra: undefined, elements: undefined, specials: undefined })}>
                    {members.map((m) => <option key={m.slot} value={m.slot}>{m.char.name}</option>)}
                  </select>
                </td>
                <td>
                  <input className="inputs" value={s.step.inputs} placeholder="e.g. EQ or 3[N2C]" onChange={(e) => updateStep(s.step.id, { inputs: e.target.value, counts: undefined })} />
                  {s.unmapped.length > 0 && <div className="warnc small">Not mapped: {s.unmapped.join(", ")}</div>}
                </td>
                <td className="r">
                  <input type="number" className="num small" min={0.1} step={0.1} value={s.step.duration ?? ""} placeholder={s.duration.toFixed(1)}
                    onChange={(e) => updateStep(s.step.id, { duration: e.target.value ? Math.max(0.1, Number(e.target.value)) : undefined })} />
                </td>
                <td className="nowrap">
                  <select value={s.step.reaction} onChange={(e) => updateStep(s.step.id, { reaction: e.target.value as AmpReaction })}>
                    {Object.entries(AMP_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {s.step.reaction !== "none" && (
                    <span title="Share of eligible hits that react">
                      {" "}<input type="number" className="num tiny" min={0} max={100} step={5} value={s.step.share} onChange={(e) => updateStep(s.step.id, { share: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />%
                    </span>
                  )}
                </td>
                <td className="r strong">{fmt(s.total)}</td>
                <td className="nowrap">
                  <button className="ghost x" onClick={() => setOpen(isOpen ? null : s.step.id)} title="Hits, counts and buffs">{isOpen ? "▴" : "▾"}</button>
                  <button className="ghost x" onClick={() => moveStep(s.step.id, -1)} title="Move up">↑</button>
                  <button className="ghost x" onClick={() => moveStep(s.step.id, 1)} title="Move down">↓</button>
                  <button className="ghost x" onClick={() => removeStep(s.step.id)} title="Remove">✕</button>
                </td>
              </tr>,
              isOpen && (
                <tr key={`${s.step.id}-d`} className="stepdetail">
                  <td />
                  <td colSpan={6}>
                    <table className="mini">
                      <thead>
                        <tr>
                          <th>Hit</th>
                          <th className="r">Count <Info text="Number of times this hit lands per rotation. Raise it for summons, DoTs and coordinated attacks that hit several times per cast." /></th>
                          <th>Type</th>
                          <th className="r">Avg per hit</th>
                          <th className="r">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.rows.map((r) => (
                          <tr key={r.row.id}>
                            <td>
                              {TALENT_SHORT[r.row.talent]} · {r.row.label}
                              {r.special && <small className="lunar">{SPECIAL_DMG[r.special].short}</small>}
                              {r.reacts && <small className="hint"> · {s.step.share}% {AMP_LABELS[s.step.reaction]}</small>}
                            </td>
                            <td className="r">
                              {r.row.castOnly ? <span className="muted small">buff</span> : (
                                <input type="number" className="num tiny" min={0} value={r.count}
                                  onChange={(e) => updateStep(s.step.id, { counts: { ...s.step.counts, [r.row.id]: Math.max(0, Number(e.target.value) || 0) } })} />
                              )}
                            </td>
                            <td>
                              {r.row.castOnly ? <span className="muted">–</span> : (
                                <select className="elsel" style={{ color: ELEMENT_COLORS[r.element] }} value={r.special ? `${r.special}:${r.element}` : r.element}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    const sp = SPECIAL_CHOICES.find((c) => c.value === v);
                                    updateStep(s.step.id, sp
                                      ? { specials: { ...s.step.specials, [r.row.id]: sp.type }, elements: { ...s.step.elements, [r.row.id]: sp.element } }
                                      : { specials: { ...s.step.specials, [r.row.id]: "normal" as SpecialDmgType | "normal" }, elements: { ...s.step.elements, [r.row.id]: v as Element } });
                                  }}>
                                  {ELEMENTS.map((el) => <option key={el} value={el}>{ELEMENT_LABELS[el]}</option>)}
                                  <optgroup label="Lunar / Stellar DMG">
                                    {SPECIAL_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                                  </optgroup>
                                </select>
                              )}
                            </td>
                            <td className="r">{r.row.castOnly ? <span className="muted small">no damage</span> : fmt(r.perUse)}</td>
                            <td className="r">{r.row.castOnly ? "–" : fmt(r.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="row tight">
                      <label className="muted small">
                        Infusion{" "}
                        <select value={s.step.infusion ?? ""} onChange={(e) => updateStep(s.step.id, { infusion: (e.target.value || undefined) as Element | undefined })}>
                          <option value="">None</option>
                          {ELEMENTS.filter((el) => el !== "physical").map((el) => <option key={el} value={el}>{ELEMENT_LABELS[el]}</option>)}
                        </select>
                      </label>
                      <select value="" onChange={(e) => e.target.value && updateStep(s.step.id, { extra: [...(s.step.extra ?? []), e.target.value] })}>
                        <option value="">+ Add hit (summon tick, passive …)</option>
                        {rows.filter((r) => !usedIds.has(r.id) && !r.castOnly).map((r) => (
                          <option key={r.id} value={r.id}>{TALENT_SHORT[r.talent]} · {r.label}</option>
                        ))}
                      </select>
                      <span className="muted small">
                        Starts at {s.start.toFixed(1)} s{s.estimated ? ` · time estimated (E ${ACTION_SECONDS.tapE}s, Q ${ACTION_SECONDS.burst}s, hit ${ACTION_SECONDS.normalHit}s …)` : ""}
                      </span>
                    </div>
                    {s.buffs.length > 0 && <div className="muted small">Timed buffs active: {s.buffs.join(" · ")}</div>}
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
      <button className="ghost small" onClick={() => setSteps([...rotation.steps, { id: newId(), slot: members[0].slot, inputs: "E", reaction: "none", share: 100 }])}>+ Step</button>

      {/* transformative reactions */}
      <h3>
        Reactions per rotation <Info text="Transformative and Lunar/Stellar reactions are not tied to a single hit. Enter how often they happen per rotation, e.g. Swirl ×4 or Hyperbloom ×12." />
      </h3>
      {result.reactions.length > 0 && (
        <table className="rot">
          <tbody>
            {result.reactions.map((r) => (
              <tr key={r.entry.id} className={r.valid ? "" : "dim"}>
                <td>
                  <select value={r.entry.slot} onChange={(e) => onChange({ ...rotation, reactions: rotation.reactions.map((x) => (x.id === r.entry.id ? { ...x, slot: Number(e.target.value) } : x)) })}>
                    {members.map((m) => <option key={m.slot} value={m.slot}>{m.char.name}</option>)}
                  </select>
                </td>
                <td>
                  <select value={r.entry.reactionKey} onChange={(e) => onChange({ ...rotation, reactions: rotation.reactions.map((x) => (x.id === r.entry.id ? { ...x, reactionKey: e.target.value } : x)) })}>
                    {TRANSFORMATIVE.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                  </select>
                  {r.entry.reactionKey === "swirl" && (
                    <select value={rotation.swirlElement} onChange={(e) => onChange({ ...rotation, swirlElement: e.target.value as Element })}>
                      {(["pyro", "hydro", "electro", "cryo"] as Element[]).map((el) => <option key={el} value={el}>{ELEMENT_LABELS[el]}</option>)}
                    </select>
                  )}
                </td>
                <td className="r">
                  ×<input type="number" className="num tiny" min={0} value={r.entry.count} onChange={(e) => onChange({ ...rotation, reactions: rotation.reactions.map((x) => (x.id === r.entry.id ? { ...x, count: Math.max(0, Number(e.target.value) || 0) } : x)) })} />
                </td>
                <td className="r">{fmt(r.perUse)}</td>
                <td className="r strong">{fmt(r.total)}</td>
                <td><button className="ghost x" onClick={() => onChange({ ...rotation, reactions: rotation.reactions.filter((x) => x.id !== r.entry.id) })}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button className="ghost small" onClick={() => onChange({ ...rotation, reactions: [...rotation.reactions, { id: newId(), slot: members[0].slot, reactionKey: "swirl", count: 1 }] })}>+ Reaction</button>

      {/* energy */}
      <h3>
        Energy <Info text="KQM energy table: a particle gives 3 energy to a character of the same element, 1 to others, a clear particle 2; characters off the field get 60% (4-member party). Particles land on whoever is on the field in the next step. Particles per Skill come from lunaris and are only an estimate for summons that create particles over time – enter the real number if you know it. Required ER = burst cost × bursts ÷ energy per rotation." />
      </h3>
      <table className="rot energy">
        <thead>
          <tr>
            <th>Character</th>
            <th className="r">Particles / Skill</th>
            <th className="r">Energy / rotation</th>
            <th className="r">Burst</th>
            <th className="r">Your ER</th>
            <th className="r">Needed ER</th>
            <th className="r">KQM guide <Info text="ER recommendation from the character's KQM Quick Guide (depends on the team)." /></th>
          </tr>
        </thead>
        <tbody>
          {result.energy.map((e) => {
            const ok = e.requiredER === null || e.er >= e.requiredER;
            return (
              <tr key={e.slot}>
                <td>{e.name}</td>
                <td className="r">
                  <input type="number" className="num tiny" min={0} step={0.5} value={rotation.particles?.[e.slot] ?? ""} placeholder={String(e.particlesPerCast)}
                    onChange={(ev) => onChange({ ...rotation, particles: { ...rotation.particles, [e.slot]: ev.target.value === "" ? (undefined as unknown as number) : Number(ev.target.value) } })} />
                  {e.estimated && <small className="hint" title="Summon that creates particles over time – lunaris only gives one generation"> est.</small>}
                </td>
                <td className="r">{e.raw.toFixed(1)}</td>
                <td className="r">{e.bursts ? `${e.bursts} × ${e.cost}` : "–"}</td>
                <td className="r">{e.er.toFixed(0)}%</td>
                <td className="r">
                  {e.requiredER === null ? <span className="muted">–</span> : !isFinite(e.requiredER) ? <span className="warnc">no particles</span> : (
                    <span className={ok ? "okc" : "warnc"}>{e.requiredER.toFixed(0)}% {ok ? "✓" : "✗"}</span>
                  )}
                </td>
                <td className="r small muted">
                  {(() => {
                    const m = members.find((x) => x.slot === e.slot);
                    const er = m && buildFor(kqm, m.char.id)?.er;
                    if (!er?.length) return "–";
                    const vals = er.map((x) => x.value);
                    return <span title={er.map((x) => `${x.label}: ${x.value}`).join("\n")}>{vals.length > 1 ? `${vals.at(-1)} – ${vals[0]}` : vals[0]}</span>;
                  })()}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Needed ER assumes only the Skills in your rotation. Real rotations often use Skills more than once and get particles from
        enemies – add those below for a fair comparison with the KQM guide values.
      </p>
      <label className="muted small">
        Clear particles from enemies per rotation{" "}
        <input type="number" className="num tiny" min={0} step={1} value={rotation.enemyParticles} onChange={(e) => onChange({ ...rotation, enemyParticles: Math.max(0, Number(e.target.value) || 0) })} />
      </label>
    </section>
  );
}
