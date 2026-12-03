import { describe, expect, it } from "vitest";

import { categorizeProduct } from "@/lib/pipeline/categorize-product";
import type { ParsedIngredient } from "@/lib/schemas";

function makeUvFilter(position: number): ParsedIngredient {
  return {
    position,
    raw: "Zinc Oxide",
    canonical: "zinc oxide",
    displayName: "Zinc Oxide",
    slug: "zinc-oxide",
    role: "uv_filter",
    activeClass: "uv_filter",
    isCuratedActive: true,
    isFlagged: false,
    matched: true,
    notes: [],
  };
}

describe("categorizeProduct", () => {
  it("categorizes 12+ product names correctly and derives isRinseOff", () => {
    const cases: Array<[string, string, boolean]> = [
      ["Daily UV Defense SPF 50", "sunscreen", false],
      ["Invisible Sun Fluid", "sunscreen", false],
      ["Gentle Foaming Facial Cleanser", "cleanser", true],
      ["Hydrating Cleansing Micellar Water", "cleanser", true],
      ["Kaolin Clay Mask", "mask", true],
      ["Charcoal Peel-Off Mask", "mask", true],
      ["Brightening Eye Cream", "eye", false],
      ["Soothing Centella Toner", "toner", false],
      ["Hydrating Facial Mist", "toner", false],
      ["Niacinamide 10% Booster Serum", "serum", false],
      ["Blemish Spot Treatment Gel", "treatment", false],
      ["100% Plant-Derived Squalane Oil", "oil", false],
      ["Barrier Repair Gel Cream", "moisturizer", false],
      ["Daily Moisturizing Lotion", "moisturizer", false],
      ["Lipid Recovery Balm", "moisturizer", false],
      ["Multi-Purpose Skin Solution", "other", false],
    ];

    for (const [name, expectedCategory, expectedRinseOff] of cases) {
      expect(categorizeProduct(name)).toEqual({
        category: expectedCategory,
        isRinseOff: expectedRinseOff,
      });
    }
  });

  it("overrides category to sunscreen if a uv_filter appears in the top 15 ingredients", () => {
    expect(
      categorizeProduct("Daily Moisturizing Cream", [makeUvFilter(3)]),
    ).toEqual({
      category: "sunscreen",
      isRinseOff: false,
    });

    expect(
      categorizeProduct("Daily Moisturizing Cream", [makeUvFilter(15)]),
    ).toEqual({
      category: "moisturizer",
      isRinseOff: false,
    });
  });
});
