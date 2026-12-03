import { describe, expect, it } from "vitest";

import { tokenSetSimilarity } from "@/lib/text/similarity";
import { slugify } from "@/lib/text/slug";

describe("tokenSetSimilarity", () => {
  it("returns 1 for identical strings regardless of case or punctuation", () => {
    expect(
      tokenSetSimilarity(
        "CeraVe Foaming Facial Cleanser!",
        "cerave foaming facial cleanser",
      ),
    ).toBe(1);
  });

  it("computes Jaccard similarity of word sets", () => {
    // {la, roche, posay, toleriane} vs {la, roche, posay, cleanser} -> 3 / 5 = 0.6
    expect(
      tokenSetSimilarity("La Roche-Posay Toleriane", "La Roche Posay Cleanser"),
    ).toBeCloseTo(0.6);
  });

  it("ignores duplicate tokens within a string (set semantics)", () => {
    expect(
      tokenSetSimilarity("Niacinamide Serum", "Niacinamide Serum Serum"),
    ).toBe(1);
  });

  it("returns 0 when there is no overlap or either string has no tokens", () => {
    expect(tokenSetSimilarity("Retinol Cream", "Zinc Sunscreen")).toBe(0);
    expect(tokenSetSimilarity("", "Retinol")).toBe(0);
    expect(tokenSetSimilarity("...", "   ")).toBe(0);
  });
});

describe("slugify", () => {
  it("converts names and canonicals into clean kebab-case slugs", () => {
    expect(slugify("Niacinamide")).toBe("niacinamide");
    expect(slugify("3-O-Ethyl Ascorbic Acid")).toBe("3-o-ethyl-ascorbic-acid");
    expect(slugify("Alcohol Denat.")).toBe("alcohol-denat");
    expect(slugify("Caprylic/Capric Triglyceride")).toBe(
      "caprylic-capric-triglyceride",
    );
  });
});
