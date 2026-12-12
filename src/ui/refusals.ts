import { store, type ApiError, type LocalSpace } from "spaces-kit/client";
import { list, t } from "../i18n";

/*
 * What the server says when it won't make a link, or won't let someone in, in the reader's language
 * (spaces-kit 1.1.0, docs/protocol.md "Links: how many" and "A full space, and renames"). Anything else
 * is left to the caller, which shows the server's own sentence as before.
 */

/** A refused link or join, said plainly; undefined for anything that isn't one of these. */
export function refusal(e: unknown): string | undefined {
  const { status, message = "" } = (e ?? {}) as ApiError;
  const n = Number(/(\d+) links/.exec(message)?.[1] ?? 20);
  if (status === 409 && /^you have \d+ links/.test(message)) return t("error.linksMine", { n });
  if (status === 409 && /^this space has \d+ links/.test(message)) return t("error.linksGroup", { n });
  if (status === 429) return t("error.tooFast");
  if (status === 403 && message === "this space is full") return t("error.full");
  return undefined;
}

/**
 * The groups a transfer link was refused for because this device is in them as someone else
 * (`acceptTransfer`'s `otherMember`), named so it's clear which; undefined when there are none.
 */
export function otherMemberText(ids: readonly string[], spaces: readonly Pick<LocalSpace, "id" | "title">[]): string | undefined {
  if (!ids.length) return undefined;
  const groups = list(ids.map((id) => `“${spaces.find((s) => s.id === id)?.title || t("people.thisGroup")}”`));
  return t("arrive.other", { groups, n: ids.length });
}

/** A transfer's result, with the sentence for the groups it was refused for (`other`), if any. */
export async function withOther<T extends { otherMember: string[] }>(result: T): Promise<T & { other?: string }> {
  const other = otherMemberText(result.otherMember, result.otherMember.length ? await store.spaces() : []);
  return other ? { ...result, other } : result;
}
