import { lastName, onSpacesChanged, openSpace, peekSpace, store } from "@peetzweg/spaces-kit/client";
import { cleanName } from "@peetzweg/spaces-kit/protocol";
import { groupReducer } from "../core/index.ts";
import { animalsOn, isAnimal, lastAnimal, rememberAnimal, type Animal } from "./animals";
import { changesFor } from "./identity";

/**
 * In this app you are one person: one name (and, with the experiment on, one animal) in every group.
 * The kit doesn't ask for that, and other apps on it may want the opposite; a name is kept per space,
 * and this is the app keeping them the same.
 *
 * - Renaming yourself anywhere (Settings, or inside a group) renames you in every group you're in.
 *   Each group gets its own op, queued like any other, so it works with no connection.
 * - Groups you only watch, have left or were removed from are left alone.
 * - When the app starts, and when a group is joined, the groups are looked through once: one that
 *   still has another name gets the current one. If the newest rename was made on another of your
 *   devices, that one is the current name, and this device takes it over instead of undoing it.
 */
const NAME_AT = "split.name.at";
const ANIMAL_AT = "split.animal.at";
const read = (key: string) => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};
const write = (key: string, at: number) => {
  try {
    localStorage.setItem(key, String(at));
  } catch {
    // Private mode: until the page is closed.
  }
};

/** Every group this device is a member of, as it stands on this device, unsent changes included. */
async function mine() {
  const spaces = (await store.spaces()).filter((s) => s.me && !s.denied && !s.viewToken);
  const groups = await Promise.all(spaces.map(async (space) => ({ space, peek: await peekSpace(space.id, groupReducer) })));
  return groups.flatMap(({ space, peek }) => {
    const me = peek?.members.find((m) => m.id === space.me);
    return peek && me?.status === "active" ? [{ id: space.id, me, state: peek.state }] : [];
  });
}

let running: Promise<void> = Promise.resolve();
/** One at a time: two passes at once would each send the same rename. */
const queued = (work: () => Promise<void>) => (running = running.then(work, work).catch(() => {}));

async function spread() {
  const name = lastName.get();
  const animal = animalsOn() ? lastAnimal() : undefined;
  for (const group of await mine()) {
    const changes = changesFor(group, name, animal);
    const client = changes.length ? openSpace(group.id, groupReducer) : undefined;
    for (const { kind, body } of changes) await client!.dispatch(kind, body);
  }
}

/** Your name, everywhere: kept as the server will keep it, so the two always compare equal. */
export function setMyName(name: string) {
  const next = cleanName(name);
  if (!next) return running;
  lastName.set(next);
  write(NAME_AT, Date.now());
  // (Stamped again once the renames exist: they are this device's own, and not news from another one.)
  return queued(spread).then(() => write(NAME_AT, Date.now()));
}

/** Your animal, everywhere. */
export function setMyAnimal(animal: Animal) {
  rememberAnimal(animal);
  write(ANIMAL_AT, Date.now());
  return queued(spread).then(() => write(ANIMAL_AT, Date.now()));
}

/** Look through the groups once and bring them in line. Quietly: nothing is asked and nothing is said. */
export function reconcile() {
  return queued(async () => {
    const groups = await mine();
    // The newest rename of yourself that any group knows of. Newer than this device's own: it was made on another one.
    let newest = { at: read(NAME_AT), name: "" };
    let animal = { at: read(ANIMAL_AT), id: "" };
    for (const { me, state } of groups) {
      for (const a of state.activity) if (a.type === "member.name" && a.by === me.id && (a.memberId ?? a.by) === me.id && a.at > newest.at) newest = { at: a.at, name: a.name };
      const at = state.avatarAt?.[me.id] ?? 0;
      const id = state.avatars[me.id];
      if (id && at > animal.at) animal = { at, id };
    }
    if (cleanName(newest.name)) (lastName.set(cleanName(newest.name)), write(NAME_AT, newest.at));
    if (isAnimal(animal.id)) (rememberAnimal(animal.id), write(ANIMAL_AT, animal.at));
    await spread();
  });
}

// At the start, when the app is come back to, and when the groups on this device change (one was joined).
let timer: ReturnType<typeof setTimeout> | undefined;
const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void reconcile(), 400);
};
soon();
onSpacesChanged(soon);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && soon());
