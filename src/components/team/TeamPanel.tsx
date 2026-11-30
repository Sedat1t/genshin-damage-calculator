import type { CharacterData } from "../../model/types";
import { ELEMENT_COLORS, lunarisElement } from "../../model/statKeys";
import { Info } from "../common/Info";
import { hasSupportKit } from "../../calc/teamBuffs";
import { characterIcon } from "../../model/assets";

export function TeamPanel({
  members,
  characters,
  active,
  onActivate,
  onRemove,
  guides,
}: {
  members: (string | null)[];
  characters: CharacterData[];
  active: number;
  onActivate: (slot: number) => void;
  onRemove: (slot: number) => void;
  guides?: Record<string, { quick?: string; full?: string }>;
}) {
  return (
    <section className="panel">
      <h2>Team <Info text="Click a slot to edit that character. Click the active slot again to swap it." /></h2>
      <div className="team">
        {members.map((id, slot) => {
          const c = id ? characters.find((x) => x.id === id) : undefined;
          return (
            <div key={slot} className={`teamslot ${active === slot ? "active" : ""}`} onClick={() => onActivate(slot)}>
              {c ? (
                <>
                  <img src={characterIcon(c.icon)} alt="" style={{ borderColor: ELEMENT_COLORS[lunarisElement(c.element)] }} />
                  <span className="tname">{c.name}</span>
                  {c.unreleased && <small className="beta" title="Unreleased (beta data)">Beta</small>}
                  {hasSupportKit(c) && <span className="tag" title="This character's buffs are applied to the team automatically">Buffs</span>}
                  {guides?.[c.id] && (
                    <a className="guide" href={guides[c.id].full ?? guides[c.id].quick} target="_blank" rel="noreferrer"
                      title={`Open the KQM guide for ${c.name}`} onClick={(e) => e.stopPropagation()}>↗</a>
                  )}
                  <button className="ghost x" title="Remove from team" onClick={(e) => { e.stopPropagation(); onRemove(slot); }}>✕</button>
                </>
              ) : (
                <span className="muted">+ Slot {slot + 1}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
