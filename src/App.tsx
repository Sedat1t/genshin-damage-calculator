// App shell: loads data, holds the state (team, builds, enemy, rotation) and switches between the main tabs.
import { useEffect, useMemo, useState } from "react";
import type { GameData, GoodArtifact } from "./model/types";
import { lunarisElement } from "./model/statKeys";
import { buildIndex, findChar, parseGood } from "./sources/goodFormat";
import type { KqmData } from "./sources/kqmGuides";
import type { BuildState } from "./calc/evaluateBuild";
import type { Enemy } from "./calc/damageFormula";
import { evaluateTeam, teamEffectValue, type TeamEffect, type TeamState } from "./calc/teamBuffs";
import { migrateRotation, type RotationState } from "./calc/rotation";
import { STORAGE_KEYS, loadEnemy, loadStored, loadTeam, saveStored } from "./app/storage";
import { loadGameData, loadKqmData } from "./app/loadData";
import { defaultBuild } from "./app/defaultBuild";
import { Tabs } from "./components/common/Tabs";
import { TeamPanel } from "./components/team/TeamPanel";
import { CharacterPicker } from "./components/team/CharacterPicker";
import { BuildTab } from "./components/build/BuildTab";
import { StatsPanel } from "./components/build/StatsPanel";
import { DamagePanel } from "./components/damage/DamagePanel";
import { RotationPanel } from "./components/rotation/RotationPanel";
import { EnemyPanel, applyMonster } from "./components/enemy/EnemyPanel";
import { ImportTab } from "./components/import/ImportTab";

type MainTab = "build" | "damage" | "rotation" | "enemy" | "import";

const MAIN_TABS: { key: MainTab; label: string }[] = [
  { key: "build", label: "Build" },
  { key: "damage", label: "Damage" },
  { key: "rotation", label: "Team rotation & DPS" },
  { key: "enemy", label: "Enemy" },
  { key: "import", label: "Import" },
];

