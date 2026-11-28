import { useState } from "react";
import { t } from "../../i18n";
import { CurrencySelect, FormRow } from "../controls";
import type { Group } from "../group/group";

export function GroupSettings({ group }: { group: Group }) {
  const { space, client, currency, state } = group;
  // Amounts have no currency of their own: once something is in the group, its currency stays.
  const fixed = state.expenses.length > 0 || state.payments.length > 0;
  const [title, setTitle] = useState(space?.title ?? "");
  const rename = () => {
    if (title.trim() && title.trim() !== space?.title) void client.dispatch("space.title", { title: title.trim() });
    else setTitle(space?.title ?? "");
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        rename();
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      <ul className="list">
        <FormRow label={t("groupSettings.name")}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} maxLength={120} name="title" enterKeyHint="done" />
        </FormRow>
        <FormRow label={t("field.currency")}>
          {fixed ? (
            <span className="form-value" data-currency-fixed="">
              {currency}
            </span>
          ) : (
            <CurrencySelect value={currency} onChange={(c) => void client.dispatch("space.info", { info: { ...(space?.info ?? {}), currency: c } })} />
          )}
        </FormRow>
      </ul>
    </form>
  );
}
