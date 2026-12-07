import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/queries", () => ({
  getClaimsForIngredients: vi.fn(),
  saveResearch: vi.fn(),
}));

vi.mock("@/lib/sources/pubmed", () => ({
  buildQueries: vi.fn((terms: string[]) => ({
    humanQuery: `HUMAN(${terms.join(",")})`,
    broadQuery: `BROAD(${terms.join(",")})`,
  })),
  searchPubMed: vi.fn(),
  fetchArticles: vi.fn(),
  isNarrativeReview: vi.fn((types: string[]) => {
    const lower = types.map((t) => t.toLowerCase());
    return (
      lower.includes("review") &&
      !lower.includes("systematic review") &&
      !lower.includes("meta-analysis")
    );
  }),
}));

import * as queries from "@/lib/db/queries";
import { FakeProvider } from "@/lib/llm/fake-provider";
import { name as EXTRACT_CLAIMS_NAME } from "@/lib/llm/prompts/extract-claims";
import { researchIngredient } from "@/lib/pipeline/research-ingredient";
import * as pubmed from "@/lib/sources/pubmed";

const BASE_INGREDIENT = {
  id: "00000000-0000-0000-0000-000000000001",
  canonical: "niacinamide",
  displayName: "Niacinamide",
  slug: "niacinamide",
  synonyms: ["nicotinamide", "vitamin b3"],
  pubmedTerms: ["niacinamide", "nicotinamide"],
  lastResearchedAt: null as Date | null,
};

function makeArticle(
  pmid: string,
  publicationTypes: string[] = ["Randomized Controlled Trial"],
): pubmed.PubMedArticle {
  return {
    pmid,
    title: `Study ${pmid}`,
    abstract: `Abstract for ${pmid}`,
    journal: "Journal of Dermatology",
    year: 2022,
    publicationTypes,
    doi: `10.1000/${pmid}`,
  };
}

