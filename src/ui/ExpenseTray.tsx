import { useIsPresent } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { uid } from "spaces-kit/client";
import { isPresent, type Member } from "spaces-kit/protocol";
import { currencyDigits, draftExpense, isDate, mayChange, parseAmount, plainAmount, sum, today, trim, usualAmong, type Expense, type ExpenseDraft } from "../core/index.ts";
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
import { completion, rememberTitle, suggest, usedTitles, withAdded, type Used } from "./suggest";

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
        <div className="figure">
          <Money minor={expense.amount} currency={currency} />
        </div>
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
  // A new expense starts from the group's usual split (everyone, unless its settings leave someone out), never from
  // the last expense's: a split changed here is this expense's alone (GroupSettings.tsx sets the usual one).
  const [excluded, setExcluded] = useState<Set<string>>(() => {
    if (existing) return new Set(candidates.filter((m) => !(m.id in existing.owed)).map((m) => m.id));
    const usual = new Set(usualAmong(candidates.map((m) => m.id), group.space?.info));
    return new Set(candidates.filter((m) => !usual.has(m.id)).map((m) => m.id));
  });
  const [exact, setExact] = useState<Record<string, string>>(() => (existing?.split.mode === "exact" ? Object.fromEntries(Object.entries(existing.owed).map(([k, v]) => [k, trim(plainAmount(v, currency))])) : {}));
  const [selected, setSelected] = useState<string>();
  // Whether the description has the caret right now.
  const [inWords, setInWords] = useState(false);
  // The pad and the chips step aside for the system keyboard, and only for it: once it is really up
  // (sooner, the tray would shrink while iOS isn't drawing the page, and be seen to snap), and until it
  // is really gone (sooner, they'd come back into the little room above it). With a real keyboard
  // there's nothing to make room for.
  const squeezed = useKeyboardUp();
  // With a mouse and a keyboard the entry is a row from the start, laid out as it will be in the list: the picture,
  // the words, the amount at the end (owner, 2026-12-11: "big icon, big number, small text … weird order. Just make
  // it look like the table entry but in an input form"). On a phone it's the big figure over the pad, until the
  // keyboard comes up for the words.
  const [desk] = useState(finePointer);
  const asRow = squeezed || desk;
  const [query, setQuery] = useState("");
  // The words the picture goes by: the description once the typing has paused, or the field has been left.
  // Following every key, the picture flickered through a new object at each letter ("T", "Ta", "Tax": 2026-12-05).
  const [settled, setSettled] = useState(description);
  useEffect(() => {
    if (settled === description) return;
    const timer = setTimeout(() => setSettled(description), PAUSE);
    return () => clearTimeout(timer);
  }, [description, settled]);
  // Your titles, for the chips under the words: read once as the tray opens (nothing else changes them meanwhile).
  const [used] = useState(() => withAdded(usedTitles(), group.state.expenses.filter((e) => e.createdBy === me)));
  const hints = suggest(used, description);
  // The chips under the words: there while the words have the caret, and, when a press takes it away (on Add),
  // until that press is over, so what's under the finger doesn't move before it lands. Decided in the blur itself,
  // where it's certain whether a pointer is down (pointerdown comes first). Found 2026-12-11: clicking Save with the
  // caret in the words, the chips went on mousedown, the button rose 54 px, and the click landed on nothing.
  const [chipsOn, setChipsOn] = useState(false);
  const leaveWords = () => {
    if (!pressed) return setChipsOn(false);
    const off = () => {
      removeEventListener("click", off, true);
      removeEventListener("pointercancel", off, true);
      setTimeout(() => !document.activeElement?.matches(".what") && setChipsOn(false));
    };
    addEventListener("click", off, true);
    addEventListener("pointercancel", off, true);
  };
  // A chip: the title, and the picture you chose for it if you did; the amount, who paid and the split stay as they are.
  const pickTitle = (u: Used) => {
    setDescription(u.label);
    setSettled(u.label);
    setChosen(u.concept ? conceptOf(u.concept) : undefined);
    setPickedHere(false);
    haptic();
  };
  // "Next" was pressed where the description field wasn't on screen: it takes the focus once it is.
  const [wanted, setWanted] = useState(false);
  const thing = useRef<HTMLButtonElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  // The split step's total has a ref of its own: sharing one, the step on its way out let go of it after the
  // next step had taken it, and the amount was gone from the flight to the list (found 2026-12-11).
  const total = useRef<HTMLDivElement>(null);
  const figureNow = () => (step === "split" ? total.current : figure.current);
  const what = useRef<HTMLInputElement>(null);
  const sub = useRef<HTMLParagraphElement>(null);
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
  // What's kept with the expense goes by the words as they are; what's on screen by the words once settled.
  // (A picture picked by hand is `chosen`, in both: it's there at once.)
  const picture = shownFor(description);
  const seen = shownFor(settled);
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
      if (pasted === undefined) return shake(figureNow());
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
    if (amount <= 0) return setStep(mode === "exact" ? "split" : "amount"), shake(figureNow());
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
    if (!payer || !isDate(date) || typeof body === "string") return shake(figureNow());
    saving.current = true;
    // A picture picked here is remembered for this name, on this device, from now on.
    if (pickedHere && chosen) void taught.pick(description.trim(), chosen);
    // And the title, for the chips next time (this device only), with the picture if it was chosen by hand.
    rememberTitle(description, picture.why === "picked" ? picture.concept : undefined);
    // The entry's row leaves the tray for its place in the list, part by part; the row that gets it calls `land`.
    if (!existing) launch(expenseId, { thing: thing.current?.querySelector<HTMLElement>("span:not([data-leaving]) img"), title: what.current, sub: sub.current, amount: figure.current?.querySelector<HTMLElement>(".typed, .money") ?? figure.current });
    // On the tap itself: iOS only ticks inside the gesture, and the store write below ends it.
    haptic();
    // Stored and shown at once; sent when there's a connection.
    try {
      if (existing) await client.dispatch("expense.edit", { id: existing.id, ...body });
      else await client.dispatch("expense.add", body, { id: expenseId });
    } catch (e) {
      saving.current = false;
      throw e;
    }
    back(home);
  }
  async function remove() {
    if (!existing) return;
    haptic();
    await client.dispatch("expense.remove", { id: existing.id });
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
      const busy = at?.closest?.("#overlays :is(input:not(.pad-field), select, textarea, button, a)");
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
  // Who paid and who it's for read differently on purpose: "Paid by you", "For everyone" (or "For 2 of 3", or "By amount").
  const splitLabel = mode === "exact" ? t("split.exact") : mode === "shares" ? t("split.shares") : everyone ? t("split.equal") : t("split.between", { n: among.length, total: candidates.length });
  // From the chips, also with the keyboard up: the words let go of the caret (and the keyboard goes) as the step opens.
  const open = (next: Step) => {
    if (document.activeElement === what.current) what.current?.blur();
    setStep(next);
  };
  const forWhom = mode === "exact" ? t("entry.for.exact") : mode === "shares" ? t("entry.for.shares") : everyone ? t("entry.for.all") : t("entry.for.some", { n: among.length, total: candidates.length });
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
          {/* With the keyboard up (and always with a mouse) the entry is laid out as it will be in the list: the picture, the words, a line
              under them, the amount (styles/money.css, "the entry as a row"). The same pieces, gliding there (tray.tsx). */}
          <div className="entry" data-row={asRow ? "" : undefined}>
            {/* The picture changes with the words, once they've settled: the old one blurs away and the new one comes into focus. Tap it to choose another. */}
            <button type="button" className="entry-thing" ref={thing} aria-label={t("expense.picture")} onClick={() => (setQuery(""), setStep("object"))}>
              <PictureSwap picture={seen} />
            </button>
            <div className="figure" ref={figure} data-testid="amount" data-long={asRow && formatted.replace(/\D/g, "").length > 5 ? "" : undefined}>
              {mode === "exact" ? (
                <button type="button" className="figure-button" onClick={() => setStep("split")}>
                  <Money minor={amount} currency={currency} />
                </button>
              ) : (
                <Typed text={amountText} currency={currency} caret={!inWords} />
              )}
            </div>
            {/* As a row, the line under the words says what the chips below say, as the list will: who paid, and for whom. */}
            {asRow && (
              <p className="entry-sub" ref={sub} aria-hidden="true">
                {t("entry.sub", { who: who(payer), name: group.short(payer), split: forWhom })}
              </p>
            )}
            <input ref={what} className="what" value={description} onChange={(e) => setDescription(e.target.value)} onFocus={() => (setInWords(true), setChipsOn(true))} onBlur={() => (setInWords(false), setSettled(description), leaveWords())} onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                // Tab takes what's being typed to the end, like a search field's suggestion.
                if (e.key === "Tab" && !e.shiftKey && hints.complete) return e.preventDefault(), pickTitle(hints.complete);
                if (e.key === "Enter") finePointer() ? void save() : e.currentTarget.blur();
              }} placeholder={t("expense.what")} aria-label={t("expense.what")} maxLength={140} enterKeyHint="done" name="description" autoComplete="off" />
          </div>
          {chipsOn && <TitleChips hints={hints} typed={description} onPick={pickTitle} />}
          {/* Who paid, who it's for, when: each a tap from being changed, before the amount, after it, and with the keyboard
              up for the words, where they sit under the entry's row a size smaller (styles/money.css, "data-compact").
              One line, always ("chips-line"): a first name and a short day, and a name that still doesn't fit gives way. */}
          <div className="chips chips-line" data-compact={squeezed ? "" : undefined}>
            <button type="button" className="chip" data-chip="payer" aria-label={t("chip.paid", { who: who(payer), name: name(payer) })} onClick={() => open("payer")}>
              {rich("chip.paid", { who: who(payer), name: <span className="chip-name">{group.short(payer)}</span> })}
            </button>
            <button type="button" className="chip" data-chip="split" onClick={() => open("split")}>
              {splitLabel}
            </button>
            <button type="button" className="chip" data-chip="date" aria-label={`${t("date.when")}: ${dayLabel(date)}`} onClick={() => open("date")}>
              {shortDay(date)}
            </button>
          </div>
          {/* While the keyboard is up for the description, the pad steps aside and the tray shrinks to fit. It comes back when
              the keyboard has gone, so the tap that ended the typing lands on what was under the finger. */}
          {!squeezed && mode !== "exact" && <Keypad onKey={type} onPaste={paste} decimals={decimals} value={amountText} />}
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
            <div className="figure" ref={total} data-testid="total">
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
          {mode === "exact" && <Keypad onKey={type} onPaste={paste} decimals={decimals} value={selected ? (exact[selected] ?? "") : ""} />}
          {action}
        </>
      )}

      {step === "date" && <DateStep value={date} onPick={(day) => (setDate(day), setStep("amount"))} />}

      {step === "object" && <PicturePicker description={description} current={picture.concept} query={query} onQuery={setQuery} onPick={(concept) => (setChosen(concept), setPickedHere(true), setStep("amount"))} />}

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

