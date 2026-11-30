import type { CharacterData } from "../../model/types";
import type { BuildState } from "../../calc/evaluateBuild";
import { constellationTalentBoost } from "../../calc/talentMultipliers";
import { ELEMENT_COLORS, STAT_LABELS, lunarisElement, lunarisStatKey } from "../../model/statKeys";
import { characterIcon } from "../../model/assets";
import { WEAPON_TYPE_LABELS } from "../common/Filters";
import { LevelSelect } from "../common/LevelSelect";

/** Header of the Build tab: character, KQM links, level, constellation and talents. */
export function CharacterPanel({
  char,
  build,
  onChange,
  onReset,
  hasGood,
  guide,
  talentPriority,
}: {
  char: CharacterData;
  build: BuildState;
  onChange: (p: Partial<BuildState>) => void;
  onReset: () => void;
  hasGood: boolean;
  /** KQM guide links */
  guide?: { quick?: string; full?: string };
  talentPriority?: string[];
}) {
  const el = lunarisElement(char.element);
  const boost = constellationTalentBoost(char, build.constellation);
  const ascKey = lunarisStatKey(char.ascensionStat);

  return (
    <section className="panel build">
      <div className="charhead">
        <img src={characterIcon(char.icon)} alt="" />
        <div>
          <h2 style={{ color: ELEMENT_COLORS[el] }}>{char.name}</h2>
          <span className="muted">
            {char.rarity}★ · {char.element} · {WEAPON_TYPE_LABELS[char.weapon] ?? char.weapon} · Ascension stat: {ascKey ? STAT_LABELS[ascKey] : "–"}
          </span>
          {char.unreleased && (
            <div className="betanote small">Unreleased character – stats and talents come from the lunaris beta data and may still change.</div>
          )}
          {talentPriority?.length ? <div className="small kqmprio" title="Talent priority from the KQM Quick Guide">KQM talent priority: {talentPriority.join(" · ")}</div> : null}
        </div>
        <div className="guidelinks right">
          {guide?.full && <a href={guide.full} target="_blank" rel="noreferrer" title="Full character guide on keqingmains.com">KQM guide ↗</a>}
          {guide?.quick && <a href={guide.quick} target="_blank" rel="noreferrer" title="Quick guide on keqingmains.com">Quick guide ↗</a>}
          {!guide && <span className="muted small">No KQM guide yet</span>}
        </div>
        {hasGood && <button className="ghost" onClick={onReset} title="Reload level, talents, weapon and artifacts from your GOOD inventory">Reset from inventory</button>}
      </div>

      <div className="grid2">
        <label>
          Level
          <LevelSelect level={build.level} asc={build.ascension} onChange={(level, ascension) => onChange({ level, ascension })} />
        </label>
        <label>
          Constellation
          <select value={build.constellation} onChange={(e) => onChange({ constellation: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map((c) => <option key={c} value={c}>C{c}</option>)}
          </select>
        </label>
        {(["normal", "skill", "burst"] as const).map((t) => (
          <label key={t}>
            {{ normal: "Normal Attack", skill: "Elemental Skill", burst: "Elemental Burst" }[t]}
            <span className="row tight">
              <input type="number" className="num" min={1} max={10} value={build.talents[t]}
                onChange={(e) => onChange({ talents: { ...build.talents, [t]: Math.max(1, Math.min(10, Number(e.target.value) || 1)) } })} />
              {boost[t] > 0 && <span className="badge" title="From constellation">+{boost[t]} → {build.talents[t] + boost[t]}</span>}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
