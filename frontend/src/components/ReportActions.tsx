"use client";

import { useState } from "react";
import { financeReports as copy } from "@/content/finance";
import type { DownloadedFile } from "@/lib/api";
import { saveFile } from "@/lib/reports";
import { PortalIcon } from "./PortalIcon";

/** Download CSV + Print for a report. The download carries the signed-in token (lib/api.ts apiDownload). */
export function ReportActions({ download }: { download: () => Promise<DownloadedFile> }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function onDownload() {
    setState("busy");
    try {
      const file = await download();
      saveFile(file.blob, file.filename);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  const button =
    "inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-300 px-5 text-sm font-bold text-primary-800 hover:bg-primary-50 disabled:opacity-60";
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button type="button" onClick={onDownload} disabled={state === "busy"} className={button}>
        <PortalIcon name="arrow" className="h-4 w-4 rotate-90" />
        {state === "busy" ? copy.downloading : copy.download}
      </button>
      <button type="button" onClick={() => window.print()} className={button}>
        <PortalIcon name="printer" className="h-4 w-4" />
        {copy.print}
      </button>
      {state === "failed" && (
        <p role="alert" className="w-full text-sm font-semibold text-accent-900">
          {copy.downloadFailed}
        </p>
      )}
    </div>
  );
}
