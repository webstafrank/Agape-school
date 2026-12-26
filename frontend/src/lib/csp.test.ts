import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";
import { config as proxyConfig, proxy } from "../proxy";
import * as loginPage from "@/app/login/page";
import * as portalLayout from "@/app/portal/layout";
import { contentSecurityPolicy, securityHeaders } from "./csp";
import { imageSources } from "./mediaHosts";

const directives = (policy: string) =>
  Object.fromEntries(policy.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

afterEach(() => vi.unstubAllEnvs());

describe("contentSecurityPolicy", () => {
  it("runs only scripts carrying the visit's nonce on portal pages", () => {
    const { "script-src": script } = directives(contentSecurityPolicy({ nonce: "abc" }));
    expect(script).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"]);
  });

  it("never allows eval in production, with or without a nonce", () => {
    expect(contentSecurityPolicy({ dev: false })).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ nonce: "abc", dev: false })).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'");
  });

  it("lets pages talk to our own API only", () => {
    const d = directives(contentSecurityPolicy({ apiUrl: "https://api.agape.invalid/base/", dev: false }));
    expect(d["connect-src"]).toEqual(["'self'", "https://api.agape.invalid"]);
  });

  it.each(["", "api.agape.invalid", "localhost:8000", "https://"])("refuses the API address %j, naming the variable", (apiUrl) => {
    expect(() => contentSecurityPolicy({ apiUrl })).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it("frames only YouTube (no cookies) and the map", () => {
    expect(directives(contentSecurityPolicy())["frame-src"]).toEqual(["https://www.youtube-nocookie.com", "https://www.google.com"]);
  });

  it("shuts the doors no page uses", () => {
    const d = directives(contentSecurityPolicy());
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["default-src"]).toEqual(["'self'"]);
  });

  it("shows pictures only from the school's own places", () => {
    expect(directives(contentSecurityPolicy())["img-src"]).toEqual([
      "'self'", "data:", "blob:",
      "https://res.cloudinary.com/njy6wgkg/image/upload/",
      "https://res.cloudinary.com/njy6wgkg/video/upload/",
      "https://lh3.googleusercontent.com/pw/",
    ]);
  });
});

describe("imageSources", () => {
  it("keeps the path limits when the hosts come from the environment, and allows an unlisted host in full", () => {
    expect(imageSources(" LH3.googleusercontent.com, images.agape.invalid ,")).toEqual([
      { hostname: "lh3.googleusercontent.com", prefix: "/pw/" },
      { hostname: "images.agape.invalid", prefix: "/" },
    ]);
  });

  it("gives next/image the same limits", () => {
    expect(nextConfig.images?.remotePatterns).toEqual([
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/njy6wgkg/image/upload/**" },
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/njy6wgkg/video/upload/**" },
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/pw/**" },
    ]);
  });
});

describe("which page gets which policy", () => {
  it("gives every portal request its own nonce, the same one in the request and the response", () => {
    const run = () => proxy(new NextRequest("https://agape.invalid/portal/student"));
    const [a, b] = [run(), run()].map((r) => r.headers.get("Content-Security-Policy")!);
    expect(a).toMatch(/'nonce-[A-Za-z0-9+/]{40,}={0,2}'/);
    expect(a).not.toBe(b);
    const res = run();
    // How Next hands changed request headers on to the page it renders.
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(res.headers.get("Content-Security-Policy"));
  });

  it("replaces it on the portal and sign-in pages, which are built per visit so they can carry the nonce", () => {
    expect(proxyConfig.matcher).toEqual(["/login", "/portal", "/portal/:path*"]);
    // A prebuilt page has no nonce on its scripts: the strict policy would block them all.
    expect(loginPage.dynamic).toBe("force-dynamic");
    expect(portalLayout.dynamic).toBe("force-dynamic");
  });

  it("sends a policy and the general security headers with every response", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toEqual([
      { source: "/(.*)", headers: [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy() }] },
    ]);
    expect(Object.fromEntries(securityHeaders.map((h) => [h.key, h.value]))).toMatchObject({
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
