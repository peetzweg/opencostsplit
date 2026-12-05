// Development only: main.tsx loads this behind `import.meta.env.DEV`, so it is never in a production build.
//
// "Demo data / Worst case / Empty / One / 1,000 rows": a switch at the bottom of the window that opens the
// group made of that data (fixtures.ts). The choice is in the address (`?data=worst`), so a reload keeps it.
// Plain chrome on purpose: it isn't part of the design under test.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { go } from "../platform/router";
import { FIXTURES, fixtureGroup, type Fixture } from "./fixtures";

const LABELS: Record<Fixture, string> = { demo: "Demo data", worst: "Worst case", empty: "Empty", one: "One", huge: "1,000 rows" };

const chosen = (): Fixture | undefined => {
  const value = new URLSearchParams(location.search).get("data");
  return FIXTURES.find((f) => f === value);
};

function DataToggle() {
  const [value, setValue] = useState(chosen);
  const [busy, setBusy] = useState(false);
  const pick = async (next: Fixture) => {
    setValue(next);
    setBusy(true);
    try {
      const id = await fixtureGroup(next);
      go(`/g/${id}?data=${next}`);
    } finally {
      setBusy(false);
    }
  };
  // Reloaded with a choice in the address: back to its group.
  useEffect(() => {
    const first = chosen();
    if (first && !location.pathname.startsWith("/g/")) void pick(first);
  }, []);
  return (
    <div style={{ position: "fixed", left: "50%", bottom: 6, transform: "translateX(-50%)", zIndex: 2147483647, display: "flex", gap: 2, padding: 2, borderRadius: 999, background: "#d4d4d4", font: "500 11px system-ui, sans-serif", opacity: busy ? 0.6 : 1, whiteSpace: "nowrap" }}>
      {FIXTURES.map((f) => (
        <button key={f} type="button" onClick={() => void pick(f)} style={{ border: 0, borderRadius: 999, padding: "4px 8px", background: value === f ? "#fff" : "transparent", color: "#111", font: "inherit", cursor: "pointer" }}>
          {LABELS[f]}
        </button>
      ))}
    </div>
  );
}

export function mountDataToggle() {
  const host = document.createElement("div");
  host.id = "dev-data-toggle";
  document.body.appendChild(host);
  createRoot(host).render(<DataToggle />);
}
