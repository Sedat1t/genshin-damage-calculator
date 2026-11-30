import { useMemo, useState } from "react";
import type { CharacterData, Element, Stats } from "../../model/types";
import { ELEMENTS } from "../../model/types";
import type { BuildState } from "../../calc/evaluateBuild";
import { constellationTalentBoost, defaultElement, rowTag, talentRows } from "../../calc/talentMultipliers";
import {
  AMP_LABELS, SPECIAL_CHOICES, SPECIAL_DMG, TRANSFORMATIVE, directSpecialDamage, specialElement, hitDamage, levelMultiplier, sumResults, transformativeDamage,
  type AmpReaction, type Enemy, type SpecialDmgType,
} from "../../calc/damageFormula";
import { ELEMENT_COLORS, ELEMENT_LABELS } from "../../model/statKeys";
import { hasSupportKit } from "../../calc/teamBuffs";
import { Info } from "../common/Info";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

const TALENT_LABELS = { normal: "Normal Attack", skill: "Elemental Skill", burst: "Elemental Burst", passive: "Passive talents" } as const;

export function DamagePanel({
  char,
  build,
  stats,
  enemy,
  charElement,
}: {
  char: CharacterData;
  build: BuildState;
  stats: Stats;
  enemy: Enemy;
  charElement: Element;
}) {
  const [reaction, setReaction] = useState<AmpReaction>("none");
  const [infusion, setInfusion] = useState<Element | "none">("none");
  const [overrides, setOverrides] = useState<Record<string, Element>>({});
  // per row: "normal" or a Lunar type (default: detected from the talent data)
  const [typeOverrides, setTypeOverrides] = useState<Record<string, SpecialDmgType | "normal">>({});
  const [swirlEl, setSwirlEl] = useState<Element>("pyro");

  const boost = constellationTalentBoost(char, build.constellation);
  const levels = {
    normal: build.talents.normal + boost.normal,
    skill: build.talents.skill + boost.skill,
    burst: build.talents.burst + boost.burst,
  };
  // cast-only actions (pure buffs) belong to rotations, not to the damage tables
  const rows = useMemo(() => talentRows(char, levels).filter((r) => !r.castOnly), [char, levels.normal, levels.skill, levels.burst]); // eslint-disable-line react-hooks/exhaustive-deps

  const computed = rows.map((row) => {
    const chosen = typeOverrides[row.id] ?? row.special ?? "normal";
    const lunar = chosen === "normal" ? undefined : chosen;
    const baseElement = overrides[row.id] ?? defaultElement(row, char, charElement, infusion);
    const element = lunar ? specialElement(lunar, overrides[row.id], charElement, baseElement) : baseElement;
    const results = row.hits.map((hit) =>
      lunar
        ? directSpecialDamage(hit, { stats, enemy, element, extraBonus: row.bonus, tag: rowTag(row) }, lunar)
        : hitDamage(hit, { stats, charLevel: build.level, enemy, attackType: row.attackType, element, reaction, tag: rowTag(row) }),
    );
    return { row, element, lunar, total: sumResults(results), perHit: results };
  });

  const lm = levelMultiplier(build.level);

  return (
    <section className="panel results">
      <h2>Damage per attack <span className="muted small">vs. {enemy.name ?? "custom enemy"} (Lv. {enemy.level})</span></h2>
      <div className="controls">
        <label>
          Reaction
          <select value={reaction} onChange={(e) => setReaction(e.target.value as AmpReaction)}>
            {Object.entries(AMP_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>
          Infusion (normal attacks)
          <select value={infusion} onChange={(e) => setInfusion(e.target.value as Element | "none")}>
            <option value="none">None</option>
            {ELEMENTS.filter((e) => e !== "physical").map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
          </select>
        </label>
      </div>

      {(["normal", "skill", "burst", "passive"] as const).map((t) => {
        const list = computed.filter((c) => c.row.talent === t);
        const skill = t === "passive" ? null : char.skills[t];
        const lv = t === "passive" ? 0 : levels[t];
        if (t === "passive") {
          if (!list.length) return null;
        } else if (!skill) return null;
        if (!list.length) {
          // e.g. Lauma's Burst: a pure buff without own damage values
          return (
            <div key={t} className="talent">
              <h3>
                {TALENT_LABELS[t]} <span className="muted">· {skill?.name} · Lv. {lv}</span>
              </h3>
              <p className="muted small">
                No direct damage – this talent is a buff.{" "}
                {hasSupportKit(char) ? "Its effect is applied under Build → Buffs & effects → Team buffs." : "Add its effect under Build → Buffs & effects → Custom buffs."}
                <Info text={skill!.description.replace(/\{LINK#[^}]*\}|\{\/LINK\}/g, "").slice(0, 600)} />
              </p>
            </div>
          );
        }
        return (
          <div key={t} className="talent">
            <h3>
              {t === "passive" ? (
                <>
                  {TALENT_LABELS[t]}
                  <Info text="Extra hits from passive talents that count as Lunar / Stellar DMG. Most need the matching Radiance state or Moonsign and the unlocked passive." />
                </>
              ) : (
                <>
                  {TALENT_LABELS[t]} <span className="muted">· {skill?.name} · Lv. {lv}</span>
                </>
              )}
            </h3>
            <table>
              <thead>
                <tr>
                  <th>Attack</th>
                  <th>Element</th>
                  <th className="r">Non-crit</th>
                  <th className="r">Crit</th>
                  <th className="r">Average</th>
                </tr>
              </thead>
              <tbody>
                {list.map(({ row, element, lunar, total, perHit }) => (
                  <tr key={row.id} className={reaction !== "none" && !total.reactionApplied ? "dim" : ""}>
                    <td title={`Multiplier: ${row.raw}`}>
                      {row.label}
                      {lunar && <small className="lunar" title={`Counts as ${SPECIAL_DMG[lunar].label} DMG`}>{SPECIAL_DMG[lunar].short}</small>}
                      {row.hits.length > 1 && <small className="muted"> · {row.hits.length} hits</small>}
                      {row.note && <small className="hint"> · {row.note}</small>}
                      {perHit.length > 1 && <div className="muted small">{perHit.map((h) => fmt(h.avg)).join(" + ")} (avg)</div>}
                    </td>
                    <td>
                      <select className="elsel" style={{ color: ELEMENT_COLORS[element] }}
                        value={lunar ? `${lunar}:${element}` : element}
                        title={lunar ? `${SPECIAL_DMG[lunar].label} DMG: no DEF, no regular DMG Bonus` : undefined}
                        onChange={(e) => {
                          const v = e.target.value;
                          const special = SPECIAL_CHOICES.find((c) => c.value === v);
                          if (special) {
                            setTypeOverrides({ ...typeOverrides, [row.id]: special.type });
                            setOverrides({ ...overrides, [row.id]: special.element });
                          } else {
                            setTypeOverrides({ ...typeOverrides, [row.id]: "normal" });
                            setOverrides({ ...overrides, [row.id]: v as Element });
                          }
                        }}>
                        {ELEMENTS.map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
                        <optgroup label="Lunar / Stellar DMG">
                          {SPECIAL_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                        </optgroup>
                      </select>
                    </td>
                    <td className="r">{fmt(total.nonCrit)}</td>
                    <td className="r">{fmt(total.crit)}</td>
                    <td className="r strong">{fmt(total.avg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}

      <div className="talent">
        <h3>Transformative reactions</h3>
        <label className="inline">
          Swirl element{" "}
          <select value={swirlEl} onChange={(e) => setSwirlEl(e.target.value as Element)}>
            {(["pyro", "hydro", "electro", "cryo"] as Element[]).map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
          </select>
        </label>
        <table>
          <thead>
            <tr>
              <th>Reaction</th>
              <th className="r">Damage</th>
              <th className="r">Average</th>
            </tr>
          </thead>
          <tbody>
            {TRANSFORMATIVE.map((d) => {
              const r = transformativeDamage(d, { stats, charLevel: build.level, enemy, swirlElement: swirlEl });
              return (
                <tr key={d.key}>
                  <td>{d.label}{d.note && <Info text={d.note} />}</td>
                  <td className="r">{fmt(r.nonCrit)}</td>
                  <td className="r strong">{fmt(r.avg)}</td>
                </tr>
              );
            })}
            <tr>
              <td>
                Lunar-Bloom (reaction)
                <Info text="The Lunar-Bloom reaction itself deals no damage – it only creates Verdant Dew. Lunar-Bloom damage comes from talent hits that count as Lunar-Bloom DMG (marked LB above), e.g. Lauma's hold Skill, Nefer's Shades, Columbina's Moondew Cleanse." />
              </td>
              <td className="r muted">–</td>
              <td className="r muted">–</td>
            </tr>
            <tr>
              <td>
                Stellar-Conduct (reaction)
                <Info text="Stellar-Conduct itself deals no damage – it creates a Polestar Field (Cryo/Electro DMG +20–40%, Physical RES −40%). Its damage comes from talent hits that count as Stellar-Conduct DMG (marked SC), multiplied by ×1–2 depending on the recorded hits. Set the hits under Build → Buffs & effects → Team buffs." />
              </td>
              <td className="r muted">–</td>
              <td className="r muted">–</td>
            </tr>
          </tbody>
        </table>
        {lm.estimated && <p className="hint small">The reaction level multiplier above Lv. 90 is unknown; the Lv. 90 value is used.</p>}
      </div>
    </section>
  );
}
