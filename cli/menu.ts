/**
 * `costsplit` with nothing after it, at a terminal: your groups, then a group, then what to do in it.
 * Each item runs the same command a script would, with the group filled in; the command asks for the rest.
 */
import { store } from "@peetzweg/spaces-kit/client";
import { balances, settle } from "../src/core/index.ts";
import { CliError, EXIT } from "./args.ts";
import { balanceHint, record, run } from "./commands.ts";
import { canWrite, mine, money, nameOf, open, setUp } from "./groups.ts";
import { ask, close, problem, startFrame } from "./ui.ts";

/** Run one item; a mistake is shown and the menu carries on. Cancelling (Escape, Ctrl-C) ends the run. */
async function attempt(work: () => Promise<void>) {
  try {
    await work();
  } catch (e) {
    if (e instanceof CliError && e.code === EXIT.cancelled) throw e;
    problem(e instanceof Error ? e.message : String(e));
  }
}

export async function menu() {
  setUp();
  startFrame();
  for (;;) {
    const spaces = await store.spaces();
    const groups = await Promise.all(spaces.map(async (s) => ({ value: `group:${s.id}`, label: s.title || "Untitled", hint: await balanceHint(s) })));
    const pick = await ask.select(spaces.length ? "Your groups" : "No groups on this machine yet", [
      ...groups,
      { value: "new", label: "New group" },
      { value: "link", label: "Add groups from a link", hint: "made by Use on another device in the app" },
      { value: "join", label: "Join with an invite" },
      ...(spaces.some((s) => s.shared && s.key && !s.denied) ? [{ value: "device", label: "Use on another device", hint: "a link for your phone" }] : []),
      { value: "quit", label: "Quit" },
    ]);
    if (pick === "quit") return close();
    if (pick.startsWith("group:")) await groupMenu(pick.slice(6));
    else await attempt(() => run(pick, [], {}));
  }
}

async function groupMenu(id: string) {
  for (;;) {
    const space = await store.space(id);
    // Left or deleted from here: back to the list.
    if (!space) return;
    const { client } = await open(space);
    const net = balances(client.view.state);
    const me = client.view.space?.me;
    const writes = canWrite(space) && Boolean(me) && !space.viewToken && !space.denied;
    const owed = settle(net);
    const yours = writes && [...client.view.state.expenses, ...client.view.state.payments].some((e) => mine(client, e));
    const myNet = me ? (net.get(me) ?? 0) : 0;
    const pick = await ask.select(`${space.title}${me ? `  ·  ${myNet ? money(client, myNet, true) : "settled up"}` : ""}`, [
      { value: "show", label: "Show", hint: "expenses, balances, who owes whom" },
      ...(writes
        ? [
            { value: "add", label: "Add expense" },
            ...(owed.length ? [{ value: "settle", label: "Settle up", hint: owed.length === 1 ? `${nameOf(client, owed[0]!.from)} pays ${nameOf(client, owed[0]!.to)}` : `${owed.length} payments` }] : []),
            { value: "pay", label: "Record payment" },
            ...(yours ? [{ value: "mine", label: "Change or delete" }] : []),
            { value: "invite", label: "Invite someone" },
          ]
        : []),
      { value: "export", label: "Export CSV" },
      { value: "watch", label: "Watch", hint: "changes as they happen" },
      { value: "leave", label: space.role === "owner" ? "Delete group" : "Leave group" },
      { value: "back", label: "Back" },
    ]);
    if (pick === "back") return;
    await attempt(async () => {
      if (pick === "pay") return record(client, space, {});
      if (pick === "mine") return changeOrDelete(id);
      await run(pick, [id], {});
    });
  }
}

/** One of your entries: change it (an expense) or delete it. */
async function changeOrDelete(id: string) {
  const space = (await store.space(id))!;
  const { client } = await open(space);
  const expenses = client.view.state.expenses.filter((e) => mine(client, e));
  const payments = client.view.state.payments.filter((x) => mine(client, x));
  const pick = await ask.select<string>("Which one?", [
    ...expenses.map((e) => ({ value: e.id, label: e.description, hint: `${money(client, e.amount)}, ${e.date}` })),
    ...payments.map((x) => ({ value: x.id, label: `${nameOf(client, x.from)} paid ${nameOf(client, x.to)} ${money(client, x.amount)}`, hint: x.date })),
  ]);
  const isExpense = expenses.some((e) => e.id === pick);
  const action = isExpense ? await ask.select("Do what?", [{ value: "edit", label: "Change it" }, { value: "rm", label: "Delete it" }]) : "rm";
  await run(action, [id, pick], {});
}
