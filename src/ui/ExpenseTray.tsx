import { useIsPresent } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { currencyDigits, draftExpense, isDate, mayChange, parseAmount, plainAmount, sum, today, trim, type Expense, type ExpenseDraft } from "../core/index.ts";
import { language, rich, shortDay, t } from "../i18n";
import { back } from "../platform/router";
import { useKeyboardUp } from "../platform/viewport";
import { finePointer } from "../platform/wide";
import { Avatar } from "./Avatar";
import { Thing } from "./Thing";
import { DateStep } from "./dates";
import { dayLabel, displayName, useGroup, type Group } from "./group/group";
import { haptic } from "../platform/haptics";
import { ArrowIcon } from "./icons";
import { Keypad, press, type Key } from "./keypad";
import { conceptName, conceptOf, guessesFor, pictureOf, searchObjects, type Concept, type Picture } from "../pictures/objects";
import { taught, useLearned, useTaught } from "../pictures/pictures";
import { keyFor } from "../pictures/taught";
import { boop, launch, shake } from "../platform/play";
import { Tray } from "./tray";
import { Money, Typed } from "./Money";
import { Morph } from "./Morph";

type Step = "amount" | "payer" | "split" | "date" | "object" | "delete";

/** Adding an expense, or looking at one: a tray over the group. */
export function ExpenseTray({ id, expenseId }: { id: string; expenseId?: string }) {
  const group = useGroup(id);
  const present = useIsPresent();
  const found = expenseId ? group.state.expenses.find((e) => e.id === expenseId) : undefined;
  // Deleted a moment ago: the tray still shows it while it leaves.
  const kept = useRef(found);
  if (found) kept.current = found;
  const existing = found ?? (present ? undefined : kept.current);
  const close = () => back(`/g/${id}`);
  if (group.status === "loading") return null;
  if (!group.space || (expenseId && !existing))
    return (
      <Tray title={t("expense.gone.title")} onClose={close}>
        <p className="tray-text">{t("expense.gone.text")}</p>
      </Tray>
    );
  // Only whoever added it changes it, or the owner once they're gone (core/rules.ts): anyone else's opens to look at, with nothing to press.
  if (existing && !(group.canEdit && mayChange(existing, group))) return <ExpenseDetails group={group} expense={existing} onClose={close} />;
  return <ExpenseFlow group={group} id={id} existing={existing} />;
}

/** For someone who can look but not change (a viewer, or it's someone else's): what it was, who paid, who owes what, and who added it. */
function ExpenseDetails({ group, expense, onClose }: { group: Group; expense: Expense; onClose: () => void }) {
  const { money, name, who, currency, me } = group;
  const picture = pictureOf(expense, useLearned(group.state.expenses));
  return (
    <Tray title={expense.description} onClose={onClose}>
      <div className="entry">
        <Thing id={picture.concept} variant={picture.variant} size={72} />
        <Money className="figure" minor={expense.amount} currency={currency} />
        <p className="tray-text">{t("expense.paidOn", { who: who(expense.payer), name: name(expense.payer), day: dayLabel(expense.date) })}</p>
      </div>
      <ul className="people">
        {Object.entries(expense.owed).map(([memberId, share]) => (
          <li key={memberId} className="person">
            <Avatar {...group.face(memberId)} />
            <span className="grow">{name(memberId)}</span>
            <span className="person-amount">{money(share)}</span>
          </li>
        ))}
      </ul>
      {expense.createdBy && expense.createdBy !== me && <p className="footnote center">{t("entry.addedBy", { name: name(expense.createdBy) })}</p>}
    </Tray>
  );
}

