"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { invoiceList as copy, setupSteps } from "@/content/finance";
import { financeApi, type Invoice, type Term } from "@/lib/api";
import { defaultTerm } from "@/lib/finance";
import { formatCents, formatMoney, sumCents } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { TermPicker } from "./TermPicker";

type StatusFilter = keyof typeof copy.statuses;

const loadTerms = () => financeApi.terms();
const field = "mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm";

/** Invoice list: term from ?term= (else the current term), then class, status and search filters. */
export function InvoiceList() {
  const terms = useApi(loadTerms);
  return (
    <AsyncView state={terms} reload={terms.reload}>
      {(list) => <TermInvoices terms={list} />}
    </AsyncView>
  );
}

function TermInvoices({ terms }: { terms: Term[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const term = defaultTerm(terms, Number(params.get("term")) || null);

  if (!term) return <EmptyState>{setupSteps.noTerm}</EmptyState>;

  return (
    <>
      <div className="mb-4">
        <TermPicker id="invoices-term" terms={terms} value={term.id} onChange={(id) => router.replace(`/portal/bursar/invoices?term=${id}`)} />
      </div>
      <InvoicesFor key={term.id} term={term} />
    </>
  );
}

function InvoicesFor({ term }: { term: Term }) {
  const load = useCallback(() => financeApi.invoices({ term: term.id }), [term.id]);
  const state = useApi(load);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(invoices) => <FilteredInvoices term={term} invoices={invoices} />}
    </AsyncView>
  );
}

function matches(inv: Invoice, q: string) {
  if (!q) return true;
  const needle = q.toLowerCase();
  return (
    inv.student.name.toLowerCase().includes(needle) ||
    inv.student.username.toLowerCase().includes(needle) ||
    inv.number.toLowerCase().includes(needle)
  );
}

