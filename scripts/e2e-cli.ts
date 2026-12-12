// End-to-end check of the CLI against a running server, as scripts and bots use it: every command with
// arguments and flags alone, --json on stdout, messages on stderr, the exit codes. Then once at a
// (pseudo-)terminal, as a person: an expense added by answering questions, and a payment picked from
// the suggested ones. Three machines: Phil's computer, Phil's phone (a second device of the same member,
// made with `device`), and Anna's.
//   BASE=http://localhost:5175 pnpm e2e        (runs after scripts/e2e.ts)
//   CLI_BIN=/path/to/costsplit BASE=… tsx scripts/e2e-cli.ts   the same against a compiled binary (docs/cli.md)
// Creates one group and deletes it again; then, from a made-up address (through a small proxy that says
// so), three more and a fourth over the limit, and deletes those.
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drive, KEY } from "../cli/test/terminal.ts";

/** The CLI from source (tsx), or a compiled one from $CLI_BIN. */
const command = (args: string[]): [string, string[]] => (process.env.CLI_BIN ? [process.env.CLI_BIN, args] : [join(import.meta.dirname, "../node_modules/.bin/tsx"), [join(import.meta.dirname, "../cli/index.ts"), ...args]]);
const BASE = (process.env.BASE ?? "http://localhost:5175").replace(/\/$/, "");
let failures = 0;
let checks = 0;

function check(name: string, ok: unknown, detail?: unknown) {
  checks++;
  console.log(`${ok ? "✅" : "❌"} ${name}${!ok && detail !== undefined ? `  → ${JSON.stringify(detail).slice(0, 600)}` : ""}`);
  if (!ok) failures++;
}

/** One machine: its own data directory. `server` sets $SPACES_URL; without it the server comes from a link. */
function machine(server: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "ocs-cli-e2e-"));
  const env: NodeJS.ProcessEnv = { ...process.env, SPACES_DIR: dir, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" };
  delete env.CI;
  if (server) env.SPACES_URL = BASE;
  else delete env.SPACES_URL;
  /** The CLI with pipes on both ends (a script), `input` on stdin. */
  const run = (args: string[], input = "") =>
    new Promise<{ code: number; out: string; err: string; json: any }>((resolve) => {
      const child = execFile(...command(args), { env, timeout: 30_000 }, (error, out, err) => {
        let json: unknown;
        try {
          json = JSON.parse(out);
        } catch {
          json = undefined;
        }
        resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out, err, json });
      });
      child.stdin!.end(input);
    });
  return { dir, env, run };
}

const phil = machine(true);
const anna = machine(false);
const phone = machine(false);
const G = "Road trip";
console.log(`CLI against ${BASE}\n`);

// A group, an invite, someone joining ------------------------------------------------------------------
const made = await phil.run(["new", G, "--currency", "chf", "--name", "Phil", "--json"]);
check("new: a group with a title, a currency and your name, on the server at once", made.code === 0 && made.json?.title === G && made.json.currency === "CHF" && made.json.shared === true, made);
if (made.code !== 0) process.exit(1);
const groupId: string = made.json.id;
const DAY = 24 * 60 * 60 * 1000;
const in30 = (iso: unknown) => typeof iso === "string" && Math.abs(Date.parse(iso) - (Date.now() + 30 * DAY)) < 5 * 60 * 1000;
check("new says that a group nobody uses is removed after 30 days (stderr), and --json has the date", /removed after 30 days/.test(made.err) && in30(made.json.expiresAt), made);
const listedUnused = await phil.run(["ls"]);
check("ls: an unused group says when it's removed unless used", new RegExp(`${groupId.slice(0, 8)}  ${G}  CHF  \\(owner; removed \\d{4}-\\d{2}-\\d{2} unless used\\)`).test(listedUnused.out) && /removed 30 days after it was shared/.test(listedUnused.err), listedUnused);
const listedJson = await phil.run(["ls", "--json"]);
check("ls --json: expiresAt", in30(listedJson.json?.[0]?.expiresAt), listedJson.json);
const shownUnused = await phil.run(["show", G]);
check("show: says when, and how to keep it", /will be removed on \d{4}-\d{2}-\d{2} \(in (29|30) days\)\. Invite someone/.test(shownUnused.out), shownUnused.out);
const shownJson = await phil.run(["show", G, "--json"]);
check("show --json: expiresAt and standing", in30(shownJson.json?.expiresAt) && shownJson.json.standing === "member", shownJson.json);
const missing = await phil.run(["new", "--json"]);
check("new without a title, from a script: exit code 2, nothing on stdout", missing.code === 2 && missing.out === "" && /Give it a title/.test(missing.err), missing);

