import { useState } from "react";
import type { Member } from "@peetzweg/spaces-kit/protocol";
import { t } from "../../i18n";
import type { Group } from "../group/group";

export function HandOver({ group, member, onDone }: { group: Group; member: Member; onDone: () => void }) {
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
