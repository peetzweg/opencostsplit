import { useState, type FormEvent, type ReactNode } from "react";
import { createInvite, isCreateLimit, publishSpace } from "spaces-kit/client";
import { isPresent, type Member } from "spaces-kit/protocol";
import { APP_NAME } from "../../../app.config";
import { settle, toCsv } from "../../core/index.ts";
import { rich, t } from "../../i18n";
import { go } from "../../platform/router";
import { Avatar } from "../Avatar";
import { Confirm } from "../controls";
import { Screen, useSettled } from "../Screen";
import { DeviceLink, LinkCard } from "../share";
import { Status } from "../Status";
import { displayName, statusNote, useGroup } from "../group/group";
import { ChevronIcon, PlusIcon, ShareIcon } from "../icons";
import { SettleSheet } from "../Settle";
import { Tray, Trays } from "../tray";
import { refusal } from "../refusals";
import { MemberDetails } from "./MemberDetails";
import { WorkingLinks } from "./WorkingLinks";
import { GroupSettings } from "./GroupSettings";
import { Notifications } from "./Notifications";
import { leave } from "./leave";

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
  /** The error is the server asking to wait (new groups from this network): said quietly, not in red. */
  const [calm, setCalm] = useState(false);
  const [working, setWorking] = useState<string>();
  const [newName, setNewName] = useState("");
  const settled = useSettled();
  if (group.status === "loading") return <Screen backTo={`/g/${id}`} loading />;
  if (!space) return <Screen title={t("people.title")} backTo="/" />;

  const present = members.filter(isPresent);
  const gone = members.filter((m) => !isPresent(m));
  const title = space.title || t("people.thisGroup");
  const close = () => (setOpen(undefined), setMade(undefined), setError(undefined), setCalm(false));

  /** Make a link, putting the group on the server first if it has only lived on this device. */
  async function invite(kind: LinkKind, target?: Member) {
    setWorking(target?.id ?? kind);
    setError(undefined);
    setCalm(false);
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
      // Over the limit on new groups from this address (only ever from putting it on the server): how long to wait.
      // The group is as it was, on this device. A refused link (too many that work, too fast, a full group) says so.
      const limit = isCreateLimit(e);
      setCalm(Boolean(limit));
      setError(limit ? t("error.createLimit", limit) : navigator.onLine ? (refusal(e) ?? (e as Error).message) : t("error.linkOffline"));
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
              <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("people.addPlaceholder")} maxLength={40} aria-label={t("people.addByName")} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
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

      {space.shared && space.key && !space.denied && !watching && <Notifications id={id} />}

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
                  {error && <p className={calm ? "footnote center" : "error-text center"}>{error}</p>}
                  <button className="text-button quiet" onClick={close}>
                    {t("member.later")}
                  </button>
                </div>
              ) : (
                <MemberDetails group={group} member={selected} onClose={close} onInvite={(m) => void invite("personal", m)} working={working === selected.id} error={error} calm={calm} />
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
                {error && <p className={calm ? "footnote" : "error-text"}>{error}</p>}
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
