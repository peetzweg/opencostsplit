import { t, wordLocale } from "../../i18n";
import { SOON_DAYS, daysLeft, unusedUntil } from "../../view/unused";
import { go } from "../../platform/router";
import type { Group } from "./group";

/**
 * A group nobody has used yet: a quiet line saying when it will be removed and how to keep it (share it,
 * or add an expense). In the last days it's a notice, with the way to share right there.
 */
export function Unused({ group, id }: { group: Group; id: string }) {
  const at = unusedUntil(group.space, group.members, group.state.expenses.length + group.state.payments.length);
  if (at === undefined) return null;
  const days = daysLeft(at);
  if (days > SOON_DAYS)
    return (
      <p className="footnote unused" data-unused="quiet">
        {t("group.unused.note", { date: new Intl.DateTimeFormat(wordLocale(), { day: "numeric", month: "long" }).format(at) })}
      </p>
    );
  return (
    <div className="notice unused" data-unused="soon">
      <p>{t("group.unused.soon", { days })}</p>
      <button className="text-button" onClick={() => go(`/g/${id}/people`)}>
        {t("group.unused.share")}
      </button>
    </div>
  );
}
