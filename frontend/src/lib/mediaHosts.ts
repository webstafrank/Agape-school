/**
 * Where the site's pictures may come from. Used by next.config.ts (next/image) and by the
 * Content-Security-Policy (lib/csp.ts). No imports: next.config.ts loads it outside the app.
 *
 * Mirrors MEDIA_IMAGE_HOSTS and MEDIA_IMAGE_PATH_PREFIXES in backend/config/settings.py, which
 * validate the links admins paste in. Change both together.
 */
export const DEFAULT_IMAGE_HOSTS = "res.cloudinary.com,lh3.googleusercontent.com";

/**
 * These hosts serve everyone's files, so allowing all of one would make our image optimizer a free
 * proxy for strangers' pictures. Only the paths the school uses are allowed:
 * - Cloudinary: files uploaded to the school's own account. Not its /image/fetch/ path, which
 *   makes Cloudinary load a picture from any website. A path rule can't also exclude "l_fetch"
 *   layers, which do the same inside an upload link: the API refuses to save one, and turning off
 *   fetched media in the Cloudinary account (README "Security headers and image links") stops the rest.
 * - Google Photos: shared-album photos (/pw/).
 */
export const IMAGE_PATH_PREFIXES: Record<string, readonly string[]> = {
  "res.cloudinary.com": ["/njy6wgkg/image/upload/", "/njy6wgkg/video/upload/"],
  "lh3.googleusercontent.com": ["/pw/"],
};

/** Every allowed { host, path prefix } pair; a host with no rule above is allowed in full. */
export function imageSources(hosts: string = DEFAULT_IMAGE_HOSTS): { hostname: string; prefix: string }[] {
  return hosts
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
    .flatMap((hostname) => (IMAGE_PATH_PREFIXES[hostname] ?? ["/"]).map((prefix) => ({ hostname, prefix })));
}
