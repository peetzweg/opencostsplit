// One name in every group (src/identity/me.ts): what's sent to a group, and that sending it settles the matter.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMemberOp, cleanName, type Member } from "@peetzweg/spaces-kit/protocol";
import { changesFor } from "./identity.ts";

const me = (name: string): Member => ({ id: "me-000001", name, role: "editor", status: "active", joinedAt: 0 });
const group = (name: string, avatars: Record<string, string> = {}) => ({ me: me(name), state: { avatars } });

test("a name the server tidied is the same name: nothing is sent", () => {
  assert.deepEqual(changesFor(group("Anna Maria"), "Anna  Maria"), []);
  assert.deepEqual(changesFor(group("Zoë"), "Zoë"), [], "decomposed and composed are one name");
  assert.deepEqual(changesFor(group(" Anna "), "Anna"), []);
});

test("a rename goes out once: after the server has it, the next pass sends nothing", () => {
  const typed = "  Anna \u0000 Maria‮ ";
  const first = changesFor(group("Anna"), typed);
  assert.equal(first.length, 1);
  const op = { id: "op-000001", kind: first[0]!.kind, body: first[0]!.body, at: 0 };
  // What the server stores, and what this device shows before it hears back, are the same.
  const after = applyMemberOp([me("Anna")], op, "me-000001")[0]!;
  assert.equal(after.name, cleanName(typed));
  assert.deepEqual(changesFor(group(after.name), typed), []);
});

test("the animal is sent where it differs, and only with the experiment on", () => {
  assert.deepEqual(changesFor(group("Anna", { "me-000001": "fox" }), "Anna", "owl"), [{ kind: "avatar.set", body: { animal: "owl" } }]);
  assert.deepEqual(changesFor(group("Anna", { "me-000001": "owl" }), "Anna", "owl"), []);
  assert.deepEqual(changesFor(group("Anna", { "me-000001": "fox" }), "Anna"), []);
});
