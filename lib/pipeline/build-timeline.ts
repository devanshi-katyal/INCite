import { CONCERN_LABELS } from "@/lib/data/concerns";
import { TIMELINE_TEXT } from "@/lib/data/copy";
import type {
  CitationLevel,
  Claim,
  Concern,
  ParsedIngredient,
  SkinProfile,
  TimelineItem,
} from "@/lib/schemas";

const LEVEL_RANK: Record<CitationLevel, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? 0;
  return (low + high) / 2;
}

export function buildTimeline(
  claims: Claim[],
  profile: SkinProfile,
  ingredients: ParsedIngredient[] = [],
): TimelineItem[] {
  const profileConcerns = new Set<Concern>(profile.concerns);
  const positionBySlug = new Map<string, number>(
    ingredients.map((ing) => [ing.slug, ing.position]),
  );

  const grouped = new Map<
    string,
    {
      ingredientSlug: string;
      concern: Concern;
      durations: number[];
      bestLevelRank: number;
      position: number;
      citationIds: Set<string>;
    }
  >();

  for (const claim of claims) {
    if (!profileConcerns.has(claim.concern)) continue;
    if (claim.effect !== "benefit") continue;
    if (claim.evidenceLevel === "D") continue;
    if (claim.durationWeeks === null) continue;

    const key = `${claim.ingredientSlug}::${claim.concern}`;
    const rank = LEVEL_RANK[claim.evidenceLevel];
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        ingredientSlug: claim.ingredientSlug,
        concern: claim.concern,
        durations: [claim.durationWeeks],
        bestLevelRank: rank,
        position:
          positionBySlug.get(claim.ingredientSlug) ?? Number.MAX_SAFE_INTEGER,
        citationIds: new Set([claim.citationId]),
      });
    } else {
      existing.durations.push(claim.durationWeeks);
      existing.bestLevelRank = Math.min(existing.bestLevelRank, rank);
      existing.citationIds.add(claim.citationId);
    }
  }

  const topFour = Array.from(grouped.values())
    .sort(
      (a, b) => a.bestLevelRank - b.bestLevelRank || a.position - b.position,
    )
    .slice(0, 4)
    .map((entry) => {
      const weeks = Math.round(median(entry.durations));
      return {
        ingredientSlug: entry.ingredientSlug,
        concern: entry.concern,
        weeks,
        text: TIMELINE_TEXT(CONCERN_LABELS[entry.concern].short, weeks),
        citationIds: Array.from(entry.citationIds),
      };
    });

  return topFour.sort((a, b) => a.weeks - b.weeks);
}
