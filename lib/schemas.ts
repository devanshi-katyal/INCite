import { z } from "zod";

// ---------- Profile ----------
export const SkinType = z.enum(["oily", "dry", "combination", "normal"]);
export type SkinType = z.infer<typeof SkinType>;

export const Concern = z.enum([
  "acne", // "Breakouts"
  "oiliness", // "Oiliness & shine"
  "dark_spots", // "Dark spots & uneven tone"
  "post_acne_marks", // "Marks left after breakouts"
  "melasma", // "Melasma (patchy brown areas)"
  "fine_lines", // "Fine lines & wrinkles"
  "redness", // "Redness"
  "dryness", // "Dryness & dehydration"
  "texture", // "Rough or bumpy texture"
  "enlarged_pores", // "Visible pores"
  "barrier_damage", // "Irritated or damaged skin barrier"
]);
export type Concern = z.infer<typeof Concern>;

export const RxMedication = z.enum([
  "tretinoin",
  "adapalene",
  "tazarotene",
  "isotretinoin_oral",
  "benzoyl_peroxide_rx",
  "clindamycin",
  "azelaic_acid_rx",
  "hydroquinone",
]);
export type RxMedication = z.infer<typeof RxMedication>;

export const SkinProfile = z.object({
  version: z.literal(1),
  skinType: SkinType,
  isSensitive: z.boolean(),
  concerns: z.array(Concern).min(1).max(3),
  pregnancyStatus: z.enum([
    "pregnant_or_breastfeeding",
    "no",
    "prefer_not_to_say",
  ]),
  currentRx: z.array(RxMedication).max(8),
  knownAllergies: z.array(z.string().trim().min(2).max(60)).max(10),
});
export type SkinProfile = z.infer<typeof SkinProfile>;

// ---------- Ingredients ----------
export const IngredientRole = z.enum([
  "active",
  "humectant",
  "emollient",
  "occlusive",
  "emulsifier",
  "surfactant",
  "preservative",
  "fragrance",
  "fragrance_allergen",
  "essential_oil",
  "drying_alcohol",
  "uv_filter",
  "solvent",
  "thickener",
  "ph_adjuster",
  "colorant",
  "plant_extract",
  "other",
  "unknown",
]);
export type IngredientRole = z.infer<typeof IngredientRole>;

export const ActiveClass = z.enum([
  "retinoid",
  "aha",
  "bha",
  "pha",
  "vitamin_c",
  "niacinamide",
  "azelaic_acid",
  "benzoyl_peroxide",
  "brightening",
  "humectant_active",
  "barrier_lipid",
  "soothing",
  "antioxidant",
  "peptide",
  "uv_filter",
  "sulfur",
  "antimicrobial",
  "hydroquinone",
]);
export type ActiveClass = z.infer<typeof ActiveClass>;

export const ParsedIngredient = z.object({
  position: z.number().int().min(0), // 0-based order on label
  raw: z.string(), // as written on label
  canonical: z.string(), // lowercase canonical INCI
  displayName: z.string(), // Title Case for UI
  slug: z.string(),
  role: IngredientRole,
  activeClass: ActiveClass.nullable(),
  isCuratedActive: z.boolean(),
  isFlagged: z.boolean(),
  matched: z.boolean(), // false = unknown to our DB
  notes: z.array(z.string()), // e.g. ["nano"]
});
export type ParsedIngredient = z.infer<typeof ParsedIngredient>;

// ---------- Evidence ----------
export const CitationLevel = z.enum(["A", "B", "C", "D"]);
export type CitationLevel = z.infer<typeof CitationLevel>;

export const EvidenceLevel = z.enum(["A", "B", "C", "D", "E"]);
export type EvidenceLevel = z.infer<typeof EvidenceLevel>;

export const ClaimEffect = z.enum(["benefit", "risk", "no_effect"]);
export type ClaimEffect = z.infer<typeof ClaimEffect>;

export const Citation = z.object({
  id: z.string(), // per-report short id: "c1", "c2", ...
  pmid: z.string(),
  doi: z.string().nullable(),
  title: z.string(),
  journal: z.string(),
  year: z.number().int().nullable(),
  url: z.string().url(), // https://pubmed.ncbi.nlm.nih.gov/{pmid}/
  evidenceLevel: CitationLevel,
  studyTypeLabel: z.string(), // plain: "Review of many studies", "Placebo-controlled trial", ...
});
export type Citation = z.infer<typeof Citation>;

export const Claim = z.object({
  ingredientSlug: z.string(),
  concern: Concern,
  effect: ClaimEffect,
  claimText: z.string(), // technical, from extraction
  plainText: z.string(), // plain language, from extraction
  sampleSize: z.number().int().nullable(),
  concentration: z.string().nullable(),
  durationWeeks: z.number().nullable(),
  evidenceLevel: CitationLevel,
  citationId: z.string(), // "c3"
});
export type Claim = z.infer<typeof Claim>;

// ---------- Report ----------
export const ConcernFitLevel = z.enum([
  "likely_helps",
  "may_help",
  "weak_evidence",
  "not_enough_evidence",
]);
export type ConcernFitLevel = z.infer<typeof ConcernFitLevel>;

export const Verdict = z.enum([
  "good_fit",
  "mixed",
  "poor_fit",
  "insufficient_evidence",
]);
export type Verdict = z.infer<typeof Verdict>;

