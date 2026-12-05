import { useState } from "react";
import { isPresent } from "@peetzweg/spaces-kit/protocol";
import { splitSettingOf, usualAmong } from "../../core/index.ts";
import { t } from "../../i18n";
import { boop, shake } from "../../platform/play";
import { Avatar } from "../Avatar";
import { CurrencyRow, FormRow } from "../controls";
import { CurrencyStep, rememberCurrency } from "../CurrencyPicker";
import { displayName, type Group } from "../group/group";
import { ChevronIcon } from "../icons";
import { Tray, Trays } from "../tray";
export function GroupSettings({ group }: { group: Group }) {
  const { space, client, currency, state } = group;
  // Amounts have no currency of their own: once something is in the group, its currency stays.
  const fixed = state.expenses.length > 0 || state.payments.length > 0;
  const [title, setTitle] = useState(space?.title ?? "");
  const [picking, setPicking] = useState<"currency" | "split">();
  // Who a new expense is for (core/ops.ts, `usualAmong`): everyone there is, unless this leaves someone out.
  const people = group.members.filter(isPresent);
  const usual = usualAmong(people.map((m) => m.id), space?.info);
  const usualLabel = usual.length === people.length ? t("groupSettings.split.everyone") : t("groupSettings.split.some", { n: usual.length, total: people.length });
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
        {fixed ? (
          <FormRow label={t("field.currency")}>
            <span className="form-value" data-currency-fixed="">
              {currency}
            </span>
          </FormRow>
        ) : (
          <CurrencyRow value={currency} onOpen={() => setPicking("currency")} />
        )}
        {people.length > 1 && (
          <li>
            <button type="button" className="row-static form-row form-choice" aria-haspopup="dialog" data-split-choice="" onClick={() => setPicking("split")}>
              <span className="form-label">{t("groupSettings.split")}</span>
              <span className="form-choice-value">{usualLabel}</span>
              <ChevronIcon className="form-choice-arrow" />
            </button>
          </li>
        )}
      </ul>
      <Trays>
        {picking === "currency" && !fixed && (
          <Tray key="currency" title={t("field.currency")} onClose={() => setPicking(undefined)}>
            <CurrencyStep
              value={currency}
              onPick={(code) => {
                if (code !== currency) {
                  rememberCurrency(code);
                  void client.dispatch("space.info", { info: { ...(space?.info ?? {}), currency: code } });
                }
                setPicking(undefined);
              }}
            />
          </Tray>
        )}
        {picking === "split" && (
          <Tray key="split" title={t("groupSettings.split")} onClose={() => setPicking(undefined)}>
            <UsualSplit
              group={group}
              among={usual}
              onSave={(out) => {
                // The rest of the settings go along as they are (the currency, a client's own `x`).
                const { split: _, ...rest } = (space?.info ?? {}) as Record<string, unknown>;
                const next = out.length ? { ...rest, currency, split: { mode: "equal", out } } : { ...rest, currency };
                const was = splitSettingOf(space?.info)?.out ?? [];
                if (out.length !== was.length || out.some((id) => !was.includes(id))) void client.dispatch("space.info", { info: next });
                setPicking(undefined);
              }}
            />
          </Tray>
        )}
      </Trays>
    </form>
  );
}

/**
 * Who's in a new expense, unless it's changed there: everyone ticked to begin with, a tap takes someone out
 * or puts them back, as in the expense's own split. Someone always stays in.
 */
function UsualSplit({ group, among, onSave }: { group: Group; among: string[]; onSave: (out: string[]) => void }) {
  const people = group.members.filter(isPresent);
  const [inIt, setInIt] = useState(() => new Set(among));
  const toggle = (id: string, el: HTMLElement) => {
    if (inIt.has(id) && inIt.size === 1) return shake(el);
    const next = new Set(inIt);
    if (next.has(id)) next.delete(id);
    else (next.add(id), boop(el.querySelector(".avatar"), "scale(1.25) translateY(-4px)"));
    setInIt(next);
  };
  return (
    <>
      <p className="tray-text">{t("groupSettings.split.text")}</p>
      <ul className="people tray-scroll" data-mode="equal">
        {people.map((m) => (
          <li key={m.id} data-member={m.name}>
            <button type="button" className="person" aria-pressed={inIt.has(m.id)} onClick={(e) => toggle(m.id, e.currentTarget)}>
              <Avatar {...group.face(m.id)} />
              <span className="grow">{m.id === group.me ? t("person.you", { name: displayName(m) }) : displayName(m)}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="button primary big" onClick={() => onSave(people.filter((m) => !inIt.has(m.id)).map((m) => m.id))}>
        {t("groupSettings.split.save")}
      </button>
    </>
  );
}
