/**
 * Which way someone's balance goes. It's the one place in the app where colour means something (the
 * owner, 2026-11-28): red when you owe, green when you're owed, the text's own colour when you're square.
 * The colour never says it alone: an amount that goes one way or the other is written with its minus or
 * its plus (`money(minor, currency, true)`), so it reads the same without the colour.
 */
export type BalanceWay = "owe" | "owed" | "settled";

export const balanceOf = (minor: number): BalanceWay => (minor < 0 ? "owe" : minor > 0 ? "owed" : "settled");
