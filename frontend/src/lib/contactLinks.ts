import { site } from "@/content/site";

/** Tap-to-call and tap-to-email links for the school's contact details. */
export const telHref = `tel:${site.contact.phone.replace(/\s/g, "")}`;
export const mailHref = `mailto:${site.contact.email}`;
