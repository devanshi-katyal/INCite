import { describe, expect, it } from "vitest";

import { parseInci } from "@/lib/inci/parse-inci";

describe("parseInci", () => {
  it("returns empty tokens and mayContain for empty or whitespace input", () => {
    expect(parseInci("")).toEqual({ tokens: [], mayContain: [] });
    expect(parseInci("   \n\t  ")).toEqual({ tokens: [], mayContain: [] });
  });

  it("drops an 'Ingredients:' prefix within the first 40 characters", () => {
    const result = parseInci("Ingredients: Water, Glycerin, Niacinamide");
    expect(result.tokens).toEqual([
      { raw: "Water", position: 0, notes: [] },
      { raw: "Glycerin", position: 1, notes: [] },
      { raw: "Niacinamide", position: 2, notes: [] },
    ]);
  });

  it("drops prefixed labels like 'Active Ingredients (INCI):' case-insensitively", () => {
    const result = parseInci("ACTIVE INGREDIENTS: Salicylic Acid, Water");
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Salicylic Acid",
      "Water",
    ]);
  });

  it("does not drop text if 'ingredients:' appears after the first 40 chars", () => {
    const longPrefix =
      "Aqua, Glycerin, Propanediol, Butylene Glycol, Special Blend Ingredients: Niacinamide";
    const result = parseInci(longPrefix);
    expect(result.tokens[0]?.raw).toBe("Aqua");
    expect(result.tokens.length).toBeGreaterThan(1);
  });

  it("does not split commas inside parentheses or brackets", () => {
    const result = parseInci(
      "Water, PEG-100 Stearate (Emulsifier, Plant-Derived), Sodium Hyaluronate [Low, High MW], Glycerin",
    );
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Water",
      "PEG-100 Stearate (Emulsifier, Plant-Derived)",
      "Sodium Hyaluronate [Low, High MW]",
      "Glycerin",
    ]);
  });

  it("keeps slash-separated tokens like Aqua/Water/Eau intact", () => {
    const result = parseInci("Aqua/Water/Eau, Glycerin, Squalane");
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Aqua/Water/Eau",
      "Glycerin",
      "Squalane",
    ]);
  });

  it("splits off may-contain sections with [+/-], (+/-), +/-, or May Contain:", () => {
    const bracket = parseInci(
      "Water, Glycerin [+/-] Titanium Dioxide, CI 77491",
    );
    expect(bracket.tokens.map((t) => t.raw)).toEqual(["Water", "Glycerin"]);
    expect(bracket.mayContain).toEqual(["Titanium Dioxide", "CI 77491"]);

    const phrase = parseInci(
      "Zinc Oxide, Squalane. May Contain: Iron Oxides, Mica",
    );
    expect(phrase.tokens.map((t) => t.raw)).toEqual(["Zinc Oxide", "Squalane"]);
    expect(phrase.mayContain).toEqual(["Iron Oxides", "Mica"]);
  });

  it("removes asterisks, daggers, double daggers, and degree symbols", () => {
    const result = parseInci(
      "Aloe Barbadensis Leaf Juice*, Simmondsia Chinensis Oil†, Tocopherol‡, Alcohol°",
    );
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Aloe Barbadensis Leaf Juice",
      "Simmondsia Chinensis Oil",
      "Tocopherol",
      "Alcohol",
    ]);
  });

  it("extracts (nano) as a note and strips it from raw text", () => {
    const result = parseInci(
      "Water, Zinc Oxide (nano), Titanium Dioxide (NANO), Glycerin",
    );
    expect(result.tokens).toEqual([
      { raw: "Water", position: 0, notes: [] },
      { raw: "Zinc Oxide", position: 1, notes: ["nano"] },
      { raw: "Titanium Dioxide", position: 2, notes: ["nano"] },
      { raw: "Glycerin", position: 3, notes: [] },
    ]);
  });

  it("splits on bullet, middle-dot, semicolon, and pipe separators", () => {
    const result = parseInci(
      "Water • Glycerin · Propanediol; Panthenol | Niacinamide",
    );
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Water",
      "Glycerin",
      "Propanediol",
      "Panthenol",
      "Niacinamide",
    ]);
  });

  it("strips trailing periods and trailing superscript footnote numbers without harming numbered ingredients", () => {
    const result = parseInci(
      "Water¹, Glycerin¹², Quaternium-15, Polysorbate 20, Alcohol Denat., Phenoxyethanol.",
    );
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Water",
      "Glycerin",
      "Quaternium-15",
      "Polysorbate 20",
      "Alcohol Denat",
      "Phenoxyethanol",
    ]);
  });

  it("normalizes unicode (NFKC) and collapses newlines, tabs, and extra spaces", () => {
    const result = parseInci(
      "Ingredients:\r\n\tＮiacinamide,\n  Glycerin  ,   Panthenol",
    );
    expect(result.tokens.map((t) => t.raw)).toEqual([
      "Niacinamide",
      "Glycerin",
      "Panthenol",
    ]);
  });

  it("drops empty pieces and garbage pieces longer than 120 chars", () => {
    const garbage = "x".repeat(121);
    const result = parseInci(`Water, , ${garbage}, Glycerin`);
    expect(result.tokens).toEqual([
      { raw: "Water", position: 0, notes: [] },
      { raw: "Glycerin", position: 1, notes: [] },
    ]);
  });

  it("handles (+/-) without brackets in may-contain split", () => {
    const result = parseInci("Dimethicone, (+/-) CI 77891, CI 77492");
    expect(result.tokens.map((t) => t.raw)).toEqual(["Dimethicone"]);
    expect(result.mayContain).toEqual(["CI 77891", "CI 77492"]);
  });

  it("assigns sequential 0-based positions after filtering empty/garbage items", () => {
    const result = parseInci("Water, , , Niacinamide, , Zinc PCA.");
    expect(result.tokens.map((t) => [t.raw, t.position])).toEqual([
      ["Water", 0],
      ["Niacinamide", 1],
      ["Zinc PCA", 2],
    ]);
  });
});