const invite = await phil.run(["invite", G, "--json"]);
check("invite --json: a personal link, the note about it on stderr", invite.code === 0 && invite.json?.kind === "personal" && invite.json.url.startsWith(`${BASE}/join/${groupId}#`) && /works once/.test(invite.err), invite);
const unnamed = await anna.run(["join", invite.json.url]);
check("join from a script without --name: exit code 2, saying who invited you and how to join", unnamed.code === 2 && /Phil invited you to "Road trip"/.test(unnamed.err) && /--name/.test(unnamed.err), unnamed);
const joined = await anna.run(["join", "-", "--name", "Anna", "--json"], invite.json.url + "\n");
check("join - takes the link on stdin (pbpaste | costsplit join -)", joined.code === 0 && joined.json?.added?.[0]?.id === groupId && joined.json.added[0].role === "editor", joined);
const kept = await phil.run(["show", G, "--json"]);
check("once someone has joined, the group is kept: no date any more", kept.code === 0 && kept.json?.expiresAt === null && !/will be removed/.test((await phil.run(["show", G])).out), kept.json);
const used = await anna.run(["join", invite.json.url, "--name", "Anna"]);
check("a personal link that was used: it says so, exit code 1 (or it's already yours: 0)", used.code === 0 || (used.code === 1 && /already used/.test(used.err)), used);

// Expenses: add, edit, the rules about whose they are ------------------------------------------------
const fuel = await phil.run(["add", G, "30", "Fuel", "--json"]);
check("add --json: the expense as the server got it, in minor units", fuel.code === 0 && fuel.json?.amount === 3000 && fuel.json.synced === true && Object.keys(fuel.json.owed).length === 2, fuel);
const snacks = await anna.run(["add", G, "12", "Snacks", "--paid-by", "me", "--split", "phil:1,anna:2", "--json"]);
check("add --split by shares, paid by me", snacks.code === 0 && snacks.json?.split?.mode === "shares" && Object.values(snacks.json.owed as Record<string, number>).sort().join() === "400,800", snacks);
const notHers = await anna.run(["edit", G, "Fuel", "--amount", "40"]);
check("edit someone else's expense: refused before sending, exit code 1", notHers.code === 1 && /Only whoever added it|Not yours/.test(notHers.err), notHers);
const nothing = await phil.run(["edit", G, "Fuel"]);
check("edit with nothing to change, from a script: exit code 2", nothing.code === 2 && /Nothing to change/.test(nothing.err), nothing);
const edited = await phil.run(["edit", G, "Fuel", "--amount", "40", "--description", "Petrol", "--json"]);
check("edit your own: a new amount and words, split between the same people", edited.code === 0 && edited.json?.amount === 4000 && edited.json.description === "Petrol" && Object.values(edited.json.owed as Record<string, number>).join() === "2000,2000", edited);
const badDate = await phil.run(["add", G, "5", "Toll", "--date", "yesterday"]);
check("a value that can't be read is a usage error (2)", badDate.code === 2 && /YYYY-MM-DD/.test(badDate.err), badDate);
const nobody = await phil.run(["add", G, "5", "Toll", "--paid-by", "zed"]);
check("a name nobody has: exit code 1, with who is there", nobody.code === 1 && /Nobody called "zed".*Phil, Anna/.test(nobody.err), nobody);

// Settling up -------------------------------------------------------------------------------------------
// Petrol 40 (Phil paid, half each): Anna owes 20. Snacks 12 (Anna paid, 1:2): Phil owes 4. Net: Anna pays Phil 16.
const plan = await phil.run(["settle", G, "--json"]);
const philId: string = made.json && (await phil.run(["show", G, "--json"])).json?.me;
check("settle --json: balances and the payments that settle them", plan.code === 0 && plan.json?.settle?.length === 1 && plan.json.settle[0].amount === 1600 && plan.json.settle[0].to === philId, plan);
const paid = await anna.run(["settle", G, "me", "phil", "--json"]);
check("settle <from> <to>: records the suggested amount", paid.code === 0 && paid.json?.amount === 1600 && paid.json.synced === true, paid);
const notYours = await phil.run(["rm", G, paid.json?.id ?? "nothing", "--yes"]);
check("rm someone else's payment: exit code 1", notYours.code === 1, notYours);
const unconfirmed = await anna.run(["rm", G, paid.json?.id ?? "nothing"]);
check("rm from a script without --yes: exit code 2, nothing deleted", unconfirmed.code === 2 && /--yes/.test(unconfirmed.err), unconfirmed);
const removed = await anna.run(["rm", G, paid.json?.id ?? "nothing", "--yes", "--json"]);
check("rm --yes: your own payment, gone", removed.code === 0 && removed.json?.type === "payment", removed);

