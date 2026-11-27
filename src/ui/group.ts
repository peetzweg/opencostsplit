import { useMemo } from "react";
import { useSpace } from "@peetzweg/spaces-kit/react";
import { RANK, isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { balances, currencyOf, formatMoney, groupInitials, groupReducer } from "../core/index.ts";
import { numberLocale, t, useLocale } from "../i18n";
import { animalFor, isAnimal, useAnimals } from "./animals";

/** One group, with what every screen asks of it: the currency, names, who I am and what I may do. */
export function useGroup(id: string) {
  const view = useSpace(id, groupReducer);
  const { space, members, state } = view;
  const locale = useLocale();
  const animals = useAnimals();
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
      /** Someone's name, your own included. Sentences about people are whole messages (`who`, `pair`), not a name with "You" swapped in. */
      name: (memberId: string | undefined) => displayName(memberId ? byId.get(memberId) : undefined),
      /** For messages that read differently about yourself: "You paid" and "Bob paid". */
      who: (memberId: string | undefined): "you" | "other" => (memberId !== undefined && memberId === me ? "you" : "other"),
      /** For messages about two people, either of whom may be you. */
      pair: (from: string | undefined, to: string | undefined): "youTo" | "toYou" | "other" => (from !== undefined && from === me ? "youTo" : to !== undefined && to === me ? "toYou" : "other"),
      /** What goes in someone's avatar: two letters, three where two people would otherwise share them. */
      initials: (memberId: string | undefined) => (memberId && letters.get(memberId)) || "?",
      /** What `Avatar` shows for someone: their letters, and (with the experiment switched on) their animal: the one they picked, else one that goes with their id. */
      face: (memberId: string | undefined) => {
        const text = (memberId && letters.get(memberId)) || "?";
        if (!animals || !memberId) return { text };
        const picked = state.avatars?.[memberId];
        return { text, animal: isAnimal(picked) ? picked : animalFor(memberId) };
      },
      money: (minor: number, sign = false) => formatMoney(minor, currency, { sign, locale: numberLocale() }),
    };
    // (The locale: `money` and the names of people who have none are written in it.)
  }, [view, space, members, state, locale, animals]);
}

export type Group = ReturnType<typeof useGroup>;

export const displayName = (m: Pick<Member, "name"> | undefined) => m?.name || t("person.someone");

/** "not joined yet", "left": what to say after a name, if anything. */
export const statusNote = (m: Pick<Member, "status"> | undefined) => (m?.status === "placeholder" ? t("status.placeholder") : m?.status === "left" ? t("status.left") : m?.status === "removed" ? t("status.removed") : undefined);

/** The same without "not joined yet": whether someone has joined is the People screen's business, and nobody else's. */
export const goneNote = (m: Pick<Member, "status"> | undefined) => (m?.status === "placeholder" ? undefined : statusNote(m));

export { dayLabel, timeAgo } from "../i18n";
