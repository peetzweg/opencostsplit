import { t } from "../i18n";
import type { Group } from "./group/group";

/**
 * Where this device stands with the server, said only when it matters: a group you no longer have access
 * to, or one that can only be looked at. Changes not sent yet aren't counted here: each has its own quiet
 * clock in the list, and the top of a group is the figure only (owner, 2026-11-30). Online and in sync is
 * the normal case and says nothing. (The element is always there, for the tests: `data-status` and
 * `data-pending`.)
 */
export function Status({ group }: { group: Pick<Group, "status" | "pending" | "space" | "watching"> }) {
  const { status, pending, space, watching } = group;
  const waiting = space?.shared ? pending : 0;
  // A group that was removed for being unused says so in its own notice: "No access" would be wrong.
  const text = status === "denied" ? (space?.denied === "unused" ? undefined : t("sync.denied")) : watching ? t("sync.view") : undefined;
  return (
    <p className="status" data-status={status} data-pending={waiting} hidden={!text}>
      {text}
    </p>
  );
}
