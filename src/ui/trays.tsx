import type { ComponentProps, ReactNode } from "react";
import type { Tray as RealTray } from "./tray";
import { Later, later } from "./later";

/**
 * `Trays` and `Tray` for the screens the first paint needs (the list, a group, the join screen): the
 * trays and the `motion` library they move with arrive after it (ui/later.tsx). Until they have, `Trays`
 * shows nothing, and there's no tray open to show; a `Tray` is only ever drawn inside one, by which time
 * it's here.
 */
let real: typeof import("./tray") | undefined;
const LaterTrays = later(() => import("./tray").then((m) => ((real = m), m.Trays)));

export const Trays = ({ children }: { children?: ReactNode }) => (
  <Later>
    <LaterTrays>{children}</LaterTrays>
  </Later>
);

export function Tray(props: ComponentProps<typeof RealTray>) {
  const Real = real!.Tray;
  return <Real {...props} />;
}