describe("researchIngredient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cached DB claims without calling PubMed or LLM when researched within 90 days", async () => {
    const recentDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    vi.mocked(queries.getClaimsForIngredients).mockResolvedValue([
      {
        claim: {
          id: "c-id",
          ingredientId: BASE_INGREDIENT.id,
          citationId: "cit-id",
          concern: "dark_spots",
          effect: "benefit",
          claimText: "Reduced hyperpigmentation.",
          plainText: "Helped fade dark spots.",
          sampleSize: 50,
          concentration: "4%",
          durationWeeks: 8,
          population: "human",
          evidenceLevel: "B",
          createdAt: new Date(),
        },
        citation: {
          id: "cit-id",
          pmid: "TEST-1",
          doi: "10.1000/1",
          title: "Cached Study",
          journal: "J Derm",
          year: 2022,
          publicationTypes: ["Randomized Controlled Trial"],
          abstract: "Abstract",
          createdAt: new Date(),
        },
      },
    ]);

    const llm = new FakeProvider({});
    const spyJson = vi.spyOn(llm, "generateJson");

    const result = await researchIngredient(
      { ...BASE_INGREDIENT, lastResearchedAt: recentDate },
      { llm },
    );

    expect(queries.getClaimsForIngredients).toHaveBeenCalledWith([
      BASE_INGREDIENT.id,
    ]);
    expect(pubmed.searchPubMed).not.toHaveBeenCalled();
    expect(pubmed.fetchArticles).not.toHaveBeenCalled();
    expect(spyJson).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      ingredientSlug: "niacinamide",
      concern: "dark_spots",
      evidenceLevel: "B",
      pmid: "TEST-1",
    });
  });

  it("runs search -> fetch -> LLM -> save on cache miss", async () => {
    vi.mocked(pubmed.searchPubMed).mockResolvedValueOnce([
      "TEST-1",
      "TEST-2",
      "TEST-3",
    ]);
    vi.mocked(pubmed.fetchArticles).mockResolvedValue([
      makeArticle("TEST-1", ["Systematic Review"]),
      makeArticle("TEST-2", ["Randomized Controlled Trial"]),
      makeArticle("TEST-3", ["Clinical Trial"]),
    ]);

    const llm = new FakeProvider({
      [EXTRACT_CLAIMS_NAME]: {
        articles: [
          {
            pmid: "TEST-1",
            relevant: true,
            population: "human",
            claims: [
              {
                concern: "dark_spots",
                effect: "benefit",
                claimText: "Improved hyperpigmentation.",
                plainText: "Helped fade dark spots.",
                sampleSize: 100,
                concentration: "4%",
                durationWeeks: 8,
              },
            ],
          },
          {
            pmid: "TEST-2",
            relevant: true,
            population: "animal",
            claims: [
              {
                concern: "barrier_damage",
                effect: "benefit",
                claimText: "Reduced TEWL in mice.",
                plainText: "Helped mouse skin barrier.",
                sampleSize: 20,
                concentration: "2%",
                durationWeeks: 4,
              },
            ],
          },
          {
            pmid: "TEST-3",
            relevant: true,
            population: "human",
            claims: [],
          },
        ],
      },
    });

    const result = await researchIngredient(BASE_INGREDIENT, { llm });

    expect(pubmed.searchPubMed).toHaveBeenCalledTimes(1);
    expect(pubmed.fetchArticles).toHaveBeenCalledWith([
      "TEST-1",
      "TEST-2",
      "TEST-3",
    ]);
    expect(queries.saveResearch).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(2);
    expect(result[0]?.evidenceLevel).toBe("A");
    // RCT in animal population must be graded D per §8.4
    expect(result[1]?.evidenceLevel).toBe("D");
  });

  it("falls back to broadQuery when humanQuery returns fewer than 3 PMIDs and caps at 10", async () => {
    vi.mocked(pubmed.searchPubMed)
      .mockResolvedValueOnce(["TEST-1", "TEST-2"])
      .mockResolvedValueOnce([
        "TEST-2",
        "TEST-3",
        "TEST-4",
        "TEST-5",
        "TEST-6",
        "TEST-7",
        "TEST-8",
        "TEST-9",
        "TEST-10",
        "TEST-11",
        "TEST-12",
      ]);
    vi.mocked(pubmed.fetchArticles).mockResolvedValue([]);

    const llm = new FakeProvider({
      [EXTRACT_CLAIMS_NAME]: { articles: [] },
    });

    await researchIngredient(BASE_INGREDIENT, { llm });

    expect(pubmed.searchPubMed).toHaveBeenCalledTimes(2);
    expect(pubmed.searchPubMed).toHaveBeenNthCalledWith(
      1,
      "HUMAN(niacinamide,nicotinamide)",
      8,
    );
    expect(pubmed.searchPubMed).toHaveBeenNthCalledWith(
      2,
      "BROAD(niacinamide,nicotinamide)",
      5,
    );
    expect(pubmed.fetchArticles).toHaveBeenCalledWith([
      "TEST-1",
      "TEST-2",
      "TEST-3",
      "TEST-4",
      "TEST-5",
      "TEST-6",
      "TEST-7",
      "TEST-8",
      "TEST-9",
      "TEST-10",
    ]);
  });

  it("drops narrative reviews before calling the LLM", async () => {
    vi.mocked(pubmed.searchPubMed).mockResolvedValueOnce([
      "TEST-1",
      "TEST-2",
      "TEST-3",
    ]);
    vi.mocked(pubmed.fetchArticles).mockResolvedValue([
      makeArticle("TEST-1", ["Review", "Journal Article"]),
      makeArticle("TEST-2", ["Systematic Review", "Review"]),
    ]);

    const llm = new FakeProvider({
      [EXTRACT_CLAIMS_NAME]: {
        articles: [
          {
            pmid: "TEST-2",
            relevant: true,
            population: "human",
            claims: [
              {
                concern: "acne",
                effect: "benefit",
                claimText: "Reduced acne lesions.",
                plainText: "Helped reduce breakouts.",
                sampleSize: null,
                concentration: null,
                durationWeeks: 8,
              },
            ],
          },
        ],
      },
    });
    const spyJson = vi.spyOn(llm, "generateJson");

    const result = await researchIngredient(BASE_INGREDIENT, { llm });

    expect(spyJson).toHaveBeenCalledTimes(1);
    const userPrompt = spyJson.mock.calls[0]?.[0].user ?? "";
    expect(userPrompt).not.toContain("PMID: TEST-1");
    expect(userPrompt).toContain("PMID: TEST-2");
    expect(result).toHaveLength(1);
    expect(result[0]?.pmid).toBe("TEST-2");
  });

  it("ignores unknown PMIDs, drops relevant=false articles, and drops concern='other' claims", async () => {
    vi.mocked(pubmed.searchPubMed).mockResolvedValueOnce([
      "TEST-1",
      "TEST-2",
      "TEST-3",
    ]);
    vi.mocked(pubmed.fetchArticles).mockResolvedValue([
      makeArticle("TEST-1", ["Randomized Controlled Trial"]),
      makeArticle("TEST-2", ["Clinical Trial"]),
    ]);

    const llm = new FakeProvider({
      [EXTRACT_CLAIMS_NAME]: {
        articles: [
          {
            pmid: "FAKE-999",
            relevant: true,
            population: "human",
            claims: [
              {
                concern: "acne",
                effect: "benefit",
                claimText: "Hallucinated study.",
                plainText: "Should be ignored.",
                sampleSize: null,
                concentration: null,
                durationWeeks: null,
              },
            ],
          },
          {
            pmid: "TEST-1",
            relevant: false,
            population: "human",
            claims: [
              {
                concern: "acne",
                effect: "benefit",
                claimText: "Oral supplement study.",
                plainText: "Not topical.",
                sampleSize: null,
                concentration: null,
                durationWeeks: null,
              },
            ],
          },
          {
            pmid: "TEST-2",
            relevant: true,
            population: "human",
            claims: [
              {
                concern: "other",
                effect: "benefit",
                claimText: "Non-skin outcome.",
                plainText: "Should be dropped.",
                sampleSize: null,
                concentration: null,
                durationWeeks: null,
              },
              {
                concern: "redness",
                effect: "benefit",
                claimText: "Reduced facial erythema.",
                plainText: "Helped calm redness.",
                sampleSize: 30,
                concentration: "2%",
                durationWeeks: 4,
              },
            ],
          },
        ],
      },
    });

    const result = await researchIngredient(BASE_INGREDIENT, { llm });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      pmid: "TEST-2",
      concern: "redness",
      evidenceLevel: "C",
    });
    expect(queries.saveResearch).toHaveBeenCalledWith(
      BASE_INGREDIENT.id,
      [expect.objectContaining({ pmid: "TEST-2" })],
      [expect.objectContaining({ pmid: "TEST-2", concern: "redness" })],
    );
  });

  it("saves empty research and skips LLM when 0 PMIDs are found", async () => {
    vi.mocked(pubmed.searchPubMed).mockResolvedValue([]);

    const llm = new FakeProvider({});
    const spyJson = vi.spyOn(llm, "generateJson");

    const result = await researchIngredient(BASE_INGREDIENT, { llm });

    expect(result).toEqual([]);
    expect(spyJson).not.toHaveBeenCalled();
    expect(pubmed.fetchArticles).not.toHaveBeenCalled();
    expect(queries.saveResearch).toHaveBeenCalledWith(
      BASE_INGREDIENT.id,
      [],
      [],
    );
  });
});

