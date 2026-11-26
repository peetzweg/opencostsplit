import { useMemo } from "react";
import { useSpace } from "@peetzweg/spaces-kit/react";
import { RANK, isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { balances, currencyOf, formatMoney, groupInitials, groupReducer } from "../core/index.ts";

/** One group, with what every screen asks of it: the currency, names, who I am and what I may do. */
export function useGroup(id: string) {
  const view = useSpace(id, groupReducer);
  const { space, members, state } = view;
  return useMemo(() => {
    const currency = currencyOf(space?.info);
    const me = space?.me;
    // A group that was never shared is this device's alone: you can do anything in it.
    const role = space?.shared ? (space.role ?? "viewer") : "owner";
    const watching = Boolean(space?.viewToken);
    const usable = Boolean(space) && !space?.denied;
    const byId = new Map(members.map((m) => [m.id, m]));
    const net = balances(state);
    const letters = groupInitials(members.map((m) => ({ id: m.id, name: displayName(m) })));
    return {
      ...view,
      currency,
      me,
      role,
      watching,
      canEdit: usable && !watching && RANK[role] >= RANK.editor,
      isAdmin: usable && !watching && RANK[role] >= RANK.admin,
      net,
      /** Everyone still in the group, then whoever left but still has a balance. */
      people: [...members.filter(isPresent), ...members.filter((m) => !isPresent(m) && net.get(m.id))],
      member: (memberId: string | undefined) => (memberId ? byId.get(memberId) : undefined),
      /** "You" for yourself, the name for anyone else. */
      name: (memberId: string | undefined, { you = "You" }: { you?: string } = {}) => (memberId && memberId === me ? you : displayName(memberId ? byId.get(memberId) : undefined)),
      /** What goes in someone's avatar: two letters, three where two people would otherwise share them. */
      initials: (memberId: string | undefined) => (memberId && letters.get(memberId)) || "?",
      money: (minor: number, sign = false) => formatMoney(minor, currency, { sign }),
    };
  }, [view, space, members, state]);
}

export type Group = ReturnType<typeof useGroup>;

export const displayName = (m: Pick<Member, "name"> | undefined) => m?.name || "Someone";

/** "not joined yet", "left": what to say after a name, if anything. */
export const statusNote = (m: Pick<Member, "status"> | undefined) => (m?.status === "placeholder" ? "not joined yet" : m?.status === "left" ? "left" : m?.status === "removed" ? "removed" : undefined);

/** "Today", "Yesterday", or the date written out. */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const day = new Date(y, m - 1, d);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - day.getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(y !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function timeAgo(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
