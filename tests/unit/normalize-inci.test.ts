import { describe, expect, it } from "vitest";

import { normalizeInci } from "@/lib/inci/normalize-inci";
import { parseInci } from "@/lib/inci/parse-inci";
import { buildLookup } from "@/lib/inci/synonyms";

describe("normalizeInci", () => {
  const lookup = buildLookup();

  it("maps synonyms to canonical names (vitamin b3 -> niacinamide)", () => {
    const { tokens } = parseInci("Water, Vitamin B3, Provitamin B5");
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({
      canonical: "water",
      matched: true,
      role: "solvent",
    });
    expect(parsed[1]).toMatchObject({
      canonical: "niacinamide",
      displayName: "Niacinamide",
      slug: "niacinamide",
      matched: true,
      role: "active",
      activeClass: "niacinamide",
      isCuratedActive: true,
    });
    expect(parsed[2]).toMatchObject({
      canonical: "panthenol",
      displayName: "Panthenol (Vitamin B5)",
      matched: true,
      isCuratedActive: true,
    });
  });

  it("handles slash-separated names like Aqua/Water/Eau and preserves exact slash keys", () => {
    const { tokens } = parseInci(
      "Aqua/Water/Eau, Caprylic/Capric Triglyceride",
    );
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({
      canonical: "water",
      matched: true,
      role: "solvent",
    });
    expect(parsed[1]).toMatchObject({
      canonical: "caprylic/capric triglyceride",
      matched: true,
      role: "emollient",
    });
  });

  it("falls back to text outside or inside parentheses when not known as-is", () => {
    const { tokens } = parseInci(
      "Tocopherol (Vitamin E), Butyrospermum Parkii (Shea) Butter, Botanical Blend (Vitamin C)",
    );
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({
      canonical: "tocopherol",
      displayName: "Vitamin E (Tocopherol)",
      matched: true,
    });
    expect(parsed[1]).toMatchObject({
      canonical: "butyrospermum parkii (shea) butter",
      matched: false,
      role: "emollient",
    });
    expect(parsed[2]).toMatchObject({
      canonical: "ascorbic acid",
      displayName: "Vitamin C (Ascorbic Acid)",
      matched: true,
    });

    const withSheaLookup = buildLookup([
      { canonical: "butyrospermum parkii butter", synonyms: [] },
    ]);
    const matchedShea = normalizeInci(
      parseInci("Butyrospermum Parkii (Shea) Butter").tokens,
      withSheaLookup,
    );
    expect(matchedShea[0]).toMatchObject({
      canonical: "butyrospermum parkii butter",
      matched: true,
      role: "emollient",
    });
  });

  it("fuzzy matches typos of length >= 8 via Levenshtein distance <= 2", () => {
    const { tokens } = parseInci("Niacinamde, Phenoxyethnol");
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({
      canonical: "niacinamide",
      matched: true,
      isCuratedActive: true,
    });
    expect(parsed[1]).toMatchObject({
      canonical: "phenoxyethanol",
      matched: true,
      role: "preservative",
    });
  });

  it("does not fuzzy match short names (length < 8)", () => {
    const { tokens } = parseInci("Retnol, Aquaa, Ureax");
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({ canonical: "retnol", matched: false });
    expect(parsed[1]).toMatchObject({ canonical: "aquaa", matched: false });
    expect(parsed[2]).toMatchObject({ canonical: "ureax", matched: false });
  });

  it("matches 'alcohol' to denatured alcohol without misclassifying fatty alcohols", () => {
    const { tokens } = parseInci(
      "Alcohol, Cetyl Alcohol, Cetearyl Alcohol, Stearyl Alcohol, Behenyl Alcohol",
    );
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed[0]).toMatchObject({
      canonical: "alcohol denat.",
      role: "drying_alcohol",
      isFlagged: true,
    });
    for (const fatty of parsed.slice(1)) {
      expect(fatty.role).toBe("emollient");
      expect(fatty.isFlagged).toBe(false);
    }
  });

  it("deduplicates by canonical name and keeps the first position", () => {
    const { tokens } = parseInci("Aqua, Glycerin, Water, Niacinamide, Eau");
    const parsed = normalizeInci(tokens, lookup);

    expect(parsed.map((p) => [p.canonical, p.position])).toEqual([
      ["water", 0],
      ["glycerin", 1],
      ["niacinamide", 3],
    ]);
  });

  it("merges extra DB names via buildLookup without overriding data files", () => {
    const customLookup = buildLookup([
      {
        canonical: "butyrospermum parkii butter",
        synonyms: ["shea butter"],
      },
    ]);
    const { tokens } = parseInci("Shea Butter");
    const parsed = normalizeInci(tokens, customLookup);

    expect(parsed[0]).toMatchObject({
      canonical: "butyrospermum parkii butter",
      matched: true,
      role: "emollient",
    });
  });

  describe("synthetic full ingredient lists (not real products)", () => {
    it("parses and classifies a synthetic foaming cleanser", () => {
      const syntheticCleanser =
        "Ingredients: Aqua, Cocamidopropyl Betaine, Glycerin, Sodium Laureth Sulfate, Niacinamide, Ceramide NP, Panthenol, Xanthan Gum, Citric Acid, Phenoxyethanol, Ethylhexylglycerin";
      const { tokens } = parseInci(syntheticCleanser);
      const parsed = normalizeInci(tokens, lookup);

      expect(parsed).toHaveLength(11);
      expect(parsed[0]).toMatchObject({
        position: 0,
        canonical: "water",
        role: "solvent",
      });
      expect(parsed[1]).toMatchObject({
        position: 1,
        canonical: "cocamidopropyl betaine",
        role: "surfactant",
      });
      expect(parsed[4]).toMatchObject({
        position: 4,
        canonical: "niacinamide",
        role: "active",
        activeClass: "niacinamide",
      });
      expect(parsed[5]).toMatchObject({
        position: 5,
        canonical: "ceramide np",
        role: "active",
        activeClass: "barrier_lipid",
      });
      expect(parsed[9]).toMatchObject({
        position: 9,
        canonical: "phenoxyethanol",
        role: "preservative",
      });
    });

    it("parses and classifies a synthetic niacinamide serum", () => {
      const syntheticSerum =
        "Water, Niacinamide, Pentylene Glycol, Zinc PCA, Propanediol, Sodium Hyaluronate, Allantoin, Xanthan Gum, Phenoxyethanol, Sodium Hydroxide";
      const { tokens } = parseInci(syntheticSerum);
      const parsed = normalizeInci(tokens, lookup);

      expect(parsed).toHaveLength(10);
      expect(parsed[1]).toMatchObject({
        position: 1,
        canonical: "niacinamide",
        role: "active",
        activeClass: "niacinamide",
      });
      expect(parsed[3]).toMatchObject({
        position: 3,
        canonical: "zinc pca",
        role: "active",
        activeClass: "antimicrobial",
      });
      expect(parsed[5]).toMatchObject({
        position: 5,
        canonical: "sodium hyaluronate",
        role: "active",
        activeClass: "humectant_active",
      });
      expect(parsed[6]).toMatchObject({
        position: 6,
        canonical: "allantoin",
        role: "active",
        activeClass: "soothing",
      });
      expect(parsed[9]).toMatchObject({
        position: 9,
        canonical: "sodium hydroxide",
        role: "ph_adjuster",
      });
    });

    it("parses and classifies a synthetic sunscreen including (nano) and may-contain", () => {
      const syntheticSunscreen =
        "Aqua/Water/Eau, Zinc Oxide (nano), Caprylic/Capric Triglyceride, Butyl Methoxydibenzoylmethane, Glycerin, Cetearyl Alcohol, Bis-Ethylhexyloxyphenol Methoxyphenyl Triazine, Tocopherol, Carbomer, Phenoxyethanol [+/-] CI 77491, CI 77492";
      const { tokens, mayContain } = parseInci(syntheticSunscreen);
      const parsed = normalizeInci(tokens, lookup);

      expect(parsed).toHaveLength(10);
      expect(mayContain).toEqual(["CI 77491", "CI 77492"]);
      expect(parsed[0]).toMatchObject({
        position: 0,
        canonical: "water",
        role: "solvent",
      });
      expect(parsed[1]).toMatchObject({
        position: 1,
        canonical: "zinc oxide",
        role: "uv_filter",
        activeClass: "uv_filter",
        notes: ["nano"],
      });
      expect(parsed[3]).toMatchObject({
        position: 3,
        canonical: "butyl methoxydibenzoylmethane",
        role: "uv_filter",
        activeClass: "uv_filter",
      });
      expect(parsed[5]).toMatchObject({
        position: 5,
        canonical: "cetearyl alcohol",
        role: "emollient",
      });
      expect(parsed[6]).toMatchObject({
        position: 6,
        canonical: "bis-ethylhexyloxyphenol methoxyphenyl triazine",
        role: "uv_filter",
        activeClass: "uv_filter",
      });
    });
  });
});
