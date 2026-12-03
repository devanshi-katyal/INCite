import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VALID_ENV = {
  GEMINI_API_KEY: "test-gemini-key",
  GEMINI_MODEL: "gemini-2.5-flash",
  DATABASE_URL: "postgres://user:pass@localhost:5432/incite",
  NCBI_API_KEY: "test-ncbi-key",
  NCBI_EMAIL: "dev@example.com",
  OBF_USER_AGENT: "INCIte/0.1 (contact: dev@example.com)",
  IP_HASH_SALT: "test-salt-value",
} as const;

describe("lib/env", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses valid required environment variables and applies defaults", async () => {
    for (const [key, value] of Object.entries(VALID_ENV)) {
      vi.stubEnv(key, value);
    }

    const { env } = await import("@/lib/env");

    expect(env).toEqual({
      ...VALID_ENV,
      DAILY_ANALYSIS_LIMIT: 30,
      MOCK_EXTERNAL: "0",
    });
  });

  it("parses explicit DAILY_ANALYSIS_LIMIT and MOCK_EXTERNAL values", async () => {
    for (const [key, value] of Object.entries(VALID_ENV)) {
      vi.stubEnv(key, value);
    }
    vi.stubEnv("DAILY_ANALYSIS_LIMIT", "50");
    vi.stubEnv("MOCK_EXTERNAL", "1");

    const { env } = await import("@/lib/env");

    expect(env.DAILY_ANALYSIS_LIMIT).toBe(50);
    expect(env.MOCK_EXTERNAL).toBe("1");
  });

  it("falls back to defaults when optional values are empty strings", async () => {
    for (const [key, value] of Object.entries(VALID_ENV)) {
      vi.stubEnv(key, value);
    }
    vi.stubEnv("DAILY_ANALYSIS_LIMIT", "");
    vi.stubEnv("MOCK_EXTERNAL", "");

    const { env } = await import("@/lib/env");

    expect(env.DAILY_ANALYSIS_LIMIT).toBe(30);
    expect(env.MOCK_EXTERNAL).toBe("0");
  });

  it("throws a clear error when required variables are missing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GEMINI_MODEL", "gemini-2.5-flash");

    await expect(import("@/lib/env")).rejects.toThrow(
      /Invalid environment variables:.*GEMINI_API_KEY/,
    );
  });

  it("throws when MOCK_EXTERNAL or DAILY_ANALYSIS_LIMIT is invalid", async () => {
    for (const [key, value] of Object.entries(VALID_ENV)) {
      vi.stubEnv(key, value);
    }
    vi.stubEnv("MOCK_EXTERNAL", "true");
    vi.stubEnv("DAILY_ANALYSIS_LIMIT", "0");

    await expect(import("@/lib/env")).rejects.toThrow(
      /Invalid environment variables:/,
    );
  });
});
