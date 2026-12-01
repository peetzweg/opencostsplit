import type { Language } from "../site.config.ts";
import { COSTS, en, type Copy } from "./en.ts";

/** Each language's words. A new one: copy en.ts, translate, add it here and to SITE.languages. */
export const COPY: Record<Language, Copy> = { en };
export const COSTS_BY_LANG: Record<Language, typeof COSTS> = { en: COSTS };
export type { Copy };
