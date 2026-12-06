"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { financeReports as copy } from "@/content/finance";

/** Switches between the two finance reports. `base` is the cashbook's path; balances live under it. */
export function ReportTabs({ base }: { base: string }) {
  const pathname = usePathname();
  const tabs = [
    { href: base, label: copy.tabs.cashbook },
    { href: `${base}/balances`, label: copy.tabs.balances },
  ];
  return (
    <nav aria-label={copy.tabsLabel} className="mb-6 print:hidden">
      <ul className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const active = pathname === t.href;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold ${
                  active ? "bg-primary-800 text-ink-inverse" : "border border-primary-300 text-primary-800 hover:bg-primary-50"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
