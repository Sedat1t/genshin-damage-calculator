import type { Element } from "../../model/types";
import { ELEMENT_COLORS, ELEMENT_LABELS } from "../../model/statKeys";

/** Toggle chips: clicking an active chip clears the filter. */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  render,
  color,
}: {
  options: T[];
  value: T | null;
  onChange: (v: T | null) => void;
  render?: (v: T) => React.ReactNode;
  color?: (v: T) => string | undefined;
}) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button
          key={String(o)}
          className={`chip ${value === o ? "active" : ""}`}
          style={value === o && color?.(o) ? { borderColor: color(o), color: color(o) } : undefined}
          onClick={() => onChange(value === o ? null : o)}
        >
          {render ? render(o) : String(o)}
        </button>
      ))}
    </div>
  );
}

export const PLAYABLE_ELEMENTS: Element[] = ["pyro", "hydro", "anemo", "electro", "dendro", "cryo", "geo"];

export function ElementChips({ value, onChange }: { value: Element | null; onChange: (e: Element | null) => void }) {
  return (
    <Chips
      options={PLAYABLE_ELEMENTS}
      value={value}
      onChange={onChange}
      color={(e) => ELEMENT_COLORS[e]}
      render={(e) => (
        <>
          <i className="dot" style={{ background: ELEMENT_COLORS[e] }} /> {ELEMENT_LABELS[e]}
        </>
      )}
    />
  );
}

export function RarityChips({ options = [5, 4], value, onChange }: { options?: number[]; value: number | null; onChange: (r: number | null) => void }) {
  return <Chips options={options} value={value} onChange={onChange} render={(r) => `${r}★`} color={(r) => (r === 5 ? "#e6b350" : r === 4 ? "#b98bf1" : undefined)} />;
}

export const WEAPON_TYPE_LABELS: Record<string, string> = {
  WEAPON_SWORD_ONE_HAND: "Sword",
  WEAPON_CLAYMORE: "Claymore",
  WEAPON_POLE: "Polearm",
  WEAPON_CATALYST: "Catalyst",
  WEAPON_BOW: "Bow",
};
