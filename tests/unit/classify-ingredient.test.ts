import { describe, expect, it } from "vitest";

import { classifyIngredient } from "@/lib/inci/classify-ingredient";

describe("classifyIngredient", () => {
  it("classifies curated actives as active or uv_filter", () => {
    expect(classifyIngredient("niacinamide")).toEqual({
      role: "active",
      activeClass: "niacinamide",
      isCuratedActive: true,
      isFlagged: false,
    });
    expect(classifyIngredient("zinc oxide")).toEqual({
      role: "uv_filter",
      activeClass: "uv_filter",
      isCuratedActive: true,
      isFlagged: false,
    });
  });

  it("classifies flagged ingredients with isFlagged = true", () => {
    expect(classifyIngredient("parfum")).toEqual({
      role: "fragrance",
      activeClass: null,
      isCuratedActive: false,
      isFlagged: true,
    });
    expect(classifyIngredient("alcohol denat.")).toEqual({
      role: "drying_alcohol",
      activeClass: null,
      isCuratedActive: false,
      isFlagged: true,
    });
  });

  it("classifies base-synonyms by canonical name", () => {
    expect(classifyIngredient("water")).toEqual({
      role: "solvent",
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
    });
    expect(classifyIngredient("cetearyl alcohol")).toEqual({
      role: "emollient",
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
    });
  });

  it("prioritizes curated/flagged/base over cosingFunctions", () => {
    expect(
      classifyIngredient("niacinamide", { cosingFunctions: ["EMOLLIENT"] }),
    ).toMatchObject({
      role: "active",
      isCuratedActive: true,
    });
  });

  it("maps cosingFunctions in priority order and falls back to other", () => {
    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["EMOLLIENT", "UV ABSORBER"],
      }).role,
    ).toBe("uv_filter");

    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["VISCOSITY CONTROLLING", "HUMECTANT"],
      }).role,
    ).toBe("humectant");

    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["FILM FORMING"],
      }).role,
    ).toBe("occlusive");

    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["FOAMING"],
      }).role,
    ).toBe("surfactant");

    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["BUFFERING"],
      }).role,
    ).toBe("ph_adjuster");

    expect(
      classifyIngredient("custom ingredient", {
        cosingFunctions: ["SKIN CONDITIONING"],
      }).role,
    ).toBe("other");
  });

  it("applies name heuristics when not in files or cosing", () => {
    expect(classifyIngredient("simmondsia chinensis seed oil").role).toBe(
      "emollient",
    );
    expect(classifyIngredient("aloe barbadensis leaf extract").role).toBe(
      "plant_extract",
    );
    expect(classifyIngredient("butyrospermum parkii butter").role).toBe(
      "emollient",
    );
    expect(classifyIngredient("ci 77491").role).toBe("colorant");
    expect(classifyIngredient("fd&c ci 19140").role).toBe("colorant");
  });

  it("returns unknown when nothing matches", () => {
    expect(classifyIngredient("mystery peptide x9")).toEqual({
      role: "unknown",
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
    });
  });
});

