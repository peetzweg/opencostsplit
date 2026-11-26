import { useState, type FormEvent, type ReactNode } from "react";
import { createInvite, deleteSpace, forgetSpace, leaveSpace, publishSpace } from "@peetzweg/spaces-kit/client";
import { RANK, isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { APP_NAME } from "../../app.config";
import { toCsv } from "../core/index.ts";
import { go } from "../router";
import { Amount, Avatar, ChevronIcon, CurrencySelect, DeviceLink, Field, LinkCard, Screen, Sheet, StatusChip } from "./bits";
import { displayName, statusNote, useGroup, type Group } from "./group";

type LinkKind = "personal" | "group" | "view";
type Made = { url: string; heading: string; text: string; note: ReactNode };

/** Who's in the group, how to bring more people in, and the group's own settings. */
export function PeopleScreen({ id }: { id: string }) {
  const group = useGroup(id);
  const { space, members, me, net, money, canEdit, isAdmin, role, watching, client } = group;
  const [open, setOpen] = useState<string>();
  const [made, setMade] = useState<Made>();
  const [error, setError] = useState<string>();
  const [working, setWorking] = useState<string>();
  const [newName, setNewName] = useState("");
  if (group.status === "loading") return <Screen title="" backTo={`/g/${id}`}><p className="muted center pad">Loading…</p></Screen>;
  if (!space) return <Screen title="People" backTo="/"><p className="muted center pad">This group isn't on this device.</p></Screen>;

  const present = members.filter(isPresent);
  const gone = members.filter((m) => !isPresent(m));
  const title = space.title || "this group";

  /** Make a link, putting the group on the server first if it has only lived on this device. */
  async function invite(kind: LinkKind, target?: Member) {
    setWorking(target?.id ?? kind);
    setError(undefined);
    try {
      await publishSpace(id, space!.name);
      const { url } = await createInvite(id, { role: "editor", kind, ...(target ? { memberId: target.id } : {}) });
      setOpen(undefined);
      setMade(
        target
          ? { url, heading: `Invite ${target.name}`, text: `${target.name}, join "${title}" on ${APP_NAME}`, note: `For ${target.name} only: whoever opens it becomes ${target.name} in this group, with everything already split with them. Works once, for 7 days.` }
          : kind === "view"
            ? { url, heading: "View-only link", text: `"${title}" on ${APP_NAME} (view only)`, note: "Anyone with this link can watch the expenses and balances live, without joining and without changing anything. It works for 30 days." }
            : kind === "group"
              ? { url, heading: "Link for a group chat", text: `Join "${title}" on ${APP_NAME}`, note: "Post it in your group chat: it lets up to 50 people join, for 24 hours. Everyone picks their own name." }
              : { url, heading: "Invite link", text: `Join "${title}" on ${APP_NAME}`, note: "For one person: it works once, for 7 days." },
      );
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : "Making a link needs a connection. Everything else works offline.");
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

  const row = (m: Member) => {
    const amount = net.get(m.id) ?? 0;
    return (
      <li key={m.id} data-member={m.name}>
        <button className="row-link" onClick={() => setOpen(m.id)}>
          <Avatar id={m.id} name={displayName(m)} />
          <div className="grow">
            <div className="row-title">
              {displayName(m)}
              {m.id === me && <span className="muted"> (you)</span>}
            </div>
            <div className="muted small">{[statusNote(m), m.role === "owner" ? "started the group" : m.role === "viewer" ? "can only look" : undefined].filter(Boolean).join(" · ") || "joined"}</div>
          </div>
          {amount !== 0 && <Amount value={amount} text={money(amount, true)} />}
          <ChevronIcon />
        </button>
      </li>
    );
  };
  const selected = members.find((m) => m.id === open);

  return (
    <Screen title="People" subtitle={<StatusChip group={group} />} backTo={`/g/${id}`}>
      <ul className="list members">{present.map(row)}</ul>
      {canEdit && (
        <form className="row pad-x" onSubmit={addPerson}>
          <input className="grow" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add someone by name…" maxLength={40} aria-label="Add someone by name" enterKeyHint="done" />
          <button className="secondary" disabled={!newName.trim()}>
            Add
          </button>
        </form>
      )}
      {canEdit && <p className="muted small pad-x">Someone added by name is in the splits right away. Tap them to send their own invite link whenever they're ready to join.</p>}

      {gone.length > 0 && (
        <>
          <h3 className="day">No longer in the group</h3>
          <ul className="list members">{gone.map(row)}</ul>
        </>
      )}

      {canEdit && (
        <section className="card">
          <h2>Invite</h2>
          {!space.shared && <p className="muted">This group is on this device only. Making a link puts it online, as {space.name || "you"}; from then on it syncs.</p>}
          <div className="stack">
            <button className="primary" disabled={Boolean(working)} onClick={() => void invite("personal")}>
              {working === "personal" ? "Making the link…" : "Invite one person"}
            </button>
            <button className="secondary" disabled={Boolean(working)} onClick={() => void invite("group")}>
              {working === "group" ? "Making the link…" : "Link for a group chat"}
            </button>
            <button className="secondary" disabled={Boolean(working)} onClick={() => void invite("view")}>
              {working === "view" ? "Making the link…" : "View-only link"}
            </button>
          </div>
          {error && <p className="warn-text">{error}</p>}
        </section>
      )}

      {isAdmin && <GroupSettings group={group} />}

      {space.shared && space.key && !space.denied && <DeviceLink spaceId={id} />}

      <section className="card">
        <h2>Export</h2>
        <p className="muted">Every expense and payment with each person's share, and the balances, as a spreadsheet file.</p>
        <button className="secondary" onClick={exportCsv}>
          Download CSV
        </button>
      </section>

      <Leaving group={group} id={id} />

      {selected && <MemberSheet group={group} member={selected} onClose={() => setOpen(undefined)} onInvite={(m) => void invite("personal", m)} working={working === selected.id} error={error} />}
      {made && (
        <Sheet title={made.heading} onClose={() => setMade(undefined)}>
          <LinkCard url={made.url} title={APP_NAME} text={made.text} note={made.note} />
        </Sheet>
      )}
      {watching && <p className="muted small pad-x">You're watching through a view-only link ({role}).</p>}
    </Screen>
  );
}

function MemberSheet({ group, member, onClose, onInvite, working, error }: { group: Group; member: Member; onClose: () => void; onInvite: (m: Member) => void; working: boolean; error?: string }) {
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
    <Sheet title={displayName(member)} onClose={onClose}>
      <div className="stack">
        <p className="muted">
          {mine ? "That's you." : placeholder ? "Added by name; hasn't joined yet." : member.status === "active" ? "In the group." : "No longer in the group, but still in the balances."}{" "}
          {balance === 0 ? "Settled up." : balance > 0 ? `Gets back ${money(balance)}.` : `Owes ${money(-balance)}.`}
        </p>
        {canRename && (
          <form onSubmit={rename} className="row">
            <input className="grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name" />
            <button className="secondary" disabled={!name.trim() || name.trim() === member.name}>
              Rename
            </button>
          </form>
        )}
        {placeholder && canEdit && (
          <button className="primary" disabled={working} onClick={() => onInvite(member)}>
            {working ? "Making the link…" : `Invite ${member.name} with a link`}
          </button>
        )}
        {!placeholder && !mine && isAdmin && RANK[member.role] < RANK[role] && (
          <button className="secondary" disabled={working} onClick={() => onInvite(member)}>
            {working ? "Making the link…" : member.status === "active" ? `New phone? Link to get ${member.name} back in` : `Link to bring ${member.name} back`}
          </button>
        )}
        {error && <p className="warn-text">{error}</p>}
        {role === "owner" && !mine && member.status === "active" && group.space?.shared && <HandOver group={group} member={member} onDone={onClose} />}
        {canRemove &&
          (confirm ? (
            <div className="row">
              <button className="danger grow" onClick={() => (void client.dispatch("member.remove", { memberId: member.id }), onClose())}>
                Yes, remove {member.name}
              </button>
              <button className="secondary" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button className="link danger-text" onClick={() => setConfirm(true)}>
              Remove from the group
            </button>
          ))}
        {canRemove && confirm && <p className="muted small">They stay in the balances and in old expenses, but can't open the group any more.</p>}
      </div>
    </Sheet>
  );
}

function HandOver({ group, member, onDone }: { group: Group; member: Member; onDone: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <div className="row">
      <button className="danger grow" onClick={() => (void group.client.dispatch("space.owner", { memberId: member.id }), onDone())}>
        Yes, {member.name} runs it now
      </button>
      <button className="secondary" onClick={() => setConfirm(false)}>
        Cancel
      </button>
    </div>
  ) : (
    <button className="link" onClick={() => setConfirm(true)}>
      Hand the group over to {member.name}
    </button>
  );
}

function GroupSettings({ group }: { group: Group }) {
  const { space, client, currency, state } = group;
  const [title, setTitle] = useState(space?.title ?? "");
  const used = state.expenses.length + state.payments.length > 0;
  return (
    <section className="card">
      <h2>Group</h2>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && title.trim() !== space?.title) void client.dispatch("space.title", { title: title.trim() });
        }}
      >
        <Field label="Name">
          <div className="row">
            <input className="grow" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} name="title" />
            <button className="secondary" disabled={!title.trim() || title.trim() === space?.title}>
              Rename
            </button>
          </div>
        </Field>
        <Field label="Currency" hint={used ? "Changing it relabels every amount; nothing is converted." : "One currency per group."}>
          <CurrencySelect value={currency} onChange={(c) => void client.dispatch("space.info", { info: { ...(space?.info ?? {}), currency: c } })} />
        </Field>
      </form>
    </section>
  );
}

