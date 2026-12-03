import curatedActivesJson from "@/lib/data/curated-actives.json";
import flaggedIngredientsJson from "@/lib/data/flagged-ingredients.json";
import type { NarrateProductOutput } from "@/lib/llm/prompts/narrate-product";
import type { Concern, NarrativeItem } from "@/lib/schemas";

export interface VerifyCitationMeta {
  id: string;
  title: string;
  abstract: string;
}

export interface VerifyIngredientTerm {
  displayName: string;
  canonical: string;
  synonyms: string[];
}

export interface VerifyContext {
  citations: VerifyCitationMeta[];
  flagIds: string[];
  skipIngredientCheck?: boolean;
  ingredientTerms?: VerifyIngredientTerm[];
}

export interface VerificationStats {
  totalItems: number;
  verifiedItems: number;
  strippedCitations: number;
  movedToGeneral: number;
  shouldRetry: boolean;
  invalidCitationIds: string[];
}

export interface VerifyResult {
  output: NarrateProductOutput;
  stats: VerificationStats;
}

const PROVEN_RE = /\b(?:clinically\s+)?proven\b/i;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesWordBoundary(text: string, term: string): boolean {
  const clean = term.trim();
  if (!clean) return false;
  const re = new RegExp(`(?<![a-z0-9])${escapeRegex(clean)}(?![a-z0-9])`, "i");
  return re.test(text);
}

const DEFAULT_INGREDIENT_TERMS: VerifyIngredientTerm[] = [
  ...curatedActivesJson.map((item) => ({
    displayName: item.displayName,
    canonical: item.canonical,
    synonyms: item.synonyms,
  })),
  ...flaggedIngredientsJson.map((item) => ({
    displayName: item.displayName,
    canonical: item.canonical,
    synonyms: item.synonyms,
  })),
];

function findMentionedIngredients(
  text: string,
  terms: VerifyIngredientTerm[],
): VerifyIngredientTerm[] {
  const mentioned: VerifyIngredientTerm[] = [];

  for (const ing of terms) {
    const bareDisplay = ing.displayName.replace(/\s*\([^)]*\)/g, "").trim();
    const candidates = [
      ing.displayName,
      bareDisplay,
      ing.canonical,
      ...ing.synonyms,
    ];

    if (candidates.some((term) => matchesWordBoundary(text, term))) {
      mentioned.push(ing);
    }
  }

  return mentioned;
}

function citationSupportsAnyIngredient(
  citation: VerifyCitationMeta,
  ingredients: VerifyIngredientTerm[],
): boolean {
  const haystack = `${citation.title}\n${citation.abstract}`.toLowerCase();

  return ingredients.some((ing) => {
    const terms = [ing.canonical, ...ing.synonyms];
    return terms.some((term) => {
      const needle = term.toLowerCase().trim();
      return needle.length > 0 && haystack.includes(needle);
    });
  });
}

function isDisallowedText(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length === 0 || PROVEN_RE.test(trimmed);
}

export function verifyNarrative(
  rawOutput: NarrateProductOutput,
  ctx: VerifyContext,
): VerifyResult {
  const citationMap = new Map(ctx.citations.map((c) => [c.id, c]));
  const validFlagIds = new Set(ctx.flagIds);
  const terms = ctx.ingredientTerms ?? DEFAULT_INGREDIENT_TERMS;

  const totalItems =
    rawOutput.bottomLine.length +
    rawOutput.summary.length +
    rawOutput.concernNotes.length;

  let verifiedItems = 0;
  let strippedCitations = 0;
  let movedToGeneral = 0;
  let itemsWithLostCitation = 0;
  const invalidIdsUsed = new Set<string>();

  const verifiedGeneralNotes: string[] = rawOutput.generalNotes
    .map((note) => note.trim())
    .filter((note) => !isDisallowedText(note));

  function verifyItem(
    text: string,
    citationIds: string[],
    flagIds: string[],
  ): {
    kept: boolean;
    text: string;
    citationIds: string[];
    flagIds: string[];
  } {
    const trimmed = text.trim();
    if (isDisallowedText(trimmed)) {
      return { kept: false, text: "", citationIds: [], flagIds: [] };
    }

    let lostCitation = false;
    const validFlags = flagIds.filter((id) => validFlagIds.has(id));
    const mentioned = ctx.skipIngredientCheck
      ? []
      : findMentionedIngredients(trimmed, terms);

    const keptCitations: string[] = [];

    for (const cid of citationIds) {
      const citation = citationMap.get(cid);
      if (!citation) {
        strippedCitations += 1;
        lostCitation = true;
        invalidIdsUsed.add(cid);
        continue;
      }

      if (
        !ctx.skipIngredientCheck &&
        mentioned.length > 0 &&
        !citationSupportsAnyIngredient(citation, mentioned)
      ) {
        strippedCitations += 1;
        lostCitation = true;
        invalidIdsUsed.add(cid);
        continue;
      }

      keptCitations.push(cid);
    }

    if (lostCitation) {
      itemsWithLostCitation += 1;
    }

    if (keptCitations.length === 0 && validFlags.length === 0) {
      movedToGeneral += 1;
      verifiedGeneralNotes.push(trimmed);
      return { kept: false, text: "", citationIds: [], flagIds: [] };
    }

    verifiedItems += 1;
    return {
      kept: true,
      text: trimmed,
      citationIds: keptCitations,
      flagIds: validFlags,
    };
  }

  const bottomLine: NarrativeItem[] = [];
  for (const item of rawOutput.bottomLine) {
    const res = verifyItem(item.text, item.citationIds, item.flagIds);
    if (res.kept) {
      bottomLine.push({
        text: res.text,
        citationIds: res.citationIds,
        flagIds: res.flagIds,
      });
    }
  }

  const summary: NarrativeItem[] = [];
  for (const item of rawOutput.summary) {
    const res = verifyItem(item.text, item.citationIds, item.flagIds);
    if (res.kept) {
      summary.push({
        text: res.text,
        citationIds: res.citationIds,
        flagIds: res.flagIds,
      });
    }
  }

  const concernNotes: Array<{
    concern: Concern;
    text: string;
    citationIds: string[];
  }> = [];
  for (const item of rawOutput.concernNotes) {
    const res = verifyItem(item.text, item.citationIds, []);
    if (res.kept) {
      concernNotes.push({
        concern: item.concern,
        text: res.text,
        citationIds: res.citationIds,
      });
    }
  }

  const shouldRetry =
    totalItems > 0 && itemsWithLostCitation / totalItems > 0.3;

  return {
    output: {
      bottomLine,
      summary,
      concernNotes,
      generalNotes: verifiedGeneralNotes.slice(0, 3),
    },
    stats: {
      totalItems,
      verifiedItems,
      strippedCitations,
      movedToGeneral,
      shouldRetry,
      invalidCitationIds: Array.from(invalidIdsUsed),
    },
  };
}
