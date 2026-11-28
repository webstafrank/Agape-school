import type { NextConfig } from "next";

/**
 * Hosts that next/image may load photos from. Media lives in cloud storage
 * (never in the repo). Keep in sync with MEDIA_IMAGE_HOSTS on the backend,
 * which validates the links admins paste in.
 */
// lh3.googleusercontent.com = direct image links from Google Photos shared albums.
const imageHosts = (process.env.IMAGE_REMOTE_HOSTS ?? "res.cloudinary.com,lh3.googleusercontent.com")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

/**
 * lh3 serves images for every Google account; allowing all of it would turn
 * our image optimizer into a free proxy. Only shared-album photos (/pw/) are
 * used. Mirrors MEDIA_IMAGE_PATH_PREFIXES on the backend.
 */
const hostPaths: Record<string, string> = {
  "lh3.googleusercontent.com": "/pw/**",
};

const nextConfig: NextConfig = {
  images: {
    remotePatterns: imageHosts.map((hostname) => ({
      protocol: "https",
      hostname,
      pathname: hostPaths[hostname] ?? "/**",
    })),
  },
};

export default nextConfig;
