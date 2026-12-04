import { describe, expect, it, vi } from "vitest";

import { FakeProvider } from "@/lib/llm/fake-provider";
import {
  EXTRACT_FOUND_LIST_NAME,
  name as FIND_INGREDIENTS_NAME,
} from "@/lib/llm/prompts/find-ingredients";
import {
  extractDomain,
  findIngredientsOnWeb,
} from "@/lib/sources/web-ingredient-search";

describe("web-ingredient-search", () => {
  it("extracts domain from web.title when it looks like a hostname, else parses uri", () => {
    expect(
      extractDomain(
        "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc",
        "www.cerave.com",
      ),
    ).toBe("www.cerave.com");

    expect(
      extractDomain(
        "https://theordinary.com/en-us/niacinamide",
        "The Ordinary",
      ),
    ).toBe("theordinary.com");
  });

  it("returns null when grounded search returns NOT_FOUND", async () => {
    const llm = new FakeProvider({
      [FIND_INGREDIENTS_NAME]: {
        text: "NOT_FOUND",
        sources: [],
      },
    });
    const spyJson = vi.spyOn(llm, "generateJson");

    const res = await findIngredientsOnWeb("Nonexistent Product XYZ", { llm });
    expect(res).toBeNull();
    expect(spyJson).not.toHaveBeenCalled();
  });

  it("extracts structured ingredients and maps grounding source domains", async () => {
    const llm = new FakeProvider({
      [FIND_INGREDIENTS_NAME]: {
        text: "BRAND: CeraVe\nPRODUCT: Foaming Facial Cleanser\nINGREDIENTS: Aqua, Glycerin, Niacinamide, Panthenol\nSOURCE: cerave.com",
        sources: [
          {
            uri: "https://vertexaisearch.cloud.google.com/redirect/123",
            title: "cerave.com",
          },
          {
            uri: "https://incidecoder.com/products/cerave-foaming",
            title: "CeraVe Foaming Facial Cleanser ingredients",
          },
        ],
      },
      [EXTRACT_FOUND_LIST_NAME]: {
        found: true,
        brand: "CeraVe",
        name: "Foaming Facial Cleanser",
        inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
      },
    });

    const res = await findIngredientsOnWeb("CeraVe Foaming Facial Cleanser", {
      llm,
    });
    expect(res).toEqual({
      brand: "CeraVe",
      name: "Foaming Facial Cleanser",
      inciRaw: "Aqua, Glycerin, Niacinamide, Panthenol",
      sources: [
        {
          uri: "https://vertexaisearch.cloud.google.com/redirect/123",
          domain: "cerave.com",
        },
        {
          uri: "https://incidecoder.com/products/cerave-foaming",
          domain: "incidecoder.com",
        },
      ],
    });
  });
});
