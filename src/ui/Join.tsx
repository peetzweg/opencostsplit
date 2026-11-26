import { useState, type FormEvent } from "react";
import { acceptTransfer, lastName } from "@peetzweg/spaces-kit/client";
import { useInvite } from "@peetzweg/spaces-kit/react";
import { APP_NAME } from "../../app.config";
import { currencyOf } from "../core/index.ts";
import { go } from "../router";
import { Field, InstallHint, Screen } from "./bits";

/** What an invite link opens: what it's for, a name to pick, and a button. Nothing joins by itself. */
export function Join({ spaceId, token }: { spaceId: string; token: string }) {
  const { preview, loading, error, accept } = useInvite(spaceId, token);
  const [name, setName] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [joining, setJoining] = useState(false);
  const open = () => go(`/g/${spaceId}`, { replace: true });

  if (loading)
    return (
      <Screen title={APP_NAME} backTo="/">
        <p className="muted center pad">Opening the invite…</p>
      </Screen>
    );

  if (!preview?.space || !preview.invite || (preview.status !== "ok" && !preview.member)) {
    const why = preview ? { ok: "isn't valid", used: "was already used", revoked: "was revoked", expired: "has expired" }[preview.status] : undefined;
    return (
      <Screen title={APP_NAME} backTo="/">
        <section className="empty">
          <h2>{why ? `This invite link ${why}` : navigator.onLine ? "This invite link doesn't work" : "You're offline"}</h2>
          <p className="muted">{why ? "Ask whoever sent it for a new one." : navigator.onLine ? (error ?? "Ask whoever sent it for a new one.") : "Opening an invite needs a connection. Try again when you're back online."}</p>
          <button className="secondary" onClick={() => go("/", { replace: true })}>
            Go to my groups
          </button>
        </section>
      </Screen>
    );
  }

  const { space, invite, member } = preview;
  const view = invite.kind === "view";
  const claim = Boolean(invite.memberId) && invite.kind !== "device";
  const suggested = name ?? (claim ? (invite.forName ?? "") : lastName.get() || invite.forName || "");

  function submit(e: FormEvent) {
    e.preventDefault();
    setJoining(true);
    setFailed(undefined);
    accept(suggested).then(open, (err: Error) => (setFailed(navigator.onLine ? err.message : "Joining needs a connection."), setJoining(false)));
  }

  // Already in, and the link isn't about becoming someone else: just open the group.
  if (member && !claim && invite.kind !== "device")
    return (
      <Screen title={APP_NAME} backTo="/">
        <section className="empty">
          <h2>{space.title}</h2>
          <p className="muted">You're already in this group as {member.name}.</p>
          <button className="primary big" onClick={open}>
            Open the group
          </button>
        </section>
      </Screen>
    );

  return (
    <Screen title={APP_NAME} backTo="/" busy>
      <section className="join">
        <p className="muted">{view ? `${invite.invitedBy ?? "Someone"} shared a group with you` : invite.kind === "device" ? "Your group, on this device too" : `${invite.invitedBy ?? "Someone"} invited you to`}</p>
        <h2 className="join-title">{space.title}</h2>
        <p className="muted">
          {space.members} {space.members === 1 ? "person" : "people"} · {currencyOf(space.info)}
          {view && " · view only"}
        </p>
        {invite.note && <blockquote>{invite.note}</blockquote>}
        <form onSubmit={submit} className="stack">
          {!view && invite.kind !== "device" && (
            <Field label="Your name" hint={claim ? `${invite.invitedBy ?? "Someone"} already added you as ${invite.forName}: what's been split with you so far is yours once you join.` : "How the others will see you in this group."}>
              <input value={suggested} onChange={(e) => setName(e.target.value)} placeholder="e.g. Anna" maxLength={40} autoComplete="given-name" autoFocus enterKeyHint="go" />
            </Field>
          )}
          {/* Joining needs a press, so a link preview that runs scripts can't use up the invite. */}
          <button className="primary big" disabled={joining || (!view && invite.kind !== "device" && !suggested.trim())}>
            {joining ? "Joining…" : view ? "Open (view only)" : claim ? `Join as ${suggested.trim() || invite.forName}` : invite.kind === "device" ? "Add to this device" : "Join group"}
          </button>
          {failed && <p className="warn-text">{failed}</p>}
        </form>
        <p className="muted small">No account needed. This device keeps a key for the group; nothing else identifies you.</p>
      </section>
      <InstallHint />
    </Screen>
  );
}

/** The other end of "Use on another device". A press, not on page load, so a link preview can't use it up. */
export function Arrive({ passes }: { passes: { spaceId: string; token: string }[] }) {
  const [result, setResult] = useState<{ added: number; failed: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Screen title={APP_NAME} backTo="/" busy={!result}>
      <section className="empty">
        <h2>Add your groups to this device</h2>
        {result ? (
          <>
            <p className="muted">
              Added {result.added} {result.added === 1 ? "group" : "groups"}.{result.failed > 0 && ` ${result.failed} didn't work: the link was already used, or is over an hour old.`}
            </p>
            <button className="primary big" onClick={() => go("/", { replace: true })}>
              Show my groups
            </button>
          </>
        ) : (
          <>
            <p className="muted">
              This link carries {passes.length} shared {passes.length === 1 ? "group" : "groups"} from your other device. You'll be the same person here. It works once.
            </p>
            <button
              className="primary big"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                acceptTransfer(passes).then(setResult, (e: Error) => (setError(e.message), setBusy(false)));
              }}
            >
              {busy ? "Adding…" : passes.length === 1 ? "Add it" : `Add ${passes.length} groups`}
            </button>
            {error && <p className="warn-text">{error}</p>}
          </>
        )}
      </section>
    </Screen>
  );
}
