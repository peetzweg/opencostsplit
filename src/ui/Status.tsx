import { t } from "../i18n";
import type { Group } from "./group/group";

/**
 * Where this device stands with the server. Said only when it matters: changes that are waiting to be
 * sent, or a group that can only be looked at. Online and in sync is the normal case and says nothing.
 * (The element is always there, for the tests: `data-status` and `data-pending`.)
 */
export function Status({ group }: { group: Pick<Group, "status" | "pending" | "space" | "watching"> }) {
  const { status, pending, space, watching } = group;
  const waiting = space?.shared ? pending : 0;
  const text = status === "denied" ? t("sync.denied") : waiting > 0 && status !== "live" ? t("sync.waiting", { n: waiting }) : watching ? t("sync.view") : undefined;
  return (
    <p className="status" data-status={status} data-pending={waiting} hidden={!text}>
      {text}
    </p>
  );
}
