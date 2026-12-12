// Links for another member, and links the group won't make (spaces-kit 1.1.0): the app's own server and
// the kit's client on devices of their own, in one Node process. Until 1.1.0 a device link from any member
// made the device that opened it that member, and dropped the key it had: an owner's too.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE, Sock, device, key, serve, until } from "spaces-kit/testing";
import { groupReducer } from "../src/core/index.ts";
import { setLanguage } from "../src/i18n/index.tsx";
import { otherMemberText, refusal } from "../src/ui/refusals.ts";
import { REASONS } from "../src/view/rejected.ts";
import { ExpenseGroup } from "./index.ts";

serve(ExpenseGroup as never);

const errorOf = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as Error & { status?: number });

/** Olivia's group on her own device (she runs it), and Bob, an editor, on his. */
async function group() {
  const olivia = await device();
  const local = await olivia.createLocalSpace("Trip", { info: { currency: "EUR" }, name: "Olivia" });
  await olivia.publishSpace(local.id, "Olivia");
  const mine = (await olivia.store.space(local.id))!;
  const bob = await device();
  const { url } = await olivia.createInvite(local.id, { role: "editor", kind: "personal" });
  await bob.joinSpace(url, "Bob");
  return { id: local.id, olivia, bob, mine };
}

/** Olivia still runs the group from this device: the key she had, and only the owner may hand it over. */
async function stillOwner(olivia: Awaited<ReturnType<typeof device>>, id: string, before: { me?: string; key?: string }) {
  const after = (await olivia.store.space(id))!;
  assert.deepEqual([after.me, after.key, after.role], [before.me, before.key, "owner"]);
  assert.equal((await olivia.api.invite(id, "admin")).invite.role, "admin", "only the owner can make admins");
}

test("a second member's device link, opened on the owner's device: refused, and she still runs the group", async () => {
  setLanguage("en");
  const { id, olivia, bob, mine } = await group();
  const made = await bob.createTransferLink({ spaceId: id });
  const token = made.url.split("#")[1]!.split(".")[1]!;
  const link = `${BASE}/join/${id}#${token}`;
  // What the join screen reads: she's in as herself, and the link is for Bob.
  const preview = (await olivia.inspectLink(link)).preview!;
  assert.deepEqual([preview.member?.role, preview.invite?.kind, preview.invite?.memberId !== preview.member?.id], ["owner", "device", true]);
  // Pressing the button anyway (and asking to switch, too) changes nothing.
  for (const opts of [undefined, { switchMember: true }]) {
    const e = await errorOf(olivia.joinSpace(link, "Olivia", opts));
    assert.ok(olivia.isOtherMember(e), String(e));
    assert.equal(e.member.name, "Olivia");
  }
  await stillOwner(olivia, id, mine);
  // The same link as a transfer link (pasted, or opened as /transfer): refused, said with the group's name.
  const result = await olivia.acceptTransfer(made.url);
  assert.deepEqual([result.added, result.failed, result.otherMember], [0, 1, [id]]);
  assert.equal(otherMemberText(result.otherMember, await olivia.store.spaces()), "This link is for another member of “Trip”. You're already in it, and nothing changed there. A link like this only works for the person who made it.");
  await stillOwner(olivia, id, mine);
  // And it still works for whom it was made: Bob's other device.
  const bobsPhone = await device();
  assert.equal((await bobsPhone.acceptTransfer(made.url)).added, 1);
  setLanguage("auto");
});

test("a claim link for someone else: switching works for a member who asks, never for the owner", async () => {
  const { id, olivia, bob, mine } = await group();
  // Olivia added Carol by name; Carol joined with a group link as a second person, "Caro".
  const carolId = await olivia.openSpace(id, groupReducer).dispatch("member.add", { name: "Carol" });
  const caro = await device();
  await caro.joinSpace((await bob.createInvite(id, { role: "editor", kind: "group" })).url, "Caro");
  const claim = (await until(() => bob.createInvite(id, { role: "editor", kind: "personal", memberId: carolId }).catch(() => undefined)))!;
  // Without asking: refused, as for any link for another member.
  assert.ok(caro.isOtherMember(await errorOf(caro.joinSpace(claim.url, "Carol"))));
  // The owner, asking: refused before anything is sent ("hand the group over first"), and she still runs it.
  const owners = await errorOf(olivia.joinSpace(claim.url, "Carol", { switchMember: true }));
  assert.match(String(owners?.message), /hand the space over first/);
  await stillOwner(olivia, id, mine);
  // Caro, asking: she is Carol on this device from now on.
  await caro.joinSpace(claim.url, "Carol", { switchMember: true });
  assert.equal((await caro.store.space(id))!.me, carolId);
});

test("a refused invite says why in its own words, not that a new group can be shared in a few minutes", async () => {
  setLanguage("en");
  const { id, bob } = await group();
  for (let i = 0; i < 20; i++) await bob.createInvite(id, { role: "editor", kind: "personal" });
  const e = await errorOf(bob.createInvite(id, { role: "editor", kind: "personal" }));
  assert.equal(e?.status, 409);
  assert.equal(bob.isCreateLimit(e), undefined, "not the limit on new groups");
  assert.equal(refusal(e), "You have 20 links that work, the most one person can have. Turn one off under Links that work, or wait until one is used or runs out.");
  // A device link is never refused for how many there are.
  assert.ok((await bob.createTransferLink({ spaceId: id })).url);
  setLanguage("auto");
});

test("the kit's own refusals of a change have a message of the app's: renaming yourself too often", async () => {
  const { id, bob } = await group();
  const auth = (await bob.store.space(id))!;
  const sock = await Sock.open(id, key({ memberId: auth.me!, key: auth.key! }));
  let reason: string | undefined;
  for (let i = 0; i < 21 && !reason; i++) reason = (await sock!.push("member.name", { name: `Bob ${i}` })).reason;
  assert.ok(reason && REASONS[reason] === "reason.renames", reason);
});
