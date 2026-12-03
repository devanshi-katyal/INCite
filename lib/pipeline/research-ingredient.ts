import "server-only";

import {
  getClaimsForIngredients,
  saveResearch,
  type CitationInsertInput,
  type ClaimInsertInput,
} from "@/lib/db/queries";
import {
  EXTRACT_CLAIMS_SYSTEM,
  EXTRACT_CLAIMS_USER,
  ExtractClaimsOutput,
  name as EXTRACT_CLAIMS_NAME,
} from "@/lib/llm/prompts/extract-claims";
import type { LLMProvider } from "@/lib/llm/provider";
import { gradeEvidence, studyTypeLabel } from "@/lib/pipeline/grade-evidence";
import {
  CitationLevel,
  ClaimEffect,
  Concern,
  type CitationLevel as CitationLevelType,
  type ClaimEffect as ClaimEffectType,
  type Concern as ConcernType,
} from "@/lib/schemas";
import {
  buildQueries,
  fetchArticles,
  isNarrativeReview,
  searchPubMed,
} from "@/lib/sources/pubmed";

const CACHE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

export interface ResearchIngredientInput {
  id: string;
  canonical: string;
  displayName: string;
  slug: string;
  synonyms: string[];
  pubmedTerms: string[];
  lastResearchedAt: Date | null;
}

export interface ResearchedClaim {
  ingredientSlug: string;
  concern: ConcernType;
  effect: ClaimEffectType;
  claimText: string;
  plainText: string;
  sampleSize: number | null;
  concentration: string | null;
  durationWeeks: number | null;
  evidenceLevel: CitationLevelType;
  pmid: string;
  doi: string | null;
  title: string;
  journal: string;
  year: number | null;
  studyTypeLabel: string;
  abstract: string;
}

export interface ResearchIngredientStats {
  articlesFetched: number;
  claims: ResearchedClaim[];
}

