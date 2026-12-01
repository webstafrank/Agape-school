import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalPage } from "@/components/PortalPage";
import { StaffResults } from "@/components/StaffResults";
import { staffPortal } from "@/content/portal";

const copy = staffPortal.results;

export const metadata: Metadata = { title: copy.title };

export default function StaffResultsPage() {
  return (
    <PortalPage title={copy.title} lead={copy.lead}>
      {/* StaffResults reads ?class=&subject=&term= via useSearchParams. */}
      <Suspense>
        <StaffResults />
      </Suspense>
    </PortalPage>
  );
}
