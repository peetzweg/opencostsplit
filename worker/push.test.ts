// Push notifications from a group, through the kit's in-process push service: who's told about what
// (src/core/notify.ts), and what their phone then says (src/push/render.ts), from the encrypted push itself.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { generateVapidKeys } from "spaces-kit/node";
import { Sock, join, key, pushDevice, pushService, req, serve, settled, space, type Auth, type PushDevice } from "spaces-kit/testing";
import { draftExpense } from "../src/core/index.ts";
import { renderPush } from "../src/push/render.ts";
import { ExpenseGroup } from "./index.ts";

const vapid = { ...(await generateVapidKeys()), subject: "mailto:ops@example.com" };
serve(ExpenseGroup as never, { env: { SPACES_VAPID_PUBLIC_KEY: vapid.publicKey, SPACES_VAPID_PRIVATE_KEY: vapid.privateKey, SPACES_VAPID_SUBJECT: vapid.subject } });
beforeEach(() => pushService.reset());

const subscribe = (id: string, who: Auth, d: PushDevice) => req("PUT", `/api/spaces/${id}/push`, { ...d.subscription, vapid: vapid.publicKey }, who);
const received = (d: PushDevice) => Promise.all(pushService.pushes.filter((p) => p.endpoint === d.subscription.endpoint).map((p) => d.read(p.body)));

test("an expense buzzes the people in it, and their phone says what it was and their share", async () => {
  const { id, owner } = await space({ currency: "EUR" });
  const bob = await join(id, owner, "Bob");
  const carol = await join(id, owner, "Carol");
  const [od, bd, cd] = await Promise.all([pushDevice(), pushDevice(), pushDevice()]);
  for (const [who, d] of [[owner, od], [bob, bd], [carol, cd]] as const) assert.equal((await subscribe(id, who, d)).status, 200);
  await settled();
  pushService.reset();

  const o = (await Sock.open(id, key(owner)))!;
  const expenseId = randomUUID();
  const body = draftExpense({ description: "Dinner", amount: 6000, payer: owner.memberId, date: "2026-12-20", split: { mode: "equal", among: [owner.memberId, bob.memberId] } }, expenseId);
  if (typeof body === "string") throw new Error(body);
  assert.ok((await o.push("expense.add", body, { id: expenseId })).ok);
  await settled();

  assert.equal((await received(od)).length, 0, "not who added it");
  assert.equal((await received(cd)).length, 0, "not Carol, who isn't in it");
  const [push] = await received(bd);
  assert.ok(push, "Bob is told");
  const shown = renderPush(push.spacesKit, { lang: "en" });
  assert.equal(shown.title, "Trip");
  assert.match(shown.body ?? "", /^Olivia added “Dinner” \(€60\.00\)\. Your share: €30\.00$/);
  assert.equal(shown.url, `/g/${id}`);
  o.close();
});

test("someone joining tells everyone already in the group, under a tag of its own", async () => {
  const { id, owner } = await space({ currency: "EUR" });
  const od = await pushDevice();
  assert.equal((await subscribe(id, owner, od)).status, 200);
  await settled();
  pushService.reset();
  await join(id, owner, "Dana");
  await settled();
  const [push] = await received(od);
  assert.ok(push, "Olivia is told");
  assert.equal(push.spacesKit.tag, "members");
  assert.equal(renderPush(push.spacesKit, { lang: "de" }).body, "Dana ist der Gruppe beigetreten");
});
