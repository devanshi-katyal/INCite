import { z } from "zod";

import { ClaimEffect, Concern } from "@/lib/schemas";
import type { PubMedArticle } from "@/lib/sources/pubmed";

export const name = "extract-claims" as const;

export const EXTRACT_CLAIMS_SYSTEM = `You are a careful research assistant. You read scientific abstracts about skincare ingredients
and extract ONLY what each abstract explicitly reports. You never add outside knowledge.

Rules:
- Judge each article separately. Mark relevant=false if it is not about the named ingredient
  applied to skin (topically) or tested for skin effects.
- population: "human" if people were studied, "animal", "in_vitro" (cells/lab), or "unclear".
- concern must be one of: acne, oiliness, dark_spots, post_acne_marks, melasma, fine_lines,
  redness, dryness, texture, enlarged_pores, barrier_damage, or "other".
  Mapping hints: hyperpigmentation/solar lentigines/uneven tone → dark_spots;
  post-inflammatory hyperpigmentation/erythema after acne → post_acne_marks;
  wrinkles/photoaging/elasticity → fine_lines; sebum → oiliness; TEWL/skin barrier/irritant
  dermatitis → barrier_damage; hydration/xerosis → dryness; rosacea/erythema → redness.
  Contact dermatitis / allergy / irritation caused BY the ingredient → effect "risk", concern "barrier_damage".
- effect: "benefit" (improved vs control or baseline), "no_effect" (no significant difference),
  "risk" (irritation, allergy, adverse effects).
- claimText: ≤ 25 words, technical, faithful to the abstract.
- plainText: ≤ 20 words, for a 12-year-old. No numbers except weeks. No jargon.
  Use "dark spots", "breakouts", "redness", "dryness", "fine lines".
- sampleSize, concentration (e.g. "4%"), durationWeeks: ONLY if written in the abstract, else null.
  Convert days to weeks (divide by 7, 1 decimal) and months to weeks (×4.3, round).
- Max 3 claims per article. Return every input pmid exactly once.`;

export const system = EXTRACT_CLAIMS_SYSTEM;

export function EXTRACT_CLAIMS_USER(
  ingredient: { displayName: string; synonyms: string[] },
  articles: PubMedArticle[],
): string {
  const synonymsText =
    ingredient.synonyms.length > 0 ? ingredient.synonyms.join(", ") : "none";

  const blocks = articles
    .map(
      (article) =>
        `---\nPMID: ${article.pmid}\nTitle: ${article.title}\nPublication types: ${article.publicationTypes.join(", ")}\nAbstract: ${article.abstract}\n---`,
    )
    .join("\n");

  return `Ingredient: ${ingredient.displayName} (also known as: ${synonymsText})\n\nArticles:\n${blocks}`;
}

export const user = EXTRACT_CLAIMS_USER;

export const ExtractClaimsOutput = z.object({
  articles: z.array(
    z.object({
      pmid: z.string(),
      relevant: z.boolean(),
      population: z.enum(["human", "animal", "in_vitro", "unclear"]),
      claims: z
        .array(
          z.object({
            concern: z.union([Concern, z.literal("other")]),
            effect: ClaimEffect,
            claimText: z.string().max(250),
            plainText: z.string().max(200),
            sampleSize: z.number().int().nullable(),
            concentration: z.string().nullable(),
            durationWeeks: z.number().nullable(),
          }),
        )
        .max(3),
    }),
  ),
});

export type ExtractClaimsOutput = z.infer<typeof ExtractClaimsOutput>;