function ExpenseFlow({ group, id, existing }: { group: Group; id: string; existing?: Expense }) {
  const { members, me, currency, client, name, who } = group;
  const home = `/g/${id}`;
  const decimals = currencyDigits(currency);
  // The expense's id decides who gets a leftover cent, so a new one has its id before it's saved.
  const [expenseId] = useState(() => existing?.id ?? uid());
  const candidates = useMemo(() => members.filter((m) => isPresent(m) || (existing && (m.id in existing.owed || m.id === existing.payer))), [members, existing]);

  const [step, setStep] = useState<Step>("amount");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [amountText, setAmountText] = useState(existing ? trim(plainAmount(existing.amount, currency)) : "");
  const [payer, setPayer] = useState(existing?.payer ?? me ?? candidates[0]?.id ?? "");
  const [date, setDate] = useState(existing?.date ?? today());
  // The picture chosen by hand: the expense's own, or one picked in this tray (and then remembered, `taught.ts`).
  const [chosen, setChosen] = useState(() => conceptOf(existing?.icon));
  const [pickedHere, setPickedHere] = useState(false);
  const learned = useLearned(group.state.expenses);
  // Shares can't be made here any more; an expense that was split that way keeps it until its split is touched.
  const [mode, setMode] = useState<"equal" | "exact" | "shares">(existing?.split.mode ?? "equal");
  // New people who join while the tray is open are in an equal split unless taken out: track who's out, not who's in.
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set(existing ? candidates.filter((m) => !(m.id in existing.owed)).map((m) => m.id) : []));
  const [exact, setExact] = useState<Record<string, string>>(() => (existing?.split.mode === "exact" ? Object.fromEntries(Object.entries(existing.owed).map(([k, v]) => [k, trim(plainAmount(v, currency))])) : {}));
  const [selected, setSelected] = useState<string>();
  // Whether the description has the caret right now.
  const [inWords, setInWords] = useState(false);
  // The pad and the chips step aside for the system keyboard, and only for it: once it is really up
  // (sooner, the tray would shrink while iOS isn't drawing the page, and be seen to snap), and until it
  // is really gone (sooner, they'd come back into the little room above it). With a real keyboard
  // there's nothing to make room for.
  const squeezed = useKeyboardUp();
  const [query, setQuery] = useState("");
  // The picture pops in when the words being typed point to a new one, not each time this step comes back.
  const [popped, setPopped] = useState<string>();
  // "Next" was pressed where the description field wasn't on screen: it takes the focus once it is.
  const [wanted, setWanted] = useState(false);
  const thing = useRef<HTMLButtonElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const what = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  useEffect(() => {
    if (!wanted || step !== "amount") return;
    what.current?.focus();
    setWanted(false);
  }, [wanted, step]);

  const exactAmounts = Object.fromEntries(candidates.map((m) => [m.id, parseAmount(exact[m.id] ?? "", currency) ?? 0]));
  // By amount, the total is what the amounts come to. Nobody types it.
  const amount = mode === "exact" ? sum(Object.values(exactAmounts)) : (parseAmount(amountText, currency) ?? 0);
  const among = candidates.filter((m) => !excluded.has(m.id)).map((m) => m.id);
  const split: ExpenseDraft["split"] = mode === "equal" ? { mode, among } : mode === "exact" ? { mode, amounts: exactAmounts } : { mode, weights: existing?.split.mode === "shares" ? existing.split.weights : {} };
  const shownFor = (words: string) => pictureOf({ id: expenseId, icon: chosen, description: words }, learned);
  const picture = shownFor(description);
  const pictureKey = (p: Picture) => `${p.concept}--${p.variant}`;
  // The picture pops in when the words point to another concept.
  const popIfNew = (words: string) => {
    const next = shownFor(words);
    if (next.concept !== picture.concept) setPopped(pictureKey(next));
  };
  // Stored with the expense when it's a choice: picked here or before, or what you taught it. Then everyone
  // in the group sees it, and the group learns it too. Not when the others would see the same without it.
  const icon = (picture.why === "picked" || picture.why === "taught") && picture.concept !== pictureOf({ id: expenseId, description }, { group: learned.group }).concept ? picture.concept : undefined;
  const body = amount > 0 ? draftExpense({ description: description.trim() || "–", amount, payer, date, split, icon }, expenseId) : "enter an amount";
  const owed = typeof body === "string" ? undefined : body.owed;

  const type = useCallback(
    (key: Key) => {
      if (step === "amount" && mode !== "exact") setAmountText((text) => press(text, key, decimals));
      if (step === "split" && mode === "exact" && selected) setExact((old) => ({ ...old, [selected]: press(old[selected] ?? "", key, decimals) }));
    },
    [step, mode, selected, decimals],
  );

  /** An amount from the clipboard goes where the pad's keys would. */
  const paste = useCallback(
    (text: string) => {
      const pasted = parseAmount(text, currency);
      if (pasted === undefined) return shake(figure.current);
      const plain = trim(plainAmount(pasted, currency));
      if (step === "amount" && mode !== "exact") setAmountText(plain);
      if (step === "split" && mode === "exact" && selected) setExact((old) => ({ ...old, [selected]: plain }));
    },
    [step, mode, selected, currency],
  );

  /** To per-person amounts: start from what the split comes to now, so it's a small change from there. */
  function byAmount() {
    if (mode === "exact") return;
    setExact(owed ? Object.fromEntries(Object.entries(owed).map(([k, v]) => [k, trim(plainAmount(v, currency))])) : {});
    setSelected(among[0] ?? candidates[0]?.id);
    setMode("exact");
  }
  /** Back to an equal split of the same total, between the people who had an amount. */
  function equally() {
    if (mode === "equal") return;
    if (mode === "exact") {
      setAmountText(amount ? trim(plainAmount(amount, currency)) : "");
      if (amount) setExcluded(new Set(candidates.filter((m) => !exactAmounts[m.id]).map((m) => m.id)));
    }
    setMode("equal");
  }
  function toggle(memberId: string, el: Element | null) {
    const out = excluded.has(memberId);
    setExcluded((old) => (out ? new Set([...old].filter((x) => x !== memberId)) : new Set([...old, memberId])));
    if (out) boop(el, "scale(1.25) translateY(-4px)");
  }

  /** Not everything is there yet: on to what's missing. The amount first, then what it was for. */
  function next() {
    if (amount <= 0) return setStep(mode === "exact" ? "split" : "amount"), shake(figure.current);
    setStep("amount");
    // Already in the field, and still nothing in it: that's what is missing.
    if (what.current && document.activeElement === what.current) return shake(what.current);
    // On the way back from the split tray the field isn't there yet.
    if (what.current) what.current.focus();
    else setWanted(true);
  }

  async function save() {
    // A second press (or Enter twice) before the first has gone back: one save, one way back.
    if (saving.current) return;
    if (amount <= 0 || !description.trim()) return next();
    if (!payer || !isDate(date) || typeof body === "string") return shake(figure.current);
    saving.current = true;
    // A picture picked here is remembered for this name, on this device, from now on.
    if (pickedHere && chosen) void taught.pick(description.trim(), chosen);
    // The object leaves the tray for its place in the list; the row that gets it calls `land`.
    if (!existing) launch(expenseId, thing.current?.querySelector<HTMLElement>("img"));
    // Stored and shown at once; sent when there's a connection.
    try {
      if (existing) await client.dispatch("expense.edit", { id: existing.id, ...body });
      else await client.dispatch("expense.add", body, { id: expenseId });
    } catch (e) {
      saving.current = false;
      throw e;
    }
    haptic();
    back(home);
  }
  async function remove() {
    if (!existing) return;
    await client.dispatch("expense.remove", { id: existing.id });
    haptic();
    back(home);
  }

  // With a real keyboard: Enter is the tray's button (Next, then Add), and a letter typed at the amount
  // starts the description, so "42.5", Enter, "Dinner", Enter adds an expense without touching the mouse.
  // Enter on a row or a button that has the focus is that row's or button's own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || (step !== "amount" && step !== "split")) return;
      // (Something in the tray that has the focus. What's behind the tray is out of reach, and doesn't count.
      // By amount, a person is where the typing goes, not a button of their own: Enter is still the tray's.)
      const at = e.target as HTMLElement | null;
      const busy = at?.closest?.("#overlays :is(input, select, textarea, button, a)");
      if (busy && !(mode === "exact" && step === "split" && busy.matches(".person"))) return;
      if (e.key === "Enter") {
        e.preventDefault();
        void save();
      } else if (step === "amount" && e.key.length === 1 && /\p{L}/u.test(e.key)) what.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const everyone = mode === "equal" && among.length === candidates.length;
  const splitLabel = mode === "exact" ? t("split.exact") : mode === "shares" ? t("split.shares") : everyone ? t("split.equal") : t("split.between", { n: among.length });
  const formatted = group.money(amount);
  // The button says what it will do. Until there's an amount and a word for it, that's "Next"; only then "Add €25.00".
  const ready = amount > 0 && description.trim() !== "";
  const action = (
    <button className="button primary big" data-dim={amount > 0 ? undefined : ""} onClick={() => void save()}>
      <Morph text={ready ? t(existing ? "action.save" : "action.add", { amount: formatted }) : t("action.next")} />
      {!ready && <ArrowIcon size={20} />}
    </button>
  );
  const title = t(step === "payer" ? "expense.whoPaid" : step === "split" ? "expense.whoIn" : step === "date" ? "date.title" : step === "object" ? "expense.pick" : step === "delete" ? "expense.deleteQ" : existing ? "expense.edit" : "expense.new");

  return (
    <Tray title={title} step={step} onClose={() => back(home)} onBack={step === "amount" ? undefined : () => setStep("amount")}>
      {step === "amount" && (
        <>
          {/* With the keyboard up the entry is laid out as it will be in the list: the picture, the words, a line
              under them, the amount (styles/money.css, "the entry as a row"). The same pieces, gliding there (tray.tsx). */}
          <div className="entry" data-row={squeezed ? "" : undefined}>
            {/* The picture changes with the words: the new one pops in (a CSS animation, restarted by the key). Tap it to choose another. */}
            <button type="button" className="entry-thing" ref={thing} aria-label={t("expense.picture")} onClick={() => (setQuery(""), setStep("object"))}>
              <span key={pictureKey(picture)} data-pop={popped === pictureKey(picture) ? "" : undefined}>
                <Thing id={picture.concept} variant={picture.variant} size={72} still />
              </span>
            </button>
            <div className="figure" ref={figure} data-testid="amount" data-long={squeezed && formatted.replace(/\D/g, "").length > 5 ? "" : undefined}>
              {mode === "exact" ? (
                <button type="button" className="figure-button" onClick={() => setStep("split")}>
                  <Money minor={amount} currency={currency} />
                </button>
              ) : (
                <Typed text={amountText} currency={currency} caret={!inWords} />
              )}
            </div>
            <input ref={what} className="what" value={description} onChange={(e) => (setDescription(e.target.value), popIfNew(e.target.value))} onFocus={() => setInWords(true)} onBlur={() => setInWords(false)} onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (finePointer() ? void save() : e.currentTarget.blur())} placeholder={t("expense.what")} aria-label={t("expense.what")} maxLength={140} enterKeyHint="done" name="description" autoComplete="off" />
            {/* What the chips say, quietly, while they wait for the keyboard to go: who paid, the split if it isn't everyone, the day. */}
            {squeezed && <p className="entry-sub">{[t("chip.paid", { who: who(payer), name: group.short(payer) }), everyone ? undefined : splitLabel, shortDay(date)].filter(Boolean).join(" · ")}</p>}
          </div>
          {/* While typing there's the keyboard to fit above: the chips wait until it's gone. */}
          {/* One line, always (styles/money.css, "chips-line"): a first name and a short day, and a name that still doesn't fit gives way. */}
          <div className="chips chips-line" hidden={squeezed}>
            <button type="button" className="chip" aria-label={t("chip.paid", { who: who(payer), name: name(payer) })} onClick={() => setStep("payer")}>
              {rich("chip.paid", { who: who(payer), name: <span className="chip-name">{group.short(payer)}</span> })}
            </button>
            <button type="button" className="chip" onClick={() => setStep("split")}>
              {splitLabel}
            </button>
            <button type="button" className="chip" aria-label={`${t("date.when")}: ${dayLabel(date)}`} onClick={() => setStep("date")}>
              {shortDay(date)}
            </button>
          </div>
          {/* While the keyboard is up for the description, the pad steps aside and the tray shrinks to fit. It comes back when
              the keyboard has gone, so the tap that ended the typing lands on what was under the finger. */}
          {!squeezed && mode !== "exact" && <Keypad onKey={type} onPaste={paste} decimals={decimals} />}
          {action}
          {existing && (
            <button type="button" className="text-button quiet" onClick={() => setStep("delete")}>
              {t("expense.delete")}
            </button>
          )}
        </>
      )}

      {step === "payer" && (
        <ul className="people tray-scroll">
          {candidates.map((m) => (
            <li key={m.id}>
              <button type="button" className="person" aria-pressed={m.id === payer} onClick={() => (setPayer(m.id), setStep("amount"))}>
                <Avatar {...group.face(m.id)} />
                <span className="grow">{label(m, me)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {step === "split" && (
        <>
          <div className="entry">
            <div className="figure" ref={figure} data-testid="total">
              <Money minor={amount} currency={currency} />
            </div>
          </div>
          <div className="segments" role="radiogroup" aria-label={t("split.how")}>
            <span className="segment-thumb" style={{ width: "calc((100% - 4px) / 2)", transform: `translateX(${mode === "exact" ? 100 : 0}%)` }} />
            <button type="button" role="radio" aria-checked={mode !== "exact"} className="segment" onClick={equally}>
              {t("split.equally")}
            </button>
            <button type="button" role="radio" aria-checked={mode === "exact"} className="segment" onClick={byAmount}>
              {t("split.exact")}
            </button>
          </div>
          <ul className="people tray-scroll" data-mode={mode === "exact" ? "exact" : "equal"}>
            {candidates.map((m) => {
              const inIt = mode === "exact" ? true : mode === "equal" ? !excluded.has(m.id) : m.id in (owed ?? {});
              return (
                <li key={m.id} data-member={m.name}>
                  <button
                    type="button"
                    className="person"
                    aria-pressed={mode === "exact" ? m.id === selected : inIt}
                    aria-label={mode === "exact" ? t("split.amountFor", { name: displayName(m) }) : displayName(m)}
                    onClick={(e) => (mode === "exact" ? setSelected(m.id) : mode === "equal" ? toggle(m.id, e.currentTarget.querySelector(".avatar")) : (equally(), undefined))}
                    // By amount, with a keyboard: Tab or an arrow to someone, and the digits are theirs.
                    onFocus={() => mode === "exact" && setSelected(m.id)}
                  >
                    <Avatar {...group.face(m.id)} />
                    <span className="grow">{label(m, me)}</span>
                    {mode === "exact" ? (
                      <span className="person-amount" data-testid="share">
                        <Typed text={exact[m.id] ?? ""} currency={currency} quiet caret={m.id === selected} />
                      </span>
                    ) : (
                      <span className="person-amount" data-testid="share">
                        {inIt && owed ? <Money minor={owed[m.id] ?? 0} currency={currency} /> : null}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {mode === "exact" && <Keypad onKey={type} onPaste={paste} decimals={decimals} />}
          {action}
        </>
      )}

      {step === "date" && <DateStep value={date} onPick={(day) => (setDate(day), setStep("amount"))} />}

      {step === "object" && <PicturePicker description={description} current={picture.concept} query={query} onQuery={setQuery} onPick={(concept) => (setChosen(concept), setPickedHere(true), setPopped(pictureKey(pictureOf({ id: expenseId, icon: concept, description }, learned))), setStep("amount"))} />}

      {step === "delete" && (
        <>
          <p className="tray-text">{t("expense.deleteText", { description: existing?.description })}</p>
          <button className="button danger big" onClick={() => void remove()}>
            {t("expense.deleteButton")}
          </button>
        </>
      )}
    </Tray>
  );
}

/**
 * Choosing the picture: search in any of the three languages, as forgiving as the matching. With nothing
 * typed, first what the description could be and what you picked lately, then everything. One tap picks,
 * and the line above says it's remembered for the name.
 */
function PicturePicker({ description, current, query, onQuery, onPick }: { description: string; current: string; query: string; onQuery: (q: string) => void; onPick: (concept: string) => void }) {
  const saved = useTaught();
  const lang = language();
  const names = lang === "de" ? 1 : lang === "es" ? 2 : 0;
  const key = keyFor(description);
  const results = query.trim() ? searchObjects(query) : undefined;
  const firstRow = useMemo(() => {
    const ids = [...guessesFor(description), ...saved.recent].filter((id, i, all) => conceptOf(id) && all.indexOf(id) === i);
    return ids.slice(0, 10);
  }, [description, saved.recent]);
  const grid = (concepts: string[], label?: string) => (
    <ul className="objects" aria-label={label}>
      {concepts.map((id) => (
        <li key={id}>
          <button type="button" aria-label={conceptName(id, names)} title={conceptName(id, names)} aria-pressed={id === current} onClick={() => onPick(id)}>
            <Thing id={id} size={44} still />
          </button>
        </li>
      ))}
    </ul>
  );
  const ids = (list: Concept[]) => list.map((c) => c.id);
  return (
    <>
      <input className="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.pictures")} autoCapitalize="off" autoCorrect="off" enterKeyHint="search" />
      {key && <p className="picker-hint">{t("picker.teach", { name: key.label })}</p>}
      <div className="tray-scroll picker">
        {results ? (
          results.length ? (
            grid(ids(results))
          ) : (
            <p className="picker-none">{t("picker.none")}</p>
          )
        ) : (
          <>
            {firstRow.length > 0 && grid(firstRow, t("picker.suggested"))}
            {firstRow.length > 0 && <hr className="picker-rule" />}
            {grid(ids(searchObjects("")), t("picker.all"))}
          </>
        )}
      </div>
    </>
  );
}

const label = (m: Member, me: string | undefined) => (m.id === me ? t("person.you", { name: displayName(m) }) : displayName(m));
