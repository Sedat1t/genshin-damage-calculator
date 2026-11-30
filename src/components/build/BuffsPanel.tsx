import { useState } from "react";
import type { Effect, Stats } from "../../model/types";
import type { BuildResult, BuildState } from "../../calc/evaluateBuild";
import { STAT_LABELS, fmtStat } from "../../model/statKeys";
import { effectValue } from "../../calc/characterStats";
import type { TeamEffect } from "../../calc/teamBuffs";
import { Info } from "../common/Info";

const PRESETS: { label: string; stats: Stats }[] = [
  { label: "Zhongli shield (RES −20%)", stats: { res_: 20 } },
  { label: "Noblesse 4pc in party (ATK +20%)", stats: { atk_: 20 } },
  { label: "A Thousand Floating Dreams in party (EM +40)", stats: { eleMas: 40 } },
  { label: "Instructor 4pc in party (EM +120)", stats: { eleMas: 120 } },
  { label: "Millelith 4pc in party (ATK +20%)", stats: { atk_: 20 } },
  { label: "Superconduct (Physical RES −40%)", stats: { physical_res_: 40 } },
  { label: "Xingqiu C4 (Skill Base DMG ×1.5)", stats: { skill_baseMult_: 50 } },
  { label: "Moonsign team bonus (Lunar DMG up to +36%)", stats: { lunar_dmg_: 36 } },
  { label: "Lisa A4 (enemy DEF −15%)", stats: { def_red_: 15 } },
  { label: "Nahida C2 (enemy DEF −30%)", stats: { def_red_: 30 } },
  { label: "Mona C1 (Vaporize +15%, Swirl/EC +15%)", stats: { vaporize_dmg_: 15, swirl_dmg_: 15, electrocharged_dmg_: 15 } },
];

function EffectRow({ e, state, value, onChange }: { e: Effect; state?: BuildState["effectState"]; value?: number; onChange: (v: number) => void }) {
  const v = value ?? effectValue(e, state ?? {});
  const statText = Object.entries(e.stats).map(([k, val]) => `${STAT_LABELS[k] ?? k} ${val > 0 ? "+" : ""}${fmtStat(k, val)}`).join(", ");
  return (
    <div className="effect">
      {e.maxStacks ? (
        <select value={v} onChange={(ev) => onChange(Number(ev.target.value))}>
          {Array.from({ length: e.maxStacks + 1 }, (_, i) => <option key={i} value={i}>{i}×</option>)}
        </select>
      ) : (
        <input type="checkbox" checked={v > 0} onChange={(ev) => onChange(ev.target.checked ? 1 : 0)} />
      )}
      {e.note ? (
        // auto-detected from a description: show the stat change, full sentence on hover
        <div>
          <div>
            {statText || e.label}{e.maxStacks ? " per stack" : ""} <small className="hint">auto</small>
            <Info text={`${e.label} (${e.note})`} />
          </div>
          <small className="muted">{e.label.split(":")[0]}</small>
          {e.team && <small className="tag">Team</small>}
        </div>
      ) : (
        <div>
          <div>{e.label}</div>
          {statText && <small className="muted">{statText}{e.maxStacks ? " per stack" : ""}</small>}
          {e.team && <small className="tag">Team</small>}
        </div>
      )}
    </div>
  );
}

export function BuffsPanel({
  result,
  build,
  onEffectState,
  onCustomBuffs,
  teamEffects = [],
  teamValue,
  onTeamEffect,
}: {
  result: BuildResult;
  build: BuildState;
  onEffectState: (s: BuildState["effectState"]) => void;
  onCustomBuffs: (s: Stats) => void;
  teamEffects?: TeamEffect[];
  teamValue?: (te: TeamEffect) => number;
  onTeamEffect?: (te: TeamEffect, v: number) => void;
}) {
  const [newKey, setNewKey] = useState("atk_");
  const [newVal, setNewVal] = useState("");
  const set = (id: string, v: number) => onEffectState({ ...build.effectState, [id]: v });
  const weaponEffects = result.effects.filter((e) => e.id.startsWith("weapon:"));
  const teamGroups = new Map<string, TeamEffect[]>();
  for (const te of teamEffects) teamGroups.set(te.sourceName, [...(teamGroups.get(te.sourceName) ?? []), te]);

  const addBuff = (stats: Stats) => {
    const next = { ...build.customBuffs };
    for (const [k, v] of Object.entries(stats)) next[k] = (next[k] ?? 0) + v;
    onCustomBuffs(next);
  };

  return (
    <>
      {teamEffects.length > 0 && (
        <section className="panel">
          <h2>Team buffs <Info text="Elemental resonance, support kits (values from lunaris talent data) and party-wide effects from teammates' sets and weapons." /></h2>
          {[...teamGroups.entries()].map(([src, list]) => (
            <div key={src} className="group">
              <div className="grouphead"><b>{src}</b></div>
              {list.map((te) => (
                <EffectRow key={te.id} e={{ ...te, label: te.label.replace(`${src}: `, "") }} value={teamValue?.(te)} onChange={(v) => onTeamEffect?.(te, v)} />
              ))}
            </div>
          ))}
        </section>
      )}

      <section className="panel">
        <h2>Set bonuses</h2>
        {result.setGroups.length === 0 && <p className="muted">No 2-piece or 4-piece set active.</p>}
        {result.setGroups.map((g) => (
          <div key={`${g.key}${g.pieces}`} className="group">
            <div className="grouphead">
              <b>{g.name} ({g.pieces})</b>
            </div>
            {g.effects.map((e) => <EffectRow key={e.id} e={e} state={build.effectState} onChange={(v) => set(e.id, v)} />)}
            {!g.automated && <p className="muted small">Not modeled – use Custom buffs <Info text={g.description} /></p>}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Weapon passive</h2>
        {!result.weapon?.passive && <p className="muted">No passive.</p>}
        {weaponEffects.map((e) => <EffectRow key={e.id} e={e} state={build.effectState} onChange={(v) => set(e.id, v)} />)}
        {result.weapon?.passive && weaponEffects.length === 0 && (
          <p className="muted small">No stat effects detected.</p>
        )}
      </section>

      <section className="panel">
        <h2>Custom buffs <Info text={'For team buffs, passives, constellations etc. Percent values in %. "Base DMG Multiplier" scales only the talent part (50 = ×1.5); "Flat DMG" is added before DMG Bonus.'} /></h2>
        {Object.entries(build.customBuffs).filter(([, v]) => v !== 0).map(([k, v]) => (
          <div key={k} className="buff">
            <span>{STAT_LABELS[k] ?? k}</span>
            <input type="number" className="num" value={v} onChange={(e) => onCustomBuffs({ ...build.customBuffs, [k]: Number(e.target.value) })} />
            <button className="ghost x" onClick={() => { const n = { ...build.customBuffs }; delete n[k]; onCustomBuffs(n); }}>✕</button>
          </div>
        ))}
        <div className="row tight">
          <select value={newKey} onChange={(e) => setNewKey(e.target.value)}>
            {Object.entries(STAT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <input type="number" className="num" placeholder="Value" value={newVal} onChange={(e) => setNewVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && newVal) { addBuff({ [newKey]: Number(newVal) }); setNewVal(""); } }} />
          <button disabled={!newVal} onClick={() => { addBuff({ [newKey]: Number(newVal) }); setNewVal(""); }}>+</button>
        </div>
        <details>
          <summary>Presets</summary>
          {PRESETS.map((p) => <button key={p.label} className="ghost preset" onClick={() => addBuff(p.stats)}>{p.label}</button>)}
        </details>
      </section>
    </>
  );
}
