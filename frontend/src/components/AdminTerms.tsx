"use client";

import { useState, type FormEvent } from "react";
import { adminPortal } from "@/content/portal";
import { adminApi, type Term } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { fieldCellClass, fieldClass, hintClass, labelClass, panelClass, primaryButton, secondaryButton } from "@/lib/styles";
import { actionError } from "@/lib/errors";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";

const copy = adminPortal.terms;
const load = () => adminApi.terms();


export function AdminTerms() {
  const state = useApi(load);
  const [message, setMessage] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setMessage(null);
      state.reload();
    } catch (err) {
      setMessage(actionError(err, copy.failed));
    }
  }

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    void run(async () => {
      await adminApi.createTerm({
        year: Number(fd.get("year")),
        name: String(fd.get("name")),
        start_date: String(fd.get("start_date")),
        end_date: String(fd.get("end_date")),
        is_current: fd.get("is_current") === "on",
      });
      form.reset();
    });
  }

  function togglePublish(t: Term) {
    if (window.confirm(t.results_published ? copy.confirmUnpublish : copy.confirmPublish)) {
      void run(() => adminApi.updateTerm(t.id, { results_published: !t.results_published }));
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section aria-labelledby="add-term-heading" className={`${panelClass} h-fit`}>
        <h2 id="add-term-heading" className="text-2xl font-bold">{copy.addTitle}</h2>
        <form onSubmit={onCreate} className="mt-4 space-y-4">
          {/* One field per row at every width: the form sits in a narrow column beside the term
              list, where two date pickers side by side were cramped (141px inputs at 1280). */}
          <div className="grid gap-4">
            <div className={fieldCellClass}>
              <label htmlFor="term-year" className={labelClass}>{copy.year}</label>
              <p id="term-year-hint" className={hintClass}>{copy.yearHint}</p>
              <input id="term-year" aria-describedby="term-year-hint" name="year" type="number" required min={2000} max={2100} defaultValue={new Date().getFullYear()} className={fieldClass} />
            </div>
            <div className={fieldCellClass}>
              <label htmlFor="term-name" className={labelClass}>{copy.name}</label>
              <p id="term-name-hint" className={hintClass}>{copy.nameHint}</p>
              <select id="term-name" aria-describedby="term-name-hint" name="name" className={fieldClass}>
                {Object.entries(copy.termNames).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div className={fieldCellClass}>
              <label htmlFor="term-start" className={labelClass}>{copy.start}</label>
              <p id="term-start-hint" className={hintClass}>{copy.startHint}</p>
              <input id="term-start" aria-describedby="term-start-hint" name="start_date" type="date" required className={fieldClass} />
            </div>
            <div className={fieldCellClass}>
              <label htmlFor="term-end" className={labelClass}>{copy.end}</label>
              <p id="term-end-hint" className={hintClass}>{copy.endHint}</p>
              <input id="term-end" aria-describedby="term-end-hint" name="end_date" type="date" required className={fieldClass} />
            </div>
          </div>
          <label className="flex items-center gap-2 font-semibold text-primary-900">
            <input type="checkbox" name="is_current" className="h-4 w-4" /> {copy.makeCurrent}
          </label>
          <button type="submit" className={primaryButton}>{copy.create}</button>
        </form>
      </section>

      <section aria-label={copy.title}>
        {message && <p role="alert" className="mb-4 font-semibold text-accent-800">{message}</p>}
        <AsyncView state={state} reload={state.reload}>
          {(terms) =>
            terms.length === 0 ? (
              <EmptyState>{copy.empty}</EmptyState>
            ) : (
              <ul className="space-y-4">
                {terms.map((t) => (
                  <li key={t.id} className={`rounded-2xl border bg-surface p-5 ${t.is_current ? "border-accent-400 ring-1 ring-accent-400" : "border-surface-border"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-lg font-bold">{t.label}</h3>
                      {t.is_current && (
                        <span className="rounded-full bg-accent-400 px-3 py-0.5 text-xs font-bold text-primary-950">{copy.current}</span>
                      )}
                    </div>
                    <p className="text-sm text-ink-muted">{formatDate(t.start_date)} – {formatDate(t.end_date)}</p>
                    <p className={`mt-2 text-sm font-semibold ${t.results_published ? "text-primary-800" : "text-accent-800"}`}>
                      {t.results_published ? copy.published : copy.notPublished}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => togglePublish(t)} className={secondaryButton}>
                        {t.results_published ? copy.unpublish : copy.publish}<span className="sr-only">: {t.label}</span>
                      </button>
                      {!t.is_current && (
                        <button type="button" onClick={() => void run(() => adminApi.updateTerm(t.id, { is_current: true }))} className={secondaryButton}>
                          {copy.setCurrent}<span className="sr-only">: {t.label}</span>
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </AsyncView>
      </section>
    </div>
  );
}
