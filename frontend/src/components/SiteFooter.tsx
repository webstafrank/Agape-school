import Link from "next/link";
import { mainNav, portalLink, site } from "@/content/site";
import { containerClass } from "@/lib/styles";

const headingClass = "text-sm font-bold uppercase tracking-widest text-accent-300";
const linkClass = "rounded-sm transition-colors hover:text-ink-inverse hover:underline";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto bg-primary-950 text-primary-100 print:hidden">
      <div className={`${containerClass} grid gap-10 py-14 sm:grid-cols-2 sm:py-16 lg:grid-cols-12`}>
        <div className="sm:col-span-2 lg:col-span-5">
          <p className="font-display text-xl font-bold text-ink-inverse">{site.name}</p>
          <p className="mt-2 font-display text-lg font-bold text-accent-300">{site.motto}</p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-primary-200">{site.sections.join(" · ")}</p>
          <Link
            href={portalLink.href}
            className="mt-6 inline-flex min-h-11 items-center rounded-full border-2 border-primary-700 px-5 text-sm font-bold text-ink-inverse transition-colors hover:border-accent-400 hover:text-accent-300"
          >
            {portalLink.label}
          </Link>
        </div>

        <nav aria-label="Footer" className="lg:col-span-3">
          <p className={headingClass}>Explore</p>
          <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {mainNav.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <address className="not-italic lg:col-span-4">
          <p className={headingClass}>Contact</p>
          <ul className="mt-4 space-y-3 text-sm">
            <li>{site.contact.address}</li>
            <li>
              <a href={`tel:${site.contact.phone.replace(/\s/g, "")}`} className={linkClass}>
                {site.contact.phone}
              </a>
            </li>
            <li>
              <a href={`mailto:${site.contact.email}`} className={`${linkClass} break-all`}>
                {site.contact.email}
              </a>
            </li>
          </ul>
        </address>
      </div>
      <div className="border-t border-primary-800">
        <p className={`${containerClass} py-5 text-xs text-primary-300`}>
          © {year} {site.name}. {site.motto}
        </p>
      </div>
    </footer>
  );
}
