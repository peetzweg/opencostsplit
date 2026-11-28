import { useEffect } from "react";
import { t } from "../i18n";
import { needNewer, usePwa } from "../platform/pwa";

/**
 * Entries in the group that this version can't read (`unread`, from the fold): look for a newer
 * version at once; it's swapped in at the next safe moment, like any update. Only when there's none to
 * be had does the group say so, in one quiet line. (Review 2026-11-27, 8; docs/protocol.md.)
 */
export function NewerNeeded({ unread }: { unread: number }) {
  const update = usePwa((s) => s.update);
  const some = unread > 0;
  useEffect(() => {
    if (some) needNewer();
  }, [some]);
  if (!some || (update !== "current" && update !== "failed")) return null;
  return <p className="status newer">{t("group.newer")}</p>;
}