function FilteredInvoices({ term, invoices }: { term: Term; invoices: Invoice[] }) {
  const wide = useMediaQuery("(min-width: 768px)", true);
  const router = useRouter();
  const params = useSearchParams();
  // Class and status live in the URL (?class=&status=), so a filtered list can be shared,
  // reloaded or reached with Back. Defaults (all classes, all statuses) are left out of it.
  const rawClass = params.get("class") ?? "";
  // Digits only: Number() would turn "1e3" or " 7 " into a class id.
  const urlClass: number | "" = /^[1-9]\d{0,9}$/.test(rawClass) ? Number(rawClass) : "";
  const rawStatus = params.get("status");
  // Own keys only: `in` would also accept "constructor" or "toString".
  const status: StatusFilter = rawStatus && Object.hasOwn(copy.statuses, rawStatus) ? (rawStatus as StatusFilter) : "all";
  const [query, setQuery] = useState("");

  function setFilters(next: { class?: number | ""; status?: StatusFilter }) {
    const q = new URLSearchParams({ term: String(term.id) });
    const c = next.class !== undefined ? next.class : classId;
    const s = next.status ?? status;
    if (c !== "") q.set("class", String(c));
    if (s !== "all") q.set("status", s);
    router.replace(`/portal/bursar/invoices?${q}`);
  }
  const setClassId = (c: number | "") => setFilters({ class: c });
  const setStatus = (s: StatusFilter) => setFilters({ status: s });

  if (invoices.length === 0) {
    return (
      <EmptyState>
        {copy.noneForTerm(term.label)}{" "}
        <Link href="/portal/bursar/invoices/generate" className="font-bold text-primary-800 underline">
          {copy.generateLink}
        </Link>
      </EmptyState>
    );
  }

  const classes = [...new Map(invoices.map((i) => [i.school_class.id, i.school_class.name])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  // A class id from the URL that has no invoices this term (stale link, other term) means
  // "all classes", so the dropdown and the list never disagree.
  const classId: number | "" = classes.some((c) => c.id === urlClass) ? urlClass : "";
  const q = query.trim();
  const shown = invoices.filter(
    (inv) =>
      (classId === "" || inv.school_class.id === classId) &&
      (status === "all" || (status === "voided") === inv.voided) &&
      matches(inv, q),
  );
  const billed = sumCents(shown.filter((i) => !i.voided).map((i) => i.total));
  const filtered = classId !== "" || status !== "all" || q !== "";

  const statusBadge = (inv: Invoice) => (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
        inv.voided ? "bg-surface-muted text-ink-muted ring-1 ring-surface-border" : "bg-primary-100 text-primary-900"
      }`}
    >
      {inv.voided ? copy.voided : copy.open}
    </span>
  );
  const href = (inv: Invoice) => `/portal/bursar/invoices/${inv.id}`;

  return (
    <>
      <section aria-label={copy.filtersTitle} className="mb-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="invoice-class" className="block text-sm font-bold text-primary-900">{copy.classLabel}</label>
          <select id="invoice-class" value={classId} onChange={(e) => setClassId(e.target.value ? Number(e.target.value) : "")} className={field}>
            <option value="">{copy.allClasses}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="invoice-status" className="block text-sm font-bold text-primary-900">{copy.status}</label>
          <select id="invoice-status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className={field}>
            {(Object.keys(copy.statuses) as StatusFilter[]).map((s) => (
              <option key={s} value={s}>{copy.statuses[s]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="invoice-search" className="block text-sm font-bold text-primary-900">{copy.search}</label>
          <input
            id="invoice-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className={field}
          />
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <p role="status" aria-live="polite" className="font-semibold text-primary-900">
          {copy.summary(shown.length, invoices.length)}
          {billed > 0 && <span className="ml-2 font-normal text-ink-muted">{copy.billed(formatCents(billed))}</span>}
        </p>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setFilters({ class: "", status: "all" });
              setQuery("");
            }}
            className="min-h-11 text-sm font-bold text-primary-800 underline"
          >
            {copy.clear}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState role="status">{copy.noMatch}</EmptyState>
      ) : wide ? (
        <div className="max-w-full overflow-x-auto rounded-2xl border border-surface-border bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-muted">
              <tr>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.number}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.student}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.className}</th>
                <th scope="col" className="px-3 py-3 text-right font-bold text-primary-900">{copy.total}</th>
                <th scope="col" className="px-3 py-3 font-bold text-primary-900">{copy.statusCol}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((inv) => (
                <tr key={inv.id} className="border-t border-surface-border hover:bg-primary-50">
                  <td className="px-3 py-2">
                    <Link href={href(inv)} aria-label={copy.view(inv.number, inv.student.name)} className="inline-flex min-h-11 items-center font-bold whitespace-nowrap text-primary-800 underline underline-offset-2">
                      {inv.number}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <span className="block font-semibold text-primary-900">{inv.student.name}</span>
                    <span className="block text-xs text-ink-muted">{inv.student.username}</span>
                  </td>
                  <td className="px-3 py-2">{inv.school_class.name}</td>
                  <td className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${inv.voided ? "text-ink-muted line-through" : "font-semibold"}`}>{formatMoney(inv.total)}</td>
                  <td className="px-3 py-2">{statusBadge(inv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((inv) => (
            <li key={inv.id}>
              <Link
                href={href(inv)}
                aria-label={copy.view(inv.number, inv.student.name)}
                className="block rounded-2xl border border-surface-border bg-surface p-4 hover:bg-primary-50"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-primary-800">{inv.number}</span>
                  {statusBadge(inv)}
                </span>
                <span className="mt-1 block font-semibold text-primary-900">{inv.student.name}</span>
                <span className="block text-sm text-ink-muted">
                  {inv.student.username} · {inv.school_class.name}
                </span>
                <span className={`mt-2 block text-right text-lg tabular-nums ${inv.voided ? "text-ink-muted line-through" : "font-bold text-primary-900"}`}>
                  {formatMoney(inv.total)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
