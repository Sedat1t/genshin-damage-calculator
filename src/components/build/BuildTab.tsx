import { useState } from "react";
import type { CharacterData, GameData, GoodData } from "../../model/types";
import type { BuildState } from "../../calc/evaluateBuild";
import type { DataIndex } from "../../sources/goodFormat";
import { charGoodKey } from "../../sources/goodFormat";
import { buildFor, type KqmData } from "../../sources/kqmGuides";
import type { TeamEffect, TeamMember } from "../../calc/teamBuffs";
import { Tabs } from "../common/Tabs";
import { CharacterPanel } from "./CharacterPanel";
import { WeaponPanel } from "./WeaponPanel";
import { ArtifactPanel } from "./ArtifactPanel";
import { BuffsPanel } from "./BuffsPanel";
import { KqmWeaponRanking } from "./KqmWeaponRanking";
import { KqmBuildAdvice } from "./KqmBuildAdvice";

type BuildSubTab = "weapon" | "artifacts" | "buffs";

/** Main tab "Build": character header plus the sub-tabs Weapon / Artifacts / Buffs & effects. */
export function BuildTab({
  char,
  member,
  data,
  index,
  good,
  kqm,
  onChange,
  onReset,
  teamValue,
  onTeamEffect,
}: {
  char: CharacterData;
  member: TeamMember;
  data: GameData;
  index: DataIndex;
  good: GoodData | null;
  kqm: KqmData | null;
  onChange: (patch: Partial<BuildState>) => void;
  onReset: () => void;
  teamValue: (te: TeamEffect) => number;
  onTeamEffect: (te: TeamEffect, v: number) => void;
}) {
  const [sub, setSub] = useState<BuildSubTab>("weapon");
  const [setFilterRequest, setSetFilterRequest] = useState<{ key: string; n: number } | undefined>();
  const { build, result } = member;

  const kqmBuild = buildFor(kqm, char.id);
  const kqmUrl = kqm?.guides[char.id]?.quick;
  const weaponRanks = new Map<string, number>();
  kqmBuild?.weapons?.forEach((r, i) => r.ids.forEach((id) => !weaponRanks.has(id) && weaponRanks.set(id, i + 1)));

  const setCount = result.setGroups.length;
  const buffCount = member.teamEffects.length + result.effects.length + Object.keys(build.customBuffs).length;

  return (
    <>
      <CharacterPanel
        char={char}
        build={build}
        onChange={onChange}
        onReset={onReset}
        hasGood={!!good}
        guide={kqm?.guides[char.id]}
        talentPriority={kqmBuild?.talentPriority}
      />
      <Tabs
        small
        value={sub}
        onChange={setSub}
        tabs={[
          { key: "weapon", label: "Weapon" },
          { key: "artifacts", label: <>Artifacts {setCount > 0 && <span className="count">{setCount} set{setCount > 1 ? "s" : ""}</span>}</> },
          { key: "buffs", label: <>Buffs & effects <span className="count">{buffCount}</span></> },
        ]}
      />

      {sub === "weapon" && (
        <>
          <WeaponPanel
            build={build}
            weapons={data.weapons.filter((w) => w.type === char.weapon)}
            goodWeapons={(good?.weapons ?? []).filter((w) => index.weaponByKey.get(w.key)?.type === char.weapon)}
            weaponByKey={index.weaponByKey}
            onChange={onChange}
            weaponRanks={weaponRanks}
          />
          <KqmWeaponRanking build={kqmBuild} weapons={data.weapons} current={build.weaponId} onEquip={(weaponId) => onChange({ weaponId })} url={kqmUrl} />
        </>
      )}

      {sub === "artifacts" && (
        <>
          <KqmBuildAdvice
            build={kqmBuild}
            equipped={result.artifacts}
            stats={result.stats}
            sets={index.setByKey}
            onFilterSet={good ? (key) => setSetFilterRequest({ key, n: Date.now() }) : undefined}
            url={kqmUrl}
          />
          <ArtifactPanel
            setFilterRequest={setFilterRequest}
            artifacts={good?.artifacts ?? []}
            selected={build.artifacts}
            setByKey={index.setByKey}
            ownerKey={charGoodKey(char)}
            onChange={(slot, id) => onChange({ artifacts: { ...build.artifacts, [slot]: id ?? undefined } })}
          />
        </>
      )}

      {sub === "buffs" && (
        <div className="buffgrid">
          <BuffsPanel
            result={result}
            build={build}
            onEffectState={(effectState) => onChange({ effectState })}
            onCustomBuffs={(customBuffs) => onChange({ customBuffs })}
            teamEffects={member.teamEffects}
            teamValue={teamValue}
            onTeamEffect={onTeamEffect}
          />
        </div>
      )}
    </>
  );
}
