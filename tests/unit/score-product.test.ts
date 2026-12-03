import { describe, expect, it } from "vitest";

import {
  CONCERN_SCORE_CAP,
  LEVEL_WEIGHT,
  RINSE_OFF_FACTOR,
  positionFactor,
  scoreProduct,
} from "@/lib/pipeline/score-product";
import type { Claim, ParsedIngredient, SkinProfile } from "@/lib/schemas";

function makeIngredient(
  overrides: Partial<ParsedIngredient> & {
    slug: string;
    position: number;
  },
): ParsedIngredient {
  return {
    raw: overrides.slug,
    canonical: overrides.slug,
    displayName: overrides.slug,
    role: "active",
    activeClass: "niacinamide",
    isCuratedActive: true,
    isFlagged: false,
    matched: true,
    notes: [],
    ...overrides,
  };
}

function makeClaim(
  overrides: Partial<Claim> & {
    ingredientSlug: string;
    citationId: string;
  },
): Claim {
  return {
    concern: "acne",
    effect: "benefit",
    claimText: "Improved acne.",
    plainText: "Helped breakouts.",
    sampleSize: 40,
    concentration: "4%",
    durationWeeks: 8,
    evidenceLevel: "B",
    ...overrides,
  };
}

const BASE_PROFILE: SkinProfile = {
  version: 1,
  skinType: "oily",
  isSensitive: false,
  concerns: ["acne", "dark_spots"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

describe("scoreProduct", () => {
  it("exports expected scoring constants and positionFactor", () => {
    expect(LEVEL_WEIGHT).toEqual({ A: 4, B: 3, C: 1.5, D: 0.5, E: 0 });
    expect(RINSE_OFF_FACTOR).toBe(0.5);
    expect(CONCERN_SCORE_CAP).toBe(6);
    expect(positionFactor(0)).toBe(1.0);
    expect(positionFactor(4)).toBe(1.0);
    expect(positionFactor(5)).toBe(0.7);
    expect(positionFactor(14)).toBe(0.7);
    expect(positionFactor(15)).toBe(0.4);
  });

  it("maps thresholds for likely_helps, may_help, weak_evidence, and not_enough_evidence", () => {
    const profile: SkinProfile = {
      ...BASE_PROFILE,
      concerns: ["acne", "dark_spots", "redness"],
    };

    const ingredients = [
      makeIngredient({ slug: "ing-a", position: 1 }), // factor 1.0
      makeIngredient({ slug: "ing-c", position: 6 }), // factor 0.7 -> C (1.5 * 0.7 = 1.05 -> 1.1)
      makeIngredient({ slug: "ing-b", position: 10 }), // factor 0.7 -> B (3 * 0.7 = 2.1)
    ];

    const claims = new Map<string, Claim[]>([
      [
        "ing-a",
        [
          makeClaim({
            ingredientSlug: "ing-a",
            concern: "acne",
            evidenceLevel: "A",
            citationId: "c1",
          }),
        ],
      ],
      [
        "ing-b",
        [
          makeClaim({
            ingredientSlug: "ing-b",
            concern: "dark_spots",
            evidenceLevel: "B",
            citationId: "c2",
          }),
        ],
      ],
      [
        "ing-c",
        [
          makeClaim({
            ingredientSlug: "ing-c",
            concern: "redness",
            evidenceLevel: "C",
            citationId: "c3",
          }),
        ],
      ],
    ]);

    const fits = scoreProduct(ingredients, claims, profile, {
      isRinseOff: false,
    });

    expect(fits[0]).toMatchObject({
      concern: "acne",
      score: 4,
      level: "likely_helps",
      topIngredientSlugs: ["ing-a"],
      citationIds: ["c1"],
    });
    expect(fits[1]).toMatchObject({
      concern: "dark_spots",
      score: 2.1,
      level: "may_help",
      topIngredientSlugs: ["ing-b"],
      citationIds: ["c2"],
    });
    expect(fits[2]).toMatchObject({
      concern: "redness",
      score: 1.1,
      level: "weak_evidence",
      topIngredientSlugs: ["ing-c"],
      citationIds: ["c3"],
    });

    const emptyFits = scoreProduct(ingredients, new Map(), profile, {
      isRinseOff: false,
    });
    expect(emptyFits[0]).toMatchObject({
      score: 0,
      level: "not_enough_evidence",
      topIngredientSlugs: [],
      citationIds: [],
    });
  });

  it("applies rinse-off factor, >=3 A/B bonus, no_effect penalty, and score cap", () => {
    const profile: SkinProfile = {
      ...BASE_PROFILE,
      concerns: ["acne"],
    };

    const ingredients = [
      makeIngredient({ slug: "ing-1", position: 0 }),
      makeIngredient({ slug: "ing-2", position: 1 }),
    ];

    // ing-1: max B (3) + 0.5 (>=3 A/B benefits) - 1 (no_effect B) = 2.5
    // ing-2: A (4)
    // leave-on sum = 6.5 -> capped at 6
    const claims = new Map<string, Claim[]>([
      [
        "ing-1",
        [
          makeClaim({
            ingredientSlug: "ing-1",
            concern: "acne",
            evidenceLevel: "B",
            citationId: "c1",
          }),
          makeClaim({
            ingredientSlug: "ing-1",
            concern: "acne",
            evidenceLevel: "B",
            citationId: "c2",
          }),
          makeClaim({
            ingredientSlug: "ing-1",
            concern: "acne",
            evidenceLevel: "B",
            citationId: "c3",
          }),
          makeClaim({
            ingredientSlug: "ing-1",
            concern: "acne",
            effect: "no_effect",
            evidenceLevel: "B",
            citationId: "c4",
          }),
        ],
      ],
      [
        "ing-2",
        [
          makeClaim({
            ingredientSlug: "ing-2",
            concern: "acne",
            evidenceLevel: "A",
            citationId: "c5",
          }),
        ],
      ],
    ]);

    const leaveOn = scoreProduct(ingredients, claims, profile, {
      isRinseOff: false,
    });
    expect(leaveOn[0]?.score).toBe(6);
    expect(leaveOn[0]?.topIngredientSlugs).toEqual(["ing-2", "ing-1"]);
    // Max 4 citations, prefer higher level (c5 is A, then c1/c2/c3 B)
    expect(leaveOn[0]?.citationIds).toEqual(["c5", "c1", "c2", "c3"]);

    const rinseOff = scoreProduct(ingredients, claims, profile, {
      isRinseOff: true,
    });
    // (2.5 + 4) * 0.5 = 3.25 -> rounded 3.3
    expect(rinseOff[0]?.score).toBe(3.3);
    expect(rinseOff[0]?.level).toBe("may_help");
  });

  it("limits topIngredientSlugs to top 3 and ignores non-researched or non-benefit-only ingredients", () => {
    const profile: SkinProfile = { ...BASE_PROFILE, concerns: ["acne"] };
    const ingredients = [
      makeIngredient({ slug: "i1", position: 0 }),
      makeIngredient({ slug: "i2", position: 1 }),
      makeIngredient({ slug: "i3", position: 5 }),
      makeIngredient({ slug: "i4", position: 16 }),
    ];

    const claims = new Map<string, Claim[]>([
      [
        "i1",
        [
          makeClaim({
            ingredientSlug: "i1",
            evidenceLevel: "C",
            citationId: "c1",
          }),
        ],
      ],
      [
        "i2",
        [
          makeClaim({
            ingredientSlug: "i2",
            evidenceLevel: "C",
            citationId: "c2",
          }),
        ],
      ],
      [
        "i3",
        [
          makeClaim({
            ingredientSlug: "i3",
            evidenceLevel: "C",
            citationId: "c3",
          }),
        ],
      ],
      [
        "i4",
        [
          makeClaim({
            ingredientSlug: "i4",
            evidenceLevel: "C",
            citationId: "c4",
          }),
        ],
      ],
    ]);

    const fits = scoreProduct(ingredients, claims, profile, {
      isRinseOff: false,
    });
    expect(fits[0]?.topIngredientSlugs).toEqual(["i1", "i2", "i3"]);
  });
});
