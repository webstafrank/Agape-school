import type { Metadata } from "next";

// Portal pages are private: keep them out of search engines.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// Rendered per request, not prebuilt: src/proxy.ts gives each visit its own script code (nonce),
// which a prebuilt page could not carry. The pages are thin shells; their data loads in the browser.
export const dynamic = "force-dynamic";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
