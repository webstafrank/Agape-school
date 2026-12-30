import Link from "next/link";
import { mainNav, site } from "@/content/site";
import { mailHref, telHref } from "@/lib/contactLinks";
import { containerClass, ctaOnDark } from "@/lib/styles";
import { PortalEntryLink } from "./PortalEntryLink";

const headingClass = "font-display text-lg font-bold text-ink-inverse";
const linkClass = "inline-flex min-h-11 items-center rounded-sm hover:text-ink-inverse hover:underline md:min-h-0 md:py-1.5";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto bg-primary-950 text-primary-100 print:hidden">
      <div className={`${containerClass} grid gap-8 py-10 md:grid-cols-2 md:gap-12 md:py-16 lg:grid-cols-12 lg:py-20`}>
        <div className="md:col-span-2 lg:col-span-6">
          <p className="font-display text-4xl font-extrabold leading-tight tracking-tight text-accent-300 lg:text-5xl">{site.motto}</p>
          <p className="mt-4 text-lg font-bold text-ink-inverse">{site.name}</p>
          <p className="mt-1 text-primary-200">{site.sections.join(", ")}</p>
          {/* Phones have it in the top bar and the menu. */}
          <PortalEntryLink className={`${ctaOnDark} mt-6 max-md:hidden`} />
        </div>

        {/* Not on phones: the tab bar and its Menu already list every page. */}
        <nav aria-label="Footer" className="hidden md:block lg:col-span-3">
          <p className={headingClass}>Explore</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 lg:grid-cols-1">
            {mainNav.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <address className="not-italic lg:col-span-3">
          <p className={headingClass}>Contact</p>
          <ul className="mt-3">
            <li className="py-1.5">{site.contact.address}</li>
            <li>
              <a href={telHref} className={linkClass}>
                {site.contact.phone}
              </a>
            </li>
            <li>
              <a href={mailHref} className={`${linkClass} break-all`}>
                {site.contact.email}
              </a>
            </li>
          </ul>
        </address>
      </div>
      <p className={`${containerClass} pb-8 text-sm text-primary-300`}>
        © {year} {site.name}
      </p>
    </footer>
  );
}
