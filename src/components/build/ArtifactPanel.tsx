import { useEffect, useMemo, useState } from "react";
import type { ArtifactSetData, GoodArtifact, SlotKey } from "../../model/types";
import { SLOTS } from "../../model/types";
import { STAT_LABELS, fmtStat, mainStatValue } from "../../model/statKeys";
import { RarityChips, Chips } from "../common/Filters";
import { Info } from "../common/Info";
import { artifactIcon } from "../../model/assets";

const SLOT_LABELS: Record<SlotKey, string> = {
  flower: "Flower",
  plume: "Plume",
  sands: "Sands",
  goblet: "Goblet",
  circlet: "Circlet",
};

/** lunaris icon number per slot */
const PIECE: Record<SlotKey, number> = { flower: 4, plume: 2, sands: 5, goblet: 1, circlet: 3 };

/** Substats that can be required in the picker */
const SUBSTATS = ["critRate_", "critDMG_", "atk_", "hp_", "def_", "eleMas", "enerRech_"];

const short = (k: string) =>
  STAT_LABELS[k]
    ?.replace(" DMG Bonus", "")
    .replace("Elemental Mastery", "EM")
    .replace("Energy Recharge", "ER")
    .replace("CRIT Rate", "CR")
    .replace("CRIT DMG", "CD") ?? k;

function critValue(a: GoodArtifact) {
  let cv = 0;
  for (const s of a.substats) {
    if (s.key === "critRate_") cv += 2 * s.value;
    if (s.key === "critDMG_") cv += s.value;
  }
  return cv;
}

const subValue = (a: GoodArtifact, key: string) => a.substats.find((s) => s.key === key)?.value ?? 0;

type SortKey = "cv" | "level" | string; // or a substat key

