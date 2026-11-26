import { useState, type FormEvent, type ReactNode } from "react";
import { createInvite, deleteSpace, forgetSpace, leaveSpace, publishSpace } from "@peetzweg/spaces-kit/client";
import { RANK, isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { APP_NAME } from "../../app.config";
import { toCsv } from "../core/index.ts";
import { go } from "../router";
import { Avatar, Confirm, CurrencySelect, DeviceLink, FormRow, LinkCard, Screen, Status, useSettled } from "./bits";
import { displayName, statusNote, useGroup, type Group } from "./group";
import { ChevronIcon, PlusIcon, ShareIcon } from "./icons";
import { Sheet, Sheets } from "./sheet";

type LinkKind = "personal" | "group" | "view";
type Made = { url: string; heading: string; text: string; note: ReactNode };
/** What's up over the screen: one person, the ways to invite, moving to another device, or the way out. */
type Open = { member: string } | "invite" | "device" | "leave";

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
  if (!space) return <Screen title="People" backTo="/" />;

  const present = members.filter(isPresent);
  const gone = members.filter((m) => !isPresent(m));
  const title = space.title || "this group";
  const close = () => (setOpen(undefined), setMade(undefined), setError(undefined));

  /** Make a link, putting the group on the server first if it has only lived on this device. */
  async function invite(kind: LinkKind, target?: Member) {
    setWorking(target?.id ?? kind);
    setError(undefined);
    try {
      await publishSpace(id, space!.name);
      const { url } = await createInvite(id, { role: "editor", kind, ...(target ? { memberId: target.id } : {}) });
      setMade(
        target
          ? { url, heading: `Invite ${target.name}`, text: `${target.name}, join "${title}" on ${APP_NAME}`, note: `For ${target.name} only. Works once, for 7 days.` }
          : kind === "view"
            ? { url, heading: "View-only link", text: `"${title}" on ${APP_NAME} (view only)`, note: "Anyone with it can watch, not change. Works for 30 days." }
            : kind === "group"
              ? { url, heading: "Link for a group chat", text: `Join "${title}" on ${APP_NAME}`, note: "Up to 50 people can join, for 24 hours." }
              : { url, heading: "Invite link", text: `Join "${title}" on ${APP_NAME}`, note: "For one person. Works once, for 7 days." },
      );
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "Making a link needs a connection.");
    } finally {
      setWorking(undefined);
    }
  }

  function addPerson(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    // Works offline; their id exists at once, so expenses can include them right away.
    void client.dispatch("member.add", { name: newName.trim() });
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
    <li key={m.id} data-member={m.name}>
      <button className="row-link" onClick={() => setOpen({ member: m.id })}>
        <Avatar id={m.id} name={displayName(m)} />
        <div className="grow">
          <div className="row-title">
            {displayName(m)}
            {m.id === me && <span className="muted"> (you)</span>}
          </div>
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
    <Screen title="People" subtitle={<Status group={group} />} backTo={`/g/${id}`}>
      <ul className="list members with-avatars" data-settled={settled}>
        {present.map(row)}
        {canEdit && (
          <li>
            <form className="row-static add-person" onSubmit={addPerson}>
              <span className="add-mark">
                <PlusIcon size={18} />
              </span>
              <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add someone by name…" maxLength={40} aria-label="Add someone by name" enterKeyHint="done" />
              {newName.trim() && <button className="text-button">Add</button>}
            </form>
          </li>
        )}
        {canEdit && (
          <li>
            <button className="row-link tinted" onClick={() => setOpen("invite")}>
              <span className="add-mark">
                <ShareIcon size={18} />
              </span>
              Invite with a link
            </button>
          </li>
        )}
      </ul>
      {gone.length > 0 && (
        <section>
          <h3 className="heading">No longer in the group</h3>
          <ul className="list members with-avatars">{gone.map(row)}</ul>
        </section>
      )}

      {isAdmin && <GroupSettings group={group} />}

      <ul className="list">
        {space.shared && space.key && !space.denied && (
          <li>
            <button className="row-link" onClick={() => setOpen("device")}>
              <span className="grow">Use on another device</span>
              <ChevronIcon />
            </button>
          </li>
        )}
        <li>
          <button className="row-link" onClick={exportCsv}>
            <span className="grow">Export as CSV</span>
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
      {watching && <p className="footnote">You're watching through a view-only link.</p>}

      <Sheets>
        {selected && (
          <Sheet key={`member-${selected.id}`} title={made ? made.heading : displayName(selected)} onClose={close}>
            {linkCard || <MemberDetails group={group} member={selected} onClose={close} onInvite={(m) => void invite("personal", m)} working={working === selected.id} error={error} />}
          </Sheet>
        )}
        {open === "invite" && (
          <Sheet key="invite" title={made ? made.heading : "Invite"} onClose={close}>
            {linkCard || (
              <div className="stack">
                <ul className="list">
                  {(
                    [
                      ["personal", "One person", "A link that works once"],
                      ["group", "A group chat", "One link for everyone, for a day"],
                      ["view", "View only", "To watch without joining"],
                    ] as const
                  ).map(([kind, label, sub]) => (
                    <li key={kind}>
                      <button className="row-link" disabled={Boolean(working)} onClick={() => void invite(kind)}>
                        <div className="grow">
                          <div className="row-title">{label}</div>
                          <div className="row-sub">{working === kind ? "Making the link…" : sub}</div>
                        </div>
                        <ChevronIcon />
                      </button>
                    </li>
                  ))}
                </ul>
                {error && <p className="error-text center">{error}</p>}
              </div>
            )}
          </Sheet>
        )}
        {open === "device" && (
          <Sheet key="device" title="Another device" onClose={close}>
            <DeviceLink spaceId={id} />
          </Sheet>
        )}
        {open === "leave" && (
          <Sheet key="leave" title={leaving.label} onClose={close}>
            <Confirm question={leaving.question} yes={leaving.yes} error={error} onYes={() => void leaving.action().then(() => go("/", { replace: true }), (e: Error) => setError(navigator.onLine ? e.message : "That needs a connection."))} />
          </Sheet>
        )}
      </Sheets>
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
  function rename(e: FormEvent) {
    e.preventDefault();
    if (name.trim() && name.trim() !== member.name) void client.dispatch("member.name", { name: name.trim(), ...(mine ? {} : { memberId: member.id }) });
    onClose();
  }
  return (
    <div className="stack">
      <p className="sheet-text center">
        {mine ? "That's you." : placeholder ? "Hasn't joined yet." : member.status === "active" ? "" : "No longer in the group."} {balance === 0 ? "Settled up." : balance > 0 ? `Gets back ${money(balance)}.` : `Owes ${money(-balance)}.`}
      </p>
      {canRename && (
        <form onSubmit={rename} className="row">
          <input className="field-input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name" />
          <button className="button" disabled={!name.trim() || name.trim() === member.name}>
            Rename
          </button>
        </form>
      )}
      {placeholder && canEdit && (
        <button className="button primary" disabled={working} onClick={() => onInvite(member)}>
          {working ? "Making the link…" : `Invite ${member.name} with a link`}
        </button>
      )}
      {!placeholder && !mine && isAdmin && RANK[member.role] < RANK[role] && (
        <button className="button" disabled={working} onClick={() => onInvite(member)}>
          {working ? "Making the link…" : member.status === "active" ? `New phone? Link to get ${member.name} back in` : `Link to bring ${member.name} back`}
        </button>
      )}
      {error && <p className="error-text center">{error}</p>}
      {role === "owner" && !mine && member.status === "active" && group.space?.shared && <HandOver group={group} member={member} onDone={onClose} />}
      {canRemove &&
        (confirm ? (
          <div className="row">
            <button className="button danger grow" onClick={() => (void client.dispatch("member.remove", { memberId: member.id }), onClose())}>
              Yes, remove {member.name}
            </button>
            <button className="button" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button className="text-button danger" onClick={() => setConfirm(true)}>
            Remove from the group
          </button>
        ))}
      {canRemove && confirm && <p className="footnote center">They stay in the balances, but can't open the group any more.</p>}
    </div>
  );
}

function HandOver({ group, member, onDone }: { group: Group; member: Member; onDone: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <div className="row">
      <button className="button danger grow" onClick={() => (void group.client.dispatch("space.owner", { memberId: member.id }), onDone())}>
        Yes, {member.name} runs it now
      </button>
      <button className="button" onClick={() => setConfirm(false)}>
        Cancel
      </button>
    </div>
  ) : (
    <button className="text-button" onClick={() => setConfirm(true)}>
      Hand the group over to {member.name}
    </button>
  );
}

function GroupSettings({ group }: { group: Group }) {
  const { space, client, currency } = group;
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
        <FormRow label="Group name">
          <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} maxLength={120} name="title" enterKeyHint="done" />
        </FormRow>
        <FormRow label="Currency">
          <CurrencySelect value={currency} onChange={(c) => void client.dispatch("space.info", { info: { ...(space?.info ?? {}), currency: c } })} />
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
    ? { label: "Remove from this device", question: "Remove this group from this device?", yes: "Yes, remove", action: () => forgetSpace(id) }
    : !space?.shared
      ? { label: "Delete group", question: "It only exists on this device. There's no undo.", yes: "Yes, delete", action: () => deleteSpace(id) }
      : role === "owner"
        ? { label: "Delete group for everyone", question: "There's no undo. To leave instead, hand the group over to someone first.", yes: "Yes, delete for everyone", action: () => deleteSpace(id) }
        : { label: "Leave group", question: mine ? `You stay in the balances: ${mine > 0 ? `you're still owed ${money(mine)}` : `you still owe ${money(-mine)}`}.` : "You can come back with a new invite.", yes: "Yes, leave", action: () => leaveSpace(id) };
}
