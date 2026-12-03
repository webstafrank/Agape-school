"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { optIns as copy } from "@/content/finance";
import { financeApi, type FeeItem, type FinanceStudent } from "@/lib/api";
import { classesFrom, sortItems } from "@/lib/finance";
import { useApi } from "@/lib/useApi";
import { useSetupProgress, withTickDelta } from "@/lib/useSetupProgress";
import { AsyncView } from "./AsyncView";
import { EmptyState } from "./EmptyState";
import { FeeSetupSteps } from "./FeeSetupSteps";
import { OptInGrid } from "./OptInGrid";

const loadSetup = () => Promise.all([financeApi.students(), financeApi.feeItems(true)]);

/** Optional items page: setup steps, a class picker, and that class's tick grid. */
export function OptIns() {
  const setup = useApi(loadSetup);
  const progress = useSetupProgress();
  // Ticks move the step's count locally: no refetch per click.
  const [delta, setDelta] = useState(0);
  const onChanged = useCallback((on: boolean) => setDelta((d) => d + (on ? 1 : -1)), []);
  return (
    <>
      <FeeSetupSteps state={withTickDelta(progress, delta)} current="optIns" />
      <AsyncView state={setup} reload={setup.reload}>
        {([students, items]) => <ClassOptIns students={students} items={items} onChanged={onChanged} />}
      </AsyncView>
    </>
  );
}

function ClassOptIns({ students, items, onChanged }: { students: FinanceStudent[]; items: FeeItem[]; onChanged: (on: boolean) => void }) {
  const classes = classesFrom(students);
  const [classId, setClassId] = useState<number | null>(classes[0]?.id ?? null);
  const optional = sortItems(items.filter((i) => i.is_optional && i.is_active));
  const unplaced = students.filter((s) => !s.school_class).length;

  if (optional.length === 0) {
    return (
      <EmptyState>
        {copy.noOptionalItems}{" "}
        <Link href="/portal/bursar/fee-items" className="font-bold text-primary-800 underline">
          {copy.addItemsLink}
        </Link>
      </EmptyState>
    );
  }
  if (classes.length === 0) return <EmptyState>{copy.noClasses}</EmptyState>;

  const cls = classes.find((c) => c.id === classId) ?? classes[0];
  const inClass = students.filter((s) => s.school_class?.id === cls.id);

  return (
    <>
      <p className="mb-4 max-w-3xl text-ink-muted">{copy.howItWorks}</p>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
        <div>
          <label htmlFor="optin-class" className="block text-sm font-bold text-primary-900">
            {copy.classLabel}
          </label>
          <select
            id="optin-class"
            value={cls.id}
            onChange={(e) => setClassId(Number(e.target.value))}
            className="mt-1 min-h-11 w-full rounded-lg border border-surface-border bg-surface px-3 py-2.5 text-ink shadow-sm sm:w-auto"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({copy.studentsCount(c.count)})
              </option>
            ))}
          </select>
        </div>
        {unplaced > 0 && <p className="text-sm text-ink-muted sm:pb-3">{copy.noClassNote(unplaced)}</p>}
      </div>
      <ClassLoader key={cls.id} classId={cls.id} classLabel={cls.name} students={inClass} items={optional} onChanged={onChanged} />
    </>
  );
}

function ClassLoader({
  classId,
  classLabel,
  students,
  items,
  onChanged,
}: {
  classId: number;
  classLabel: string;
  students: FinanceStudent[];
  items: FeeItem[];
  onChanged: (on: boolean) => void;
}) {
  const load = useCallback(() => financeApi.feeOptions({ school_class: classId }), [classId]);
  const state = useApi(load);
  return (
    <AsyncView state={state} reload={state.reload}>
      {(options) => <OptInGrid classLabel={classLabel} students={students} items={items} options={options} onChanged={onChanged} />}
    </AsyncView>
  );
}
