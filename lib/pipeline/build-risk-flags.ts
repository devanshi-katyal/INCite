import { RISK_TEXT } from "@/lib/data/copy";
import type {
  Claim,
  ParsedIngredient,
  RiskFlag,
  RiskSeverity,
  SkinProfile,
} from "@/lib/schemas";

const RX_IRRITATING = new Set(["tretinoin", "adapalene", "tazarotene"]);
const PHOTOTOXIC_OILS = new Set([
  "citrus aurantium bergamia peel oil",
  "citrus limon peel oil",
]);

export function buildRiskFlags(
  ingredients: ParsedIngredient[],
  claims: Claim[],
  profile: SkinProfile,
  product: { isRinseOff: boolean },
): RiskFlag[] {
  const drafts: Array<Omit<RiskFlag, "id">> = [];

  // 1. Known allergies
  for (const allergy of profile.knownAllergies) {
    const needle = allergy.trim().toLowerCase();
    if (!needle) continue;
    const matches = ingredients.filter(
      (ing) =>
        ing.canonical.toLowerCase().includes(needle) ||
        ing.displayName.toLowerCase().includes(needle),
    );
    if (matches.length > 0) {
      drafts.push({
        code: "known_allergy",
        severity: "warning",
        ingredientSlugs: matches.map((m) => m.slug),
        message: RISK_TEXT.known_allergy(allergy),
        citationIds: [],
      });
    }
  }

  // 2. Pregnancy / breastfeeding
  if (profile.pregnancyStatus === "pregnant_or_breastfeeding") {
    const retinoids = ingredients.filter(
      (ing) => ing.activeClass === "retinoid",
    );
    if (retinoids.length > 0) {
      drafts.push({
        code: "pregnancy_retinoid",
        severity: "warning",
        ingredientSlugs: retinoids.map((i) => i.slug),
        message: RISK_TEXT.pregnancy_retinoid,
        citationIds: [],
      });
    }

    const hydroquinones = ingredients.filter(
      (ing) => ing.activeClass === "hydroquinone",
    );
    if (hydroquinones.length > 0) {
      drafts.push({
        code: "pregnancy_hydroquinone",
        severity: "warning",
        ingredientSlugs: hydroquinones.map((i) => i.slug),
        message: RISK_TEXT.pregnancy_hydroquinone,
        citationIds: [],
      });
    }

    if (!product.isRinseOff) {
      const topSalicylic = ingredients.filter(
        (ing) => ing.canonical === "salicylic acid" && ing.position < 5,
      );
      if (topSalicylic.length > 0) {
        drafts.push({
          code: "pregnancy_salicylic",
          severity: "caution",
          ingredientSlugs: topSalicylic.map((i) => i.slug),
          message: RISK_TEXT.pregnancy_salicylic,
          citationIds: [],
        });
      }
    }
  }

  // 3. Fragrance on sensitive leave-on
  if (profile.isSensitive && !product.isRinseOff) {
    const fragranced = ingredients.filter(
      (ing) =>
        ing.role === "fragrance" ||
        ing.role === "fragrance_allergen" ||
        ing.role === "essential_oil",
    );
    if (fragranced.length > 0) {
      drafts.push({
        code: "fragrance_sensitive",
        severity: "caution",
        ingredientSlugs: fragranced.map((i) => i.slug),
        message: RISK_TEXT.fragrance_sensitive,
        citationIds: [],
      });
    }
  }

  // 4. Phototoxic essential oils (leave-on)
  if (!product.isRinseOff) {
    const phototoxic = ingredients.filter((ing) =>
      PHOTOTOXIC_OILS.has(ing.canonical),
    );
    if (phototoxic.length > 0) {
      drafts.push({
        code: "essential_oil_phototoxic",
        severity: "caution",
        ingredientSlugs: phototoxic.map((i) => i.slug),
        message: RISK_TEXT.essential_oil_phototoxic,
        citationIds: [],
      });
    }
  }

  // 5. Topical prescription irritation (leave-on)
  if (
    !product.isRinseOff &&
    profile.currentRx.some((rx) => RX_IRRITATING.has(rx))
  ) {
    const exfoliatingOrRetinoid = ingredients.filter(
      (ing) =>
        ing.activeClass === "aha" ||
        ing.activeClass === "bha" ||
        ing.activeClass === "retinoid",
    );
    if (exfoliatingOrRetinoid.length > 0) {
      drafts.push({
        code: "rx_irritation",
        severity: "caution",
        ingredientSlugs: exfoliatingOrRetinoid.map((i) => i.slug),
        message: RISK_TEXT.rx_irritation,
        citationIds: [],
      });
    }
  }

  // 6. Oral isotretinoin
  if (profile.currentRx.includes("isotretinoin_oral")) {
    const harsh = ingredients.filter(
      (ing) =>
        ing.activeClass === "aha" ||
        ing.activeClass === "bha" ||
        ing.activeClass === "retinoid" ||
        ing.activeClass === "benzoyl_peroxide",
    );
    if (harsh.length > 0) {
      drafts.push({
        code: "isotretinoin",
        severity: "caution",
        ingredientSlugs: harsh.map((i) => i.slug),
        message: RISK_TEXT.isotretinoin,
        citationIds: [],
      });
    }
  }

  // 7. Drying alcohol near top (dry or sensitive, leave-on)
  if (
    !product.isRinseOff &&
    (profile.skinType === "dry" || profile.isSensitive)
  ) {
    const topAlcohol = ingredients.filter(
      (ing) => ing.role === "drying_alcohol" && ing.position < 5,
    );
    if (topAlcohol.length > 0) {
      drafts.push({
        code: "drying_alcohol",
        severity: "caution",
        ingredientSlugs: topAlcohol.map((i) => i.slug),
        message: RISK_TEXT.drying_alcohol,
        citationIds: [],
      });
    }
  }

  // 8. Researched risk claims at level A-C
  const researched = ingredients.filter(
    (ing) => ing.isCuratedActive || ing.isFlagged,
  );
  const riskSeverity: RiskSeverity = profile.isSensitive ? "caution" : "info";

  for (const ing of researched) {
    const riskClaims = claims.filter(
      (c) =>
        c.ingredientSlug === ing.slug &&
        c.effect === "risk" &&
        (c.evidenceLevel === "A" ||
          c.evidenceLevel === "B" ||
          c.evidenceLevel === "C"),
    );

    if (riskClaims.length > 0) {
      const citationIds = Array.from(
        new Set(riskClaims.map((c) => c.citationId)),
      );
      drafts.push({
        code: "research_risk",
        severity: riskSeverity,
        ingredientSlugs: [ing.slug],
        message: RISK_TEXT.research_risk(ing.displayName),
        citationIds,
      });
    }
  }

  return drafts.map((flag, idx) => ({
    id: `f${idx + 1}`,
    ...flag,
  }));
}
