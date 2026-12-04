// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    OBF_USER_AGENT: "INCIte/0.1 (test)",
    IP_HASH_SALT: "test-salt",
    DAILY_ANALYSIS_LIMIT: 30,
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(),
}));

vi.mock("@/lib/llm/get-provider", () => ({
  getProvider: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => ({
  upsertProduct: vi.fn(),
  getAllIngredientNames: vi.fn(),
}));

import { POST } from "@/app/api/products/ocr/route";
import * as queries from "@/lib/db/queries";
import { FakeProvider } from "@/lib/llm/fake-provider";
import { getProvider } from "@/lib/llm/get-provider";
import { name as READ_LABEL_NAME } from "@/lib/llm/prompts/read-label";

describe("POST /api/products/ocr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(queries.getAllIngredientNames).mockResolvedValue([]);
  });

  it("returns 400 BAD_REQUEST when image exceeds 5MB", async () => {
    const bigBytes = new Uint8Array(5 * 1024 * 1024 + 1);
    const file = new File([bigBytes], "big.png", { type: "image/png" });
    const formData = new FormData();
    formData.append("image", file);

    const req = new Request("http://localhost/api/products/ocr", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(body.error.message).toContain("5 MB");
  });

  it("returns 422 UNREADABLE when read-label sets readable=false", async () => {
    vi.mocked(getProvider).mockReturnValue(
      new FakeProvider({
        [READ_LABEL_NAME]: {
          readable: false,
          brand: null,
          name: null,
          inciRaw: "",
        },
      }),
    );

    const file = new File([new Uint8Array([1, 2, 3])], "blur.jpg", {
      type: "image/jpeg",
    });
    const formData = new FormData();
    formData.append("image", file);

    const req = new Request("http://localhost/api/products/ocr", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNREADABLE");
  });

  it("saves unnamed OCR product with ocr-<hash> key and at least medium confidence", async () => {
    vi.mocked(getProvider).mockReturnValue(
      new FakeProvider({
        [READ_LABEL_NAME]: {
          readable: true,
          brand: null,
          name: null,
          inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
        },
      }),
    );
    vi.mocked(queries.upsertProduct).mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      productKey: "ocr-123456789012",
      brand: null,
      name: "Unnamed product",
      barcode: null,
      imageUrl: null,
      inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
      source: "ocr",
      sourceUrls: [],
      sourceDomains: [],
      confidence: "medium",
      confirmedCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const file = new File([new Uint8Array([1, 2, 3])], "label.png", {
      type: "image/png",
    });
    const formData = new FormData();
    formData.append("image", file);

    const req = new Request("http://localhost/api/products/ocr", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(queries.upsertProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        productKey: expect.stringMatching(/^ocr-[a-f0-9]{12}$/),
        name: "Unnamed product",
        source: "ocr",
        sourceDomains: [],
        confidence: "medium",
      }),
    );
  });
});