export const RiskSeverity = z.enum(["warning", "caution", "info"]);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const RiskFlag = z.object({
  id: z.string(), // "f1", "f2"
  code: z.string(), // e.g. "fragrance_sensitive"
  severity: RiskSeverity,
  ingredientSlugs: z.array(z.string()),
  message: z.string(), // plain language, from lib/data/copy.ts
  citationIds: z.array(z.string()),
});
export type RiskFlag = z.infer<typeof RiskFlag>;

export const ConcernFit = z.object({
  concern: Concern,
  level: ConcernFitLevel,
  score: z.number(),
  topIngredientSlugs: z.array(z.string()).max(3),
  note: z.string().nullable(), // LLM-written, verified
  citationIds: z.array(z.string()),
});
export type ConcernFit = z.infer<typeof ConcernFit>;

export const TimelineItem = z.object({
  ingredientSlug: z.string(),
  concern: Concern,
  weeks: z.number(),
  text: z.string(), // template-generated
  citationIds: z.array(z.string()),
});
export type TimelineItem = z.infer<typeof TimelineItem>;

export const NarrativeItem = z.object({
  text: z.string(),
  citationIds: z.array(z.string()),
  flagIds: z.array(z.string()),
});
export type NarrativeItem = z.infer<typeof NarrativeItem>;

export const ProductReport = z.object({
  reportVersion: z.literal(1),
  product: z.object({
    id: z.string().uuid(),
    brand: z.string().nullable(),
    name: z.string(),
    imageUrl: z.string().url().nullable(),
    source: z.enum(["obf", "web_search", "ocr", "user_edit"]),
    sourceUrls: z.array(z.string()),
    category: z.enum([
      "cleanser",
      "toner",
      "serum",
      "treatment",
      "eye",
      "moisturizer",
      "oil",
      "sunscreen",
      "mask",
      "other",
    ]),
    isRinseOff: z.boolean(),
  }),
  verdict: Verdict,
  verdictText: z.string(), // template
  bottomLine: z.array(NarrativeItem).max(3), // LLM, verified
  summary: z.array(NarrativeItem).max(5), // LLM, verified
  concernFits: z.array(ConcernFit),
  timeline: z.array(TimelineItem),
  ingredients: z.array(ParsedIngredient),
  mayContain: z.array(z.string()),
  claims: z.array(Claim),
  riskFlags: z.array(RiskFlag),
  generalNotes: z.array(z.string()).max(3), // LLM, uncited, shown as "Not backed by studies we found"
  caveats: z.array(z.string()), // template
  citations: z.array(Citation),
  verification: z.object({
    totalItems: z.number().int(),
    verifiedItems: z.number().int(),
    strippedCitations: z.number().int(),
    movedToGeneral: z.number().int(),
    retried: z.boolean(),
  }),
  model: z.string(),
  createdAt: z.string(),
});
export type ProductReport = z.infer<typeof ProductReport>;

// ---------- Routine ----------
export const Slot = z.enum(["AM", "PM", "both"]);
export type Slot = z.infer<typeof Slot>;

export const Frequency = z.enum([
  "daily",
  "alternate",
  "twice_weekly",
  "weekly",
]);
export type Frequency = z.infer<typeof Frequency>;

export const RoutineStepInput = z.object({
  productId: z.string().uuid(),
  slot: Slot,
  frequency: Frequency,
  categoryOverride: ProductReport.shape.product.shape.category.nullable(),
});
export type RoutineStepInput = z.infer<typeof RoutineStepInput>;

export const RoutineIssueKind = z.enum([
  "conflict",
  "gap",
  "redundancy",
  "safety",
  "over_exfoliation",
  "good_combo",
]);
export type RoutineIssueKind = z.infer<typeof RoutineIssueKind>;

export const RoutineIssue = z.object({
  id: z.string(),
  ruleId: z.string(),
  kind: RoutineIssueKind,
  severity: RiskSeverity,
  productIds: z.array(z.string()),
  slot: Slot.nullable(),
  message: z.string(), // from rule JSON
  citations: z.array(Citation),
});
export type RoutineIssue = z.infer<typeof RoutineIssue>;

export const RoutineReport = z.object({
  reportVersion: z.literal(1),
  steps: z.array(
    z.object({
      productId: z.string(),
      productName: z.string(),
      brand: z.string().nullable(),
      slot: Slot,
      frequency: Frequency,
      category: ProductReport.shape.product.shape.category,
      verdict: Verdict,
      analysisId: z.string().uuid(),
    }),
  ),
  issues: z.array(RoutineIssue),
  concernCoverage: z.array(
    z.object({
      concern: Concern,
      coveredBy: z.array(z.string()),
      level: ConcernFitLevel,
    }),
  ),
  suggestedOrder: z.object({
    AM: z.array(z.string()),
    PM: z.array(z.string()),
  }), // productIds
  summary: z.array(NarrativeItem).max(5),
  generalNotes: z.array(z.string()).max(3),
  citations: z.array(Citation),
  createdAt: z.string(),
});
export type RoutineReport = z.infer<typeof RoutineReport>;

// ---------- Streaming ----------
export const StreamEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    step: z.enum([
      "parsing",
      "researching",
      "scoring",
      "writing",
      "verifying",
      "saving",
      "products",
      "rules",
    ]),
    message: z.string(),
    current: z.number().int().optional(),
    total: z.number().int().optional(),
  }),
  z.object({
    type: z.literal("result"),
    analysisId: z.string().uuid().optional(),
    report: z.unknown(),
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
]);
export type StreamEvent = z.infer<typeof StreamEvent>;

