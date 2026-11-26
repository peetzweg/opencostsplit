import { useIsPresent } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { uid } from "@peetzweg/spaces-kit/client";
import { isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { currencyDigits, draftExpense, isDate, parseAmount, plainAmount, sum, today, type Expense, type ExpenseDraft } from "../core/index.ts";
import { back } from "../router";
import { useKeyboardUp } from "../viewport";
import { Avatar, DateChip, Thing } from "./bits";
import { dayLabel, displayName, useGroup, type Group } from "./group";
import { haptic } from "./haptics";
import { ArrowIcon } from "./icons";
import { Keypad, press, type Key } from "./keypad";
import { objectFor, objectOf, searchObjects } from "./objects";
import { boop, launch, shake } from "./play";
import { Tray } from "./tray";
import { Money, Morph, Typed } from "./type";

type Step = "amount" | "payer" | "split" | "object" | "delete";

/** The currency's sign, to stand in front of the amount being typed. */
export const currencySign = (currency: string) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
};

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
      <Tray title="Gone" onClose={close}>
        <p className="tray-text">Someone deleted this one.</p>
      </Tray>
    );
  if (existing && !group.canEdit) return <ExpenseDetails group={group} expense={existing} onClose={close} />;
  return <ExpenseFlow group={group} id={id} existing={existing} />;
}

/** For someone who can look but not change: what it was, who paid, who owes what. */
function ExpenseDetails({ group, expense, onClose }: { group: Group; expense: Expense; onClose: () => void }) {
  const { money, name, member, currency } = group;
  return (
    <Tray title={expense.description} onClose={onClose}>
      <div className="entry">
        <Thing id={objectOf(expense)} size={72} />
        <Money className="figure" minor={expense.amount} currency={currency} />
        <p className="tray-text">
          {name(expense.payer)} paid · {dayLabel(expense.date)}
        </p>
      </div>
      <ul className="people">
        {Object.entries(expense.owed).map(([memberId, share]) => (
          <li key={memberId} className="person">
            <Avatar text={group.initials(memberId)} />
            <span className="grow">{name(memberId)}</span>
            <span className="person-amount">{money(share)}</span>
          </li>
        ))}
      </ul>
    </Tray>
  );
}

