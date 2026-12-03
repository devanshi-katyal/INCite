import { describe, expect, it } from "vitest";

import { buildTimeline } from "@/lib/pipeline/build-timeline";
import type { Claim, ParsedIngredient, SkinProfile } from "@/lib/schemas";

const PROFILE: SkinProfile = {
  version: 1,
  skinType: "combination",
  isSensitive: false,
  concerns: ["acne", "dark_spots", "fine_lines"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

function makeIng(slug: string, position: number): ParsedIngredient {
  return {
    position,
    raw: slug,
    canonical: slug,
    displayName: slug,
    slug,
    role: "active",
    activeClass: "niacinamide",
    isCuratedActive: true,
    isFlagged: false,
    matched: true,
    notes: [],
  };
}

describe("buildTimeline", () => {
  it("computes rounded median weeks, filters A-C benefit claims, keeps top 4, and sorts by weeks asc", () => {
    const ingredients = [
      makeIng("retinol", 1),
      makeIng("niacinamide", 2),
      makeIng("azelaic-acid", 3),
      makeIng("salicylic-acid", 4),
      makeIng("glycolic-acid", 5),
    ];

    const claims: Claim[] = [
      // (niacinamide, dark_spots): durations [4, 8] -> median 6, level B
      {
        ingredientSlug: "niacinamide",
        concern: "dark_spots",
        effect: "benefit",
        claimText: "c1",
        plainText: "p1",
        sampleSize: 40,
        concentration: "4%",
        durationWeeks: 4,
        evidenceLevel: "B",
        citationId: "c1",
      },
      {
        ingredientSlug: "niacinamide",
        concern: "dark_spots",
        effect: "benefit",
        claimText: "c2",
        plainText: "p2",
        sampleSize: 40,
        concentration: "5%",
        durationWeeks: 8,
        evidenceLevel: "B",
        citationId: "c2",
      },
      // (retinol, fine_lines): 12 weeks, level A
      {
        ingredientSlug: "retinol",
        concern: "fine_lines",
        effect: "benefit",
        claimText: "c3",
        plainText: "p3",
        sampleSize: 60,
        concentration: "0.5%",
        durationWeeks: 12,
        evidenceLevel: "A",
        citationId: "c3",
      },
      // (salicylic-acid, acne): 4 weeks, level B
      {
        ingredientSlug: "salicylic-acid",
        concern: "acne",
        effect: "benefit",
        claimText: "c4",
        plainText: "p4",
        sampleSize: 30,
        concentration: "2%",
        durationWeeks: 4,
        evidenceLevel: "B",
        citationId: "c4",
      },
      // (azelaic-acid, acne): 8 weeks, level B
      {
        ingredientSlug: "azelaic-acid",
        concern: "acne",
        effect: "benefit",
        claimText: "c5",
        plainText: "p5",
        sampleSize: 30,
        concentration: "15%",
        durationWeeks: 8,
        evidenceLevel: "B",
        citationId: "c5",
      },
      // (glycolic-acid, dark_spots): 2 weeks, level C -> dropped (5th by level/position)
      {
        ingredientSlug: "glycolic-acid",
        concern: "dark_spots",
        effect: "benefit",
        claimText: "c6",
        plainText: "p6",
        sampleSize: 20,
        concentration: "8%",
        durationWeeks: 2,
        evidenceLevel: "C",
        citationId: "c6",
      },
      // Level D ignored
      {
        ingredientSlug: "glycolic-acid",
        concern: "acne",
        effect: "benefit",
        claimText: "c7",
        plainText: "p7",
        sampleSize: null,
        concentration: null,
        durationWeeks: 1,
        evidenceLevel: "D",
        citationId: "c7",
      },
      // Concern not in profile ignored
      {
        ingredientSlug: "niacinamide",
        concern: "redness",
        effect: "benefit",
        claimText: "c8",
        plainText: "p8",
        sampleSize: 20,
        concentration: null,
        durationWeeks: 2,
        evidenceLevel: "A",
        citationId: "c8",
      },
    ];

    const timeline = buildTimeline(claims, PROFILE, ingredients);

    expect(timeline).toHaveLength(4);
    expect(timeline.map((t) => [t.ingredientSlug, t.weeks])).toEqual([
      ["salicylic-acid", 4],
      ["niacinamide", 6],
      ["azelaic-acid", 8],
      ["retinol", 12],
    ]);
    expect(timeline[0]?.text).toBe(
      "In studies, people noticed less breakouts after about 4 weeks.",
    );
    expect(timeline[1]?.citationIds).toEqual(["c1", "c2"]);
  });
});
