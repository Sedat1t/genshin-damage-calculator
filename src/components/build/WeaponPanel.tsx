import type { GoodWeapon, WeaponData } from "../../model/types";
import type { BuildState } from "../../calc/evaluateBuild";
import { WeaponPicker } from "./WeaponPicker";
import { LevelSelect } from "../common/LevelSelect";

/** Weapon sub-tab: weapon search, inventory weapons, level, refinement and passive text. */
export function WeaponPanel({
  build,
  weapons,
  goodWeapons,
  weaponByKey,
  onChange,
  weaponRanks,
}: {
  build: BuildState;
  /** weapons of the character's weapon type */
  weapons: WeaponData[];
  goodWeapons: GoodWeapon[];
  weaponByKey: Map<string, WeaponData>;
  onChange: (p: Partial<BuildState>) => void;
  /** weapon id -> rank in the KQM guide */
  weaponRanks?: Map<string, number>;
}) {
  const weapon = weapons.find((w) => w.id === build.weaponId);
  return (
    <section className="panel build">
      <div className="grid2">
        <div className="span2">
          <WeaponPicker weapons={weapons} selected={build.weaponId} onSelect={(weaponId) => onChange({ weaponId })} ranks={weaponRanks} />
        </div>
        {goodWeapons.length > 0 && (
          <label className="span2">
            Use weapon from inventory
            <select value="" onChange={(e) => {
              const gw = goodWeapons[Number(e.target.value)];
              const w = gw && weaponByKey.get(gw.key);
              if (gw && w) onChange({ weaponId: w.id, weaponLevel: gw.level, weaponAscension: gw.ascension, refinement: gw.refinement });
            }}>
              <option value="">– select –</option>
              {goodWeapons.map((gw, i) => (
                <option key={gw.id ?? i} value={i}>
                  {weaponByKey.get(gw.key)?.name ?? gw.key} · Lv. {gw.level} · R{gw.refinement}{gw.location ? ` · on ${gw.location}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Weapon level
          <LevelSelect level={build.weaponLevel} asc={build.weaponAscension} maxLevel={90} onChange={(weaponLevel, weaponAscension) => onChange({ weaponLevel, weaponAscension })} />
        </label>
        <label>
          Refinement
          <select value={build.refinement} onChange={(e) => onChange({ refinement: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((r) => <option key={r} value={r}>R{r}</option>)}
          </select>
        </label>
      </div>
      {weapon?.passive && (
        <details className="passive">
          <summary>Passive: {weapon.passive.name}</summary>
          <p className="muted small">{weapon.passive.refinements[String(build.refinement)]?.description}</p>
        </details>
      )}
    </section>
  );
}
