import "server-only";

import { CONCERN_LABELS } from "@/lib/data/concerns";
import {
  EVIDENCE_LABEL,
  FIT_LABEL,
  SKIN_TYPE_TEXT,
  VERDICT_TEXT,
} from "@/lib/data/copy";
import {
  NARRATE_PRODUCT_SYSTEM,
  NARRATE_PRODUCT_USER,
  NarrateProductOutput,
  name as NARRATE_PRODUCT_NAME,
} from "@/lib/llm/prompts/narrate-product";
import type { LLMProvider } from "@/lib/llm/provider";
import {
  verifyNarrative,
  type VerifyCitationMeta,
} from "@/lib/pipeline/verify-citations";
import type {
  Citation,
  Claim,
  Concern,
  ConcernFit,
  NarrativeItem,
  RiskFlag,
  SkinProfile,
  Verdict,
} from "@/lib/schemas";

export interface CitationWithAbstract extends Citation {
  abstract: string;
}

export interface NarrateProductInput {
  profile: SkinProfile;
  verdict: Verdict;
  concernFits: ConcernFit[];
  riskFlags: RiskFlag[];
  claims: Claim[];
  citations: CitationWithAbstract[];
  ingredientDisplayNames: Map<string, string>;
}

export interface NarrateProductResult {
  bottomLine: NarrativeItem[];
  summary: NarrativeItem[];
  concernNotes: Map<Concern, string>;
  generalNotes: string[];
  verification: {
    totalItems: number;
    verifiedItems: number;
    strippedCitations: number;
    movedToGeneral: number;
    retried: boolean;
  };
}

function buildProfileSummary(profile: SkinProfile): string {
  const skinBase = SKIN_TYPE_TEXT[profile.skinType];
  const skinLabel = profile.isSensitive ? `sensitive, ${skinBase}` : skinBase;
  const concerns = profile.concerns
    .map((c) => CONCERN_LABELS[c].label)
    .join(", ");
  return `${skinLabel} skin; main concerns: ${concerns}`;
}

export async function narrateProduct(
  input: NarrateProductInput,
  deps: { llm: LLMProvider },
  onStage?: (stage: "writing" | "verifying") => void,
): Promise<NarrateProductResult> {
  const skinText = input.profile.isSensitive
    ? `sensitive, ${SKIN_TYPE_TEXT[input.profile.skinType]}`
    : SKIN_TYPE_TEXT[input.profile.skinType];

  const narratePayload = {
    profileSummary: buildProfileSummary(input.profile),
    verdict: input.verdict,
    verdictText: VERDICT_TEXT[input.verdict](skinText),
    concernFits: input.concernFits.map((fit) => ({
      concern: fit.concern,
      concernLabel: CONCERN_LABELS[fit.concern].label,
      fitLabel: FIT_LABEL[fit.level],
      topIngredients: fit.topIngredientSlugs.map(
        (slug) => input.ingredientDisplayNames.get(slug) ?? slug,
      ),
      citationIds: fit.citationIds,
    })),
    FLAGS: input.riskFlags.map((flag) => ({
      id: flag.id,
      severity: flag.severity,
      message: flag.message,
    })),
    topClaims: input.claims.slice(0, 20).map((claim) => ({
      ingredient:
        input.ingredientDisplayNames.get(claim.ingredientSlug) ??
        claim.ingredientSlug,
      concern: CONCERN_LABELS[claim.concern].label,
      effect: claim.effect,
      plainText: claim.plainText,
      evidence: EVIDENCE_LABEL[claim.evidenceLevel].label,
      citationId: claim.citationId,
    })),
    CITATIONS: input.citations.map((cit) => ({
      id: cit.id,
      title: cit.title,
      year: cit.year,
      evidence: EVIDENCE_LABEL[cit.evidenceLevel].label,
    })),
  };

  const verifyMeta: VerifyCitationMeta[] = input.citations.map((c) => ({
    id: c.id,
    title: c.title,
    abstract: c.abstract,
  }));
  const flagIds = input.riskFlags.map((f) => f.id);

  onStage?.("writing");
  const baseUserPrompt = NARRATE_PRODUCT_USER(narratePayload);
  const firstOutput = await deps.llm.generateJson({
    promptName: NARRATE_PRODUCT_NAME,
    schema: NarrateProductOutput,
    system: NARRATE_PRODUCT_SYSTEM,
    user: baseUserPrompt,
  });

  onStage?.("verifying");
  let verified = verifyNarrative(firstOutput, {
    citations: verifyMeta,
    flagIds,
  });
  let retried = false;

  if (verified.stats.shouldRetry) {
    retried = true;
    const invalidList = verified.stats.invalidCitationIds.join(", ");
    onStage?.("writing");
    const retryOutput = await deps.llm.generateJson({
      promptName: NARRATE_PRODUCT_NAME,
      schema: NarrateProductOutput,
      system: NARRATE_PRODUCT_SYSTEM,
      user: `${baseUserPrompt}\n\nNOTE: Your previous response used invalid or mismatched citation IDs (${invalidList}). Only cite IDs from CITATIONS that match the ingredient mentioned.`,
    });

    onStage?.("verifying");
    verified = verifyNarrative(retryOutput, {
      citations: verifyMeta,
      flagIds,
    });
  }

  const concernNotes = new Map<Concern, string>();
  for (const note of verified.output.concernNotes) {
    concernNotes.set(note.concern, note.text);
  }

  return {
    bottomLine: verified.output.bottomLine,
    summary: verified.output.summary,
    concernNotes,
    generalNotes: verified.output.generalNotes,
    verification: {
      totalItems: verified.stats.totalItems,
      verifiedItems: verified.stats.verifiedItems,
      strippedCitations: verified.stats.strippedCitations,
      movedToGeneral: verified.stats.movedToGeneral,
      retried,
    },
  };
}

