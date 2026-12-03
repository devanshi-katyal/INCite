import "server-only";

import pLimit from "p-limit";

import { CAVEATS, SKIN_TYPE_TEXT, VERDICT_TEXT } from "@/lib/data/copy";
import curatedActivesJson from "@/lib/data/curated-actives.json";
import flaggedIngredientsJson from "@/lib/data/flagged-ingredients.json";
import {
  ensureIngredientsExist,
  findCachedAnalysis,
  getAllIngredientNames,
  getIngredientsByCanonical,
  getProduct,
  saveAnalysis,
  type EnsureIngredientInput,
} from "@/lib/db/queries";
import { AppError } from "@/lib/errors";
import { sha256, stableStringify } from "@/lib/hash";
import { normalizeInci } from "@/lib/inci/normalize-inci";
import { parseInci } from "@/lib/inci/parse-inci";
import { buildLookup, type InciLookup } from "@/lib/inci/synonyms";
import type { LLMProvider } from "@/lib/llm/provider";
import { logError } from "@/lib/logger";
import { buildRiskFlags } from "@/lib/pipeline/build-risk-flags";
import { buildTimeline } from "@/lib/pipeline/build-timeline";
import { categorizeProduct } from "@/lib/pipeline/categorize-product";
import { studyTypeLabel } from "@/lib/pipeline/grade-evidence";
import {
  narrateProduct,
  type CitationWithAbstract,
} from "@/lib/pipeline/narrate";
import {
  researchIngredient,
  type ResearchedClaim,
} from "@/lib/pipeline/research-ingredient";
import { computeVerdict, scoreProduct } from "@/lib/pipeline/score-product";
import {
  ProductReport,
  type CitationLevel,
  type Claim,
  type ParsedIngredient,
  type SkinProfile,
  type StreamEvent,
} from "@/lib/schemas";
import { slugify } from "@/lib/text/slug";

const RESEARCH_CONCURRENCY = 3;
const MAX_RESEARCHED_INGREDIENTS = 12;

const LEVEL_RANK: Record<CitationLevel, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
};

let memoizedLookup: InciLookup | null = null;

export function resetLookupCache(): void {
  memoizedLookup = null;
}

async function getMemoizedLookup(): Promise<InciLookup> {
  if (!memoizedLookup) {
    const extraNames = await getAllIngredientNames();
    memoizedLookup = buildLookup(extraNames);
  }
  return memoizedLookup;
}

const curatedSeedByCanonical = new Map(
  curatedActivesJson.map((item) => [item.canonical.toLowerCase(), item]),
);
const flaggedSeedByCanonical = new Map(
  flaggedIngredientsJson.map((item) => [item.canonical.toLowerCase(), item]),
);

function buildSeedIngredient(ing: ParsedIngredient): EnsureIngredientInput {
  const curated = curatedSeedByCanonical.get(ing.canonical);
  if (curated) {
    return {
      canonical: ing.canonical,
      displayName: curated.displayName,
      slug: slugify(ing.canonical),
      synonyms: curated.synonyms,
      role: curated.activeClass === "uv_filter" ? "uv_filter" : "active",
      activeClass: curated.activeClass,
      isCuratedActive: true,
      isFlagged: false,
      pubmedTerms: curated.pubmedTerms,
    };
  }

  const flagged = flaggedSeedByCanonical.get(ing.canonical);
  if (flagged) {
    return {
      canonical: ing.canonical,
      displayName: flagged.displayName,
      slug: slugify(ing.canonical),
      synonyms: flagged.synonyms,
      role: flagged.role,
      activeClass: null,
      isCuratedActive: false,
      isFlagged: true,
      pubmedTerms: flagged.pubmedTerms,
    };
  }

  return {
    canonical: ing.canonical,
    displayName: ing.displayName,
    slug: ing.slug,
    synonyms: [],
    role: ing.role,
    activeClass: ing.activeClass,
    isCuratedActive: ing.isCuratedActive,
    isFlagged: ing.isFlagged,
    pubmedTerms: [],
  };
}

function asProductSource(source: string): ProductReport["product"]["source"] {
  if (
    source === "obf" ||
    source === "web_search" ||
    source === "ocr" ||
    source === "user_edit"
  ) {
    return source;
  }
  return "web_search";
}

