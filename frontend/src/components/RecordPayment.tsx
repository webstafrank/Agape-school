"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { financeApi, type FinanceStudent } from "@/lib/api";
import { toCents } from "@/lib/money";
import { useApi } from "@/lib/useApi";
import { AccountSummary } from "./AccountSummary";
import { PaymentForm } from "./PaymentForm";
import { StudentSearch } from "./StudentSearch";

/**
 * Recording a payment, in the order it happens at the counter: find the student, see what
 * they owe, enter what was paid. On success the receipt opens (owner decision: no auto-print).
 */
export function RecordPayment() {
  const router = useRouter();
  const [student, setStudent] = useState<FinanceStudent | null>(null);

  if (!student) return <StudentSearch onPick={setStudent} />;
  return (
    <PickedStudent
      key={student.id}
      student={student}
      onChange={() => setStudent(null)}
      onRecorded={(id) => router.push(`/portal/bursar/payments/${id}`)}
    />
  );
}

function PickedStudent({
  student,
  onChange,
  onRecorded,
}: {
  student: FinanceStudent;
  onChange: () => void;
  onRecorded: (paymentId: number) => void;
}) {
  const load = useCallback(() => financeApi.statement(student.id), [student.id]);
  const statement = useApi(load);
  const balance = statement.status === "ready" ? toCents(statement.data.totals.balance) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
      <div className="lg:sticky lg:top-6">
        <AccountSummary student={student} statement={statement} onChange={onChange} />
      </div>
      <div className="rounded-2xl bg-surface-muted p-4 sm:p-6">
        <PaymentForm student={student.id} balance={balance} onRecorded={(p) => onRecorded(p.id)} />
      </div>
    </div>
  );
}
