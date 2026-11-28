import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, createInvite, deleteSpace, forgetSpace, leaveSpace, publishSpace } from "@peetzweg/spaces-kit/client";
import { RANK, isPresent, type Invite, type Member } from "@peetzweg/spaces-kit/protocol";
import { APP_NAME } from "../../app.config";
import { settle, toCsv } from "../core/index.ts";
import { rich, t } from "../i18n";
import { go } from "../router";
import { useAnimals } from "../identity/animals";
import { setMyAnimal, setMyName } from "../identity/me";
import { AnimalPicker, Avatar } from "./Avatar";
import { Confirm, CurrencySelect, FormRow } from "./controls";
import { Screen, useSettled } from "./Screen";
import { DeviceLink, LinkCard } from "./share";
import { Status } from "./Status";
import { displayName, statusNote, useGroup, type Group } from "./group";
import { ChevronIcon, PlusIcon, ShareIcon } from "./icons";
import { SettleSheet } from "./Settle";
import { Tray, Trays } from "./tray";

type LinkKind = "personal" | "group" | "view";
type Made = { url: string; heading: string; text: string; note: ReactNode };
/** What's up over the screen: one person, the ways to invite, the links that work, moving to another device, or the way out. */
type Open = { member: string; added?: boolean } | "invite" | "links" | "device" | "leave" | "settle";

