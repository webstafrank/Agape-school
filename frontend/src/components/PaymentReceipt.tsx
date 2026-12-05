"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { receipt as copy } from "@/content/finance";
import { ApiError, financeApi, type Payment } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { PortalIcon } from "./PortalIcon";
import { ReceiptView } from "./ReceiptView";
import { VoidPanel } from "./VoidPanel";

const linkClass = "inline-flex min-h-11 items-center gap-2 font-bold text-primary-800 underline underline-offset-2";
const buttonClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-300 bg-surface px-5 font-bold text-primary-800 hover:bg-primary-50";
const printClass =
  "inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-800 px-5 font-bold text-ink-inverse hover:bg-primary-700";

/** The bursar's receipt: print, record another, void (with a reason), and the account balance now. */
export function PaymentReceipt({ id }: { id: number }) {
  const load = useCallback(() => financeApi.payment(id), [id]);
  const state = useApi(load);

  if (state.status === "error" && state.error instanceof ApiError && state.error.status === 404) {
    return (
      <EmptyState role="alert">
        {copy.notFound}{" "}
        <Link href="/portal/bursar/payments" className="font-bold text-primary-800 underline">
          {copy.back}
        </Link>
      </EmptyState>
    );
  }
  return (
    <AsyncView state={state} reload={state.reload}>
      {(payment) => <ReceiptWithActions key={payment.id} initial={payment} />}
    </AsyncView>
  );
}

function ReceiptWithActions({ initial }: { initial: Payment }) {
  const [payment, setPayment] = useState(initial);
  const [notice, setNotice] = useState("");
  const studentId = payment.student.id;
  const loadBalance = useCallback(() => financeApi.statement(studentId), [studentId]);
  const balance = useApi(loadBalance);

  return (
    <div className="space-y-8">
      <ReceiptView
        receipt={payment}
        voided={payment.voided ? payment : null}
        note={payment.note}
        balance={balance}
        actions={
          <>
            <Link href="/portal/bursar/payments" className={linkClass}>
              <PortalIcon name="arrow" className="h-5 w-5 rotate-180" />
              {copy.back}
            </Link>
            <div className="flex flex-wrap gap-2">
              <Link href="/portal/bursar/payments/new" className={buttonClass}>
                <PortalIcon name="banknote" className="h-5 w-5" />
                {copy.another}
              </Link>
              <button type="button" onClick={() => window.print()} className={printClass}>
                <PortalIcon name="printer" className="h-5 w-5" />
                {copy.print}
              </button>
            </div>
          </>
        }
      />

      <p role="status" aria-live="polite" className="font-semibold text-primary-800 print:hidden">
        {notice}
      </p>

      {!payment.voided && (
        <section aria-labelledby="void-title" className="print:hidden">
          <h2 id="void-title" className="text-xl font-bold text-primary-900">{copy.voidTitle}</h2>
          <div className="mt-3">
            <VoidPanel
              number={payment.receipt_number}
              copy={copy}
              onVoid={(reason) => financeApi.voidPayment(payment.id, reason)}
              onVoided={(updated) => {
                setPayment(updated);
                setNotice(copy.voided);
                balance.reload(); // the void moves the balance
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
