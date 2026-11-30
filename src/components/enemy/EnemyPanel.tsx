import { useMemo, useState } from "react";
import type { Element, MonsterData } from "../../model/types";
import { ELEMENTS } from "../../model/types";
import { DEFAULT_ENEMY, enemyDef, type Enemy } from "../../calc/damageFormula";
import { ELEMENT_COLORS, ELEMENT_LABELS } from "../../model/statKeys";
import { monsterIcon } from "../../model/assets";

const TYPE_LABELS: Record<string, string> = {
  BOSS: "Boss", ELEMENTAL: "Elemental Lifeform", HILICHURL: "Hilichurl", ABYSS: "The Abyss", FATUI: "Fatui",
  AUTOMATRON: "Automaton", HUMAN: "Other Human Factions", BEAST: "Beast", MYSTICALBEAST: "Mystical Beast",
  ANIMAL: "Wildlife", CRITTER: "Critter", FISH: "Fish", AVIARY: "Bird",
};

/** HP-Faktor für Koop-Spielerzahl (Spieldaten: 1 / 1,5 / 2 / 2,5) */
const playerFactor = (p: number) => 1 + 0.5 * (Math.max(1, Math.min(4, p)) - 1);

export function applyMonster(m: MonsterData | undefined, level: number, players: number): Enemy {
  if (!m) return { ...DEFAULT_ENEMY, level, players };
  const idx = Math.max(1, Math.min(m.hp.length, level)) - 1;
  const res: Enemy["res"] = {};
  for (const e of ELEMENTS) res[e] = m.res[e] ?? 10;
  const hp = m.hp[idx] ? Math.round(m.hp[idx] * playerFactor(players)) : undefined;
  return { level, res, def: m.def?.[idx], monsterId: m.id, name: m.name, hp, players };
}

export function EnemyPanel({ monsters, enemy, onChange }: { monsters: MonsterData[]; enemy: Enemy; onChange: (e: Enemy) => void }) {
  const [q, setQ] = useState("");
  const [onlyBosses, setOnlyBosses] = useState(false);
  const monster = monsters.find((m) => m.id === enemy.monsterId);
  const players = enemy.players ?? 1;

  const list = useMemo(() => {
    const ql = q.toLowerCase();
    return monsters
      .filter((m) => (!onlyBosses || m.type === "BOSS") && (!ql || m.name.toLowerCase().includes(ql)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 300);
  }, [monsters, q, onlyBosses]);

  const setRes = (el: Element, v: number) => onChange({ ...enemy, res: { ...enemy.res, [el]: v } });

  return (
    <section className="panel enemy">
      <h2>Enemy</h2>
      <div className="row tight">
        <input type="search" placeholder="Search enemies…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check nowrap"><input type="checkbox" checked={onlyBosses} onChange={(e) => setOnlyBosses(e.target.checked)} /> Bosses</label>
      </div>
      <select className="full" value={enemy.monsterId ?? ""} onChange={(e) => {
        const m = monsters.find((x) => x.id === e.target.value);
        onChange(applyMonster(m, enemy.level, players));
      }}>
        <option value="">Custom enemy (all RES 10%)</option>
        {monster && !list.includes(monster) && <option value={monster.id}>{monster.name}</option>}
        {list.map((m) => (
          <option key={m.id} value={m.id}>{m.name} · {TYPE_LABELS[m.type] ?? m.type}{m.unreleased ? " · unreleased" : ""}</option>
        ))}
      </select>

      {monster && (
        <div className="enemyhead">
          <img src={monsterIcon(monster.icon)} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
          <div>
            <b>{monster.name}</b>
            <div className="muted small">{TYPE_LABELS[monster.type] ?? monster.type} · ID {monster.id}</div>
          </div>
        </div>
      )}

      <div className="grid3">
        <label>
          Level
          <input type="number" className="num" min={1} max={200} value={enemy.level}
            onChange={(e) => {
              const level = Math.max(1, Math.min(200, Number(e.target.value) || 1));
              onChange(monster ? { ...applyMonster(monster, level, players), res: enemy.res } : { ...enemy, level, def: undefined });
            }} />
        </label>
        <label>
          Players
          <select value={players} onChange={(e) => {
            const p = Number(e.target.value);
            onChange(monster ? { ...applyMonster(monster, enemy.level, p), res: enemy.res } : { ...enemy, players: p });
          }}>
            {[1, 2, 3, 4].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label>
          DEF
          <span className="val">{Math.round(enemyDef(enemy)).toLocaleString("en-US")}</span>
        </label>
      </div>
      <div className="stat"><span>HP</span><b>{enemy.hp ? enemy.hp.toLocaleString("en-US") : "–"}</b></div>

      <h3>Resistances <span className="muted small">(before shred, editable)</span></h3>
      <div className="resgrid">
        {ELEMENTS.map((el) => {
          const v = enemy.res[el] ?? 10;
          return (
            <label key={el} style={{ color: ELEMENT_COLORS[el] }}>
              {ELEMENT_LABELS[el]}
              <input type="number" className="num" value={v >= 1000 ? 1000 : v} onChange={(e) => setRes(el, Number(e.target.value))} title={v >= 1000 ? "Immune" : undefined} />
            </label>
          );
        })}
      </div>
    </section>
  );
}