/** One artifact as a small card (used in the slot row and in the picker grid). */
function ArtifactCard({
  a,
  set,
  highlight = [],
  ownerKey,
  active,
  onClick,
}: {
  a: GoodArtifact;
  set?: ArtifactSetData;
  highlight?: string[];
  ownerKey: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const cv = critValue(a);
  return (
    <button type="button" className={`artcard ${active ? "active" : ""}`} onClick={onClick} disabled={!onClick}>
      <div className="arthead">
        {set && <img src={artifactIcon(set.id, PIECE[a.slotKey])} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />}
        <div className="artname">
          <b>{set?.name ?? a.setKey}</b>
          <small className="muted">
            {a.rarity}★ +{a.level}
            {a.location && a.location !== ownerKey ? ` · on ${a.location}` : ""}
          </small>
        </div>
      </div>
      <div className="main">
        {short(a.mainStatKey)} <b>{fmtStat(a.mainStatKey, mainStatValue(a.mainStatKey, a.rarity, a.level))}</b>
      </div>
      {a.substats.map((s) => (
        <div key={s.key} className={`sub ${highlight.includes(s.key) ? "hl" : ""}`}>
          {short(s.key)} <span>{fmtStat(s.key, s.value)}</span>
        </div>
      ))}
      <div className="cv">CV {cv.toFixed(1)}</div>
    </button>
  );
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
  const [pickSlot, setPickSlot] = useState<SlotKey | null>(null);
  const [q, setQ] = useState("");
  const [setFilter, setSetFilter] = useState("");
  const [mainFilter, setMainFilter] = useState("");
  const [needSubs, setNeedSubs] = useState<string[]>([]);
  const [rarity, setRarity] = useState<number | null>(null);
  const [minLevel, setMinLevel] = useState(0);
  const [freeOnly, setFreeOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("cv");
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    if (setFilterRequest) {
      setSetFilter(setFilterRequest.key);
      if (!pickSlot) setPickSlot("flower");
    }
  }, [setFilterRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  // main stats differ per slot, so that filter starts fresh for each slot
  useEffect(() => setMainFilter(""), [pickSlot]);

  // reset paging when the list changes
  useEffect(() => setLimit(30), [pickSlot, q, setFilter, mainFilter, needSubs, rarity, minLevel, freeOnly, sort]);

  const current = (slot: SlotKey) => artifacts.find((a) => a.id === String(selected[slot] ?? ""));

  const slotArtifacts = useMemo(() => (pickSlot ? artifacts.filter((a) => a.slotKey === pickSlot) : []), [artifacts, pickSlot]);

  const setOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of slotArtifacts) counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1);
    return [...counts.entries()].map(([key, n]) => ({ key, n, name: setByKey.get(key)?.name ?? key })).sort((x, y) => x.name.localeCompare(y.name));
  }, [slotArtifacts, setByKey]);

  const mainOptions = useMemo(() => [...new Set(slotArtifacts.map((a) => a.mainStatKey))].sort((a, b) => short(a).localeCompare(short(b))), [slotArtifacts]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return slotArtifacts
      .filter((a) => !setFilter || a.setKey === setFilter)
      .filter((a) => !mainFilter || a.mainStatKey === mainFilter)
      .filter((a) => needSubs.every((k) => a.substats.some((s) => s.key === k)))
      .filter((a) => !rarity || a.rarity === rarity)
      .filter((a) => a.level >= minLevel)
      .filter((a) => !freeOnly || !a.location || a.location === ownerKey)
      .filter((a) => !ql || (setByKey.get(a.setKey)?.name ?? a.setKey).toLowerCase().includes(ql) || (a.location ?? "").toLowerCase().includes(ql))
      .sort((a, b) => {
        if (sort === "level") return b.level - a.level || critValue(b) - critValue(a);
        if (sort === "cv") return critValue(b) - critValue(a);
        return subValue(b, sort) - subValue(a, sort) || critValue(b) - critValue(a);
      });
  }, [slotArtifacts, q, setFilter, mainFilter, needSubs, rarity, minLevel, freeOnly, ownerKey, sort, setByKey]);

  const filtered = !!(q || setFilter || mainFilter || needSubs.length || rarity || minLevel || freeOnly);
  const clearFilters = () => {
    setQ("");
    setSetFilter("");
    setMainFilter("");
    setNeedSubs([]);
    setRarity(null);
    setMinLevel(0);
    setFreeOnly(false);
  };

  if (!artifacts.length) {
    return (
      <section className="panel">
        <h2>Artifacts</h2>
        <p className="muted">Import a GOOD export to use your artifacts.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>Artifacts <Info text="Click a slot to choose an artifact from your inventory. CV = crit value (2×CRIT Rate + CRIT DMG)." /></h2>

      {/* the five equipped slots */}
      <div className="artslots">
        {SLOTS.map((slot) => {
          const cur = current(slot);
          return (
            <div key={slot} className={`artslot ${pickSlot === slot ? "picking" : ""}`}>
              <div className="slothead">
                <b>{SLOT_LABELS[slot]}</b>
                <span className="row tight">
                  <button className="small" onClick={() => setPickSlot(pickSlot === slot ? null : slot)}>{pickSlot === slot ? "Close" : cur ? "Change" : "Choose"}</button>
                  {cur && <button className="ghost x" title="Remove" onClick={() => onChange(slot, null)}>✕</button>}
                </span>
              </div>
              {cur ? (
                <ArtifactCard a={cur} set={setByKey.get(cur.setKey)} ownerKey={ownerKey} onClick={() => setPickSlot(slot)} />
              ) : (
                <button className="artcard empty" onClick={() => setPickSlot(slot)}>
                  <span className="muted">Empty – click to choose</span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* picker for one slot */}
      {pickSlot && (
        <div className="artpicker">
          <div className="pickhead">
            <h3>
              Choose {SLOT_LABELS[pickSlot]} <span className="muted small">{list.length} of {slotArtifacts.length}</span>
            </h3>
            <span className="row tight">
              {filtered && <button className="ghost small" onClick={clearFilters}>Clear filters</button>}
              <button className="ghost small" onClick={() => setPickSlot(null)}>✕ Close</button>
            </span>
          </div>

          <div className="pickfilters">
            <input type="search" placeholder="Search set or character…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
              <option value="">All sets</option>
              {setOptions.map((o) => <option key={o.key} value={o.key}>{o.name} ({o.n})</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="cv">Sort: crit value</option>
              <option value="level">Sort: level</option>
              {SUBSTATS.map((k) => <option key={k} value={k}>Sort: {STAT_LABELS[k]}</option>)}
            </select>
          </div>

          {mainOptions.length > 1 && (
            <div className="filterrow">
              <span className="muted small">Main stat</span>
              <Chips options={mainOptions} value={mainFilter || null} onChange={(v) => setMainFilter(v ?? "")} render={short} />
            </div>
          )}
          <div className="filterrow">
            <span className="muted small">Must have</span>
            <div className="chips">
              {SUBSTATS.map((k) => (
                <button
                  key={k}
                  className={`chip ${needSubs.includes(k) ? "active" : ""}`}
                  onClick={() => setNeedSubs(needSubs.includes(k) ? needSubs.filter((x) => x !== k) : [...needSubs, k])}
                >
                  {short(k)}
                </button>
              ))}
            </div>
          </div>
          <div className="filterrow">
            <RarityChips value={rarity} onChange={setRarity} />
            <select value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}>
              <option value={0}>Any level</option>
              <option value={16}>+16 or higher</option>
              <option value={20}>+20 only</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> Not used by others
            </label>
          </div>

          <div className="artgrid">
            {list.slice(0, limit).map((a) => (
              <ArtifactCard
                key={a.id}
                a={a}
                set={setByKey.get(a.setKey)}
                ownerKey={ownerKey}
                highlight={[...needSubs, ...(SUBSTATS.includes(sort) ? [sort] : [])]}
                active={a.id === String(selected[pickSlot] ?? "")}
                onClick={() => {
                  onChange(pickSlot, a.id!);
                  setPickSlot(null);
                }}
              />
            ))}
          </div>
          {list.length === 0 && <p className="muted small">No artifacts match these filters.</p>}
          {list.length > limit && (
            <button className="ghost block" onClick={() => setLimit(limit + 30)}>
              Show more ({list.length - limit} left)
            </button>
          )}
        </div>
      )}
    </section>
  );
}
