import type {
  CitationLevel,
  Claim,
  ConcernFit,
  ConcernFitLevel,
  EvidenceLevel,
  ParsedIngredient,
  RiskFlag,
  SkinProfile,
  Verdict,
} from "@/lib/schemas";

export const LEVEL_WEIGHT: Record<EvidenceLevel, number> = {
  A: 4,
  B: 3,
  C: 1.5,
  D: 0.5,
  E: 0,
};

export function positionFactor(pos: number): number {
  if (pos < 5) return 1.0;
  if (pos < 15) return 0.7;
  return 0.4;
}

export const RINSE_OFF_FACTOR = 0.5;
export const CONCERN_SCORE_CAP = 6;

const LEVEL_RANK: Record<CitationLevel, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
};

function getIngredientClaims(
  claimsByIngredient: Map<string, Claim[]> | Record<string, Claim[]>,
  slug: string,
): Claim[] {
  if (claimsByIngredient instanceof Map) {
    return claimsByIngredient.get(slug) ?? [];
  }
  return claimsByIngredient[slug] ?? [];
}

function fitLevelFromScore(score: number): ConcernFitLevel {
  if (score >= 4) return "likely_helps";
  if (score >= 1.5) return "may_help";
  if (score > 0) return "weak_evidence";
  return "not_enough_evidence";
}

export function scoreProduct(
  ingredients: ParsedIngredient[],
  claimsByIngredient: Map<string, Claim[]> | Record<string, Claim[]>,
  profile: SkinProfile,
  product: { isRinseOff: boolean },
): ConcernFit[] {
  const researched = ingredients.filter(
    (ing) => ing.isCuratedActive || ing.isFlagged,
  );
  const rinseMultiplier = product.isRinseOff ? RINSE_OFF_FACTOR : 1;

  return profile.concerns.map((concern) => {
    const contributions: Array<{
      slug: string;
      position: number;
      contribution: number;
      benefitClaims: Claim[];
    }> = [];

    for (const ing of researched) {
      const claims = getIngredientClaims(claimsByIngredient, ing.slug);
      const benefitClaims = claims.filter(
        (c) => c.concern === concern && c.effect === "benefit",
      );

      if (benefitClaims.length === 0) {
        continue;
      }

      let strength = Math.max(
        ...benefitClaims.map((c) => LEVEL_WEIGHT[c.evidenceLevel]),
      );

      const abBenefitCount = benefitClaims.filter(
        (c) => c.evidenceLevel === "A" || c.evidenceLevel === "B",
      ).length;
      if (abBenefitCount >= 3) {
        strength += 0.5;
      }

      const hasNoEffectAB = claims.some(
        (c) =>
          c.concern === concern &&
          c.effect === "no_effect" &&
          (c.evidenceLevel === "A" || c.evidenceLevel === "B"),
      );
      if (hasNoEffectAB) {
        strength = Math.max(0, strength - 1);
      }

      const contribution =
        strength * positionFactor(ing.position) * rinseMultiplier;
      if (contribution > 0) {
        contributions.push({
          slug: ing.slug,
          position: ing.position,
          contribution,
          benefitClaims,
        });
      }
    }

    const total = contributions.reduce(
      (sum, item) => sum + item.contribution,
      0,
    );
    const capped = Number(Math.min(CONCERN_SCORE_CAP, total).toPrecision(12));
    const score = Math.round(capped * 10) / 10;

    contributions.sort(
      (a, b) => b.contribution - a.contribution || a.position - b.position,
    );

    const top = contributions.slice(0, 3);
    const topIngredientSlugs = top.map((item) => item.slug);

    const topBenefitClaims = top
      .flatMap((item) => item.benefitClaims)
      .sort(
        (a, b) => LEVEL_RANK[a.evidenceLevel] - LEVEL_RANK[b.evidenceLevel],
      );

    const citationIds: string[] = [];
    const seenCitationIds = new Set<string>();
    for (const claim of topBenefitClaims) {
      if (!seenCitationIds.has(claim.citationId)) {
        seenCitationIds.add(claim.citationId);
        citationIds.push(claim.citationId);
        if (citationIds.length === 4) break;
      }
    }

    return {
      concern,
      level: fitLevelFromScore(score),
      score,
      topIngredientSlugs,
      note: null,
      citationIds,
    };
  });
}

export function computeVerdict(
  concernFits: ConcernFit[],
  riskFlags: RiskFlag[],
): Verdict {
  if (riskFlags.some((flag) => flag.severity === "warning")) {
    return "poor_fit";
  }

  if (
    concernFits.length > 0 &&
    concernFits.every((fit) => fit.level === "not_enough_evidence")
  ) {
    return "insufficient_evidence";
  }

  const helps = concernFits.filter(
    (fit) => fit.level === "likely_helps" || fit.level === "may_help",
  ).length;
  const cautions = riskFlags.filter(
    (flag) => flag.severity === "caution",
  ).length;

  if (helps >= Math.ceil(concernFits.length / 2) && cautions <= 1) {
    return "good_fit";
  }

  return "mixed";
}
