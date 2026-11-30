import { useRef, useState } from "react";
import type { GoodData } from "../../model/types";

export function ImportPanel({ good, onImport, onClear }: { good: GoodData | null; onImport: (text: string) => void; onClear: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [paste, setPaste] = useState("");

  const handle = (text: string) => {
    try {
      onImport(text);
      setErr(null);
      setPaste("");
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <section className="panel">
      <h2>GOOD import</h2>
      {good ? (
        <p className="ok">
          ✓ {good.characters?.length ?? 0} characters, {good.weapons?.length ?? 0} weapons, {good.artifacts?.length ?? 0} artifacts
          <span className="muted"> · source: {good.source || "unknown"}</span>
        </p>
      ) : (
        <p className="muted">Export your inventory in GOOD format (e.g. from Genshin Optimizer, Inventory Kamera or Irminsul).</p>
      )}
      <div className="row">
        <button onClick={() => fileRef.current?.click()}>Choose JSON file</button>
        {good && (
          <button className="ghost" onClick={onClear}>
            Remove
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) handle(await f.text());
            e.target.value = "";
          }}
        />
      </div>
      <textarea placeholder="…or paste GOOD JSON here" value={paste} onChange={(e) => setPaste(e.target.value)} rows={2} />
      {paste && <button onClick={() => handle(paste)}>Import pasted JSON</button>}
      {err && <p className="error">{err}</p>}
    </section>
  );
}
