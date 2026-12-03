import { describe, expect, it } from "vitest";

import { RISK_TEXT } from "@/lib/data/copy";
import { buildRiskFlags } from "@/lib/pipeline/build-risk-flags";
import type { Claim, ParsedIngredient, SkinProfile } from "@/lib/schemas";

function ing(
  overrides: Partial<ParsedIngredient> & {
    canonical: string;
    position?: number;
  },
): ParsedIngredient {
  return {
    position: overrides.position ?? 0,
    raw: overrides.canonical,
    displayName: overrides.displayName ?? overrides.canonical,
    slug: overrides.slug ?? overrides.canonical.replace(/[^a-z0-9]+/g, "-"),
    role: overrides.role ?? "other",
    activeClass: overrides.activeClass ?? null,
    isCuratedActive: overrides.isCuratedActive ?? false,
    isFlagged: overrides.isFlagged ?? false,
    matched: true,
    notes: [],
    ...overrides,
  };
}

const BASE_PROFILE: SkinProfile = {
  version: 1,
  skinType: "normal",
  isSensitive: false,
  concerns: ["acne"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

describe("buildRiskFlags", () => {
  it("1. fires known_allergy warning when matched and skips when absent", () => {
    const ingredients = [
      ing({ canonical: "niacinamide", displayName: "Niacinamide" }),
    ];

    const fired = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, knownAllergies: ["Niacin"] },
      { isRinseOff: false },
    );
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({
      id: "f1",
      code: "known_allergy",
      severity: "warning",
      message: RISK_TEXT.known_allergy("Niacin"),
    });

    const none = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, knownAllergies: ["Lanolin"] },
      { isRinseOff: false },
    );
    expect(none).toHaveLength(0);
  });

  it("2. fires pregnancy flags for retinoid, hydroquinone, and top-5 leave-on salicylic acid", () => {
    const ingredients = [
      ing({
        canonical: "retinol",
        activeClass: "retinoid",
        isCuratedActive: true,
        position: 1,
      }),
      ing({
        canonical: "hydroquinone",
        activeClass: "hydroquinone",
        isCuratedActive: true,
        position: 2,
      }),
      ing({
        canonical: "salicylic acid",
        activeClass: "bha",
        isCuratedActive: true,
        position: 3,
      }),
    ];

    const pregnantLeaveOn = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, pregnancyStatus: "pregnant_or_breastfeeding" },
      { isRinseOff: false },
    );
    expect(pregnantLeaveOn.map((f) => [f.code, f.severity])).toEqual([
      ["pregnancy_retinoid", "warning"],
      ["pregnancy_hydroquinone", "warning"],
      ["pregnancy_salicylic", "caution"],
    ]);

    // Rinse-off or position >= 5 should NOT trigger pregnancy_salicylic
    const salicylicRinseOff = buildRiskFlags(
      [
        ing({
          canonical: "salicylic acid",
          activeClass: "bha",
          isCuratedActive: true,
          position: 2,
        }),
      ],
      [],
      { ...BASE_PROFILE, pregnancyStatus: "pregnant_or_breastfeeding" },
      { isRinseOff: true },
    );
    expect(salicylicRinseOff).toHaveLength(0);

    const salicylicLowPos = buildRiskFlags(
      [
        ing({
          canonical: "salicylic acid",
          activeClass: "bha",
          isCuratedActive: true,
          position: 5,
        }),
      ],
      [],
      { ...BASE_PROFILE, pregnancyStatus: "pregnant_or_breastfeeding" },
      { isRinseOff: false },
    );
    expect(salicylicLowPos).toHaveLength(0);

    // Not pregnant -> none fire
    const notPregnant = buildRiskFlags(ingredients, [], BASE_PROFILE, {
      isRinseOff: false,
    });
    expect(notPregnant).toHaveLength(0);
  });

  it("3. fires fragrance_sensitive only when isSensitive and not rinse-off", () => {
    const ingredients = [
      ing({ canonical: "parfum", role: "fragrance", isFlagged: true }),
      ing({
        canonical: "linalool",
        role: "fragrance_allergen",
        isFlagged: true,
      }),
    ];

    const fired = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, isSensitive: true },
      { isRinseOff: false },
    );
    expect(fired).toHaveLength(1);
    expect(fired[0]).toMatchObject({
      code: "fragrance_sensitive",
      severity: "caution",
      ingredientSlugs: ["parfum", "linalool"],
      message: RISK_TEXT.fragrance_sensitive,
    });

    expect(
      buildRiskFlags(
        ingredients,
        [],
        { ...BASE_PROFILE, isSensitive: true },
        { isRinseOff: true },
      ),
    ).toHaveLength(0);

    expect(
      buildRiskFlags(ingredients, [], BASE_PROFILE, { isRinseOff: false }),
    ).toHaveLength(0);
  });

  it("4. fires essential_oil_phototoxic for bergamot/lemon peel oil when leave-on", () => {
    const ingredients = [
      ing({
        canonical: "citrus aurantium bergamia peel oil",
        role: "essential_oil",
        isFlagged: true,
      }),
    ];

    const fired = buildRiskFlags(ingredients, [], BASE_PROFILE, {
      isRinseOff: false,
    });
    expect(fired[0]).toMatchObject({
      code: "essential_oil_phototoxic",
      severity: "caution",
      message: RISK_TEXT.essential_oil_phototoxic,
    });

    expect(
      buildRiskFlags(ingredients, [], BASE_PROFILE, { isRinseOff: true }),
    ).toHaveLength(0);
  });

  it("5 & 6. fires rx_irritation and isotretinoin correctly", () => {
    const ingredients = [
      ing({
        canonical: "glycolic acid",
        activeClass: "aha",
        isCuratedActive: true,
      }),
    ];

    const rxFired = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, currentRx: ["tretinoin"] },
      { isRinseOff: false },
    );
    expect(rxFired[0]).toMatchObject({
      code: "rx_irritation",
      severity: "caution",
    });

    // Rinse-off skips rx_irritation, but isotretinoin still fires
    const isoRinseOff = buildRiskFlags(
      ingredients,
      [],
      { ...BASE_PROFILE, currentRx: ["isotretinoin_oral"] },
      { isRinseOff: true },
    );
    expect(isoRinseOff).toHaveLength(1);
    expect(isoRinseOff[0]).toMatchObject({
      code: "isotretinoin",
      severity: "caution",
    });
  });

  it("7. fires drying_alcohol for dry/sensitive skin at position < 5 and leave-on", () => {
    const topAlcohol = [
      ing({
        canonical: "alcohol denat.",
        role: "drying_alcohol",
        isFlagged: true,
        position: 2,
      }),
    ];

    expect(
      buildRiskFlags(
        topAlcohol,
        [],
        { ...BASE_PROFILE, skinType: "dry" },
        { isRinseOff: false },
      )[0]?.code,
    ).toBe("drying_alcohol");

    expect(
      buildRiskFlags(
        topAlcohol,
        [],
        { ...BASE_PROFILE, skinType: "oily", isSensitive: false },
        { isRinseOff: false },
      ),
    ).toHaveLength(0);

    expect(
      buildRiskFlags(
        [
          ing({
            canonical: "alcohol denat.",
            role: "drying_alcohol",
            isFlagged: true,
            position: 6,
          }),
        ],
        [],
        { ...BASE_PROFILE, skinType: "dry" },
        { isRinseOff: false },
      ),
    ).toHaveLength(0);
  });

  it("8. fires research_risk for A-C risk claims (info normal, caution sensitive) and ignores D", () => {
    const ingredients = [
      ing({
        canonical: "benzoyl peroxide",
        displayName: "Benzoyl Peroxide",
        isCuratedActive: true,
      }),
    ];

    const claims: Claim[] = [
      {
        ingredientSlug: "benzoyl-peroxide",
        concern: "barrier_damage",
        effect: "risk",
        claimText: "May cause dryness and peeling.",
        plainText: "Can irritate skin.",
        sampleSize: 40,
        concentration: "5%",
        durationWeeks: 4,
        evidenceLevel: "B",
        citationId: "c1",
      },
      {
        ingredientSlug: "benzoyl-peroxide",
        concern: "barrier_damage",
        effect: "risk",
        claimText: "Lab cell stress.",
        plainText: "Lab stress.",
        sampleSize: null,
        concentration: null,
        durationWeeks: null,
        evidenceLevel: "D",
        citationId: "c2",
      },
    ];

    const normal = buildRiskFlags(ingredients, claims, BASE_PROFILE, {
      isRinseOff: false,
    });
    expect(normal[0]).toMatchObject({
      code: "research_risk",
      severity: "info",
      citationIds: ["c1"],
      message: RISK_TEXT.research_risk("Benzoyl Peroxide"),
    });

    const sensitive = buildRiskFlags(
      ingredients,
      claims,
      { ...BASE_PROFILE, isSensitive: true },
      { isRinseOff: false },
    );
    expect(sensitive[0]?.severity).toBe("caution");

    // Only D risk claim -> does not fire
    const labOnly = buildRiskFlags(ingredients, claims.slice(1), BASE_PROFILE, {
      isRinseOff: false,
    });
    expect(labOnly).toHaveLength(0);
  });
});
