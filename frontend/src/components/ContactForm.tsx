"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { profilePage } from "@/content/portal";
import { ApiError, PHONE_PATTERN, updateMyContact } from "@/lib/api";
import { actionError } from "@/lib/errors";
import { fieldClass, labelClass } from "@/lib/styles";

const copy = profilePage.contact;
const PHONE = new RegExp(`^${PHONE_PATTERN}$`);
// Deliberately loose: the server's EmailField is the real check; this only catches typos early.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Field = "email" | "phone";
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;
type Status = { kind: "idle" | "saving" | "done" | "error"; message?: string };

/** Trimmed, with runs of spaces collapsed: the same clean-up the server does. */
const tidy = (v: Values): Values => ({ email: v.email.trim(), phone: v.phone.split(/\s+/).filter(Boolean).join(" ") });

function clientErrors(v: Values): Errors {
  const out: Errors = {};
  if (v.email && !EMAIL.test(v.email)) out.email = copy.badEmail;
  if (v.phone && !PHONE.test(v.phone)) out.phone = copy.badPhone;
  return out;
}

function serverErrors(err: unknown): Errors | null {
  if (!(err instanceof ApiError) || err.status !== 400 || !err.data || typeof err.data !== "object") return null;
  const data = err.data as Record<string, string[] | undefined>;
  const out: Errors = {};
  if (data.email?.length) out.email = data.email.join(" ");
  if (data.phone?.length) out.phone = data.phone.join(" ");
  return Object.keys(out).length ? out : null;
}

/**
 * Staff and admins: view and change their own email and phone (PATCH /api/school/me/).
 * Only changed fields are sent. `onSaved` lets the page refresh its copy of the profile.
 */
export function ContactForm(props: { email: string; phone: string; onSaved: () => void }) {
  const { onSaved } = props;
  const id = useId();
  // What the server returned from the last save, shown at once (the page's profile reloads behind it).
  const [saved, setSaved] = useState<Values | null>(null);
  const email = saved?.email ?? props.email;
  const phone = saved?.phone ?? props.phone;
  const editButton = useRef<HTMLButtonElement>(null);
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Values>({ email, phone });
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  // Focus moves in the same step as the render (flushSync), never a frame later: a late
  // move took the field away from someone already typing, so a phone number typed right
  // after opening the form ended up in the email box.
  function startEditing() {
    flushSync(() => {
      setValues({ email, phone });
      setErrors({});
      setStatus({ kind: "idle" });
      setEditing(true);
    });
    inputs.current.email?.focus();
  }

  function stopEditing(next: Status = { kind: "idle" }, nowSaved?: Values) {
    flushSync(() => {
      if (nowSaved) setSaved(nowSaved);
      setEditing(false);
      setStatus(next);
    });
    editButton.current?.focus();
  }

  /** Show field errors and move focus to the first one, so it is heard and can be fixed at once. */
  function showErrors(found: Errors) {
    flushSync(() => setErrors(found));
    const first = (["email", "phone"] as const).find((f) => found[f]);
    if (first) inputs.current[first]?.focus();
  }

  function set(field: Field, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = tidy(values);
    const invalid = clientErrors(clean);
    showErrors(invalid);
    if (Object.keys(invalid).length) return;

    const changed: Partial<Values> = {};
    if (clean.email !== email) changed.email = clean.email;
    if (clean.phone !== phone) changed.phone = clean.phone;
    if (Object.keys(changed).length === 0) {
      stopEditing({ kind: "done", message: copy.unchanged });
      return;
    }

    setStatus({ kind: "saving" });
    try {
      const profile = await updateMyContact(changed);
      const details = profile.details as { phone?: string } | undefined;
      onSaved();
      stopEditing({ kind: "done", message: copy.saved }, { email: profile.email ?? "", phone: details?.phone ?? "" });
    } catch (err) {
      const fields = serverErrors(err);
      if (fields) {
        showErrors(fields);
        setStatus({ kind: "idle" });
      } else {
        setStatus({ kind: "error", message: actionError(err, copy.failed) });
      }
    }
  }

  const message = (
    <p
      className={`font-semibold not-empty:mt-3 ${status.kind === "error" ? "text-accent-800" : "text-primary-800"}`}
      role="status"
      aria-live="polite"
    >
      {status.kind === "done" || status.kind === "error" ? status.message : ""}
    </p>
  );

  const view = (
      <div>
        <dl className="divide-y divide-surface-border">
          {(
            [
              ["email", copy.email, email],
              ["phone", copy.phone, phone],
            ] as const
          ).map(([key, label, value]) => (
            <div key={key} className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
              <dt className="text-sm font-bold text-primary-900">{label}</dt>
              <dd className="break-words text-ink">{value || <span className="text-ink-muted">{profilePage.notSet}</span>}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            ref={editButton}
            type="button"
            onClick={startEditing}
            className="self-start rounded-full border border-primary-300 bg-surface px-6 py-2.5 font-bold text-primary-800 hover:bg-primary-50"
          >
            {copy.edit}
          </button>
        </div>
      </div>
  );

  const field = (name: Field, label: string, input: { type: string; autoComplete: string; inputMode?: "tel" | "email" }, hint?: string) => {
    const inputId = `${id}-${name}`;
    const error = errors[name];
    const describedBy = [hint && `${inputId}-hint`, error && `${inputId}-error`].filter(Boolean).join(" ") || undefined;
    return (
      <div>
        <label htmlFor={inputId} className={labelClass}>
          {label}
        </label>
        {hint && (
          <p id={`${inputId}-hint`} className="mt-1 text-sm text-ink-muted">
            {hint}
          </p>
        )}
        <input
          ref={(el) => {
            inputs.current[name] = el;
          }}
          id={inputId}
          name={name}
          {...input}
          value={values[name]}
          onChange={(e) => set(name, e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={fieldClass}
        />
        {error && (
          <p id={`${inputId}-error`} className="mt-1 text-sm font-semibold text-accent-800">
            {error}
          </p>
        )}
      </div>
    );
  };

  const form = (
    // method="post": a submit before hydration must never put details in the URL.
    <form onSubmit={onSubmit} method="post" noValidate aria-label={copy.title} className="space-y-5">
      {field("email", copy.email, { type: "email", autoComplete: "email", inputMode: "email" }, copy.emailHint)}
      {field("phone", copy.phone, { type: "tel", autoComplete: "tel", inputMode: "tel" }, copy.phoneHint)}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={status.kind === "saving"}
          className="rounded-full bg-primary-800 px-8 py-3 font-bold text-ink-inverse transition-colors hover:bg-primary-700 disabled:cursor-wait disabled:opacity-70"
        >
          {status.kind === "saving" ? copy.saving : copy.save}
        </button>
        <button
          type="button"
          onClick={() => stopEditing()}
          disabled={status.kind === "saving"}
          className="rounded-full border border-primary-300 px-6 py-2.5 font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-70"
        >
          {copy.cancel}
        </button>
      </div>
    </form>
  );

  return (
    <div>
      {editing ? form : view}
      {message}
    </div>
  );
}
