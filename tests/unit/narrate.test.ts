import { describe, expect, it, vi } from "vitest";

import { FakeProvider } from "@/lib/llm/fake-provider";
import { name as NARRATE_PRODUCT_NAME } from "@/lib/llm/prompts/narrate-product";
import { narrateProduct } from "@/lib/pipeline/narrate";
import type { Claim, ConcernFit, RiskFlag, SkinProfile } from "@/lib/schemas";

const PROFILE: SkinProfile = {
  version: 1,
  skinType: "oily",
  isSensitive: true,
  concerns: ["acne", "dark_spots"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

const CONCERN_FITS: ConcernFit[] = [
  {
    concern: "acne",
    level: "may_help",
    score: 3,
    topIngredientSlugs: ["niacinamide"],
    note: null,
    citationIds: ["c1"],
  },
  {
    concern: "dark_spots",
    level: "likely_helps",
    score: 4,
    topIngredientSlugs: ["niacinamide"],
    note: null,
    citationIds: ["c1"],
  },
];

const RISK_FLAGS: RiskFlag[] = [
  {
    id: "f1",
    code: "fragrance_sensitive",
    severity: "caution",
    ingredientSlugs: ["parfum"],
    message: "Contains fragrance.",
    citationIds: [],
  },
];

const CLAIMS: Claim[] = [
  {
    ingredientSlug: "niacinamide",
    concern: "dark_spots",
    effect: "benefit",
    claimText: "Reduced hyperpigmentation.",
    plainText: "Faded dark spots after 4 weeks.",
    sampleSize: 50,
    concentration: "4%",
    durationWeeks: 4,
    evidenceLevel: "B",
    citationId: "c1",
  },
];

const CITATIONS = [
  {
    id: "c1",
    pmid: "TEST-1",
    doi: null,
    title: "Niacinamide cream for dark spots",
    journal: "J Derm",
    year: 2022,
    url: "https://pubmed.ncbi.nlm.nih.gov/TEST-1/",
    evidenceLevel: "B" as const,
    studyTypeLabel: "Placebo-controlled trial",
    abstract: "Topical niacinamide faded dark spots in 50 people.",
  },
];

describe("narrateProduct", () => {
  it("runs once and returns verified output without retry when citations are valid", async () => {
    const llm = new FakeProvider({
      [NARRATE_PRODUCT_NAME]: {
        bottomLine: [
          {
            text: "Niacinamide may help fade dark spots.",
            citationIds: ["c1"],
            flagIds: [],
          },
          {
            text: "Contains fragrance which can irritate sensitive skin.",
            citationIds: [],
            flagIds: ["f1"],
          },
        ],
        summary: [
          {
            text: "Studies suggest niacinamide helps dark spots.",
            citationIds: ["c1"],
            flagIds: [],
          },
        ],
        concernNotes: [
          {
            concern: "dark_spots",
            text: "Niacinamide studies suggest dark spots fade over 4 weeks.",
            citationIds: ["c1"],
          },
        ],
        generalNotes: ["Patch test before daily use."],
      },
    });
    const spy = vi.spyOn(llm, "generateJson");

    const res = await narrateProduct(
      {
        profile: PROFILE,
        verdict: "good_fit",
        concernFits: CONCERN_FITS,
        riskFlags: RISK_FLAGS,
        claims: CLAIMS,
        citations: CITATIONS,
        ingredientDisplayNames: new Map([["niacinamide", "Niacinamide"]]),
      },
      { llm },
    );

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.verification.retried).toBe(false);
    expect(res.bottomLine).toHaveLength(2);
    expect(res.concernNotes.get("dark_spots")).toBe(
      "Niacinamide studies suggest dark spots fade over 4 weeks.",
    );
  });

  it("retries once when > 30% of items lose a citation and uses the second result", async () => {
    let calls = 0;
    const llm = new FakeProvider({
      [NARRATE_PRODUCT_NAME]: (args: { user: string }) => {
        calls += 1;
        if (calls === 1) {
          return {
            bottomLine: [
              {
                text: "Niacinamide helps dark spots.",
                citationIds: ["c99"], // invalid -> 100% lost
                flagIds: [],
              },
            ],
            summary: [],
            concernNotes: [],
            generalNotes: [],
          };
        }
        expect(args.user).toContain("c99");
        return {
          bottomLine: [
            {
              text: "Niacinamide helps dark spots.",
              citationIds: ["c1"],
              flagIds: [],
            },
          ],
          summary: [],
          concernNotes: [],
          generalNotes: [],
        };
      },
    });

    const res = await narrateProduct(
      {
        profile: PROFILE,
        verdict: "good_fit",
        concernFits: CONCERN_FITS,
        riskFlags: RISK_FLAGS,
        claims: CLAIMS,
        citations: CITATIONS,
        ingredientDisplayNames: new Map([["niacinamide", "Niacinamide"]]),
      },
      { llm },
    );

    expect(calls).toBe(2);
    expect(res.verification.retried).toBe(true);
    expect(res.bottomLine[0]?.citationIds).toEqual(["c1"]);
  });
});
