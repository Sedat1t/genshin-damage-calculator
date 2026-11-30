import type { ArtifactSetData, GoodArtifact, SlotKey, Stats } from "../../model/types";
import { erLowerBound, statKeysFromText, type KqmBuild } from "../../sources/kqmGuides";
import { STAT_LABELS } from "../../model/statKeys";
import { KqmSource } from "./KqmSource";
import { Info } from "../common/Info";

const SLOT_OF: Record<string, SlotKey> = { sands: "sands", goblet: "goblet", circlet: "circlet" };

/** Main stats, substat priority, ER requirements and set ranking, compared with the current build. */
export function KqmBuildAdvice({
  build,
  equipped,
  stats,
  sets,
  onFilterSet,
  url,
}: {
  build: KqmBuild | null;
  equipped: GoodArtifact[];
  stats: Stats;
  sets: Map<string, ArtifactSetData>;
  onFilterSet?: (setKey: string) => void;
  url?: string;
}) {
  if (!build) return null;
  const er = stats.enerRech_ ?? 100;
  const equippedSetIds = new Map<string, number>();
  for (const a of equipped) {
    const s = sets.get(a.setKey);
    if (s) equippedSetIds.set(s.id, (equippedSetIds.get(s.id) ?? 0) + 1);
  }
  const keyOfSet = (id: string) => [...sets.entries()].find(([, s]) => s.id === id)?.[0];

  return (
    <section className="panel kqmpanel">
      <h2>KQM build recommendation</h2>
      <div className="kqmgrid">
        {build.mainStats?.length ? (
          <div>
            <h3>Main stats</h3>
            <table className="mini">
              <tbody>
                {Object.keys(SLOT_OF).map((slot) => {
                  const rec = build.mainStats!.map((r) => r[slot]).filter(Boolean).join(" / ");
                  const keys = statKeysFromText(rec);
                  const art = equipped.find((a) => a.slotKey === SLOT_OF[slot]);
                  const ok = art ? keys.includes(art.mainStatKey) : null;
                  return (
                    <tr key={slot}>
                      <td className="cap">{slot}</td>
                      <td>{rec || "–"}</td>
                      <td className="r nowrap">
                        {ok === null ? <span className="muted small">empty</span> : ok ? <span className="okc" title={STAT_LABELS[art!.mainStatKey]}>✓</span> : (
                          <span className="warnc" title={`Yours: ${STAT_LABELS[art!.mainStatKey] ?? art!.mainStatKey}`}>✗ {STAT_LABELS[art!.mainStatKey] ?? art!.mainStatKey}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {build.substats?.length ? (
          <div>
            <h3>Substat priority</h3>
            {build.substats.map((s, i) => <p key={i} className="subprio">{s}</p>)}
          </div>
        ) : null}

        {build.er?.length ? (
          <div>
            <h3>Energy Recharge <span className="muted small">yours: {er.toFixed(1)}%</span></h3>
            <table className="mini">
              <tbody>
                {build.er.map((r, i) => {
                  const need = erLowerBound(r.value);
                  return (
                    <tr key={i}>
                      <td>{r.label}</td>
                      <td className="r nowrap">{r.value}</td>
                      <td className="r">{need === null ? "" : er >= need ? <span className="okc">✓</span> : <span className="warnc">−{(need - er).toFixed(0)}%</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {build.sets?.length ? (
        <>
          <h3>Artifact sets</h3>
          <ol className="ranked">
            {build.sets.map((r, i) => {
              const have = r.ids.some((id) => (equippedSetIds.get(id) ?? 0) >= (r.pieces ?? 4));
              return (
                <li key={i} className={have ? "current" : ""}>
                  <div className="rankhead">
                    <b>{r.name}</b>
                    {r.note && <Info text={r.note} />}
                    {have && <span className="okc small">equipped</span>}
                    <span className="equips">
                      {onFilterSet && r.ids.map((id) => {
                        const key = keyOfSet(id);
                        return key ? (
                          <button key={id} className="ghost small" onClick={() => onFilterSet(key)} title={`Show only ${sets.get(key)?.name} in the artifact lists`}>
                            Filter
                          </button>
                        ) : null;
                      })}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
      <KqmSource url={url} />
    </section>
  );
}
