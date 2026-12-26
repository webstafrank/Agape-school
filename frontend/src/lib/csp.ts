import { imageSources } from "./mediaHosts";

/** Same variable and default as API_BASE_URL in lib/api.ts, without pulling that module into the proxy. */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

/** The API's origin, or a clear build error: a wrong value would silently block every API call. */
function apiOrigin(url: string): string {
  if (!/^https?:\/\/[^/]/.test(url) || !URL.canParse(url))
    throw new Error(`NEXT_PUBLIC_API_URL must be a full address such as https://api.example.com, got "${url}".`);
  return new URL(url).origin;
}

/**
 * Content-Security-Policy: what a page may load, run and talk to. If an attacker ever gets script
 * or markup into a page, this limits what it can do. Two versions:
 *
 * - Portal and sign-in pages (src/proxy.ts) pass a `nonce`, a one-time code per request: only
 *   scripts Next itself wrote into that page run. These pages show text people typed (names,
 *   comments, announcements) and take passwords.
 * - Public pages (next.config.ts) have no nonce. They are cached and shared between visitors, so
 *   they can't carry a per-request code, and Next's own inline scripts need 'unsafe-inline'.
 *   Everything else is as strict.
 *
 * Styles allow inline in both: next/image and the animations write style attributes.
 */
export function contentSecurityPolicy({
  nonce,
  apiUrl = API_URL,
  imageHosts = process.env.IMAGE_REMOTE_HOSTS,
  dev = process.env.NODE_ENV === "development",
}: {
  nonce?: string;
  apiUrl?: string;
  imageHosts?: string;
  dev?: boolean;
} = {}): string {
  const script = ["'self'", ...(nonce ? [`'nonce-${nonce}'`, "'strict-dynamic'"] : ["'unsafe-inline'"])];
  if (dev) script.push("'unsafe-eval'"); // React's development build only
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": script,
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...imageSources(imageHosts).map((s) => `https://${s.hostname}${s.prefix}`)],
    "font-src": ["'self'"],
    // Admins may link a gallery video on any https host (backend gallery/models.py clean()).
    "media-src": ["'self'", "https:"],
    "connect-src": ["'self'", apiOrigin(apiUrl), ...(dev ? ["ws:"] : [])],
    // Gallery videos (YouTube without cookies) and the map on the Contact page.
    "frame-src": ["https://www.youtube-nocookie.com", "https://www.google.com"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/** Sent with every response. */
export const securityHeaders = [
  // No other site may show ours in a frame (clickjacking). For browsers without frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see only our address, never the page (or a student id in it). YouTube needs that much.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];
