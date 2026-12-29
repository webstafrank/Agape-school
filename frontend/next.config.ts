import type { NextConfig } from "next";
import { contentSecurityPolicy, securityHeaders } from "./src/lib/csp";
import { checkProductionEnv } from "./src/lib/deployEnv";
import { imageSources } from "./src/lib/mediaHosts";

checkProductionEnv();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // Hosts and paths next/image may load photos from (src/lib/mediaHosts.ts). Media lives in
    // cloud storage, never in the repo.
    remotePatterns: imageSources(process.env.IMAGE_REMOTE_HOSTS).map(({ hostname, prefix }) => ({
      protocol: "https",
      hostname,
      pathname: `${prefix}**`,
    })),
  },
  async headers() {
    return [
      {
        // Every address, with no exceptions to get wrong (/LOGIN is not /login). On /login and
        // /portal, src/proxy.ts replaces this policy with a stricter one.
        source: "/(.*)",
        headers: [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy() }],
      },
    ];
  },
};

export default nextConfig;
