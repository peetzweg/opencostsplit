import type { LocalSpace } from "@peetzweg/spaces-kit/client";
import type { Member } from "@peetzweg/spaces-kit/protocol";

const DAY = 24 * 60 * 60 * 1000;
/** From here on the app's line becomes a notice: the last few days. */
export const SOON_DAYS = 3;

/**
 * When a group would be removed for being unused, or undefined: shared (a group that lives only on this
 * device is never removed), nobody else has joined, and nothing added, counting what this device hasn't
 * sent yet. The date is the server's (`expiresAt`); the rule is in the protocol, "Unused spaces".
 */
export function unusedUntil(space: LocalSpace | undefined, members: readonly Member[], entries: number): number | undefined {
  if (!space?.shared || space.denied || space.viewToken || !space.expiresAt || entries > 0) return undefined;
  if (members.some((m) => m.id !== space.me && (m.status === "active" || m.status === "left"))) return undefined;
  return space.expiresAt;
}

/** Whole days left, by the calendar here: 0 today, 1 tomorrow. */
export function daysLeft(at: number, now = Date.now()) {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.max(0, Math.round((day(at) - day(now)) / DAY));
}
