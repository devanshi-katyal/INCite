import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/queries", () => ({
  getProduct: vi.fn(),
  findProductByBarcode: vi.fn(),
  searchProductsByText: vi.fn(),
  upsertProduct: vi.fn(),
  getAllIngredientNames: vi.fn(),
}));

vi.mock("@/lib/sources/open-beauty-facts", () => ({
  fetchObfByBarcode: vi.fn(),
  searchObfByText: vi.fn(),
}));

vi.mock("@/lib/sources/web-ingredient-search", () => ({
  findIngredientsOnWeb: vi.fn(),
}));

import * as queries from "@/lib/db/queries";
import { AppError } from "@/lib/errors";
import { FakeProvider } from "@/lib/llm/fake-provider";
import { resolveProduct } from "@/lib/pipeline/resolve-product";
import * as obf from "@/lib/sources/open-beauty-facts";
import * as webSearch from "@/lib/sources/web-ingredient-search";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

function makeDbProduct(
  overrides: Partial<queries.ProductRow> = {},
): queries.ProductRow {
  return {
    id: PRODUCT_ID,
    productKey: "cerave-foaming-cleanser",
    brand: "CeraVe",
    name: "Foaming Facial Cleanser",
    barcode: "3337875597395",
    imageUrl: null,
    inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
    source: "obf",
    sourceUrls: ["https://world.openbeautyfacts.org/product/3337875597395"],
    sourceDomains: ["openbeautyfacts.org"],
    confidence: "medium",
    confirmedCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("resolveProduct cascade", () => {
  const llm = new FakeProvider({});

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(queries.getAllIngredientNames).mockResolvedValue([]);
  });

  it("step 0: resolves productId from DB or throws NOT_FOUND", async () => {
    vi.mocked(queries.getProduct).mockResolvedValueOnce(makeDbProduct());
    const found = await resolveProduct({ productId: PRODUCT_ID }, { llm });
    expect(found.status).toBe("found");
    if (found.status === "found") {
      expect(found.product.id).toBe(PRODUCT_ID);
      expect(found.product.sourceDomains).toEqual(["openbeautyfacts.org"]);
      expect(found.product.ingredientCount).toBe(4);
    }

    vi.mocked(queries.getProduct).mockResolvedValueOnce(null);
    await expect(
      resolveProduct({ productId: PRODUCT_ID }, { llm }),
    ).rejects.toThrow(AppError);
  });

  it("step 1: resolves barcode from DB first, then falls back to OBF and saves source_domains", async () => {
    vi.mocked(queries.findProductByBarcode).mockResolvedValueOnce(
      makeDbProduct(),
    );
    const fromDb = await resolveProduct({ barcode: "3337875597395" }, { llm });
    expect(fromDb.status).toBe("found");
    expect(obf.fetchObfByBarcode).not.toHaveBeenCalled();

    vi.mocked(queries.findProductByBarcode).mockResolvedValueOnce(null);
    vi.mocked(obf.fetchObfByBarcode).mockResolvedValueOnce({
      barcode: "3337875597395",
      name: "Foaming Facial Cleanser",
      brand: "CeraVe",
      inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
      imageUrl: null,
      sourceUrl: "https://world.openbeautyfacts.org/product/3337875597395",
    });
    vi.mocked(queries.upsertProduct).mockResolvedValueOnce(makeDbProduct());

    const fromObf = await resolveProduct({ barcode: "3337875597395" }, { llm });
    expect(fromObf.status).toBe("found");
    expect(queries.upsertProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "obf",
        sourceDomains: ["openbeautyfacts.org"],
      }),
    );
  });

  it("step 2-4: returns DB auto-match when sim >= 0.6 and margin >= 0.1, else collects candidates", async () => {
    vi.mocked(queries.searchProductsByText).mockResolvedValueOnce([
      { ...makeDbProduct(), sim: 0.8 },
    ]);
    const auto = await resolveProduct(
      { query: "CeraVe Foaming Facial Cleanser" },
      { llm },
    );
    expect(auto.status).toBe("found");
    expect(obf.searchObfByText).not.toHaveBeenCalled();

    // Ambiguous DB + OBF results -> candidates
    vi.mocked(queries.searchProductsByText).mockResolvedValueOnce([
      { ...makeDbProduct(), sim: 0.45 },
    ]);
    vi.mocked(obf.searchObfByText).mockResolvedValueOnce([
      {
        barcode: "99999999",
        name: "Foaming Gel",
        brand: "CeraVe",
        inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
        imageUrl: null,
        sourceUrl: "https://world.openbeautyfacts.org/product/99999999",
        sim: 0.4,
      },
    ]);
    const candidates = await resolveProduct({ query: "CeraVe" }, { llm });
    expect(candidates.status).toBe("candidates");
    if (candidates.status === "candidates") {
      expect(candidates.candidates).toHaveLength(2);
      expect(candidates.candidates[0]?.productId).toBe(PRODUCT_ID);
      expect(candidates.candidates[1]?.barcode).toBe("99999999");
    }
  });

  it("step 5: forceWebSearch skips DB/OBF, invokes onWebSearch, saves source_domains when high/medium", async () => {
    const onWebSearch = vi.fn();
    vi.mocked(webSearch.findIngredientsOnWeb).mockResolvedValueOnce({
      brand: "Minimalist",
      name: "Niacinamide 10%",
      inciRaw: "Aqua, Niacinamide, Pentylene Glycol, Zinc PCA",
      sources: [
        { uri: "https://beminimalist.co/p", domain: "beminimalist.co" },
      ],
    });
    vi.mocked(queries.upsertProduct).mockResolvedValueOnce(
      makeDbProduct({
        brand: "Minimalist",
        name: "Niacinamide 10%",
        source: "web_search",
        sourceDomains: ["beminimalist.co"],
        confidence: "high",
      }),
    );

    const res = await resolveProduct(
      { query: "Minimalist Niacinamide 10%", forceWebSearch: true },
      { llm },
      { onWebSearch },
    );

    expect(queries.searchProductsByText).not.toHaveBeenCalled();
    expect(obf.searchObfByText).not.toHaveBeenCalled();
    expect(onWebSearch).toHaveBeenCalledTimes(1);
    expect(res.status).toBe("found");
    expect(queries.upsertProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "web_search",
        sourceDomains: ["beminimalist.co"],
      }),
    );
  });

  it("returns not_found when web search finds nothing or low-confidence list", async () => {
    vi.mocked(queries.searchProductsByText).mockResolvedValueOnce([]);
    vi.mocked(obf.searchObfByText).mockResolvedValueOnce([]);
    vi.mocked(webSearch.findIngredientsOnWeb).mockResolvedValueOnce({
      brand: "X",
      name: "Y",
      inciRaw: "Aqua, Glycerin", // < 4 ingredients -> low confidence
      sources: [{ uri: "https://example.com", domain: "example.com" }],
    });

    const res = await resolveProduct({ query: "Unknown Product" }, { llm });
    expect(res.status).toBe("not_found");
    expect(queries.upsertProduct).not.toHaveBeenCalled();
  });
});

