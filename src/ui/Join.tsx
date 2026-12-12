import { useState, type FormEvent } from "react";
import { acceptTransfer, isOtherMember, lastName } from "spaces-kit/client";
import { acceptArrivingRules } from "../pictures/pictures";
import { useInvite } from "spaces-kit/react";
import { currencyOf, groupInitials } from "../core/index.ts";
import { t, type MessageKey } from "../i18n";
import { go } from "../platform/router";
import { ANIMALS, lastAnimal, useAnimals, type Animal } from "../identity/animals";
import { AnimalPicker, Avatar } from "./Avatar";
import { Screen } from "./Screen";
import { Thing } from "./Thing";
import { setMyAnimal, setMyName } from "../identity/me";
import { Tray, Trays } from "./trays";
import { haptic } from "../platform/haptics";
import { appHere } from "../platform/handoff";
import { isIosSafari, usePwa } from "../platform/pwa";
import { ForTheApp } from "./FromSafari";
import { refusal, withOther } from "./refusals";

/** In a Safari tab on an iPhone: a link opened here could be meant for the app on the Home Screen, which keeps its own groups. */
const useInSafari = () => isIosSafari && !usePwa((s) => s.installed);

/** What an invite link opens: what it's for, a name to pick, and a button. Nothing joins by itself. */
export function Join({ spaceId, token }: { spaceId: string; token: string }) {
  const { preview, loading, accept } = useInvite(spaceId, token);
  const inSafari = useInSafari();
  const [name, setName] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [joining, setJoining] = useState(false);
  // Came in through a link for everyone, and was on the list already: the name that's there for them.
  const [as, setAs] = useState<{ id: string; name: string }>();
  const [picking, setPicking] = useState(false);
  // The experiment: someone joining picks an animal with their name. One is picked already, so it's a choice, not a chore.
  const animals = useAnimals();
  const [animal, setAnimal] = useState<Animal>(() => lastAnimal() ?? ANIMALS[Math.floor(Math.random() * ANIMALS.length)]![0]);
  const open = () => go(`/g/${spaceId}`, { replace: true });

  if (loading)
    return (
      <Screen backTo="/" loading />
    );

  if (!preview?.space || !preview.invite || (preview.status !== "ok" && !preview.member)) {
    const why: MessageKey | undefined = preview ? ({ ok: "join.bad.invalid", used: "join.bad.used", revoked: "join.bad.revoked", expired: "join.bad.expired" } as const)[preview.status] : undefined;
    return (
      <Screen backTo="/">
        <section className="empty">
          <Thing id="key" size={88} />
          <h2>{t(why ?? (navigator.onLine ? "join.bad.generic" : "join.offline.title"))}</h2>
          <p>{t(why || navigator.onLine ? "join.bad.text" : "join.offline.text")}</p>
          <button className="button" onClick={() => go("/", { replace: true })}>
            {t("join.toGroups")}
          </button>
        </section>
      </Screen>
    );
  }

  const { space, invite, member } = preview;
  const view = invite.kind === "view";
  const claim = Boolean(invite.memberId) && invite.kind !== "device";
  // You're one person in every group: your own name first, then the one someone put down for you.
  const suggested = name ?? (lastName.get() || as?.name || invite.forName || "");
  const listed = !claim && !view && invite.kind !== "device" && !member ? (preview.placeholders ?? []) : [];
  const letters = groupInitials(listed);

  function submit(e: FormEvent) {
    e.preventDefault();
    setJoining(true);
    setFailed(undefined);
    const person = !view && invite?.kind !== "device";
    accept(suggested, as ? { as: as.id } : undefined)
      // The name you joined with is your name everywhere; and joining can't carry an animal, so it follows as your first op.
      .then(() => (person ? (void setMyName(suggested), animals ? void setMyAnimal(animal) : undefined) : undefined))
      .then(
        () => (haptic(), open()),
        (err: Error & { status?: number }) => {
          // Someone else took that name a moment ago: back to joining as a new person.
          if (as && err.status === 409 && !isOtherMember(err)) (setFailed(t("join.taken", { name: as.name })), setAs(undefined));
          // In the group already as someone else (found out only now): nothing changed, and the link is unused.
          else if (isOtherMember(err)) setFailed(t("join.other", { name: err.member.name ?? t("person.someone") }));
          else setFailed(navigator.onLine ? (refusal(err) ?? err.message) : t("error.joinOffline"));
          setJoining(false);
        },
      );
  }

  // Already in, and the link isn't for someone else (or doesn't work any more): just open the group.
  if (member && (!invite.memberId || invite.memberId === member.id || preview.status !== "ok"))
    return (
      <Screen backTo="/">
        <section className="empty">
          <h2>{space.title}</h2>
          <p>{t("join.already", { name: member.name })}</p>
          <button className="button primary" onClick={open}>
            {t("join.open")}
          </button>
        </section>
      </Screen>
    );

  // In the group as one member, and the link is for another. A device link is somebody's own: only they
  // should open it, so there's nothing to offer. A claim link may be meant for this person after all (added
  // by name, they joined as a second person): then they can switch, knowing what it means. Never whoever
  // runs the group: nobody could delete it or hand it over afterwards, and the server refuses it anyway.
  if (member) {
    const them = invite.forName || t("person.someone");
    const owner = member.role === "owner";
    const offer = invite.kind !== "device" && !owner;
    const switchOver = () => {
      setJoining(true);
      setFailed(undefined);
      accept(them, { switchMember: true }).then(
        () => (haptic(), open()),
        (err: Error) => (setFailed(isOtherMember(err) ? t("join.other", { name: err.member.name ?? member.name }) : navigator.onLine ? (refusal(err) ?? err.message) : t("error.joinOffline")), setJoining(false)),
      );
    };
    return (
      <Screen backTo="/">
        <section className="empty">
          <h2>{space.title}</h2>
          <p>{invite.kind === "device" ? t("join.other", { name: member.name }) : t("join.other.for", { them, name: member.name })}</p>
          <p className="footnote">{t(invite.kind === "device" ? "join.other.device" : owner ? "join.other.owner" : "join.other.switchText", { them, name: member.name })}</p>
          <button className={offer ? "button" : "button primary"} onClick={open}>
            {offer ? t("join.other.stay", { name: member.name }) : t("join.open")}
          </button>
          {offer && (
            <button className="button primary" disabled={joining} onClick={switchOver}>
              {joining ? t("join.switching") : t("join.other.switch", { them })}
            </button>
          )}
          {failed && <p className="error-text center">{failed}</p>}
        </section>
      </Screen>
    );
  }

  const who = invite.invitedBy ?? t("person.someone");
  return (
    <Screen backTo="/" busy>
      <section className="join">
        <p className="join-lead">{t(view ? "join.lead.view" : invite.kind === "device" ? "join.lead.device" : "join.lead.invite", { who })}</p>
        <h1 className="large-title">{space.title}</h1>
        <p className="join-meta">{t(view ? "join.meta.view" : "join.meta", { n: space.members, currency: currencyOf(space.info) })}</p>
        {invite.note && <blockquote>{invite.note}</blockquote>}
        <form onSubmit={submit} className="stack">
          {!view && invite.kind !== "device" && (
            <div>
              <h3 className="heading">{t("field.yourName")}</h3>
              <input className="field-input" value={suggested} onChange={(e) => setName(e.target.value)} placeholder={t("field.namePlaceholder")} aria-label={t("field.yourName")} maxLength={40} autoComplete="given-name" autoFocus enterKeyHint="go" />
              {claim && <p className="footnote">{t("join.claimNote", { who, name: invite.forName })}</p>}
            </div>
          )}
          {animals && !view && invite.kind !== "device" && (
            <div>
              <h3 className="heading">{t("join.animal")}</h3>
              <AnimalPicker value={animal} onChange={setAnimal} label={t("join.animal")} />
            </div>
          )}
          {/* Joining needs a press, so a link preview that runs scripts can't use up the invite. */}
          <button className="button primary big" disabled={joining || (!view && invite.kind !== "device" && !suggested.trim())}>
            {joining ? t("join.joining") : view ? t("join.openView") : claim || as ? t("join.as", { name: suggested.trim() || as?.name || invite.forName }) : invite.kind === "device" ? t("join.addDevice") : t("join.join")}
          </button>
          {failed && <p className="error-text center">{failed}</p>}
          {/* The edge case, kept small: whoever was added by name before says so, and joins as that person. */}
          {listed.length > 0 && (
            <button type="button" className="text-button quiet" onClick={() => (as ? setAs(undefined) : setPicking(true))}>
              {as ? t("join.notMe", { name: as.name }) : t("join.onList")}
            </button>
          )}
        </form>
        {inSafari && <ForTheApp lead={false} />}
      </section>
      <Trays>
        {picking && (
          <Tray key="who" title={t("join.who")} onClose={() => setPicking(false)}>
            <ul className="people tray-scroll">
              {listed.map((m) => (
                <li key={m.id}>
                  <button type="button" className="person" onClick={() => (setAs(m), setName(undefined), setFailed(undefined), setPicking(false))}>
                    <Avatar text={letters.get(m.id) ?? "?"} hollow />
                    <span className="grow">{m.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Tray>
        )}
      </Trays>
    </Screen>
  );
}

/** The other end of "Use on another device". A press, not on page load, so a link preview can't use it up. */
export function Arrive({ passes }: { passes: { spaceId: string; token: string }[] }) {
  const [result, setResult] = useState<{ added: number; failed: number; otherMember: string[]; other?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // In Safari, once the app on this phone has had groups from here: it's there, and the link is most likely meant for it.
  const inSafari = useInSafari();
  const forApp = inSafari && appHere();
  return (
    <Screen backTo="/" busy={!result}>
      <section className="empty">
        <Thing id="luggage" size={88} />
        <h2>{t(result ? "arrive.done" : "arrive.title")}</h2>
        {result ? (
          <>
            <p>
              {t("arrive.added", { n: result.added })}
              {result.failed > result.otherMember.length && ` ${t("arrive.failed", { n: result.failed - result.otherMember.length })}`}
            </p>
            {result.other && <p className="error-text">{result.other}</p>}
            <button className="button primary" onClick={() => go("/", { replace: true })}>
              {t("arrive.show")}
            </button>
          </>
        ) : (
          <>
            <p>{t("arrive.text", { n: passes.length })}</p>
            {forApp && <ForTheApp lead />}
            <button
              className={forApp ? "text-button" : "button primary"}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                acceptTransfer(passes)
                  .then(withOther)
                  .then((r) => (r.added > 0 && acceptArrivingRules(), setResult(r)), (e: Error) => (setError(e.message), setBusy(false)));
              }}
            >
              {busy ? t("arrive.adding") : forApp ? t("safari.addHere") : t("arrive.add", { n: passes.length })}
            </button>
            {error && <p className="error-text">{error}</p>}
            {inSafari && !forApp && <ForTheApp lead={false} />}
          </>
        )}
      </section>
    </Screen>
  );
}
