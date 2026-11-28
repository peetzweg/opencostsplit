import { useEffect, useState } from "react";
import { api } from "@peetzweg/spaces-kit/client";
import type { Invite } from "@peetzweg/spaces-kit/protocol";
import { t } from "../../i18n";
import type { Group } from "../group/group";

/**
 * The links that still let someone in or watch: everyone's for an admin, your own otherwise (the server
 * decides which). Each can be turned off; whoever was watching through it is cut off at once.
 */
export function WorkingLinks({ group }: { group: Group }) {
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
