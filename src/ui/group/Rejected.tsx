import { t } from "../../i18n";
import type { Group } from "./group";
import { rejectedWhat, rejectedWhy } from "../../view/rejected";

/** Changes the server refused: said out loud, with the reason, until dismissed. Never dropped silently. */
export function Rejected({ group }: { group: Group }) {
  const { rejected, client, money, name } = group;
  if (!rejected.length) return null;
  const what = (r: (typeof rejected)[number]) => {
    const line = rejectedWhat(r, { money, name });
    return t(line.key, line.values);
  };
  const why = (reason: string) => {
    const line = rejectedWhy(reason);
    return "text" in line ? line.text : t(line.key);
  };
  return (
    <ul className="stack">
      {rejected.map((r) => (
        <li key={r.id} className="notice">
          <p>
            <b>{what(r)}</b> {why(r.reason)}
          </p>
          <button className="text-button" onClick={() => void client.dismissRejected(r.id)}>
            {t("rejected.dismiss")}
          </button>
        </li>
      ))}
    </ul>
  );
}
