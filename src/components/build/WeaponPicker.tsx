import { useMemo, useState } from "react";
import type { WeaponData } from "../../model/types";
import { STAT_LABELS, fmtStat, lunarisStatKey } from "../../model/statKeys";
import { RarityChips } from "../common/Filters";
import { weaponIcon } from "../../model/assets";

/** Searchable weapon list with rarity and main-substat filters. */
export function WeaponPicker({ weapons, selected, onSelect, ranks }: { weapons: WeaponData[]; selected: string | null; onSelect: (id: string | null) => void; ranks?: Map<string, number> }) {
  const [q, setQ] = useState("");
  const [rarity, setRarity] = useState<number | null>(null);
  const [sub, setSub] = useState("");
  const [open, setOpen] = useState(false);
  const [kqmOnly, setKqmOnly] = useState(false);

  const subOptions = useMemo(() => {
    const keys = new Set(weapons.map((w) => lunarisStatKey(w.subStat)).filter(Boolean) as string[]);
    return [...keys].sort((a, b) => (STAT_LABELS[a] ?? a).localeCompare(STAT_LABELS[b] ?? b));
  }, [weapons]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const seen = new Set<string>();
    return weapons
      .filter((w) => {
        // some weapons exist twice in the data (e.g. quest variants)
        if (seen.has(w.name)) return false;
        seen.add(w.name);
        return true;
      })
      .filter((w) => !ql || w.name.toLowerCase().includes(ql) || (w.passive?.name ?? "").toLowerCase().includes(ql))
      .filter((w) => !rarity || w.rarity === rarity)
      .filter((w) => !sub || lunarisStatKey(w.subStat) === sub)
      .filter((w) => !kqmOnly || ranks?.has(w.id))
      .sort((a, b) => (kqmOnly ? (ranks!.get(a.id)! - ranks!.get(b.id)!) : 0) || b.rarity - a.rarity || a.name.localeCompare(b.name));
  }, [weapons, q, rarity, sub, kqmOnly, ranks]);

  const current = weapons.find((w) => w.id === selected);
  const max = (w: WeaponData) => w.stats.at(-1)!;

  return (
    <div className="weaponpicker">
      <button className="weaponcur" onClick={() => setOpen(!open)}>
        {current ? (
          <>
            <img src={weaponIcon(current.icon)} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
            <span>
              <b className={current.rarity >= 5 ? "r5" : current.rarity === 4 ? "r4" : ""}>{current.name}</b>
              {current.unreleased && <small className="beta">Beta</small>}
              <small className="muted"> · {"★".repeat(current.rarity)}</small>
            </span>
          </>
        ) : (
          <span className="muted">No weapon</span>
        )}
        <span className="right muted">{open ? "▲" : "▼ Change"}</span>
      </button>

      {open && (
        <div className="weaponlist">
          <input type="search" autoFocus placeholder="Search weapons or passives…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="row tight">
            <RarityChips options={[5, 4, 3]} value={rarity} onChange={setRarity} />
            <select value={sub} onChange={(e) => setSub(e.target.value)}>
              <option value="">Any substat</option>
              {subOptions.map((k) => <option key={k} value={k}>{STAT_LABELS[k] ?? k}</option>)}
            </select>
            {ranks && ranks.size > 0 && (
              <label className="check nowrap"><input type="checkbox" checked={kqmOnly} onChange={(e) => setKqmOnly(e.target.checked)} /> KQM picks</label>
            )}
          </div>
          <ul>
            <li>
              <button className="weaponrow" onClick={() => { onSelect(null); setOpen(false); }}>
                <span className="muted">– No weapon –</span>
              </button>
            </li>
            {list.map((w) => {
              const [, atk, subVal] = max(w);
              const sk = lunarisStatKey(w.subStat);
              return (
                <li key={w.id}>
                  <button className={`weaponrow ${w.id === selected ? "active" : ""}`} onClick={() => { onSelect(w.id); setOpen(false); }}>
                    <img src={weaponIcon(w.icon)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                    <span className="wname">
                      <b className={w.rarity >= 5 ? "r5" : w.rarity === 4 ? "r4" : ""}>{w.name}{w.unreleased && <small className="beta" title="Unreleased (beta data)">Beta</small>}</b>
                      <small className="muted">{w.passive?.name ?? ""}</small>
                      {ranks?.has(w.id) && <small className="kqmrank" title="Rank in the KQM Quick Guide">KQM #{ranks.get(w.id)}</small>}
                    </span>
                    <small className="wstats">
                      ATK {atk}
                      {sk && <><br />{STAT_LABELS[sk]} {fmtStat(sk, subVal)}</>}
                    </small>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && <li className="muted small">No weapons match these filters.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
