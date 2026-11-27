import { cleanName, type Member } from "@peetzweg/spaces-kit/protocol";

/**
 * What to send one group so it knows you as you are everywhere else (see `me.ts`): a rename where it has
 * another name for you, your animal where it has another one. Names are compared the way the server
 * stores them (`cleanName`: one space between words, composed Unicode, no control characters), so a
 * name it tidied is the same name and nothing is sent again.
 */
export function changesFor(group: { me: Pick<Member, "name">; state: { avatars: Record<string, string> } } & { me: Pick<Member, "id"> }, name: string, animal?: string) {
  const changes: { kind: "member.name" | "avatar.set"; body: Record<string, string> }[] = [];
  const clean = cleanName(name);
  if (clean && cleanName(group.me.name) !== clean) changes.push({ kind: "member.name", body: { name: clean } });
  if (animal && group.state.avatars[group.me.id] !== animal) changes.push({ kind: "avatar.set", body: { animal } });
  return changes;
}
