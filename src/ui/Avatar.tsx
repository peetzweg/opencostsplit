import { ANIMALS, animalColour, animalUrl, type Animal } from "../identity/animals";
import { boop } from "../platform/play";

/**
 * A circle with someone's initials (`group.face`). Black and white, like everything that isn't an
 * object. With the animal experiment switched on it's their animal instead, on the animal's own soft colour.
 * `hollow`: someone who was added by name and hasn't joined yet, on the one screen where that matters: a
 * dashed ring with nothing in it but the letters. (An animal is picked by its person, so there's none yet.)
 */
export function Avatar({ text, animal, size = 40, hollow }: { text: string; animal?: string; size?: number; hollow?: boolean }) {
  if (animal && !hollow)
    return (
      <span className="avatar" data-animal={animal} style={{ width: size, height: size, ["--animal" as string]: animalColour(animal) }} aria-hidden="true">
        <img src={animalUrl(animal)} width={Math.round(size * 0.74)} height={Math.round(size * 0.74)} alt="" draggable={false} />
      </span>
    );
  // Two letters fit comfortably; a third (two people with the same initials) or an emoji gets a little less room each.
  const scale = [...text].length > 2 ? 0.32 : 0.38;
  return (
    <span className="avatar" data-hollow={hollow ? "" : undefined} style={{ width: size, height: size, fontSize: Math.round(size * scale) }} aria-hidden="true">
      {text}
    </span>
  );
}

/** The animals to choose from: tap one and it's yours. */
export function AnimalPicker({ value, onChange, label }: { value?: string; onChange: (animal: Animal) => void; label: string }) {
  return (
    <ul className="animals" role="radiogroup" aria-label={label}>
      {ANIMALS.map(([id]) => (
        <li key={id}>
          <button type="button" role="radio" aria-checked={id === value} aria-label={id.replace(/-face$/, "")} onClick={(e) => (onChange(id), boop(e.currentTarget.firstElementChild, "scale(1.18) rotate(-6deg)"))}>
            <Avatar text="" animal={id} size={48} />
          </button>
        </li>
      ))}
    </ul>
  );
}
