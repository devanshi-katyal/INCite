import { closeDb } from "@/lib/db/client";
import { upsertProduct } from "@/lib/db/queries";
import { getProvider } from "@/lib/llm/get-provider";
import { analyzeProduct } from "@/lib/pipeline/analyze-product";
import type { SkinProfile } from "@/lib/schemas";

const SYNTHETIC_INCI =
  "Aqua, Niacinamide, Pentylene Glycol, Zinc PCA, Sodium Hyaluronate, Panthenol, Tamarindus Indica Seed Gum, Phenoxyethanol, Ethylhexylglycerin, Parfum, Linalool";

const TEST_PROFILE: SkinProfile = {
  version: 1,
  skinType: "oily",
  isSensitive: true,
  concerns: ["acne", "dark_spots"],
  pregnancyStatus: "no",
  currentRx: [],
  knownAllergies: [],
};

async function main(): Promise<void> {
  try {
    const product = await upsertProduct({
      brand: "Test",
      name: "Niacinamide Serum (synthetic)",
      inciRaw: SYNTHETIC_INCI,
      source: "user_edit",
      confidence: "high",
      sourceUrls: [],
      sourceDomains: [],
    });

    const { analysisId, report } = await analyzeProduct(
      product.id,
      TEST_PROFILE,
      { llm: getProvider() },
    );

    console.log(`Analysis ID: ${analysisId}`);
    console.log(`Verdict: ${report.verdict} — ${report.verdictText}`);

    console.log("\nBottom line:");
    for (const item of report.bottomLine) {
      console.log(
        `- ${item.text} | citations: [${item.citationIds.join(", ")}] | flags: [${item.flagIds.join(", ")}]`,
      );
    }

    console.log("\nConcern fits:");
    for (const fit of report.concernFits) {
      console.log(
        `- ${fit.concern}: ${fit.level} (score ${fit.score}) | top: [${fit.topIngredientSlugs.join(", ")}] | citations: [${fit.citationIds.join(", ")}]`,
      );
    }

    console.log("\nRisk flags:");
    for (const flag of report.riskFlags) {
      console.log(
        `- [${flag.id}] (${flag.severity}) ${flag.code}: ${flag.message} | ingredients: [${flag.ingredientSlugs.join(", ")}]`,
      );
    }

    console.log("\nTimeline:");
    for (const item of report.timeline) {
      console.log(
        `- ~${item.weeks}w (${item.ingredientSlug} / ${item.concern}): ${item.text} [${item.citationIds.join(", ")}]`,
      );
    }

    console.log("\nVerification stats:", JSON.stringify(report.verification));

    console.log("\nCitations:");
    for (const cit of report.citations) {
      console.log(
        `- [${cit.id}] (Level ${cit.evidenceLevel}) PMID ${cit.pmid}: ${cit.title}`,
      );
    }
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("smoke-analyze failed:", err);
  process.exit(1);
});