// Another device of the same person ---------------------------------------------------------------------
const handed = await phil.run(["device", "--json"]);
check("device --json: a link that adds this machine's groups to another device", handed.code === 0 && handed.json?.count === 1 && handed.json.url.startsWith(`${BASE}/transfer#${groupId}.`), handed);
const linked = await phone.run(["link", "-", "--json"], handed.json?.url ?? "");
check("link - on the other device: the same group", linked.code === 0 && linked.json?.added?.[0]?.id === groupId, linked);
const both = await Promise.all([phil.run(["show", G, "--json"]), phone.run(["show", G, "--json"])]);
check("…as the same member, and the first device stays signed in", both.every((r) => r.code === 0 && r.json?.me === philId && r.json.synced === true) && both[1]!.json.role === "owner", both.map((r) => [r.code, r.json?.me, r.json?.synced]));
const again = await phone.run(["link", handed.json?.url ?? ""]);
// Opened again on the device that used it, which is that member already: nothing changes (spaces-kit 1.1.0 counts it as added).
check("a transfer link used once: opened again where it was used, it changes nothing and says so", (again.code === 0 && /already in/.test(again.out)) || (again.code === 1 && /already used|more than an hour/.test(again.err)), again);
// Anna's own device link, opened on Phil's machine (spaces-kit 1.1.0): refused, said so, and Phil still runs the group.
const annas = await anna.run(["device", "--json"]);
const swapped = await phil.run(["link", annas.json?.url ?? ""]);
check("someone else's device link: refused, it says it's for another member, exit code 1", swapped.code === 1 && /for another member of "Road trip"/.test(swapped.err) && /Nothing was added/.test(swapped.err), swapped);
const annasJoin = annas.json?.url ? `${BASE}/join/${groupId}#${String(annas.json.url).split("#")[1]!.split(".")[1]}` : "";
const swappedJoin = await phil.run(["join", annasJoin]);
check("…and as a /join link: refused, as Phil", swappedJoin.code === 1 && /another member of this group\. You're already in it as Phil/.test(swappedJoin.err), swappedJoin);
const stillPhil = await phil.run(["show", G, "--json"]);
check("…and Phil is still Phil, and runs the group", stillPhil.code === 0 && stillPhil.json?.me === philId && stillPhil.json.role === "owner", stillPhil.json && [stillPhil.json.me, stillPhil.json.role]);
const fromPhone = await phone.run(["add", G, "8", "Parking", "--json"]);
const seen = await phil.run(["show", G, "--json"]);
check("what one device adds, the other shows", fromPhone.code === 0 && seen.json?.expenses?.some((e: any) => e.description === "Parking" && e.mine === true), seen.json?.expenses);

// A person at a terminal ----------------------------------------------------------------------------------
const asked = await drive(
  ["add"],
  [
    { see: "How much?", keys: "7.50" + KEY.enter },
    { see: "What for?", keys: "Coffee" + KEY.enter },
    { see: "Who paid?", keys: KEY.enter },
    { see: "Split how?", keys: KEY.down + KEY.enter },
    { see: "Between whom?", keys: KEY.space + KEY.enter },
    { see: "When?", keys: KEY.enter },
  ],
  phil.env,
);
const coffee = (await phil.run(["show", G, "--json"])).json?.expenses?.find((e: any) => e.description === "Coffee");
check("at a terminal, add asks for what's missing: amount, words, who paid (me), the split (some of them), the day (today)", asked.code === 0 && coffee?.amount === 750 && coffee.payer === philId && Object.keys(coffee.owed).length === 1 && /added\s+CHF/.test(asked.screen), [asked.code, asked.screen.slice(-800), coffee]);
const picked = await drive([], [
  { see: "Your groups", keys: KEY.enter },
  { see: "Settle up", keys: KEY.down + KEY.down + KEY.enter },
  { see: "Record one of these?", keys: KEY.enter },
  { see: "recorded", keys: KEY.escape },
], anna.env);
const payments = (await anna.run(["show", G, "--json"])).json?.payments ?? [];
check("the menu: a group, Settle up, one of the suggested payments recorded; Escape ends it (130)", picked.code === 130 && payments.length === 1 && /recorded\s+Anna paid Phil/.test(picked.screen), [picked.code, picked.screen.slice(-800), payments]);

// Output for programs -------------------------------------------------------------------------------------
const ls = await phil.run(["ls", "--json"]);
check("ls --json: id, title, currency, role, your balance", ls.code === 0 && ls.json?.[0]?.id === groupId && ls.json[0].role === "owner" && typeof ls.json[0].balance === "number", ls.json);
const exported = await phil.run(["export", G, "--json"]);
check("export --json: everything, with the activity", exported.code === 0 && exported.json?.activity?.some((a: any) => a.type === "expense.edit") && exported.json.expenses.length >= 3, exported.json?.activity?.length);
const csv = await phil.run(["export", G]);
check("export: CSV on stdout, nothing else", csv.code === 0 && csv.out.startsWith("Date,Type,Description,Paid by,Amount,Currency,") && /Petrol/.test(csv.out), csv.out.slice(0, 200));

// Leaving -------------------------------------------------------------------------------------------------
const quietly = await anna.run(["leave", G]);
check("leave from a script without --yes: exit code 2, and it says it signs out every device", quietly.code === 2 && /every device/.test(quietly.err), quietly);
const left = await anna.run(["leave", G, "--yes", "--json"]);
const afterLeaving = await phil.run(["show", G, "--json"]);
check("leave --yes: out of the group, still named on what she added", left.code === 0 && left.json?.result === "left" && afterLeaving.json?.members?.some((m: any) => m.name === "Anna" && m.status === "left"), [left, afterLeaving.json?.members]);
const forgot = await phone.run(["forget", G, "--yes", "--json"]);
const stillIn = await phil.run(["show", G, "--json"]);
check("forget: off the phone only; the computer is still in", forgot.code === 0 && forgot.json?.result === "forgotten" && stillIn.json?.synced === true, [forgot, stillIn.json?.synced]);
const owner = await phil.run(["leave", G, "--yes"]);
check("the owner can't just leave: exit code 2, saying --delete", owner.code === 2 && /--delete/.test(owner.err), owner);
const deleted = await phil.run(["leave", G, "--delete", "--yes", "--json"]);
check("leave --delete --yes: the group deleted for everyone", deleted.code === 0 && deleted.json?.result === "deleted" && (await phil.run(["ls", "--json"])).json?.length === 0, deleted);

// New groups from one address: 3 an hour --------------------------------------------------------------------
// The dev server doesn't count this machine (loopback), so a proxy says the requests come from a made-up
// address. Behind Cloudflare the header is the real address and can't be set by a client.
const address = `198.18.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 254)}`;
const proxy = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host" && k !== "connection") headers.set(k, v);
  headers.set("cf-connecting-ip", address);
  const answer = await fetch(BASE + req.url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.end(Buffer.from(await answer.arrayBuffer()));
});
await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", r));
const busy = machine(false);
busy.env.SPACES_URL = `http://127.0.0.1:${(proxy.address() as { port: number }).port}`;
const three: string[] = [];
for (let i = 1; i <= 3; i++) {
  const r = await busy.run(["new", `Busy ${i}`, "--name", "Bo", "--json"]);
  if (r.json?.shared) three.push(r.json.id);
}
check("three new groups in an hour from one address go on the server", three.length === 3, three);
const fourth = await busy.run(["new", "Busy 4", "--name", "Bo", "--json"]);
check(
  "a fourth: made on this machine, and it says calmly how long to wait (exit 0)",
  fourth.code === 0 && fourth.json?.shared === false && fourth.json.waitMinutes > 0 && fourth.json.waitMinutes <= 60 && new RegExp(`You can make another group in ${fourth.json.waitMinutes} minutes?\\. This one is on this machine until then`).test(fourth.err) && !/Error|429|too many/i.test(fourth.err),
  fourth,
);
const fourthInvite = await busy.run(["invite", "Busy 4"]);
check("inviting to it meanwhile: exit 1, the same wait, the group kept", fourthInvite.code === 1 && /You can make another group in \d+ minutes?\. This group stays on this machine/.test(fourthInvite.err) && (await busy.run(["ls", "--json"])).json?.some((g: { title: string; standing: string }) => g.title === "Busy 4" && g.standing === "local"), fourthInvite);
for (const id of three) await busy.run(["leave", id.slice(0, 8), "--delete", "--yes"]);
proxy.close();

for (const m of [phil, anna, phone, busy]) rmSync(m.dir, { recursive: true, force: true });
console.log(`\n${failures ? `❌ ${failures} of ${checks} failed` : `✅ all ${checks} passed`}`);
process.exit(failures ? 1 : 0);
