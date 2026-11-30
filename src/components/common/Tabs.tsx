import type { ReactNode } from "react";

/** Row of tab buttons. `small` = sub-tabs inside a page. */
export function Tabs<T extends string>({ tabs, value, onChange, small }: { tabs: { key: T; label: ReactNode }[]; value: T; onChange: (t: T) => void; small?: boolean }) {
  return (
    <nav className={`tabs ${small ? "subtabs" : ""}`}>
      {tabs.map((t) => (
        <button key={t.key} className={value === t.key ? "active" : ""} onClick={() => onChange(t.key)}>{t.label}</button>
      ))}
    </nav>
  );
}