function ExpenseFlow({ group, id, existing }: { group: Group; id: string; existing?: Expense }) {
  const { members, me, currency, client, name } = group;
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
  const [chosen, setChosen] = useState(existing?.icon);
  // Shares can't be made here any more; an expense that was split that way keeps it until its split is touched.
  const [mode, setMode] = useState<"equal" | "exact" | "shares">(existing?.split.mode ?? "equal");
  // New people who join while the tray is open are in an equal split unless taken out: track who's out, not who's in.
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set(existing ? candidates.filter((m) => !(m.id in existing.owed)).map((m) => m.id) : []));
  const [exact, setExact] = useState<Record<string, string>>(() => (existing?.split.mode === "exact" ? Object.fromEntries(Object.entries(existing.owed).map(([k, v]) => [k, trim(plainAmount(v, currency))])) : {}));
  const [selected, setSelected] = useState<string>();
  const [typing, setTyping] = useState(false);
  // Whether the description has the caret right now. (`typing` lets go a beat later, for the pad's sake.)
  const [inWords, setInWords] = useState(false);
  // The pad and the chips step aside for the system keyboard, and only for it: once it is really on its
  // way up. Sooner, the tray would shrink while iOS isn't drawing the page (it stops for a moment as the
  // keyboard starts), and be seen to snap. With a real keyboard there's nothing to make room for.
  const keyboardUp = useKeyboardUp();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!typing) return setWaited(false);
    // Where the page can't tell that a keyboard came (Android resizes the page instead): after a moment, on touch.
    const timer = setTimeout(() => setWaited(matchMedia("(pointer: coarse)").matches), 450);
    return () => clearTimeout(timer);
  }, [typing]);
  const squeezed = typing && (keyboardUp || waited);
  const [query, setQuery] = useState("");
  // The picture pops in when the words being typed point to a new one, not each time this step comes back.
  const [popped, setPopped] = useState<string>();
  // "Next" was pressed where the description field wasn't on screen: it takes the focus once it is.
  const [wanted, setWanted] = useState(false);
  const thing = useRef<HTMLButtonElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const what = useRef<HTMLInputElement>(null);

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
  const object = chosen ?? objectFor(description);
  const icon = chosen && chosen !== objectFor(description) ? chosen : undefined;
  const body = amount > 0 ? draftExpense({ description: description.trim() || "–", amount, payer, date, split, icon }, expenseId) : "enter an amount";
  const owed = typeof body === "string" ? undefined : body.owed;

  const type = useCallback(
    (key: Key) => {
      if (step === "amount" && mode !== "exact") setAmountText((text) => press(text, key, decimals));
      if (step === "split" && mode === "exact" && selected) setExact((old) => ({ ...old, [selected]: press(old[selected] ?? "", key, decimals) }));
    },
    [step, mode, selected, decimals],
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
    // On the way back from the split tray the field isn't there yet.
    if (what.current) what.current.focus();
    else setWanted(true);
  }

  async function save() {
    if (amount <= 0 || !description.trim()) return next();
    if (!payer || !isDate(date) || typeof body === "string") return shake(figure.current);
    // The object leaves the tray for its place in the list; the row that gets it calls `land`.
    if (!existing) launch(expenseId, thing.current?.querySelector<HTMLElement>("img"));
    // Stored and shown at once; sent when there's a connection.
    if (existing) await client.dispatch("expense.edit", { id: existing.id, ...body });
    else await client.dispatch("expense.add", body, { id: expenseId });
    haptic();
    back(home);
  }
  async function remove() {
    if (!existing) return;
    await client.dispatch("expense.remove", { id: existing.id });
    haptic();
    back(home);
  }

  const sign = currencySign(currency);
  const everyone = mode === "equal" && among.length === candidates.length;
  const splitLabel = mode === "exact" ? "By amount" : mode === "shares" ? "By shares" : everyone ? "Split equally" : `Between ${among.length}`;
  const formatted = group.money(amount);
  // The button says what it will do. Until there's an amount and a word for it, that's "Next"; only then "Add €25.00".
  const ready = amount > 0 && description.trim() !== "";
  const action = (
    <button className="button primary big" data-dim={amount > 0 ? undefined : ""} onClick={() => void save()}>
      <Morph text={ready ? `${existing ? "Save" : "Add"} ${formatted}` : "Next"} />
      {!ready && <ArrowIcon size={20} />}
    </button>
  );
  const title = step === "payer" ? "Who paid?" : step === "split" ? "Who's in?" : step === "object" ? "Pick one" : step === "delete" ? "Delete it?" : existing ? "Edit expense" : "New expense";

  return (
    <Tray title={title} step={step} onClose={() => back(home)} onBack={step === "amount" ? undefined : () => setStep("amount")}>
      {step === "amount" && (
        <>
          <div className="entry">
            {/* The picture changes with the words: the new one pops in (a CSS animation, restarted by the key). Tap it to choose another. */}
            <button type="button" className="entry-thing" ref={thing} aria-label="Choose a picture" onClick={() => (setQuery(""), setStep("object"))}>
              <span key={object} data-pop={popped === object ? "" : undefined}>
                <Thing id={object} size={72} still />
              </span>
            </button>
            <div className="figure" ref={figure} data-testid="amount">
              {mode === "exact" ? (
                <button type="button" className="figure-button" onClick={() => setStep("split")}>
                  <Money minor={amount} currency={currency} />
                </button>
              ) : (
                <Typed text={amountText} sign={sign} caret={!inWords} />
              )}
            </div>
            <input ref={what} className="what" value={description} onChange={(e) => (setDescription(e.target.value), chosen || objectFor(e.target.value) === object || setPopped(objectFor(e.target.value)))} onFocus={() => (setTyping(true), setInWords(true))} onBlur={() => (setInWords(false), setTimeout(() => setTyping(false), 160))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} placeholder="What for?" aria-label="What for?" maxLength={140} enterKeyHint="done" name="description" autoComplete="off" />
          </div>
          {/* While typing there's the keyboard to fit above: the chips wait until it's gone. */}
          <div className="chips" hidden={squeezed}>
            <button type="button" className="chip" onClick={() => setStep("payer")}>
              {payer === me ? "You paid" : `${name(payer)} paid`}
            </button>
            <button type="button" className="chip" onClick={() => setStep("split")}>
              {splitLabel}
            </button>
            <DateChip value={date} label={dayLabel(date)} onChange={setDate} />
          </div>
          {/* While the keyboard is up for the description, the pad steps aside and the tray shrinks to fit. It comes back a beat
              after the keyboard goes, so the tap that ended the typing lands on what was under the finger. */}
          {!squeezed && mode !== "exact" && <Keypad onKey={type} decimals={decimals} />}
          {action}
          {existing && (
            <button type="button" className="text-button quiet" onClick={() => setStep("delete")}>
              Delete
            </button>
          )}
        </>
      )}

      {step === "payer" && (
        <ul className="people tray-scroll">
          {candidates.map((m) => (
            <li key={m.id}>
              <button type="button" className="person" aria-pressed={m.id === payer} onClick={() => (setPayer(m.id), setStep("amount"))}>
                <Avatar text={group.initials(m.id)} />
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
          <div className="segments" role="radiogroup" aria-label="How to split">
            <span className="segment-thumb" style={{ width: "calc((100% - 4px) / 2)", transform: `translateX(${mode === "exact" ? 100 : 0}%)` }} />
            <button type="button" role="radio" aria-checked={mode !== "exact"} className="segment" onClick={equally}>
              Equally
            </button>
            <button type="button" role="radio" aria-checked={mode === "exact"} className="segment" onClick={byAmount}>
              By amount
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
                    aria-label={mode === "exact" ? `Amount for ${displayName(m)}` : displayName(m)}
                    onClick={(e) => (mode === "exact" ? setSelected(m.id) : mode === "equal" ? toggle(m.id, e.currentTarget.querySelector(".avatar")) : (equally(), undefined))}
                  >
                    <Avatar text={group.initials(m.id)} />
                    <span className="grow">{label(m, me)}</span>
                    {mode === "exact" ? (
                      <span className="person-amount" data-testid="share">
                        <Typed text={exact[m.id] ?? ""} sign={sign} quiet caret={m.id === selected} />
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
          {mode === "exact" && <Keypad onKey={type} decimals={decimals} />}
          {action}
        </>
      )}

      {step === "object" && (
        <>
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search pictures" autoCapitalize="off" autoCorrect="off" enterKeyHint="search" />
          <ul className="objects tray-scroll">
            {searchObjects(query).map((o) => (
              <li key={o.id}>
                <button type="button" aria-label={o.name} aria-pressed={o.id === object} onClick={() => (setChosen(o.id), setStep("amount"))}>
                  <Thing id={o.id} size={44} still />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {step === "delete" && (
        <>
          <p className="tray-text">
            "{existing?.description}" goes for everyone in the group.
          </p>
          <button className="button danger big" onClick={() => void remove()}>
            Delete expense
          </button>
        </>
      )}
    </Tray>
  );
}

/** "12.00" as someone would have typed it: "12". ("12.50" stays.) */
export const trim = (plain: string) => plain.replace(/\.0+$/, "");

const label = (m: Member, me: string | undefined) => `${displayName(m)}${m.id === me ? " (you)" : ""}`;
