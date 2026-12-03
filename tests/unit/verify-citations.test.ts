import { describe, expect, it } from "vitest";

import type { NarrateProductOutput } from "@/lib/llm/prompts/narrate-product";
import { verifyNarrative } from "@/lib/pipeline/verify-citations";

const CITATIONS = [
  {
    id: "c1",
    title: "Topical niacinamide reduces hyperpigmentation",
    abstract:
      "A 4% nicotinamide cream faded dark spots in 50 subjects over 8 weeks.",
  },
  {
    id: "c2",
    title: "Salicylic acid for acne vulgaris",
    abstract: "2% salicylic acid reduced acne lesions in a randomized trial.",
  },
];

function baseOutput(
  overrides: Partial<NarrateProductOutput> = {},
): NarrateProductOutput {
  return {
    bottomLine: [
      {
        text: "Niacinamide helps fade dark spots.",
        citationIds: ["c1"],
        flagIds: [],
      },
    ],
    summary: [],
    concernNotes: [],
    generalNotes: [],
    ...overrides,
  };
}

describe("verifyNarrative", () => {
  it("strips fake citation IDs and counts strippedCitations", () => {
    const out = verifyNarrative(
      baseOutput({
        bottomLine: [
          {
            text: "Niacinamide helps fade dark spots.",
            citationIds: ["c1", "c999"],
            flagIds: [],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: [] },
    );

    expect(out.output.bottomLine[0]?.citationIds).toEqual(["c1"]);
    expect(out.stats.strippedCitations).toBe(1);
    expect(out.stats.shouldRetry).toBe(true); // 1/1 = 100% > 30%
  });

  it("strips citation IDs whose title+abstract does not mention the named ingredient", () => {
    const out = verifyNarrative(
      baseOutput({
        bottomLine: [
          {
            text: "Retinol helps smooth fine lines.",
            citationIds: ["c1"], // c1 is niacinamide, not retinol
            flagIds: [],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: [] },
    );

    expect(out.output.bottomLine).toEqual([]);
    expect(out.output.generalNotes).toEqual([
      "Retinol helps smooth fine lines.",
    ]);
    expect(out.stats.strippedCitations).toBe(1);
    expect(out.stats.movedToGeneral).toBe(1);
  });

  it("accepts citation when abstract contains a synonym of the mentioned ingredient", () => {
    const out = verifyNarrative(
      baseOutput({
        bottomLine: [
          {
            // text says Niacinamide; abstract says nicotinamide (synonym)
            text: "Niacinamide helps fade dark spots.",
            citationIds: ["c1"],
            flagIds: [],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: [] },
    );

    expect(out.output.bottomLine).toHaveLength(1);
    expect(out.output.bottomLine[0]?.citationIds).toEqual(["c1"]);
    expect(out.stats.strippedCitations).toBe(0);
  });

  it("keeps items that have valid flagIds even with no citationIds, and strips unknown flagIds", () => {
    const out = verifyNarrative(
      baseOutput({
        bottomLine: [
          {
            text: "Contains fragrance which can irritate sensitive skin.",
            citationIds: [],
            flagIds: ["f1", "f99"],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: ["f1"] },
    );

    expect(out.output.bottomLine).toHaveLength(1);
    expect(out.output.bottomLine[0]?.flagIds).toEqual(["f1"]);
    expect(out.stats.movedToGeneral).toBe(0);
  });

  it("drops whole items containing 'proven' or 'clinically proven' or empty text across all fields", () => {
    const out = verifyNarrative(
      {
        bottomLine: [
          {
            text: "Niacinamide is clinically proven to clear skin.",
            citationIds: ["c1"],
            flagIds: [],
          },
          {
            text: "   ",
            citationIds: ["c1"],
            flagIds: [],
          },
        ],
        summary: [
          {
            text: "Proven results in two weeks.",
            citationIds: ["c2"],
            flagIds: [],
          },
          {
            text: "Salicylic acid helps clear breakouts.",
            citationIds: ["c2"],
            flagIds: [],
          },
        ],
        concernNotes: [
          {
            concern: "acne",
            text: "This is proven to work.",
            citationIds: ["c2"],
          },
        ],
        generalNotes: ["Proven to work overnight.", "Patch test before using."],
      },
      { citations: CITATIONS, flagIds: [] },
    );

    expect(out.output.bottomLine).toEqual([]);
    expect(out.output.summary).toHaveLength(1);
    expect(out.output.summary[0]?.text).toBe(
      "Salicylic acid helps clear breakouts.",
    );
    expect(out.output.concernNotes).toEqual([]);
    expect(out.output.generalNotes).toEqual(["Patch test before using."]);
  });

  it("moves uncited concernNotes to generalNotes so note becomes null while scoring citationIds stay untouched", () => {
    const out = verifyNarrative(
      baseOutput({
        concernNotes: [
          {
            concern: "dark_spots",
            text: "Helps even out skin tone.",
            citationIds: ["c999"],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: [] },
    );

    expect(out.output.concernNotes).toEqual([]);
    expect(out.output.generalNotes).toContain("Helps even out skin tone.");
    expect(out.stats.movedToGeneral).toBe(1);
  });

  it("skips ingredient-mention check when skipIngredientCheck is true (routine mode)", () => {
    const out = verifyNarrative(
      baseOutput({
        bottomLine: [
          {
            text: "Retinol should not be mixed with strong acids.",
            citationIds: ["c1"], // valid citation ID in ctx, even though abstract doesn't mention retinol
            flagIds: [],
          },
        ],
      }),
      { citations: CITATIONS, flagIds: [], skipIngredientCheck: true },
    );

    expect(out.output.bottomLine).toHaveLength(1);
    expect(out.output.bottomLine[0]?.citationIds).toEqual(["c1"]);
    expect(out.stats.strippedCitations).toBe(0);
  });

  it("triggers retry only when > 30% of items lost a citation, and caps generalNotes at 3", () => {
    const noRetry = verifyNarrative(
      {
        bottomLine: [
          { text: "Item 1", citationIds: ["c1"], flagIds: [] },
          { text: "Item 2", citationIds: ["c1"], flagIds: [] },
          { text: "Item 3", citationIds: ["c2"], flagIds: [] },
        ],
        summary: [
          { text: "Item 4", citationIds: ["c999"], flagIds: [] }, // 1/4 = 25% <= 30%
        ],
        concernNotes: [],
        generalNotes: ["Tip 1", "Tip 2", "Tip 3", "Tip 4"],
      },
      { citations: CITATIONS, flagIds: [] },
    );

    expect(noRetry.stats.shouldRetry).toBe(false);
    expect(noRetry.output.generalNotes).toHaveLength(3);

    const retry = verifyNarrative(
      {
        bottomLine: [
          { text: "Item 1", citationIds: ["c1"], flagIds: [] },
          { text: "Item 2", citationIds: ["c999"], flagIds: [] }, // 1/2 = 50% > 30%
        ],
        summary: [],
        concernNotes: [],
        generalNotes: [],
      },
      { citations: CITATIONS, flagIds: [] },
    );

    expect(retry.stats.shouldRetry).toBe(true);
    expect(retry.stats.invalidCitationIds).toEqual(["c999"]);
  });
});
