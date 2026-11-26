import { useState, type FormEvent } from "react";
import { acceptTransfer, lastName } from "@peetzweg/spaces-kit/client";
import { useInvite } from "@peetzweg/spaces-kit/react";
import { currencyOf } from "../core/index.ts";
import { go } from "../router";
import { Screen } from "./bits";
import { haptic } from "./haptics";
import { CoinsIcon } from "./icons";

/** What an invite link opens: what it's for, a name to pick, and a button. Nothing joins by itself. */
export function Join({ spaceId, token }: { spaceId: string; token: string }) {
  const { preview, loading, accept } = useInvite(spaceId, token);
  const [name, setName] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [joining, setJoining] = useState(false);
  const open = () => go(`/g/${spaceId}`, { replace: true });

  if (loading)
    return (
      <Screen backTo="/" loading />
    );

  if (!preview?.space || !preview.invite || (preview.status !== "ok" && !preview.member)) {
    const why = preview ? { ok: "isn't valid", used: "was already used", revoked: "was revoked", expired: "has expired" }[preview.status] : undefined;
    return (
      <Screen backTo="/">
        <section className="empty">
          <CoinsIcon size={56} className="empty-icon" />
          <h2>{why ? `This invite link ${why}` : navigator.onLine ? "This invite link doesn't work" : "You're offline"}</h2>
          <p>{why ? "Ask whoever sent it for a new one." : navigator.onLine ? "Ask whoever sent it for a new one." : "Opening an invite needs a connection."}</p>
          <button className="button" onClick={() => go("/", { replace: true })}>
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
    accept(suggested).then(() => (haptic(), open()), (err: Error) => (setFailed(navigator.onLine ? err.message : "Joining needs a connection."), setJoining(false)));
  }

  // Already in, and the link isn't about becoming someone else: just open the group.
  if (member && !claim && invite.kind !== "device")
    return (
      <Screen backTo="/">
        <section className="empty">
          <h2>{space.title}</h2>
          <p>You're already in this group as {member.name}.</p>
          <button className="button primary" onClick={open}>
            Open the group
          </button>
        </section>
      </Screen>
    );

  const who = invite.invitedBy ?? "Someone";
  return (
    <Screen backTo="/" busy>
      <section className="join">
        <p className="join-lead">{view ? `${who} shared a group with you` : invite.kind === "device" ? "Your group, on this device too" : `${who} invited you to`}</p>
        <h1 className="large-title">{space.title}</h1>
        <p className="join-meta">
          {space.members} {space.members === 1 ? "person" : "people"} · {currencyOf(space.info)}
          {view && " · view only"}
        </p>
        {invite.note && <blockquote>{invite.note}</blockquote>}
        <form onSubmit={submit} className="stack">
          {!view && invite.kind !== "device" && (
            <div>
              <h3 className="heading">Your name</h3>
              <input className="field-input" value={suggested} onChange={(e) => setName(e.target.value)} placeholder="Anna" aria-label="Your name" maxLength={40} autoComplete="given-name" autoFocus enterKeyHint="go" />
              {claim && <p className="footnote">{who} already added you as {invite.forName}.</p>}
            </div>
          )}
          {/* Joining needs a press, so a link preview that runs scripts can't use up the invite. */}
          <button className="button primary big" disabled={joining || (!view && invite.kind !== "device" && !suggested.trim())}>
            {joining ? "Joining…" : view ? "Open (view only)" : claim ? `Join as ${suggested.trim() || invite.forName}` : invite.kind === "device" ? "Add to this device" : "Join group"}
          </button>
          {failed && <p className="error-text center">{failed}</p>}
        </form>
      </section>
    </Screen>
  );
}

/** The other end of "Use on another device". A press, not on page load, so a link preview can't use it up. */
export function Arrive({ passes }: { passes: { spaceId: string; token: string }[] }) {
  const [result, setResult] = useState<{ added: number; failed: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <Screen backTo="/" busy={!result}>
      <section className="empty">
        <CoinsIcon size={56} className="empty-icon" />
        <h2>{result ? "You're all set" : "Add your groups to this device"}</h2>
        {result ? (
          <>
            <p>
              Added {result.added} {result.added === 1 ? "group" : "groups"}.{result.failed > 0 && ` ${result.failed} didn't work: the link was already used, or is over an hour old.`}
            </p>
            <button className="button primary" onClick={() => go("/", { replace: true })}>
              Show my groups
            </button>
          </>
        ) : (
          <>
            <p>
              {passes.length === 1 ? "One group" : `${passes.length} groups`} from your other device. You'll be the same person here.
            </p>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                acceptTransfer(passes).then(setResult, (e: Error) => (setError(e.message), setBusy(false)));
              }}
            >
              {busy ? "Adding…" : passes.length === 1 ? "Add it" : `Add ${passes.length} groups`}
            </button>
            {error && <p className="error-text">{error}</p>}
          </>
        )}
      </section>
    </Screen>
  );
}
