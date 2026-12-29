/**
 * Stops a Vercel production build whose public addresses are missing or wrong. Both have a localhost
 * default for development, so without this the build passes and the live site quietly calls
 * localhost: no sign-in, no news, and search engines sent to localhost links.
 *
 * Only VERCEL_ENV=production is checked. Local, CI and preview builds may use any address.
 * No imports: next.config.ts loads this outside the app.
 */
const REQUIRED = {
  NEXT_PUBLIC_API_URL: "the backend's public address, such as https://api.example.com",
  NEXT_PUBLIC_SITE_URL: "this website's public address, such as https://www.example.com",
} as const;

/** A dotted name ending in letters: no IP addresses, no bare "localhost" or "api". */
const DOMAIN = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;
/** Names visitors can't reach (Railway shows its .internal one next to the public one), and our own examples. */
const NOT_PUBLIC = /\.(localhost|localdomain|local|internal)$|(^|\.)example\.(com|org|net)$/;

function isPublicSite(url: string | undefined): boolean {
  if (!url || !URL.canParse(url)) return false;
  const { protocol, hostname, origin } = new URL(url);
  // Nothing after the host: api.ts adds "/api/..." itself, so ".../api" would become "/api/api/...".
  const onlyOrigin = url.toLowerCase().replace(/\/+$/, "") === origin;
  return protocol === "https:" && onlyOrigin && DOMAIN.test(hostname) && !NOT_PUBLIC.test(hostname);
}

export function checkProductionEnv(env: Record<string, string | undefined> = process.env): void {
  if (env.VERCEL_ENV !== "production") return;
  const problems = Object.entries(REQUIRED)
    .filter(([name]) => !isPublicSite(env[name]))
    .map(([name, what]) => `- ${name} must be ${what}, with nothing after the domain. It is ${env[name] ? `"${env[name]}"` : "not set"}.`);
  if (problems.length)
    throw new Error(
      `This production build would not work:\n${problems.join("\n")}\n` +
        "Set it in Vercel under Settings > Environment Variables (Production), then redeploy.",
    );
}
