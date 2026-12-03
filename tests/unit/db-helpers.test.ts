import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ db: {} }));

import { buildProductKey, shouldOverwriteProduct } from "@/lib/db/queries";

describe("db pure helpers", () => {
  describe("buildProductKey", () => {
    it("builds a slug from brand and name", () => {
      expect(buildProductKey("CeraVe", "Foaming Facial Cleanser")).toBe(
        "cerave-foaming-facial-cleanser",
      );
    });

    it("handles null or empty brand", () => {
      expect(buildProductKey(null, "Niacinamide 10% + Zinc 1%")).toBe(
        "niacinamide-10-zinc-1",
      );
      expect(buildProductKey("  ", "Daily Lotion")).toBe("daily-lotion");
    });

    it("uses explicit override key when provided (e.g. unnamed OCR hash)", () => {
      expect(buildProductKey(null, "Unnamed product", "ocr-abc123def456")).toBe(
        "ocr-abc123def456",
      );
    });
  });

  describe("shouldOverwriteProduct", () => {
    it("allows updates when new confidence is greater than or equal to existing", () => {
      expect(shouldOverwriteProduct("low", "low")).toBe(true);
      expect(shouldOverwriteProduct("low", "medium")).toBe(true);
      expect(shouldOverwriteProduct("low", "high")).toBe(true);
      expect(shouldOverwriteProduct("medium", "medium")).toBe(true);
      expect(shouldOverwriteProduct("medium", "high")).toBe(true);
      expect(shouldOverwriteProduct("high", "high")).toBe(true);
    });

    it("blocks overwriting higher-confidence data with lower-confidence data", () => {
      expect(shouldOverwriteProduct("high", "medium")).toBe(false);
      expect(shouldOverwriteProduct("high", "low")).toBe(false);
      expect(shouldOverwriteProduct("medium", "low")).toBe(false);
    });
  });
});
