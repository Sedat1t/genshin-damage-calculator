import type { WeaponData } from "../../model/types";
import type { KqmBuild } from "../../sources/kqmGuides";
import { weaponIcon } from "../../model/assets";
import { KqmSource } from "./KqmSource";
import { Info } from "../common/Info";

/** Ranked weapon list from the KQM guide with one-click equip. */
export function KqmWeaponRanking({
  build,
  weapons,
  current,
  onEquip,
  url,
}: {
  build: KqmBuild | null;
  weapons: WeaponData[];
  current: string | null;
  onEquip: (id: string) => void;
  url?: string;
}) {
  if (!build?.weapons?.length) return null;
  const byId = new Map(weapons.map((w) => [w.id, w]));
  const currentRank = build.weapons.findIndex((r) => current && r.ids.includes(current));
  return (
    <section className="panel kqmpanel">
      <h2>
        KQM weapon ranking{" "}
        <span className="muted small">{currentRank >= 0 ? `your weapon is #${currentRank + 1}` : current ? "your weapon is not listed" : ""}</span>
      </h2>
      <ol className="ranked">
        {build.weapons.map((r, i) => (
          <li key={i} className={current && r.ids.includes(current) ? "current" : ""}>
            <div className="rankhead">
              <b>{r.name}</b>
              {r.note && <Info text={r.note} />}
              <span className="equips">
                {r.ids.map((id) => byId.get(id)).filter(Boolean).slice(0, 6).map((w) => (
                  <button key={w!.id} className={`ghost small ${w!.id === current ? "active" : ""}`} onClick={() => onEquip(w!.id)} title={`Equip ${w!.name}`}>
                    <img src={weaponIcon(w!.icon)} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
                    {r.ids.length > 1 ? w!.name : "Equip"}
                  </button>
                ))}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <KqmSource url={url} />
    </section>
  );
}