function Leaving({ group, id }: { group: Group; id: string }) {
  const { space, role, me, net, money, watching } = group;
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  if (!space) return null;
  const mine = (me && net.get(me)) || 0;
  const home = () => go("/", { replace: true });
  const run = (action: () => Promise<void>) => action().then(home, (e: Error) => setError(navigator.onLine ? e.message : "That needs a connection."));
  const [label, question, yes, action]: [string, string, string, () => Promise<void>] =
    space.denied || watching
      ? ["Remove from this device", "Remove this group from this device?", "Yes, remove", () => forgetSpace(id)]
      : !space.shared
        ? ["Delete group", "Delete this group? It only exists on this device.", "Yes, delete", () => deleteSpace(id)]
        : role === "owner"
          ? ["Delete group for everyone", "Delete this group for everyone? There's no undo. (To leave instead, hand it over to someone first.)", "Yes, delete for everyone", () => deleteSpace(id)]
          : ["Leave group", mine ? `Leave? You stay in the balances: ${mine > 0 ? `you're still owed ${money(mine)}` : `you still owe ${money(-mine)}`}.` : "Leave this group?", "Yes, leave", () => leaveSpace(id)];
  return (
    <section className="card quiet">
      {confirm ? (
        <>
          <p>{question}</p>
          <div className="row">
            <button className="danger grow" onClick={() => void run(action)}>
              {yes}
            </button>
            <button className="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button className="link danger-text" onClick={() => setConfirm(true)}>
          {label}
        </button>
      )}
      {error && <p className="warn-text">{error}</p>}
    </section>
  );
}