export async function researchIngredientWithStats(
  ingredient: ResearchIngredientInput,
  deps: { llm: LLMProvider },
  options?: {
    force?: boolean;
    onProgress?: (message: string) => void;
  },
): Promise<ResearchIngredientStats> {
  options?.onProgress?.(`Checking research on ${ingredient.displayName}`);

  if (
    !options?.force &&
    ingredient.lastResearchedAt &&
    Date.now() - ingredient.lastResearchedAt.getTime() < CACHE_WINDOW_MS
  ) {
    const cached = await getClaimsForIngredients([ingredient.id]);
    const claims: ResearchedClaim[] = [];
    for (const row of cached) {
      const concern = Concern.safeParse(row.claim.concern);
      const effect = ClaimEffect.safeParse(row.claim.effect);
      const evidenceLevel = CitationLevel.safeParse(row.claim.evidenceLevel);
      if (!concern.success || !effect.success || !evidenceLevel.success) {
        continue;
      }

      claims.push({
        ingredientSlug: ingredient.slug,
        concern: concern.data,
        effect: effect.data,
        claimText: row.claim.claimText,
        plainText: row.claim.plainText,
        sampleSize: row.claim.sampleSize,
        concentration: row.claim.concentration,
        durationWeeks: row.claim.durationWeeks,
        evidenceLevel: evidenceLevel.data,
        pmid: row.citation.pmid,
        doi: row.citation.doi,
        title: row.citation.title,
        journal: row.citation.journal,
        year: row.citation.year,
        studyTypeLabel: studyTypeLabel(evidenceLevel.data),
        abstract: row.citation.abstract,
      });
    }

    return { articlesFetched: 0, claims };
  }

  const terms =
    ingredient.pubmedTerms.length > 0
      ? ingredient.pubmedTerms
      : [ingredient.canonical];
  const { humanQuery, broadQuery } = buildQueries(terms);

  const humanPmids = await searchPubMed(humanQuery, 8);
  const mergedSet = new Set<string>(humanPmids);

  if (humanPmids.length < 3) {
    const broadPmids = await searchPubMed(broadQuery, 5);
    for (const pmid of broadPmids) {
      mergedSet.add(pmid);
    }
  }

  const pmids = Array.from(mergedSet).slice(0, 10);
  if (pmids.length === 0) {
    await saveResearch(ingredient.id, [], []);
    return { articlesFetched: 0, claims: [] };
  }

  const fetched = await fetchArticles(pmids);
  const articles = fetched.filter(
    (article) => !isNarrativeReview(article.publicationTypes),
  );

  if (articles.length === 0) {
    await saveResearch(ingredient.id, [], []);
    return { articlesFetched: fetched.length, claims: [] };
  }

  const extraction = await deps.llm.generateJson({
    promptName: EXTRACT_CLAIMS_NAME,
    schema: ExtractClaimsOutput,
    system: EXTRACT_CLAIMS_SYSTEM,
    user: EXTRACT_CLAIMS_USER(ingredient, articles),
  });

  const articleByPmid = new Map(
    articles.map((article) => [article.pmid, article]),
  );
  const seenPmids = new Set<string>();

  const citationsToSave: CitationInsertInput[] = [];
  const claimsToSave: ClaimInsertInput[] = [];
  const resultClaims: ResearchedClaim[] = [];

  for (const extractedArticle of extraction.articles) {
    if (seenPmids.has(extractedArticle.pmid)) continue;
    const sourceArticle = articleByPmid.get(extractedArticle.pmid);
    if (!sourceArticle || !extractedArticle.relevant) {
      continue;
    }
    seenPmids.add(extractedArticle.pmid);

    const validClaims = extractedArticle.claims.filter(
      (claim): claim is typeof claim & { concern: ConcernType } =>
        claim.concern !== "other",
    );

    if (validClaims.length === 0) {
      continue;
    }

    citationsToSave.push({
      pmid: sourceArticle.pmid,
      doi: sourceArticle.doi,
      title: sourceArticle.title,
      journal: sourceArticle.journal,
      year: sourceArticle.year,
      publicationTypes: sourceArticle.publicationTypes,
      abstract: sourceArticle.abstract,
    });

    const evidenceLevel = gradeEvidence(
      sourceArticle.publicationTypes,
      extractedArticle.population,
    );

    for (const claim of validClaims) {
      claimsToSave.push({
        pmid: sourceArticle.pmid,
        concern: claim.concern,
        effect: claim.effect,
        claimText: claim.claimText,
        plainText: claim.plainText,
        sampleSize: claim.sampleSize,
        concentration: claim.concentration,
        durationWeeks: claim.durationWeeks,
        population: extractedArticle.population,
        evidenceLevel,
      });

      resultClaims.push({
        ingredientSlug: ingredient.slug,
        concern: claim.concern,
        effect: claim.effect,
        claimText: claim.claimText,
        plainText: claim.plainText,
        sampleSize: claim.sampleSize,
        concentration: claim.concentration,
        durationWeeks: claim.durationWeeks,
        evidenceLevel,
        pmid: sourceArticle.pmid,
        doi: sourceArticle.doi,
        title: sourceArticle.title,
        journal: sourceArticle.journal,
        year: sourceArticle.year,
        studyTypeLabel: studyTypeLabel(evidenceLevel),
        abstract: sourceArticle.abstract,
      });
    }
  }

  await saveResearch(ingredient.id, citationsToSave, claimsToSave);
  return { articlesFetched: fetched.length, claims: resultClaims };
}

export async function researchIngredient(
  ingredient: ResearchIngredientInput,
  deps: { llm: LLMProvider },
  options?: {
    force?: boolean;
    onProgress?: (message: string) => void;
  },
): Promise<ResearchedClaim[]> {
  const { claims } = await researchIngredientWithStats(
    ingredient,
    deps,
    options,
  );
  return claims;
}
