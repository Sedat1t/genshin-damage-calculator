import { useEffect, useMemo, useState } from "react";
import type { ArtifactSetData, GoodArtifact, SlotKey } from "../../model/types";
import { SLOTS } from "../../model/types";
import { STAT_LABELS, fmtStat, mainStatValue } from "../../model/statKeys";
import { RarityChips } from "../common/Filters";
import { artifactIcon } from "../../model/assets";

const SLOT_LABELS: Record<SlotKey, string> = {
  flower: "Flower",
  plume: "Plume",
  sands: "Sands",
  goblet: "Goblet",
  circlet: "Circlet",
};

const PIECE: Record<SlotKey, number> = { flower: 4, plume: 2, sands: 5, goblet: 1, circlet: 3 };

const short = (k: string) => STAT_LABELS[k]?.replace(" DMG Bonus", "").replace("Elemental Mastery", "EM").replace("Energy Recharge", "ER") ?? k;

function critValue(a: GoodArtifact) {
  let cv = 0;
  for (const s of a.substats) {
    if (s.key === "critRate_") cv += 2 * s.value;
    if (s.key === "critDMG_") cv += s.value;
  }
  return cv;
}

export function ArtifactPanel({
  artifacts,
  selected,
  setByKey,
  ownerKey,
  onChange,
  setFilterRequest,
}: {
  artifacts: GoodArtifact[];
  selected: Partial<Record<SlotKey, string>>;
  setByKey: Map<string, ArtifactSetData>;
  ownerKey: string;
  onChange: (slot: SlotKey, id: string | null) => void;
  /** set a set filter from outside (e.g. KQM "Filter" button); n changes on every request */
  setFilterRequest?: { key: string; n: number };
}) {
  const [setFilter, setSetFilter] = useState("");
  const [rarity, setRarity] = useState<number | null>(null);
  const [mainFilter, setMainFilter] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  useEffect(() => {
    if (setFilterRequest) setSetFilter(setFilterRequest.key);
  }, [setFilterRequest]);

  // Sets that actually appear in the inventory, most common first
  const setOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of artifacts) counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1);
    return [...counts.entries()]
      .map(([key, n]) => ({ key, n, name: setByKey.get(key)?.name ?? key }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }, [artifacts, setByKey]);

  const mainOptions = useMemo(() => [...new Set(artifacts.map((a) => a.mainStatKey))].sort((a, b) => short(a).localeCompare(short(b))), [artifacts]);

  const bySlot = useMemo(() => {
    const m: Record<SlotKey, GoodArtifact[]> = { flower: [], plume: [], sands: [], goblet: [], circlet: [] };
    for (const a of artifacts) {
      if (setFilter && a.setKey !== setFilter) continue;
      if (rarity && a.rarity !== rarity) continue;
      if (mainFilter && a.mainStatKey !== mainFilter) continue;
      if (freeOnly && a.location && a.location !== ownerKey) continue;
      m[a.slotKey]?.push(a);
    }
    for (const s of SLOTS) {
      m[s].sort((a, b) => Number(b.location === ownerKey) - Number(a.location === ownerKey) || critValue(b) - critValue(a));
    }
    return m;
  }, [artifacts, ownerKey, setFilter, rarity, mainFilter, freeOnly]);

  const filtered = !!(setFilter || rarity || mainFilter || freeOnly);

  if (!artifacts.length) {
    return (
      <section className="panel">
        <h2>Artifacts</h2>
        <p className="muted">Import a GOOD export to use your artifacts. Without artifacts you can enter stats under "Custom buffs" on the right.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>Artifacts</h2>
      <div className="artfilters">
        <select value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
          <option value="">All sets</option>
          {setOptions.map((o) => <option key={o.key} value={o.key}>{o.name} ({o.n})</option>)}
        </select>
        <select value={mainFilter} onChange={(e) => setMainFilter(e.target.value)}>
          <option value="">Any main stat</option>
          {mainOptions.map((k) => <option key={k} value={k}>{STAT_LABELS[k] ?? k}</option>)}
        </select>
        <RarityChips value={rarity} onChange={setRarity} />
        <label className="check"><input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> Unequipped only</label>
        {filtered && <button className="ghost small" onClick={() => { setSetFilter(""); setRarity(null); setMainFilter(""); setFreeOnly(false); }}>Clear filters</button>}
      </div>
      <p className="muted small">Filters apply to the dropdowns below; equipped pieces stay selected. Sorted by crit value (CV = 2×CR + CD).</p>
      <div className="artifacts">
        {SLOTS.map((slot) => {
          const cur = artifacts.find((a) => a.id === selected[slot]);
          const set = cur && setByKey.get(cur.setKey);
          return (
            <div key={slot} className="artifact">
              <div className="arthead">
                {set ? <img src={artifactIcon(set.id, PIECE[slot])} alt="" onError={(e) => (e.currentTarget.style.display = "none")} /> : null}
                <b>{SLOT_LABELS[slot]}</b>
              </div>
              <select value={selected[slot] ?? ""} onChange={(e) => onChange(slot, e.target.value || null)}>
                <option value="">– empty – ({bySlot[slot].length} available)</option>
                {cur && !bySlot[slot].includes(cur) && (
                  <option value={cur.id}>{setByKey.get(cur.setKey)?.name ?? cur.setKey} · {short(cur.mainStatKey)} · +{cur.level} (filtered out)</option>
                )}
                {bySlot[slot].map((a) => (
                  <option key={a.id} value={a.id}>
                    {setByKey.get(a.setKey)?.name ?? a.setKey} · {short(a.mainStatKey)} · +{a.level} · {a.rarity}★ · CV {critValue(a).toFixed(1)}
                    {a.location ? ` · ${a.location}` : ""}
                  </option>
                ))}
              </select>
              {cur && (
                <div className="artstats">
                  <div className="main">
                    {short(cur.mainStatKey)} <b>{fmtStat(cur.mainStatKey, mainStatValue(cur.mainStatKey, cur.rarity, cur.level))}</b>
                  </div>
                  {cur.substats.map((s) => (
                    <div key={s.key}>
                      {short(s.key)} <span>{fmtStat(s.key, s.value)}</span>
                    </div>
                  ))}
                  <div className="muted small">{set?.name ?? cur.setKey} · {cur.rarity}★ +{cur.level}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
