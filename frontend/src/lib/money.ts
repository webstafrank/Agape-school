/**
 * Money in Kenyan shillings, done in integer cents.
 *
 * The API sends and accepts decimal strings ("18500.00"). Floats can't hold most
 * decimal fractions exactly (0.1 + 0.2 !== 0.3), so amounts are never turned into
 * floats here: strings are parsed digit by digit into whole cents, added as
 * integers, and formatted back by integer division. The largest amount the API
 * allows is 10 integer digits (12 with totals), so cents stay far below
 * Number.MAX_SAFE_INTEGER (9 * 10^15) even when hundreds of invoices are summed.
 */

/** Integer number of cents. Never a fraction. */
export type Cents = number;

/** Most integer digits a typed amount may have (DecimalField(12, 2) on the backend). */
export const MAX_INTEGER_DIGITS = 10;

const API_DECIMAL = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** "18500.00" -> 1850000, "-250.5" -> -25050. Throws on anything that isn't a plain decimal. */
export function toCents(amount: string): Cents {
  const m = API_DECIMAL.exec(amount.trim());
  if (!m) throw new Error(`Not a money amount: "${amount}"`);
  const [, minus, whole, frac = ""] = m;
  const cents = parseInt(whole, 10) * 100 + parseInt(frac.padEnd(2, "0"), 10);
  if (!Number.isSafeInteger(cents)) throw new Error(`Amount too large to add exactly: "${amount}"`);
  return minus && cents !== 0 ? -cents : cents;
}

/** Adds amounts exactly. Accepts API strings or cents. */
export function sumCents(amounts: (string | Cents)[]): Cents {
  return amounts.reduce<Cents>((total, a) => total + (typeof a === "number" ? a : toCents(a)), 0);
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 1850000 -> "18,500.00" (no currency). */
export function formatPlain(cents: Cents): string {
  if (!Number.isSafeInteger(cents)) throw new Error(`Not a whole number of cents: ${cents}`);
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${cents < 0 ? "-" : ""}${groupThousands(String(whole))}.${String(frac).padStart(2, "0")}`;
}

/** 1850000 -> "KES 18,500.00"; -50000 -> "-KES 500.00". */
export function formatCents(cents: Cents): string {
  const plain = formatPlain(cents);
  return plain.startsWith("-") ? `-KES ${plain.slice(1)}` : `KES ${plain}`;
}

/** "18500.00" -> "KES 18,500.00". */
export function formatMoney(amount: string): string {
  return formatCents(toCents(amount));
}

/** 1850000 -> "18500.00": the exact string the API expects. */
export function centsToApi(cents: Cents): string {
  return formatPlain(cents).replace(/,/g, "");
}

/** What's in an amount box, for editing: 1850000 -> "18,500", 1850050 -> "18,500.50". */
export function centsToInput(cents: Cents): string {
  const plain = formatPlain(cents);
  return plain.endsWith(".00") ? plain.slice(0, -3) : plain;
}

export type MoneyProblem = "format" | "zero" | "decimals" | "tooBig";

export type ParsedMoney =
  | { ok: true; empty: true }
  | { ok: true; empty: false; cents: Cents; api: string }
  | { ok: false; problem: MoneyProblem };

/**
 * Checks a typed amount before it is sent. Accepts "18500", "18,500", "18 500.5",
 * "KES 18,500.00"; a lone comma decimal from a phone keypad ("450,5") counts as a dot.
 * Rejects negatives, zero, more than 2 decimals and more than 10 integer digits.
 * Blank is allowed and reported as `empty` (callers decide what blank means).
 */
export function parseMoney(input: string): ParsedMoney {
  // Any letter case: "KES", "Kes", "KSh", "Ksh.", "ksh".
  let t = input.trim().replace(/^(KES|KSH)\.?\s*/i, "");
  if (t === "") return { ok: true, empty: true };
  // "-5" or "−5": say what is wrong (must be more than 0), not "wrong format".
  if (/^[-−]\s*[\d.,]/.test(t)) return { ok: false, problem: "zero" };
  t = t.replace(/[\s ]/g, "");
  // "450,5" or "450,50": a decimal comma, not a thousands separator.
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
  // Thousands separators must sit every three digits: "18,500" yes, "1,85,00" no.
  if (t.includes(",")) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)) return { ok: false, problem: "format" };
    t = t.replace(/,/g, "");
  }
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[1] === "" && !m[2])) return { ok: false, problem: "format" };
  const whole = m[1].replace(/^0+(?=\d)/, "") || "0";
  const frac = m[2] ?? "";
  if (frac.length > 2) return { ok: false, problem: "decimals" };
  if (whole.length > MAX_INTEGER_DIGITS) return { ok: false, problem: "tooBig" };
  const cents = parseInt(whole, 10) * 100 + parseInt(frac.padEnd(2, "0"), 10);
  if (cents === 0) return { ok: false, problem: "zero" };
  return { ok: true, empty: false, cents, api: centsToApi(cents) };
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion"];

/** 0..99 in words ("" for 0): 45 -> "Forty-Five". */
function underHundred(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

/** 0..999 in words ("" for 0), British style: 105 -> "One Hundred and Five". */
function underThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = underHundred(n % 100);
  if (!hundreds) return rest;
  return `${ONES[hundreds]} Hundred${rest ? ` and ${rest}` : ""}`;
}

/** A whole number below 10^12 in words: 18500 -> "Eighteen Thousand Five Hundred". */
function wholeInWords(n: number): string {
  if (n === 0) return "Zero";
  // British usage, as on Kenyan cheques: a last group under 100 after a bigger one takes "and",
  // so 1,001 is "One Thousand and One", just as 105 is "One Hundred and Five".
  const tail = n % 1000;
  const andTail = n >= 1000 && tail > 0 && tail < 100;
  const groups: string[] = [];
  for (let scale = 0; n > 0; scale++, n = Math.floor(n / 1000)) {
    const chunk = n % 1000;
    if (chunk) groups.unshift(`${underThousand(chunk)}${SCALES[scale] ? ` ${SCALES[scale]}` : ""}`);
  }
  if (andTail) groups[groups.length - 1] = `and ${groups[groups.length - 1]}`;
  return groups.join(" ");
}

/**
 * The amount in words, as printed on a Kenyan receipt or cheque:
 * 1850000 -> "Kenya Shillings Eighteen Thousand Five Hundred Only",
 * 120050 -> "Kenya Shillings One Thousand Two Hundred and Fifty Cents Only".
 * Cents come last, as on a cheque ("... and Fifty Cents Only"); the figures beside the words settle any doubt.
 * Integer arithmetic only. Refuses negatives, fractions of a cent and 13+ integer digits.
 */
export function amountInWords(cents: Cents): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(`Not a payable amount: ${cents}`);
  const whole = Math.floor(cents / 100);
  if (whole >= 1_000_000_000_000) throw new Error(`Amount too large to write out: ${cents}`);
  const frac = cents % 100;
  return `Kenya Shillings ${wholeInWords(whole)}${frac ? ` and ${underHundred(frac)} Cents` : ""} Only`;
}
