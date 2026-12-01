// Both addresses are one Worker with one set of groups: the app's (SITE_URL) and each it moved from (OLD_HOSTS).
// Fetches the page from each (the same build), makes a throwaway group through the old address, reads it
// through the new one, and deletes it again. Against production after a deploy:
//   pnpm hosts                       or, for other addresses: NEW=https://… OLD=https://… pnpm hosts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configure, createInvite, createLocalSpace, deleteSpace, inspectLink, publishSpace } from "@peetzweg/spaces-kit/client";
import { fileStorage } from "@peetzweg/spaces-kit/node";
import { OLD_HOSTS, SITE_URL } from "../app.config.ts";

const NEW = (process.env.NEW ?? SITE_URL).replace(/\/$/, "");
const OLD = (process.env.OLD ?? `https://${OLD_HOSTS[0]}`).replace(/\/$/, "");
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures++;
};

const page = async (base: string) => {
  const res = await fetch(`${base}/`, { headers: { "cache-control": "no-cache" } });
  const html = await res.text();
  return { status: res.status, tls: base.startsWith("https:"), build: html.match(/\/assets\/index-[\w-]+\.js/)?.[0], og: html.match(/og:url" content="([^"]+)"/)?.[1], move: html.includes("__ocsMove") };
};
const [a, b] = await Promise.all([page(NEW), page(OLD)]);
check(`${NEW} serves the app over HTTPS`, a.status === 200 && a.tls && a.build, a);
check(`${OLD} still serves it`, b.status === 200 && b.build, b);
check("…the same build at both, naming the new address as the app's own, with the move in its head", a.build === b.build && a.og === `${SITE_URL}/` && b.og === a.og && a.move, { new: a, old: b });

const dir = mkdtempSync(join(tmpdir(), "ocs-hosts-"));
try {
  configure({ baseUrl: OLD, storage: fileStorage(dir) });
  const title = `zz hosts check ${new Date().toISOString()}`;
  const space = await createLocalSpace(title, { info: { currency: "EUR" }, name: "Check" });
  await publishSpace(space.id);
  const { url } = await createInvite(space.id, { kind: "view" });
  configure({ baseUrl: NEW });
  const seen = await inspectLink(url.replace(OLD, NEW));
  check("a group made through the old address is the same group through the new one", seen.preview?.space?.title === title, seen.preview?.space);
  await deleteSpace(space.id);
  configure({ baseUrl: OLD });
  const gone = await inspectLink(url).then((r) => r.preview?.space, () => undefined);
  check("…and deleted through the new one, it's gone at the old one too (the throwaway group is deleted)", !gone, gone);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(failures ? `\n❌ ${failures} failed` : "\n✅ both addresses are one Worker");
process.exit(failures ? 1 : 0);
