import type { GameData, GoodData } from "../../model/types";
import type { KqmData } from "../../sources/kqmGuides";
import { ImportPanel } from "./ImportPanel";

/** Main tab "Import": GOOD inventory plus an overview of the imported game and guide data. */
export function ImportTab({ data, kqm, good, onImport, onClear }: { data: GameData; kqm: KqmData | null; good: GoodData | null; onImport: (text: string) => void; onClear: () => void }) {
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-US");
  return (
    <>
      <ImportPanel good={good} onImport={onImport} onClear={onClear} />
      <section className="panel">
        <h2>Game data</h2>
        <p className="muted">
          lunaris.moe v{data.meta.version}
          {data.meta.betaVersion && ` + unreleased content from beta v${data.meta.betaVersion}`} · imported {date(data.meta.importedAt)} · {data.characters.length} characters, {data.weapons.length} weapons,{" "}
          {data.sets.length} artifact sets, {data.monsters.length} enemies
        </p>
        <p className="muted small">Update after a game patch with <code>npm run data:lunaris</code>.</p>
        <h2>KQM guides</h2>
        {kqm ? (
          <p className="muted">
            keqingmains.com · imported {date(kqm.importedAt)} · {Object.keys(kqm.guides).length} guide links, {kqm.rotations.length} sample rotations,{" "}
            {Object.keys(kqm.builds ?? {}).length} build recommendations
          </p>
        ) : (
          <p className="muted">Not imported yet.</p>
        )}
        <p className="muted small">Update with <code>npm run data:kqm</code>.</p>
      </section>
    </>
  );
}