/** Who's in the group, how to bring more people in, and the group's own settings. */
export function PeopleScreen({ id }: { id: string }) {
  const group = useGroup(id);
  const { space, members, me, canEdit, isAdmin, watching, client } = group;
  const [open, setOpen] = useState<Open>();
  const [made, setMade] = useState<Made>();
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState<string>();
  const [newName, setNewName] = useState("");
  const settled = useSettled();
  if (group.status === "loading") return <Screen backTo={`/g/${id}`} loading />;
  if (!space) return <Screen title={t("people.title")} backTo="/" />;

  const present = members.filter(isPresent);
  const gone = members.filter((m) => !isPresent(m));
  const title = space.title || t("people.thisGroup");
  const close = () => (setOpen(undefined), setMade(undefined), setError(undefined));

  /** Make a link, putting the group on the server first if it has only lived on this device. */
  async function invite(kind: LinkKind, target?: Member) {
    setWorking(target?.id ?? kind);
    setError(undefined);
    try {
      await publishSpace(id, space!.name);
      // Someone added a moment ago (or while the group lived on this device only) has to have reached the
      // server before a link can be made for them: wait for what's waiting. (Seen on a phone: "no such member".)
      if (target && client.view.pending > 0) await client.whenSynced(8000);
      const { url } = await createInvite(id, { role: "editor", kind, ...(target ? { memberId: target.id } : {}) });
      setMade(
        target
          ? { url, heading: t("invite.personal.heading", { name: target.name }), text: t("invite.personal.text", { name: target.name, title, app: APP_NAME }), note: t(target.status === "active" ? "invite.again.note" : "invite.personal.note", { name: target.name }) }
          : kind === "view"
            ? { url, heading: t("invite.view.heading"), text: t("invite.view.text", { title, app: APP_NAME }), note: t("invite.view.note") }
            : kind === "group"
              ? { url, heading: t("invite.group.heading"), text: t("invite.group.text", { title, app: APP_NAME }), note: t("invite.group.note") }
              : { url, heading: t("invite.one.heading"), text: t("invite.group.text", { title, app: APP_NAME }), note: t("invite.one.note") },
      );
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : t("error.linkOffline"));
    } finally {
      setWorking(undefined);
    }
  }

  function addPerson(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    // Works offline; their id exists at once, so expenses can include them right away.
    // And the next thing is their link: offered straight away, with a quiet "Later".
    void client.dispatch("member.add", { name: newName.trim() }).then((memberId) => (setMade(undefined), setError(undefined), setOpen({ member: memberId, added: true })));
    setNewName("");
  }

  function exportCsv() {
    const blob = new Blob([toCsv(group.state, members, group.currency)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(space!.title || "group").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "group"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  const row = (m: Member) => (
    <li key={m.id} data-member={m.name} data-joined={m.status === "placeholder" ? "no" : "yes"}>
      <button className="row-link" onClick={() => setOpen({ member: m.id })}>
        <Avatar {...group.face(m.id)} hollow={m.status === "placeholder"} />
        <div className="grow">
          <div className="row-title">{m.id === me ? rich("person.youMuted", { name: displayName(m) }) : displayName(m)}</div>
          {statusNote(m) && <div className="row-sub">{statusNote(m)}</div>}
        </div>
        <ChevronIcon />
      </button>
    </li>
  );
  const selected = typeof open === "object" ? members.find((m) => m.id === open.member) : undefined;
  const leaving = leave(group, id);
  const linkCard = made && <LinkCard url={made.url} title={APP_NAME} text={made.text} note={made.note} />;

  return (
    <Screen title={t("people.title")} subtitle={<Status group={group} />} backTo={`/g/${id}`}>
      <ul className="list members" data-settled={settled}>
        {present.map(row)}
        {canEdit && (
          <li>
            <form className="row-static add-person" onSubmit={addPerson}>
              <span className="add-mark">
                <PlusIcon size={18} />
              </span>
              <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("people.addPlaceholder")} maxLength={40} aria-label={t("people.addByName")} enterKeyHint="done" />
              {newName.trim() && <button className="text-button">{t("people.add")}</button>}
            </form>
          </li>
        )}
        {canEdit && (
          <li>
            <button className="row-link tinted" onClick={() => setOpen("invite")}>
              <span className="add-mark">
                <ShareIcon size={18} />
              </span>
              {t("people.invite")}
            </button>
          </li>
        )}
        {canEdit && space.shared && (
          <li>
            <button className="row-link" onClick={() => setOpen("links")}>
              <span className="grow">{t("links.title")}</span>
              <ChevronIcon />
            </button>
          </li>
        )}
      </ul>
      {gone.length > 0 && (
        <section>
          <h3 className="heading">{t("people.gone")}</h3>
          <ul className="list members">{gone.map(row)}</ul>
        </section>
      )}

      {isAdmin && <GroupSettings group={group} />}

      <ul className="list">
        {/* Only while someone still owes someone: the same one-by-one as under the balances. */}
        {canEdit && settle(group.net).length > 0 && (
          <li>
            <button className="row-link" data-settle-row="" onClick={() => setOpen("settle")}>
              <span className="grow">{t("settle.up")}</span>
              <ChevronIcon />
            </button>
          </li>
        )}
        {space.shared && space.key && !space.denied && (
          <li>
            <button className="row-link" onClick={() => setOpen("device")}>
              <span className="grow">{t("people.device")}</span>
              <ChevronIcon />
            </button>
          </li>
        )}
        <li>
          <button className="row-link" onClick={exportCsv}>
            <span className="grow">{t("people.export")}</span>
          </button>
        </li>
      </ul>

      <ul className="list">
        <li>
          <button className="row-link danger" onClick={() => setOpen("leave")}>
            {leaving.label}
          </button>
        </li>
      </ul>
      {watching && <p className="footnote">{t("people.watching")}</p>}

      <Trays>
        {selected && (
          <Tray key={`member-${selected.id}`} title={made ? made.heading : displayName(selected)} step={made ? "link" : "person"} onClose={close}>
            {linkCard ||
              (typeof open === "object" && open.added ? (
                <div className="stack">
                  <button className="button primary big" disabled={working === selected.id} onClick={() => void invite("personal", selected)}>
                    {working === selected.id ? t("invite.making") : t("member.invite", { name: selected.name })}
                  </button>
                  {error && <p className="error-text center">{error}</p>}
                  <button className="text-button quiet" onClick={close}>
                    {t("member.later")}
                  </button>
                </div>
              ) : (
                <MemberDetails group={group} member={selected} onClose={close} onInvite={(m) => void invite("personal", m)} working={working === selected.id} error={error} />
              ))}
          </Tray>
        )}
        {open === "invite" && (
          <Tray key="invite" title={made ? made.heading : t("invite.title")} step={made ? "link" : "kinds"} onClose={close}>
            {linkCard || (
              <div className="stack">
                <ul className="list">
                  {(["personal", "group", "view"] as const).map((kind) => (
                    <li key={kind}>
                      <button className="row-link" disabled={Boolean(working)} onClick={() => void invite(kind)}>
                        <div className="grow">
                          <div className="row-title">{t(`invite.kind.${kind}`)}</div>
                          <div className="row-sub">{working === kind ? t("invite.making") : t(`invite.kind.${kind}.sub`)}</div>
                        </div>
                        <ChevronIcon />
                      </button>
                    </li>
                  ))}
                </ul>
                {error && <p className="error-text">{error}</p>}
              </div>
            )}
          </Tray>
        )}
        {open === "links" && (
          <Tray key="links" title={t("links.title")} onClose={close}>
            <WorkingLinks group={group} />
          </Tray>
        )}
        {open === "settle" && <SettleSheet key="settle" group={group} onClose={close} />}
        {open === "device" && (
          <Tray key="device" title={t("settings.device")} onClose={close}>
            <DeviceLink spaceId={id} />
          </Tray>
        )}
        {open === "leave" && (
          <Tray key="leave" title={leaving.label} onClose={close}>
            <Confirm question={leaving.question} yes={leaving.yes} error={error} onYes={() => void leaving.action().then(() => go("/", { replace: true }), (e: Error) => setError(navigator.onLine ? e.message : t("error.offline")))} />
          </Tray>
        )}
      </Trays>
    </Screen>
  );
}

function MemberDetails({ group, member, onClose, onInvite, working, error }: { group: Group; member: Member; onClose: () => void; onInvite: (m: Member) => void; working: boolean; error?: string }) {
  const { me, client, canEdit, isAdmin, role, net, money } = group;
  const [name, setName] = useState(member.name);
  const [confirm, setConfirm] = useState(false);
  const mine = member.id === me;
  const placeholder = member.status === "placeholder";
  const canRename = (mine && !group.watching) || (placeholder && canEdit);
  const canRemove = !mine && isPresent(member) && isAdmin && RANK[member.role] < RANK[role];
  const balance = net.get(member.id) ?? 0;
  const animals = useAnimals();
  // A link for someone who has joined (a new phone) or left: admins for anyone below them, everyone else
  // who may edit for their own role at most, and not for someone who was removed. (The kit's rule, `claimRole`.)
  const again = !placeholder && !mine && group.space?.shared !== false && (isAdmin ? RANK[member.role] < RANK[role] : canEdit && member.status !== "removed" && RANK[member.role] <= RANK[role]);
  function rename(e: FormEvent) {
    e.preventDefault();
    // Your own name is yours in every group (src/identity/me.ts); a placeholder's is this group's.
    if (name.trim() && name.trim() !== member.name) void (mine ? setMyName(name) : client.dispatch("member.name", { name: name.trim(), memberId: member.id }));
    onClose();
  }
  return (
    <div className="stack">
      <p className="tray-text">
        {mine ? t("member.you") : placeholder ? t("member.placeholder") : member.status === "active" ? "" : t("member.gone")} {balance === 0 ? t("member.settled") : balance > 0 ? t("member.getsBack", { amount: money(balance) }) : t("member.owes", { amount: money(-balance) })}
      </p>
      {canRename && (
        <form onSubmit={rename} className="row">
          <input className="field-input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t("member.name")} />
          <button className="button" disabled={!name.trim() || name.trim() === member.name}>
            {t("member.rename")}
          </button>
        </form>
      )}
      {/* The experiment: your own animal, changed with a tap. */}
      {animals && mine && canEdit && (
        <div>
          <h3 className="heading">{t("member.animal")}</h3>
          <AnimalPicker value={group.face(member.id).animal} onChange={(animal) => void setMyAnimal(animal)} label={t("member.animal")} />
        </div>
      )}
      {placeholder && canEdit && (
        <button className="button primary" disabled={working} onClick={() => onInvite(member)}>
          {working ? t("invite.making") : t("member.invite", { name: member.name })}
        </button>
      )}
      {again && (
        <div className="stack tight">
          <button className="button" disabled={working} onClick={() => onInvite(member)}>
            {working ? t("invite.making") : t(member.status === "active" ? "member.newPhone" : "member.bringBack", { name: member.name })}
          </button>
          {member.status === "active" && <p className="footnote center">{t("member.newPhone.note")}</p>}
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      {role === "owner" && !mine && member.status === "active" && group.space?.shared && <HandOver group={group} member={member} onDone={onClose} />}
      {canRemove &&
        (confirm ? (
          <div className="row">
            <button className="button danger grow" onClick={() => (void client.dispatch("member.remove", { memberId: member.id }), onClose())}>
              {t("member.removeYes", { name: member.name })}
            </button>
            <button className="button" onClick={() => setConfirm(false)}>
              {t("member.keep")}
            </button>
          </div>
        ) : (
          <button className="text-button danger" onClick={() => setConfirm(true)}>
            {t("member.remove")}
          </button>
        ))}
      {canRemove && confirm && <p className="footnote">{t("member.removeNote")}</p>}
    </div>
  );
}

/**
 * The links that still let someone in or watch: everyone's for an admin, your own otherwise (the server
 * decides which). Each can be turned off; whoever was watching through it is cut off at once.
 */
function WorkingLinks({ group }: { group: Group }) {
  const spaceId = group.space!.id;
  const [links, setLinks] = useState<Invite[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  useEffect(() => {
    let current = true;
    api.invites(spaceId).then(
      (r) => current && setLinks(r.invites),
      (e: Error) => current && setError(navigator.onLine ? e.message : t("error.offline")),
    );
    return () => void (current = false);
  }, [spaceId]);
  async function turnOff(link: Invite) {
    setBusy(link.id);
    setError(undefined);
    try {
      await api.revokeInvite(spaceId, link.id);
      setLinks((all) => all?.filter((l) => l.id !== link.id));
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : t("error.offline"));
    } finally {
      setBusy(undefined);
    }
  }
  const what = (l: Invite) =>
    l.kind === "view" ? t("invite.kind.view") : l.kind === "group" ? t("invite.kind.group") : l.memberId || l.forName ? t("links.for", { name: l.memberId ? group.name(l.memberId) : l.forName! }) : t("invite.kind.personal");
  const left = (l: Invite) => {
    const ms = l.expiresAt - Date.now();
    return ms >= 864e5 ? t("links.days", { n: Math.floor(ms / 864e5) }) : t("links.hours", { n: Math.max(1, Math.ceil(ms / 36e5)) });
  };
  if (!links) return error ? <p className="error-text">{error}</p> : null;
  if (!links.length) return <p className="tray-text">{t("links.none")}</p>;
  return (
    <div className="stack">
      <ul className="list" data-links="">
        {links.map((l) => (
          <li key={l.id} data-link={l.kind}>
            <div className="row-static">
              <div className="grow">
                <div className="row-title">{what(l)}</div>
                <div className="row-sub">
                  {l.createdBy === group.me ? t("links.byYou") : t("links.by", { name: group.name(l.createdBy) })} · {left(l)}
                </div>
              </div>
              <button className="text-button" disabled={busy === l.id} onClick={() => void turnOff(l)}>
                {t("links.turnOff")}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

function HandOver({ group, member, onDone }: { group: Group; member: Member; onDone: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <div className="row">
      <button className="button danger grow" onClick={() => (void group.client.dispatch("space.owner", { memberId: member.id }), onDone())}>
        {t("handover.yes", { name: member.name })}
      </button>
      <button className="button" onClick={() => setConfirm(false)}>
        {t("handover.cancel")}
      </button>
    </div>
  ) : (
    <button className="text-button" onClick={() => setConfirm(true)}>
      {t("handover.ask", { name: member.name })}
    </button>
  );
}

function GroupSettings({ group }: { group: Group }) {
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

/** The way out of a group, which depends on what the group is to you. */
function leave(group: Group, id: string): { label: string; question: string; yes: string; action: () => Promise<void> } {
  const { space, role, me, net, money, watching } = group;
  const mine = (me && net.get(me)) || 0;
  return space?.denied || watching
    ? { label: t("leave.forget.label"), question: t("leave.forget.question"), yes: t("leave.forget.yes"), action: () => forgetSpace(id) }
    : !space?.shared
      ? { label: t("leave.deleteLocal.label"), question: t("leave.deleteLocal.question"), yes: t("leave.deleteLocal.yes"), action: () => deleteSpace(id) }
      : role === "owner"
        ? { label: t("leave.deleteAll.label"), question: t("leave.deleteAll.question"), yes: t("leave.deleteAll.yes"), action: () => deleteSpace(id) }
        : { label: t("leave.leave.label"), question: mine > 0 ? t("leave.leave.owed", { amount: money(mine) }) : mine < 0 ? t("leave.leave.owe", { amount: money(-mine) }) : t("leave.leave.none"), yes: t("leave.leave.yes"), action: () => leaveSpace(id) };
}
