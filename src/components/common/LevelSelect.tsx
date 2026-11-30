import { ascensionForLevel } from "../../sources/goodFormat";

const LEVEL_OPTIONS: { label: string; level: number; asc: number }[] = [];
for (const [lvl, asc] of [[1, 0], [20, 0], [20, 1], [40, 1], [40, 2], [50, 2], [50, 3], [60, 3], [60, 4], [70, 4], [70, 5], [80, 5], [80, 6], [90, 6], [95, 6], [100, 6]] as const) {
  const caps = [20, 40, 50, 60, 70, 80, 90, 100];
  const cap = lvl >= 90 ? 100 : caps[asc];
  LEVEL_OPTIONS.push({ label: lvl >= 90 ? `${lvl}` : `${lvl}/${cap}`, level: lvl, asc });
}

/** Level + ascension picker ("Lv. 80/90") with a free number input next to it. */
export function LevelSelect({ level, asc, onChange, maxLevel = 100 }: { level: number; asc: number; onChange: (level: number, asc: number) => void; maxLevel?: number }) {
  const opts = LEVEL_OPTIONS.filter((o) => o.level <= maxLevel);
  const has = opts.some((o) => o.level === level && o.asc === asc);
  return (
    <span className="row tight">
      <select value={has ? `${level}:${asc}` : "custom"} onChange={(e) => {
        if (e.target.value === "custom") return;
        const [l, a] = e.target.value.split(":").map(Number);
        onChange(l, a);
      }}>
        {opts.map((o) => <option key={`${o.level}:${o.asc}`} value={`${o.level}:${o.asc}`}>Lv. {o.label}</option>)}
        {!has && <option value="custom">Lv. {level} (A{asc})</option>}
      </select>
      <input type="number" min={1} max={maxLevel} value={level} className="num" onChange={(e) => {
        const l = Math.max(1, Math.min(maxLevel, Number(e.target.value) || 1));
        onChange(l, Math.max(ascensionForLevel(l), Math.min(asc, ascensionForLevel(l) + 1)));
      }} />
    </span>
  );
}