export default function App() {
  const [data, setData] = useState<GameData | null>(null);
  const [kqm, setKqm] = useState<KqmData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goodText, setGoodText] = useState<string | null>(() => localStorage.getItem(STORAGE_KEYS.good));
  const [builds, setBuilds] = useState<Record<string, BuildState>>(() => loadStored(STORAGE_KEYS.builds, {}));
  const [enemy, setEnemy] = useState<Enemy>(loadEnemy);
  const [team, setTeam] = useState<TeamState>(loadTeam);
  // migrateRotation also converts rotations saved by the first version (single actions) into steps
  const [rotation, setRotation] = useState<RotationState>(() => migrateRotation(loadStored(STORAGE_KEYS.rotation, null)));
  const [activeSlot, setActiveSlot] = useState(() => Math.max(0, loadTeam().members.findIndex(Boolean)));
  const [tab, setTab] = useState<MainTab>(() => (localStorage.getItem(STORAGE_KEYS.tab) as MainTab) || "build");
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    loadGameData().then(setData, (e) => setError(String(e.message ?? e)));
    loadKqmData().then(setKqm);
  }, []);

  const good = useMemo(() => {
    if (!goodText) return null;
    try {
      return parseGood(goodText);
    } catch {
      return null;
    }
  }, [goodText]);

  const index = useMemo(() => (data ? buildIndex(data) : null), [data]);
  const artifactsById = useMemo(() => new Map<string, GoodArtifact>((good?.artifacts ?? []).map((a) => [a.id!, a])), [good]);

  useEffect(() => saveStored(STORAGE_KEYS.builds, builds), [builds]);
  useEffect(() => saveStored(STORAGE_KEYS.enemy, enemy), [enemy]);
  useEffect(() => saveStored(STORAGE_KEYS.team, team), [team]);
  useEffect(() => saveStored(STORAGE_KEYS.rotation, rotation), [rotation]);
  useEffect(() => localStorage.setItem(STORAGE_KEYS.tab, tab), [tab]);

  // refresh enemy HP etc. once the game data is loaded (e.g. after a new import)
  useEffect(() => {
    if (!data || !enemy.monsterId) return;
    const m = data.monsters.find((x) => x.id === enemy.monsterId);
    if (m && !enemy.hp) setEnemy({ ...applyMonster(m, enemy.level, enemy.players ?? 1), res: enemy.res });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const members = useMemo(
    () => (data && index ? evaluateTeam(team, builds, (c) => defaultBuild(c, data, good), data, index, artifactsById) : []),
    [team, builds, data, index, good, artifactsById],
  );

  const charId = team.members[activeSlot] ?? null;
  const char = data?.characters.find((c) => c.id === charId) ?? null;
  const member = members.find((m) => m.slot === activeSlot) ?? null;
  const build = member?.build ?? null;
  const result = member?.result ?? null;

  const setBuild = (patch: Partial<BuildState>) => {
    if (!char || !build) return;
    setBuilds((prev) => ({ ...prev, [char.id]: { ...build, ...patch } }));
  };

  const resetFromGood = () => {
    if (!char || !data) return;
    setBuilds((prev) => ({ ...prev, [char.id]: defaultBuild(char, data, good) }));
  };

  const pickChar = (id: string) => {
    const existing = team.members.indexOf(id);
    if (existing >= 0) {
      setActiveSlot(existing);
      return;
    }
    const members = [...team.members];
    members[activeSlot] = id;
    setTeam({ ...team, members });
    setPickerOpen(false);
  };

  const removeFromTeam = (slot: number) => {
    const members = [...team.members];
    members[slot] = null;
    setTeam({ ...team, members });
    setRotation({ ...rotation, steps: rotation.steps.filter((s) => s.slot !== slot), reactions: rotation.reactions.filter((r) => r.slot !== slot) });
  };

  const setTeamEffect = (te: TeamEffect, v: number) => {
    if (te.stateOwner === "team") {
      setTeam({ ...team, effectState: { ...team.effectState, [te.stateKey]: v } });
      return;
    }
    const owner = members.find((m) => m.char.id === te.stateOwner);
    if (!owner) return;
    setBuilds((prev) => ({ ...prev, [owner.char.id]: { ...owner.build, effectState: { ...owner.build.effectState, [te.stateKey]: v } } }));
  };

  const ownedIds = useMemo(() => {
    if (!good || !index) return new Set<string>();
    return new Set((good.characters ?? []).map((gc) => findChar(index, gc.key)?.id).filter(Boolean) as string[]);
  }, [good, index]);

  const onImport = (text: string) => {
    parseGood(text); // throws on invalid input
    localStorage.setItem(STORAGE_KEYS.good, text);
    setGoodText(text);
    // drop saved builds so the new inventory is used
    setBuilds({});
  };

  const clearGood = () => {
    localStorage.removeItem(STORAGE_KEYS.good);
    setGoodText(null);
    setBuilds({});
  };

  if (error) return <div className="fatal">Failed to load data: {error}</div>;
  if (!data || !index) return <div className="fatal">Loading data…</div>;

  const hasChar = !!(char && build && result && member);
  const enemyLabel = enemy.name ? `${enemy.name} · Lv. ${enemy.level}` : `Custom enemy · Lv. ${enemy.level}`;
  const showPicker = pickerOpen || !charId;
  const emptyHint = (
    <div className="panel empty">
      <p>Pick a character on the left.</p>
      {!good && <p className="muted small">Tip: import your GOOD export under “Import”.</p>}
    </div>
  );

  return (
    <div className="app">
      <header className="topbar">
        <h1>Genshin Damage Calculator</h1>
        <Tabs tabs={MAIN_TABS} value={tab} onChange={setTab} />
        <div className="topinfo">
          <button className="ghost small" onClick={() => setTab("enemy")} title="Change enemy">⚔ {enemyLabel}</button>
          <button className="ghost small" onClick={() => setTab("import")} title="GOOD import">
            {good ? `✓ GOOD: ${good.characters?.length ?? 0} chars · ${good.artifacts?.length ?? 0} artifacts` : "No GOOD import"}
          </button>
        </div>
      </header>

      <div className={`layout ${tab === "build" || tab === "damage" ? "" : "no-right"}`}>
        <aside className="col-left">
          <TeamPanel
            members={team.members}
            characters={data.characters}
            active={activeSlot}
            onActivate={(slot) => {
              if (slot === activeSlot) setPickerOpen(!pickerOpen);
              else { setActiveSlot(slot); setPickerOpen(!team.members[slot]); }
            }}
            onRemove={removeFromTeam}
            guides={kqm?.guides}
          />
          {charId && (
            <button className="ghost small block" onClick={() => setPickerOpen(!pickerOpen)}>
              {showPicker ? "▲ Hide character list" : `⇄ Replace ${char?.name ?? "character"} in slot ${activeSlot + 1}`}
            </button>
          )}
          {showPicker && <CharacterPicker characters={data.characters} ownedIds={ownedIds} selected={charId} onSelect={pickChar} />}
        </aside>

        <main className="col-main">
          {tab === "import" && <ImportTab data={data} kqm={kqm} good={good} onImport={onImport} onClear={clearGood} />}

          {tab === "enemy" && <EnemyPanel monsters={data.monsters} enemy={enemy} onChange={setEnemy} />}

          {tab === "rotation" && <RotationPanel members={members} rotation={rotation} enemy={enemy} onChange={setRotation} kqm={kqm} charName={(id) => data.characters.find((c) => c.id === id)?.name ?? id} />}

          {tab === "build" && (hasChar ? (
            <BuildTab
              char={char!}
              member={member!}
              data={data}
              index={index}
              good={good}
              kqm={kqm}
              onChange={setBuild}
              onReset={resetFromGood}
              teamValue={(te) => teamEffectValue(te, team, { ...Object.fromEntries(members.map((m) => [m.char.id, m.build])), ...builds })}
              onTeamEffect={setTeamEffect}
            />
          ) : emptyHint)}

          {tab === "damage" && (hasChar ? (
            <DamagePanel key={char!.id} char={char!} build={build!} stats={result!.stats} enemy={enemy} charElement={lunarisElement(char!.element)} />
          ) : emptyHint)}
        </main>

        {(tab === "build" || tab === "damage") && hasChar && (
          <aside className="col-right">
            <StatsPanel stats={result!.stats} element={lunarisElement(char!.element)} />
          </aside>
        )}
      </div>
      <footer className="footer muted">
        Unofficial fan tool · data: lunaris.moe, keqingmains.com · game content © HoYoverse
      </footer>
    </div>
  );
}
