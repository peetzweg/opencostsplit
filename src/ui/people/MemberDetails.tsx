import { useState, type FormEvent } from "react";
import { RANK, isPresent, type Member } from "@peetzweg/spaces-kit/protocol";
import { t } from "../../i18n";
import { useAnimals } from "../../identity/animals";
import { setMyAnimal, setMyName } from "../../identity/me";
import { AnimalPicker } from "../Avatar";
import type { Group } from "../group/group";
import { HandOver } from "./HandOver";

export function MemberDetails({ group, member, onClose, onInvite, working, error, calm }: { group: Group; member: Member; onClose: () => void; onInvite: (m: Member) => void; working: boolean; error?: string; calm?: boolean }) {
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
          <input className="field-input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label={t("member.name")} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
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
      {error && <p className={calm ? "footnote" : "error-text"}>{error}</p>}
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
