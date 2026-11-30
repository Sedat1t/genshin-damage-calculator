import { useMemo, useState } from "react";
import type { CharacterData, Element } from "../../model/types";
import { ELEMENT_COLORS, lunarisElement } from "../../model/statKeys";
import { ElementChips, RarityChips, WEAPON_TYPE_LABELS } from "../common/Filters";
import { characterIcon } from "../../model/assets";

export function CharacterPicker({
  characters,
  ownedIds,
  selected,
  onSelect,
}: {
  characters: CharacterData[];
  ownedIds: Set<string>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [onlyOwned, setOnlyOwned] = useState(true);
  const [element, setElement] = useState<Element | null>(null);
  const [rarity, setRarity] = useState<number | null>(null);
  const [weaponType, setWeaponType] = useState("");
  const [showUnreleased, setShowUnreleased] = useState(true);
  const hasUnreleased = characters.some((c) => c.unreleased);

  const list = useMemo(() => {
    const seen = new Set<string>();
    const ql = q.trim().toLowerCase();
    return characters
      .filter((c) => {
        // merge duplicate Traveler entries (male/female)
        const k = c.name + c.element;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .filter((c) => (c.unreleased ? showUnreleased : !onlyOwned || ownedIds.size === 0 || ownedIds.has(c.id)))
      .filter((c) => !ql || c.name.toLowerCase().includes(ql))
      .filter((c) => !element || lunarisElement(c.element) === element)
      .filter((c) => !rarity || c.rarity === rarity)
      .filter((c) => !weaponType || c.weapon === weaponType)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [characters, q, onlyOwned, ownedIds, element, rarity, weaponType, showUnreleased]);

  const filtered = !!(q || element || rarity || weaponType);

  return (
    <section className="panel picker">
      <h2>
        Characters <span className="muted small">{list.length}</span>
      </h2>
      <input type="search" placeholder="Search characters…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ElementChips value={element} onChange={setElement} />
      <div className="row tight">
        <RarityChips value={rarity} onChange={setRarity} />
        <select value={weaponType} onChange={(e) => setWeaponType(e.target.value)}>
          <option value="">All weapons</option>
          {Object.entries(WEAPON_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {ownedIds.size > 0 && (
        <label className="check">
          <input type="checkbox" checked={onlyOwned} onChange={(e) => setOnlyOwned(e.target.checked)} /> Only from my inventory
        </label>
      )}
      {hasUnreleased && (
        <label className="check">
          <input type="checkbox" checked={showUnreleased} onChange={(e) => setShowUnreleased(e.target.checked)} /> Show unreleased (beta)
        </label>
      )}
      {filtered && (
        <button className="ghost small" onClick={() => { setQ(""); setElement(null); setRarity(null); setWeaponType(""); }}>
          Clear filters
        </button>
      )}
      <ul className="charlist">
        {list.map((c) => {
          const el = lunarisElement(c.element);
          return (
            <li key={c.id}>
              <button className={`charbtn ${selected === c.id ? "active" : ""}`} onClick={() => onSelect(c.id)}>
                <img src={characterIcon(c.icon)} alt="" loading="lazy" />
                <span>{c.name}{c.id.includes("_") ? ` (${c.element})` : ""}</span>
                {c.unreleased && <small className="beta" title="Unreleased – data from the lunaris beta version, may change">Beta</small>}
                <small className={c.rarity === 5 ? "r5" : "r4"}>{c.rarity}★</small>
                <i className="dot" style={{ background: ELEMENT_COLORS[el] }} title={c.element} />
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="muted small">No characters match these filters.</li>}
      </ul>
    </section>
  );
}
