import { createStore, useStore } from "../store";

/**
 * An experiment, behind a switch: an animal for each person in place of their initials. Twenty of
 * Microsoft's Fluent 3D emoji (MIT, 48 KB together), each on a soft colour taken from the animal.
 *
 * - The switch is this device's: `initials` (the default) or `animals`. It's in Settings → About, after
 *   holding the app's icon (with the build), and `?avatars=animals` / `?avatars=initials` sets it too.
 * - What someone picked is the group's: an `avatar.set` op (src/core/ops.ts), so everyone with the
 *   switch on sees the same fox. Whoever hasn't picked gets one from their id, the same on every device.
 */
export const ANIMALS = [
  ["fox", "#fbd9b8"],
  ["wolf", "#d9dde3"],
  ["chick", "#fbeeae"],
  ["frog", "#cdeab3"],
  ["panda", "#e4e4ea"],
  ["octopus", "#f6d0de"],
  ["bear", "#e6d0bb"],
  ["koala", "#d8dce4"],
  ["tiger-face", "#fbdcaa"],
  ["lion", "#f8dea4"],
  ["monkey-face", "#e8cdbb"],
  ["pig-face", "#f9cfda"],
  ["rabbit-face", "#ece4ee"],
  ["owl", "#e5d3bd"],
  ["penguin", "#d6d4ee"],
  ["turtle", "#cbe7c6"],
  ["hedgehog", "#e6d6c6"],
  ["otter", "#ddccba"],
  ["sloth", "#e3d7c3"],
  ["unicorn", "#e7daf6"],
] as const;

export type Animal = (typeof ANIMALS)[number][0];
const colours = new Map<string, string>(ANIMALS);
export const isAnimal = (id: unknown): id is Animal => typeof id === "string" && colours.has(id);
export const animalColour = (id: string) => colours.get(id) ?? "transparent";
export const animalUrl = (id: string) => `/animals/${id}.webp`;

/** The animal of someone who hasn't picked one: always the same for the same person. (FNV-1a over the id.) */
export function animalFor(memberId: string): Animal {
  let h = 0x811c9dc5;
  for (let i = 0; i < memberId.length; i++) h = Math.imul(h ^ memberId.charCodeAt(i), 0x01000193) >>> 0;
  return ANIMALS[h % ANIMALS.length]![0];
}

const STYLE = "split.avatars";
const LAST = "split.animal";
const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: until the page is closed.
  }
};

const asked = new URLSearchParams(location.search).get("avatars");
if (asked === "animals" || asked === "initials") write(STYLE, asked);
const state = createStore({ animals: read(STYLE) === "animals" });

export const useAnimals = () => useStore(state, (s) => s.animals);
export const animalsOn = () => state.get().animals;
export function setAnimals(on: boolean) {
  write(STYLE, on ? "animals" : "initials");
  state.set({ animals: on });
}

/** The animal this person picked last, in any group: what a new group starts them with. */
export const lastAnimal = (): Animal | undefined => {
  const id = read(LAST);
  return isAnimal(id) ? id : undefined;
};
export const rememberAnimal = (id: Animal) => write(LAST, id);
