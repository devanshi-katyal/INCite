import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/queries", () => ({
  getProduct: vi.fn(),
  findCachedAnalysis: vi.fn(),
  getAllIngredientNames: vi.fn(),
  getIngredientsByCanonical: vi.fn(),
  ensureIngredientsExist: vi.fn(),
  saveAnalysis: vi.fn(),
}));

vi.mock("@/lib/pipeline/research-ingredient", () => ({
  researchIngredient: vi.fn(),
}));

import * as queries from "@/lib/db/queries";
import { FakeProvider } from "@/lib/llm/fake-provider";
import { name as NARRATE_PRODUCT_NAME } from "@/lib/llm/prompts/narrate-product";
import {
  analyzeProduct,
  resetLookupCache,
} from "@/lib/pipeline/analyze-product";
import * as researchMod from "@/lib/pipeline/research-ingredient";
import {
  ProductReport,
  type SkinProfile,
  type StreamEvent,
} from "@/lib/schemas";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const ANALYSIS_ID = "22222222-2222-4222-8222-222222222222";

const PROFILE: SkinProfile = {
  version: 1,
  skinType: "oily",
  isSensitive: true,
  concerns: ["acne", "dark_spots"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

const DB_PRODUCT: queries.ProductRow = {
  id: PRODUCT_ID,
  productKey: "test-niacinamide-serum",
  brand: "Test",
  name: "Niacinamide Serum",
  barcode: null,
  imageUrl: null,
  inciRaw: "Aqua, Niacinamide, Glycerin, Parfum, Unknownium [+/-] CI 77491",
  source: "user_edit",
  sourceUrls: [],
  sourceDomains: [],
  confidence: "high",
  confirmedCount: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("analyzeProduct", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLookupCache();
    vi.mocked(queries.getAllIngredientNames).mockResolvedValue([]);
    vi.mocked(queries.getIngredientsByCanonical).mockResolvedValue([
      {
        id: "ing-niacinamide",
        canonical: "niacinamide",
        displayName: "Niacinamide",
        slug: "niacinamide",
        synonyms: ["nicotinamide"],
        role: "active",
        activeClass: "niacinamide",
        isCuratedActive: true,
        isFlagged: false,
        cosingFunctions: [],
        pubmedTerms: ["niacinamide"],
        lastResearchedAt: new Date(),
        createdAt: new Date(),
      },
      {
        id: "ing-parfum",
        canonical: "parfum",
        displayName: "Fragrance",
        slug: "parfum",
        synonyms: ["fragrance"],
        role: "fragrance",
        activeClass: null,
        isCuratedActive: false,
        isFlagged: true,
        cosingFunctions: [],
        pubmedTerms: ["fragrance contact dermatitis"],
        lastResearchedAt: new Date(),
        createdAt: new Date(),
      },
    ]);
    vi.mocked(queries.saveAnalysis).mockResolvedValue(ANALYSIS_ID);
  });

  it("returns cached analysis immediately without calling research or LLM", async () => {
    const cachedReport = ProductReport.parse({
      reportVersion: 1,
      product: {
        id: PRODUCT_ID,
        brand: "Test",
        name: "Niacinamide Serum",
        imageUrl: null,
        source: "user_edit",
        sourceUrls: [],
        category: "serum",
        isRinseOff: false,
      },
      verdict: "good_fit",
      verdictText: "A good match for your sensitive, oily skin.",
      bottomLine: [],
      summary: [],
      concernFits: [
        {
          concern: "acne",
          level: "may_help",
          score: 3,
          topIngredientSlugs: ["niacinamide"],
          note: null,
          citationIds: [],
        },
      ],
      timeline: [],
      ingredients: [],
      mayContain: [],
      claims: [],
      riskFlags: [],
      generalNotes: [],
      caveats: [],
      citations: [],
      verification: {
        totalItems: 0,
        verifiedItems: 0,
        strippedCitations: 0,
        movedToGeneral: 0,
        retried: false,
      },
      model: "fake-model",
      createdAt: new Date().toISOString(),
    });

    vi.mocked(queries.getProduct).mockResolvedValue(DB_PRODUCT);
    vi.mocked(queries.findCachedAnalysis).mockResolvedValue({
      id: ANALYSIS_ID,
      kind: "product",
      productId: PRODUCT_ID,
      profileHash: "ph",
      inputHash: "ih",
      report: cachedReport,
      model: "fake-model",
      createdAt: new Date(),
    });

    const onCacheMiss = vi.fn();
    const events: StreamEvent[] = [];
    const llm = new FakeProvider({});

    const res = await analyzeProduct(
      PRODUCT_ID,
      PROFILE,
      { llm },
      (e) => events.push(e),
      { onCacheMiss },
    );

    expect(res.analysisId).toBe(ANALYSIS_ID);
    expect(onCacheMiss).not.toHaveBeenCalled();
    expect(researchMod.researchIngredient).not.toHaveBeenCalled();
    expect(events.map((e) => e.type)).toEqual(["progress", "result"]);
  });

  it("runs full pipeline, emits ordered progress events, includes mayContain, and saves report", async () => {
    vi.mocked(queries.getProduct).mockResolvedValue(DB_PRODUCT);
    vi.mocked(queries.findCachedAnalysis).mockResolvedValue(null);
    vi.mocked(researchMod.researchIngredient).mockImplementation(
      async (ing) => {
        if (ing.canonical === "niacinamide") {
          return [
            {
              ingredientSlug: "niacinamide",
              concern: "dark_spots",
              effect: "benefit",
              claimText: "Reduced dark spots.",
              plainText: "Faded dark spots after 4 weeks.",
              sampleSize: 50,
              concentration: "4%",
              durationWeeks: 4,
              evidenceLevel: "B",
              pmid: "TEST-1",
              doi: null,
              title: "Niacinamide reduces hyperpigmentation",
              journal: "J Derm",
              year: 2022,
              studyTypeLabel: "Placebo-controlled trial",
              abstract:
                "Topical niacinamide cream reduced dark spots in 4 weeks.",
            },
          ];
        }
        return [];
      },
    );

    const llm = new FakeProvider({
      [NARRATE_PRODUCT_NAME]: {
        bottomLine: [
          {
            text: "Niacinamide helps fade dark spots.",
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
            text: "Niacinamide studies suggest dark spots improve after 4 weeks.",
            citationIds: ["c1"],
          },
        ],
        generalNotes: ["Patch test before regular use."],
      },
    });

    const onCacheMiss = vi.fn();
    const events: StreamEvent[] = [];

    const { analysisId, report } = await analyzeProduct(
      PRODUCT_ID,
      PROFILE,
      { llm },
      (e) => events.push(e),
      { onCacheMiss },
    );

    expect(onCacheMiss).toHaveBeenCalledTimes(1);
    expect(analysisId).toBe(ANALYSIS_ID);
    expect(ProductReport.parse(report)).toBeTruthy();
    expect(report.mayContain).toEqual(["CI 77491"]);
    expect(report.riskFlags.some((f) => f.code === "fragrance_sensitive")).toBe(
      true,
    );
    expect(report.bottomLine[0]?.citationIds).toEqual(["c1"]);
    expect(report.caveats.some((c) => c.includes("1 ingredient"))).toBe(true);

    const steps = events
      .filter(
        (e): e is Extract<StreamEvent, { type: "progress" }> =>
          e.type === "progress",
      )
      .map((e) => e.step);
    expect(steps).toEqual([
      "parsing",
      "researching",
      "researching",
      "scoring",
      "writing",
      "verifying",
      "saving",
    ]);
    expect(events[events.length - 1]?.type).toBe("result");
  });

  it("still produces a valid ProductReport with empty narrative if the LLM fails entirely", async () => {
    vi.mocked(queries.getProduct).mockResolvedValue(DB_PRODUCT);
    vi.mocked(queries.findCachedAnalysis).mockResolvedValue(null);
    vi.mocked(researchMod.researchIngredient).mockResolvedValue([]);

    // FakeProvider missing prompt throws error during narrate
    const llm = new FakeProvider({});
    const { report } = await analyzeProduct(PRODUCT_ID, PROFILE, { llm });

    const validated = ProductReport.parse(report);
    expect(validated.bottomLine).toEqual([]);
    expect(validated.summary).toEqual([]);
    expect(validated.generalNotes).toEqual([]);
    expect(validated.verdict).toBe("insufficient_evidence");
  });
});
