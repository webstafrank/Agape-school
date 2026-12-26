import { apiErrors } from "@/content/errors";
import { ApiError } from "@/lib/api";

export type ErrorKind = "session" | "forbidden" | "offline" | "server" | "other";

/** Turns a failed API call into something a person can act on. */
export function describeError(err: unknown): { kind: ErrorKind; message: string; canRetry: boolean } {
  if (err instanceof ApiError) {
    if (err.status === 401) return { kind: "session", message: apiErrors.sessionEnded, canRetry: false };
    if (err.status === 403) return { kind: "forbidden", message: apiErrors.forbidden, canRetry: false };
    if (err.status >= 500) return { kind: "server", message: apiErrors.server, canRetry: true };
    return { kind: "other", message: apiErrors.generic, canRetry: true };
  }
  // fetch() rejects with a TypeError when the network is down or the server is unreachable.
  if (err instanceof TypeError) return { kind: "offline", message: apiErrors.offline, canRetry: true };
  return { kind: "other", message: apiErrors.generic, canRetry: true };
}

/**
 * Field-keyed messages from a 400, e.g. { name: "A fee item called ... already exists." }.
 * Empty for anything that is not a 400 with a JSON body.
 */
export function fieldMessages(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.data || typeof err.data !== "object") return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(err.data as Record<string, unknown>)) {
    const msg = [v].flat().filter((m): m is string => typeof m === "string").join(" ");
    if (msg) out[k] = msg;
  }
  return out;
}

/**
 * Message for a failed action (save, post, approve…): the server's own
 * explanation when it gave one (validation / permission), otherwise what
 * went wrong in plain words, otherwise `fallback`.
 */
export function actionError(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status < 500 && err.status !== 401 && err.data && typeof err.data === "object") {
    const msgs = Object.values(err.data as Record<string, unknown>)
      .flat()
      .filter((m): m is string => typeof m === "string");
    if (msgs.length) return msgs.join(" ");
  }
  const { kind, message } = describeError(err);
  return kind === "other" ? fallback : message;
}

/**
 * Messages for the rows of a refused table save, by row position: { 1: "Score must be 0 to 100." }.
 * `data[field]` is an object keyed by position with valid rows left out (DRF 3.18+), or a list with
 * {} for valid rows (before that; the API and this site deploy separately, so both are read).
 */
export function rowMessages(err: unknown, field: string): Record<number, string> {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.data || typeof err.data !== "object") return {};
  const rows = (err.data as Record<string, unknown>)[field];
  if (!rows || typeof rows !== "object") return {};
  const out: Record<number, string> = {};
  for (const [position, fields] of Object.entries(rows)) {
    // Not a row: a message about the whole table, e.g. ["This list may not be empty."].
    if (!/^\d+$/.test(position) || !fields || typeof fields !== "object") continue;
    const msg = Object.values(fields as Record<string, unknown>)
      .flat()
      .filter((m): m is string => typeof m === "string")
      .join(" ");
    if (msg) out[Number(position)] = msg;
  }
  return out;
}
