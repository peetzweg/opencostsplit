/**
 * What a push notification says, in the app's three languages. Here and not in src/i18n: the service
 * worker writes these, and it shouldn't carry the app's whole dictionary and message formatter for a
 * dozen sentences. Names and amounts come in already written (amounts in the language's own format).
 */
export type PushLang = "en" | "de" | "es";

export interface PushWords {
  someone: string;
  /** Someone added an expense you're in: what it was, the total, and your part of it. */
  expenseShare(author: string, what: string, total: string, share: string): string;
  /** Someone added an expense and says you paid it. */
  expensePaidByYou(author: string, what: string, total: string): string;
  /** An expense the push couldn't carry. */
  expense(author: string): string;
  paidYou(from: string, amount: string): string;
  /** Someone else recorded that `from` paid you. */
  recordedPaidYou(author: string, from: string, amount: string): string;
  /** The one you paid recorded it. */
  recordedYourPayment(author: string, amount: string): string;
  /** A third person recorded that you paid `to`. */
  recordedYourPaymentTo(author: string, to: string, amount: string): string;
  payment(author: string): string;
  joined(name: string): string;
  /** Under the newest line, when the notification stands for more than one thing. */
  more(n: number): string;
}

export const PUSH_WORDS: Record<PushLang, PushWords> = {
  en: {
    someone: "Someone",
    expenseShare: (a, w, total, share) => `${a} added “${w}” (${total}). Your share: ${share}`,
    expensePaidByYou: (a, w, total) => `${a} added “${w}”: you paid ${total}`,
    expense: (a) => `${a} added an expense`,
    paidYou: (from, amount) => `${from} paid you ${amount}`,
    recordedPaidYou: (a, from, amount) => `${a} recorded that ${from} paid you ${amount}`,
    recordedYourPayment: (a, amount) => `${a} recorded your payment of ${amount}`,
    recordedYourPaymentTo: (a, to, amount) => `${a} recorded your payment of ${amount} to ${to}`,
    payment: (a) => `${a} recorded a payment`,
    joined: (name) => `${name} joined the group`,
    more: (n) => `+${n} more`,
  },
  de: {
    someone: "Jemand",
    expenseShare: (a, w, total, share) => `${a} hat „${w}“ eingetragen (${total}). Dein Anteil: ${share}`,
    expensePaidByYou: (a, w, total) => `${a} hat „${w}“ eingetragen: Du hast ${total} bezahlt`,
    expense: (a) => `${a} hat eine Ausgabe eingetragen`,
    paidYou: (from, amount) => `${from} hat dir ${amount} gezahlt`,
    recordedPaidYou: (a, from, amount) => `${a} hat eingetragen, dass ${from} dir ${amount} gezahlt hat`,
    recordedYourPayment: (a, amount) => `${a} hat deine Zahlung über ${amount} eingetragen`,
    recordedYourPaymentTo: (a, to, amount) => `${a} hat deine Zahlung über ${amount} an ${to} eingetragen`,
    payment: (a) => `${a} hat eine Zahlung eingetragen`,
    joined: (name) => `${name} ist der Gruppe beigetreten`,
    more: (n) => `+${n} weitere`,
  },
  es: {
    someone: "Alguien",
    expenseShare: (a, w, total, share) => `${a} añadió «${w}» (${total}). Tu parte: ${share}`,
    expensePaidByYou: (a, w, total) => `${a} añadió «${w}»: pagaste ${total}`,
    expense: (a) => `${a} añadió un gasto`,
    paidYou: (from, amount) => `${from} te pagó ${amount}`,
    recordedPaidYou: (a, from, amount) => `${a} anotó que ${from} te pagó ${amount}`,
    recordedYourPayment: (a, amount) => `${a} anotó tu pago de ${amount}`,
    recordedYourPaymentTo: (a, to, amount) => `${a} anotó tu pago de ${amount} a ${to}`,
    payment: (a) => `${a} anotó un pago`,
    joined: (name) => `${name} se unió al grupo`,
    more: (n) => `+${n} más`,
  },
};

export const pushLang = (value: unknown): PushLang => (value === "de" || value === "es" ? value : "en");
