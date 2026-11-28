import { conceptOf, DEFAULT_OBJECT, objectUrl } from "../pictures/objects";
import { boop } from "../platform/play";

/**
 * One of the objects that stand for expenses. Tap it and it wobbles: it's a thing, not a label. `id` is a
 * concept ("coffee", or an old Fluent id), in one of its variants. Up to 48 px it's the 128 px file (crisp
 * on a 3× screen at list size), bigger the 256; that one is kept the first time it's seen, so the very
 * first time it's wanted with no network it falls back to the 128. With no network in the app's very
 * first minute it may not be on the device at all; then there's a gap, not a broken image.
 */
export function Thing({ id, variant = 0, size = 40, still }: { id: string; variant?: number; size?: number; still?: boolean }) {
  const concept = conceptOf(id) ?? DEFAULT_OBJECT;
  const picture = { concept, variant };
  const small = objectUrl(picture, 128);
  const src = size > 48 ? objectUrl(picture, 256) : small;
  return (
    <img
      className="thing"
      src={src}
      width={size}
      height={size}
      alt=""
      draggable={false}
      decoding="async"
      data-object={concept}
      data-variant={variant || undefined}
      data-fluent={src.includes("/v1/") ? undefined : ""}
      onError={(e) => (e.currentTarget.src.endsWith(".256.webp") ? (e.currentTarget.src = small) : (e.currentTarget.style.visibility = "hidden"))}
      onLoad={(e) => (e.currentTarget.style.visibility = "")}
      onPointerDown={still ? undefined : (e) => boop(e.currentTarget)}
    />
  );
}