/** Whether a pointer is pressed anywhere right now. */
let pressed = false;
if (typeof window !== "undefined") {
  addEventListener("pointerdown", () => (pressed = true), true);
  for (const up of ["pointerup", "pointercancel"]) addEventListener(up, () => setTimeout(() => (pressed = false)), true);
}

/**
 * Your titles while you write one: the one you're typing, if it's one you've used ("Ros" → Rossmann), then the
 * usual ones. A tap fills it in. They keep the caret where it is (no focus on press), so the keyboard stays up.
 * The typed one's slot opens and closes; its words change as you type, at once (typing doesn't animate).
 */
function TitleChips({ hints, typed, onPick }: { hints: ReturnType<typeof suggest>; typed: string; onPick: (u: Used) => void }) {
  // Kept while its slot closes, so it doesn't empty first.
  const last = useRef(hints.complete);
  if (hints.complete) last.current = hints.complete;
  const shown = hints.complete ?? last.current;
  const parts = shown && completion(shown.label, typed);
  if (!shown && !hints.usual.length) return null;
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  return (
    <div className="title-chips" role="group" aria-label={t("suggest.label")}>
      <span className="title-chip-slot" data-open={hints.complete ? "" : undefined}>
        {shown && (
          <button type="button" className="chip title-chip" data-complete="" tabIndex={hints.complete ? undefined : -1} aria-hidden={hints.complete ? undefined : true} onMouseDown={keep} onClick={() => onPick(shown)}>
            {parts ? (
              <>
                {parts[0]}
                <span className="title-chip-rest">{parts[1]}</span>
              </>
            ) : (
              shown.label
            )}
          </button>
        )}
      </span>
      {hints.usual.map((u) => (
        <button key={u.label} type="button" className="chip title-chip" onMouseDown={keep} onClick={() => onPick(u)}>
          {u.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Choosing the picture: search in any of the three languages, as forgiving as the matching. With nothing
 * typed, first what the description could be and what you picked lately, then everything. One tap picks,
 * and the line above says it's remembered for the name.
 */
/** How long the typing pauses before the picture goes by the new words. Long enough to sit between two keys
 * typed at an ordinary pace, short enough to feel like the answer to the word just finished. */
const PAUSE = 400;

/**
 * The expense's picture, and the change to another: the old one blurs and fades away, quickly, and the
 * new one comes into focus in its place (styles/money.css). One element per picture, so the old one goes
 * from where it is. Not when the step comes back or the tray opens: then it's simply there.
 */
function PictureSwap({ picture }: { picture: Picture }) {
  const key = `${picture.concept}--${picture.variant}`;
  const [state, setState] = useState<{ key: string; changed: boolean; leaving?: { key: string; picture: Picture } }>({ key, changed: false });
  const last = useRef(picture);
  if (state.key !== key) setState({ key, changed: true, leaving: { key: state.key, picture: last.current } });
  useLayoutEffect(() => {
    last.current = picture;
  });
  const leaving = state.leaving;
  useEffect(() => {
    if (!leaving) return;
    // A little longer than its fade. A timer, not the transition's end: that never comes in a hidden window.
    const timer = setTimeout(() => setState((s) => (s.leaving === leaving ? { ...s, leaving: undefined } : s)), 200);
    return () => clearTimeout(timer);
  }, [leaving]);
  // In the same order whatever happens, so React never moves one (a moved element starts its fade again).
  const shown = [...(leaving && leaving.key !== key ? [{ key: leaving.key, picture: leaving.picture, gone: true }] : []), { key, picture, gone: false }].sort((a, b) => (a.key < b.key ? -1 : 1));
  return (
    <>
      {shown.map((p) => (
        <span key={p.key} data-leaving={p.gone ? "" : undefined} data-enter={!p.gone && state.changed ? "" : undefined} aria-hidden={p.gone ? true : undefined}>
          <Thing id={p.picture.concept} variant={p.picture.variant} size={72} still />
        </span>
      ))}
    </>
  );
}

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
        {/* Over each end of the list as it scrolls, so what goes out of sight blurs out into the tray (styles/day.css). */}
        <EdgeBlur edge="top" />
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
        <EdgeBlur edge="bottom" />
      </div>
    </>
  );
}

const EdgeBlur = ({ edge }: { edge: "top" | "bottom" }) => (
  <div className="picker-fade" data-edge={edge} aria-hidden="true">
    <i />
    <i />
    <i />
  </div>
);

const label = (m: Member, me: string | undefined) => (m.id === me ? t("person.you", { name: displayName(m) }) : displayName(m));
