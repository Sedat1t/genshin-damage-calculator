import type { Element, Stats } from "../../model/types";
import { STAT_LABELS, fmtStat } from "../../model/statKeys";

const HIDDEN = new Set(["base_hp", "base_atk", "base_def", "hp", "atk", "def", "hp_", "atk_", "def_", "hp_total", "atk_total", "def_total"]);
const MAIN = ["eleMas", "enerRech_", "critRate_", "critDMG_"];

export function StatsPanel({ stats, element }: { stats: Stats; element: Element }) {
  const extra = Object.entries(stats)
    .filter(([k, v]) => !HIDDEN.has(k) && !MAIN.includes(k) && Math.abs(v) > 1e-6)
    .sort(([a], [b]) => (a === `${element}_dmg_` ? -1 : b === `${element}_dmg_` ? 1 : a.localeCompare(b)));

  const row = (label: string, value: string, sub?: string) => (
    <div className="stat" key={label}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <small className="muted">{sub}</small>}
    </div>
  );

  return (
    <section className="panel">
      <h2>Stats</h2>
      {row("HP", fmtStat("hp", stats.hp_total), `${Math.round(stats.base_hp ?? 0)} + ${Math.round(stats.hp_total - (stats.base_hp ?? 0))}`)}
      {row("ATK", fmtStat("atk", stats.atk_total), `${Math.round(stats.base_atk ?? 0)} + ${Math.round(stats.atk_total - (stats.base_atk ?? 0))}`)}
      {row("DEF", fmtStat("def", stats.def_total), `${Math.round(stats.base_def ?? 0)} + ${Math.round(stats.def_total - (stats.base_def ?? 0))}`)}
      {MAIN.map((k) => row(STAT_LABELS[k], fmtStat(k, stats[k] ?? 0)))}
      {extra.map(([k, v]) => row(STAT_LABELS[k] ?? k, fmtStat(k, v)))}
    </section>
  );
}