export async function analyzeProduct(
  productId: string,
  profile: SkinProfile,
  deps: { llm: LLMProvider },
  emit: (event: StreamEvent) => void = () => {},
  options?: { onCacheMiss?: () => Promise<void> },
): Promise<{ analysisId: string; report: ProductReport }> {
  emit({
    type: "progress",
    step: "parsing",
    message: "Checking product ingredients",
  });

  const product = await getProduct(productId);
  if (!product) {
    throw new AppError("NOT_FOUND", "Product not found");
  }

  const profileHash = sha256(stableStringify(profile));
  const inputHash = sha256(productId + product.inciRaw);

  const cached = await findCachedAnalysis(
    "product",
    inputHash,
    profileHash,
    30,
  );
  if (cached) {
    const parsedCached = ProductReport.safeParse(cached.report);
    if (parsedCached.success) {
      emit({
        type: "result",
        analysisId: cached.id,
        report: parsedCached.data,
      });
      return { analysisId: cached.id, report: parsedCached.data };
    }
  }

  if (options?.onCacheMiss) {
    await options.onCacheMiss();
  }

  const { tokens, mayContain } = parseInci(product.inciRaw);
  const lookup = await getMemoizedLookup();
  const preliminary = normalizeInci(tokens, lookup);

  const dbRows = await getIngredientsByCanonical(
    preliminary.map((ing) => ing.canonical),
  );
  const dbRowByCanonical = new Map(
    dbRows.map((row) => [row.canonical.toLowerCase(), row]),
  );

  const cosingByCanonical = new Map<string, string[]>();
  for (const row of dbRows) {
    if (row.cosingFunctions.length > 0) {
      cosingByCanonical.set(row.canonical.toLowerCase(), row.cosingFunctions);
    }
  }

  const ingredients =
    cosingByCanonical.size > 0
      ? normalizeInci(tokens, lookup, cosingByCanonical)
      : preliminary;

  const { category, isRinseOff } = categorizeProduct(product.name, ingredients);

  const toResearch = ingredients
    .filter((ing) => ing.isCuratedActive || ing.isFlagged)
    .slice(0, MAX_RESEARCHED_INGREDIENTS);

  const missingInDb = toResearch.filter(
    (ing) => !dbRowByCanonical.has(ing.canonical),
  );
  if (missingInDb.length > 0) {
    await ensureIngredientsExist(missingInDb.map(buildSeedIngredient));
    const refreshed = await getIngredientsByCanonical(
      missingInDb.map((ing) => ing.canonical),
    );
    for (const row of refreshed) {
      dbRowByCanonical.set(row.canonical.toLowerCase(), row);
    }
  }

  const researchLimit = pLimit(RESEARCH_CONCURRENCY);
  let completedResearch = 0;

  const researchedClaimsNested = await Promise.all(
    toResearch.map((ing) =>
      researchLimit(async () => {
        const dbRow = dbRowByCanonical.get(ing.canonical);
        if (!dbRow) {
          completedResearch += 1;
          return [] as ResearchedClaim[];
        }

        const claims = await researchIngredient(
          {
            id: dbRow.id,
            canonical: dbRow.canonical,
            displayName: dbRow.displayName,
            slug: dbRow.slug,
            synonyms: dbRow.synonyms,
            pubmedTerms: dbRow.pubmedTerms,
            lastResearchedAt: dbRow.lastResearchedAt,
          },
          deps,
        );

        completedResearch += 1;
        emit({
          type: "progress",
          step: "researching",
          message: `Checking research on ${ing.displayName}`,
          current: completedResearch,
          total: toResearch.length,
        });

        return claims;
      }),
    ),
  );

  const rawClaims = researchedClaimsNested.flat();

  // Step 6: deduplicate and assign citation short ids c1..cn ordered by evidence level then year desc
  const citationDrafts = new Map<
    string,
    {
      pmid: string;
      doi: string | null;
      title: string;
      journal: string;
      year: number | null;
      evidenceLevel: CitationLevel;
      studyTypeLabel: string;
      abstract: string;
    }
  >();

  for (const claim of rawClaims) {
    const existing = citationDrafts.get(claim.pmid);
    if (
      !existing ||
      LEVEL_RANK[claim.evidenceLevel] < LEVEL_RANK[existing.evidenceLevel]
    ) {
      citationDrafts.set(claim.pmid, {
        pmid: claim.pmid,
        doi: claim.doi,
        title: claim.title,
        journal: claim.journal,
        year: claim.year,
        evidenceLevel: claim.evidenceLevel,
        studyTypeLabel: studyTypeLabel(claim.evidenceLevel),
        abstract: claim.abstract,
      });
    }
  }

  const sortedCitationDrafts = Array.from(citationDrafts.values()).sort(
    (a, b) =>
      LEVEL_RANK[a.evidenceLevel] - LEVEL_RANK[b.evidenceLevel] ||
      (b.year ?? -Infinity) - (a.year ?? -Infinity) ||
      a.pmid.localeCompare(b.pmid),
  );

  const pmidToShortId = new Map<string, string>();
  const citationsWithAbstract: CitationWithAbstract[] =
    sortedCitationDrafts.map((draft, idx) => {
      const id = `c${idx + 1}`;
      pmidToShortId.set(draft.pmid, id);
      return {
        id,
        pmid: draft.pmid,
        doi: draft.doi,
        title: draft.title,
        journal: draft.journal,
        year: draft.year,
        url: `https://pubmed.ncbi.nlm.nih.gov/${draft.pmid}/`,
        evidenceLevel: draft.evidenceLevel,
        studyTypeLabel: draft.studyTypeLabel,
        abstract: draft.abstract,
      };
    });

  const claims: Claim[] = [];
  const claimsByIngredient = new Map<string, Claim[]>();

  for (const rawClaim of rawClaims) {
    const citationId = pmidToShortId.get(rawClaim.pmid);
    if (!citationId) continue;

    const claim: Claim = {
      ingredientSlug: rawClaim.ingredientSlug,
      concern: rawClaim.concern,
      effect: rawClaim.effect,
      claimText: rawClaim.claimText,
      plainText: rawClaim.plainText,
      sampleSize: rawClaim.sampleSize,
      concentration: rawClaim.concentration,
      durationWeeks: rawClaim.durationWeeks,
      evidenceLevel: rawClaim.evidenceLevel,
      citationId,
    };

    claims.push(claim);
    const list = claimsByIngredient.get(claim.ingredientSlug) ?? [];
    list.push(claim);
    claimsByIngredient.set(claim.ingredientSlug, list);
  }

  emit({
    type: "progress",
    step: "scoring",
    message: "Scoring for your skin",
  });

  const concernFits = scoreProduct(ingredients, claimsByIngredient, profile, {
    isRinseOff,
  });
  const riskFlags = buildRiskFlags(ingredients, claims, profile, {
    isRinseOff,
  });
  const verdict = computeVerdict(concernFits, riskFlags);
  const timeline = buildTimeline(claims, profile, ingredients);

  const skinText = profile.isSensitive
    ? `sensitive, ${SKIN_TYPE_TEXT[profile.skinType]}`
    : SKIN_TYPE_TEXT[profile.skinType];
  const verdictText = VERDICT_TEXT[verdict](skinText);

  const ingredientDisplayNames = new Map(
    ingredients.map((ing) => [ing.slug, ing.displayName]),
  );

  let bottomLine: ProductReport["bottomLine"] = [];
  let summary: ProductReport["summary"] = [];
  let generalNotes: string[] = [];
  let verification: ProductReport["verification"] = {
    totalItems: 0,
    verifiedItems: 0,
    strippedCitations: 0,
    movedToGeneral: 0,
    retried: false,
  };

  try {
    const narrated = await narrateProduct(
      {
        profile,
        verdict,
        concernFits,
        riskFlags,
        claims,
        citations: citationsWithAbstract,
        ingredientDisplayNames,
      },
      deps,
      (stage) => {
        emit({
          type: "progress",
          step: stage,
          message:
            stage === "writing"
              ? "Writing plain-language summary"
              : "Verifying citations",
        });
      },
    );

    bottomLine = narrated.bottomLine;
    summary = narrated.summary;
    generalNotes = narrated.generalNotes;
    verification = narrated.verification;

    for (const fit of concernFits) {
      fit.note = narrated.concernNotes.get(fit.concern) ?? null;
    }
  } catch (err: unknown) {
    logError("Narration failed; returning deterministic product report", {
      productId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const caveats = [CAVEATS.concentration];
  if (isRinseOff) {
    caveats.push(CAVEATS.rinseOff);
  }
  caveats.push(CAVEATS.formulaChanges, CAVEATS.notMedical);
  const unknownCount = ingredients.filter((ing) => !ing.matched).length;
  if (unknownCount > 0) {
    caveats.push(CAVEATS.unknownIngredients(unknownCount));
  }

  const citations = citationsWithAbstract.map((cit) => ({
    id: cit.id,
    pmid: cit.pmid,
    doi: cit.doi,
    title: cit.title,
    journal: cit.journal,
    year: cit.year,
    url: cit.url,
    evidenceLevel: cit.evidenceLevel,
    studyTypeLabel: cit.studyTypeLabel,
  }));

  const report = ProductReport.parse({
    reportVersion: 1,
    product: {
      id: product.id,
      brand: product.brand,
      name: product.name,
      imageUrl: product.imageUrl,
      source: asProductSource(product.source),
      sourceUrls: product.sourceUrls,
      category,
      isRinseOff,
    },
    verdict,
    verdictText,
    bottomLine,
    summary,
    concernFits,
    timeline,
    ingredients,
    mayContain,
    claims,
    riskFlags,
    generalNotes,
    caveats,
    citations,
    verification,
    model: deps.llm.modelName,
    createdAt: new Date().toISOString(),
  });

  emit({
    type: "progress",
    step: "saving",
    message: "Saving report",
  });

  const analysisId = await saveAnalysis({
    kind: "product",
    productId: product.id,
    profileHash,
    inputHash,
    report,
    model: deps.llm.modelName,
  });

  emit({
    type: "result",
    analysisId,
    report,
  });

  return { analysisId, report };
}
