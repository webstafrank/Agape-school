import { notFound } from "next/navigation";

/**
 * Unknown /portal/... addresses. Without this Next answers with the prebuilt 404 page, whose
 * scripts carry no nonce, so the portal's policy would block them and its menu would be dead.
 */
export default function MissingPortalPage() {
  notFound();
}
