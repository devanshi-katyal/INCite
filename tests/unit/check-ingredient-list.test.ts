import { describe, expect, it } from "vitest";

import { checkIngredientList } from "@/lib/pipeline/check-ingredient-list";

describe("checkIngredientList", () => {
  it("returns low when fewer than 4 or more than 80 ingredients", () => {
    expect(
      checkIngredientList("Aqua, Glycerin, Niacinamide", {
        brand: "Brand",
        sourceDomains: ["brand.com"],
      }),
    ).toBe("low");

    const over80 = Array.from({ length: 81 }, (_, i) => `Ingredient ${i}`).join(
      ", ",
    );
    expect(checkIngredientList(over80)).toBe("low");
  });

  it("returns low when duplicate canonicals exceed 2 or matchRate < 0.6", () => {
    expect(
      checkIngredientList("Aqua, Water, Eau, Glycerin, Glycerine, Niacinamide"),
    ).toBe("low"); // 3 duplicates (Water/Eau, Glycerine)

    expect(
      checkIngredientList(
        "Aqua, MysteryOne, MysteryTwo, MysteryThree, MysteryFour",
      ),
    ).toBe("low"); // 1/5 = 0.2 < 0.6
  });

  it("excludes mayContain tokens from total and matchRate", () => {
    // 4 matched main tokens + 5 unknown mayContain tokens -> should still evaluate main 4 only
    const result = checkIngredientList(
      "Aqua, Glycerin, Niacinamide, Panthenol [+/-] Pigment A, Pigment B, Pigment C, Pigment D, Pigment E",
      { brand: "CeraVe", sourceDomains: ["cerave.com"] },
    );
    expect(result).toBe("high");
  });

  it("returns high when matchRate >= 0.8 and domain includes brand or >= 2 distinct domains", () => {
    expect(
      checkIngredientList("Aqua, Glycerin, Niacinamide, Panthenol", {
        brand: "La Roche-Posay",
        sourceDomains: ["laroche-posay.com"],
      }),
    ).toBe("high");

    expect(
      checkIngredientList("Aqua, Glycerin, Niacinamide, Panthenol", {
        brand: "The Ordinary",
        sourceDomains: ["theordinary.com"],
      }),
    ).toBe("high");

    expect(
      checkIngredientList("Aqua, Glycerin, Niacinamide, Panthenol", {
        brand: "Some Brand",
        sourceDomains: ["sephora.com", "ulta.com"],
      }),
    ).toBe("high");
  });

  it("returns medium when matchRate >= 0.6 but < 0.8 or only 1 non-brand domain", () => {
    expect(
      checkIngredientList(
        "Aqua, Glycerin, Niacinamide, Panthenol, MysteryIngredient",
        { brand: "Test", sourceDomains: ["retailer.com"] },
      ),
    ).toBe("medium");

    expect(
      checkIngredientList("Aqua, Glycerin, Niacinamide, Panthenol", {
        brand: "Test",
        sourceDomains: ["openbeautyfacts.org"],
      }),
    ).toBe("medium");
  });
});
