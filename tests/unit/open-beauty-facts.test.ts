import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    OBF_USER_AGENT: "INCIte/0.1 (contact: test@example.com)",
  },
}));

import {
  fetchObfByBarcode,
  searchObfByText,
} from "@/lib/sources/open-beauty-facts";

describe("open-beauty-facts client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches product by barcode, sends User-Agent, prefers ingredients_text_en, and filters image host", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 1,
          product: {
            code: "3337875597395",
            product_name: "Foaming Cleanser",
            brands: "CeraVe, L'Oreal",
            ingredients_text: "Eau, Glycérine",
            ingredients_text_en: "Aqua, Glycerin, Niacinamide",
            image_front_url:
              "https://images.openbeautyfacts.org/images/products/123.jpg",
          },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const product = await fetchObfByBarcode("3337875597395");

    expect(product).toEqual({
      barcode: "3337875597395",
      name: "Foaming Cleanser",
      brand: "CeraVe",
      inciRaw: "Aqua, Glycerin, Niacinamide",
      imageUrl: "https://images.openbeautyfacts.org/images/products/123.jpg",
      sourceUrl: "https://world.openbeautyfacts.org/product/3337875597395",
    });

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe(
      "INCIte/0.1 (contact: test@example.com)",
    );
  });

  it("rejects image_front_url whose hostname does not end with openbeautyfacts.org", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 1,
            product: {
              code: "12345678",
              product_name: "Serum",
              brands: "Brand",
              ingredients_text: "Aqua, Glycerin",
              image_front_url: "https://evil-cdn.example.com/img.jpg",
            },
          }),
          { status: 200 },
        ),
      ),
    );

    const product = await fetchObfByBarcode("12345678");
    expect(product?.imageUrl).toBeNull();
  });

  it("returns null on 404 or status !== 1 or empty ingredients", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response("Not found", { status: 404 })),
    );
    expect(await fetchObfByBarcode("00000000")).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 1,
            product: {
              code: "12345678",
              product_name: "Empty",
              ingredients_text: "",
            },
          }),
          { status: 200 },
        ),
      ),
    );
    expect(await fetchObfByBarcode("12345678")).toBeNull();
  });

  it("searches by text, filters empty ingredients, and sorts by tokenSetSimilarity desc", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            products: [
              {
                code: "11111111",
                product_name: "Hydrating Lotion",
                brands: "OtherBrand",
                ingredients_text: "Aqua, Glycerin",
              },
              {
                code: "22222222",
                product_name: "Missing Ingredients",
                brands: "CeraVe",
                ingredients_text: "",
              },
              {
                code: "33333333",
                product_name: "Foaming Facial Cleanser",
                brands: "CeraVe",
                ingredients_text: "Aqua, Glycerin, Niacinamide",
                image_front_url: "https://static.openbeautyfacts.org/a.jpg",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    const results = await searchObfByText("CeraVe Foaming Facial Cleanser");
    expect(results).toHaveLength(2);
    expect(results[0]?.barcode).toBe("33333333");
    expect(results[0]?.sim).toBe(1);
    expect(results[1]?.barcode).toBe("11111111");
  });
});
