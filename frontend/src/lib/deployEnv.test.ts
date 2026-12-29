import { afterEach, describe, expect, it, vi } from "vitest";
import { checkProductionEnv } from "./deployEnv";

const good = {
  VERCEL_ENV: "production",
  NEXT_PUBLIC_API_URL: "https://api.agape.invalid",
  NEXT_PUBLIC_SITE_URL: "https://agape.invalid",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("checkProductionEnv", () => {
  it("accepts real https addresses", () => {
    for (const url of ["https://api.agape.invalid", "https://api.agape.invalid/", "https://Agape-Api.up.railway.app", "https://agape.sc.ke"])
      expect(() => checkProductionEnv({ ...good, NEXT_PUBLIC_API_URL: url }), url).not.toThrow();
  });

  it.each(["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SITE_URL"] as const)("refuses a production build without a usable %s", (name) => {
    for (const bad of [
      undefined, "", "  ", "agape.invalid", "https://", "http://agape.invalid", " https://agape.invalid",
      "https://localhost:8000", "https://app.localhost", "https://127.0.0.1", "https://0.0.0.0", "https://[::1]:3000",
      "https://192.168.1.5", "https://[::ffff:127.0.0.1]", "https://localhost.", "https://api", "https://foo.local", "https://localhost.localdomain",
      "https://backend.railway.internal", "https://api.example.com", "https://agape.invalid/api", "https://agape.invalid?x=1",
      "https://user@agape.invalid",
    ])
      expect(() => checkProductionEnv({ ...good, [name]: bad }), String(bad)).toThrow(name);
  });

  it("names every wrong setting at once, so one redeploy fixes both", () => {
    expect(() => checkProductionEnv({ VERCEL_ENV: "production" })).toThrow(/NEXT_PUBLIC_API_URL[^]*NEXT_PUBLIC_SITE_URL/);
  });

  it.each([undefined, "preview", "development"])("leaves other builds alone (VERCEL_ENV %s)", (VERCEL_ENV) => {
    expect(() => checkProductionEnv({ VERCEL_ENV })).not.toThrow();
  });

  it("is run by next.config.ts, so the build itself stops", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.agape.invalid");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.resetModules();
    await expect(import("../../next.config")).rejects.toThrow("NEXT_PUBLIC_SITE_URL");
  });
});
