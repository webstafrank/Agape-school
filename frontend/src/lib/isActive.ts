/** Is `href` the page (or the section holding the page) at `pathname`? Home only matches itself. */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
}
