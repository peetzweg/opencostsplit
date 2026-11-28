import { deleteSpace, forgetSpace, leaveSpace } from "@peetzweg/spaces-kit/client";
import { t } from "../../i18n";
import type { Group } from "../group/group";

/** The way out of a group, which depends on what the group is to you. */
export function leave(group: Group, id: string): { label: string; question: string; yes: string; action: () => Promise<void> } {
  const { space, role, me, net, money, watching } = group;
  const mine = (me && net.get(me)) || 0;
  return space?.denied || watching
    ? { label: t("leave.forget.label"), question: t("leave.forget.question"), yes: t("leave.forget.yes"), action: () => forgetSpace(id) }
    : !space?.shared
      ? { label: t("leave.deleteLocal.label"), question: t("leave.deleteLocal.question"), yes: t("leave.deleteLocal.yes"), action: () => deleteSpace(id) }
      : role === "owner"
        ? { label: t("leave.deleteAll.label"), question: t("leave.deleteAll.question"), yes: t("leave.deleteAll.yes"), action: () => deleteSpace(id) }
        : { label: t("leave.leave.label"), question: mine > 0 ? t("leave.leave.owed", { amount: money(mine) }) : mine < 0 ? t("leave.leave.owe", { amount: money(-mine) }) : t("leave.leave.none"), yes: t("leave.leave.yes"), action: () => leaveSpace(id) };
}
