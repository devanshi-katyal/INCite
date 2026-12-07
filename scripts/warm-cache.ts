import { and, eq, or } from "drizzle-orm";
import pLimit from "p-limit";

import { closeDb, db } from "@/lib/db/client";
import { ingredients } from "@/lib/db/schema";
import { getProvider } from "@/lib/llm/get-provider";
import { researchIngredientWithStats } from "@/lib/pipeline/research-ingredient";

function parseArgs(argv: string[]): { only: string | null; force: boolean } {
  let only: string | null = null;
  let force = false;

  for (const arg of argv) {
    if (arg === "--force") {
      force = true;
    } else if (arg.startsWith("--only=")) {
      only = arg.slice("--only=".length).toLowerCase().trim() || null;
    }
  }

  return { only, force };
}

async function main(): Promise<void> {
  const { only, force } = parseArgs(process.argv.slice(2));
  const llm = getProvider();
  const limit = pLimit(2);

  try {
    const whereClause = only
      ? and(
          eq(ingredients.canonical, only),
          or(
            eq(ingredients.isCuratedActive, true),
            eq(ingredients.isFlagged, true),
          ),
        )
      : or(
          eq(ingredients.isCuratedActive, true),
          eq(ingredients.isFlagged, true),
        );

    const targets = await db
      .select()
      .from(ingredients)
      .where(whereClause)
      .orderBy(ingredients.canonical);

    if (targets.length === 0) {
      console.log(
        only
          ? `No curated/flagged ingredient found matching "${only}".`
          : "No curated/flagged ingredients found. Did you run `pnpm seed`?",
      );
      return;
    }

    const rows = await Promise.all(
      targets.map((ing) =>
        limit(async () => {
          const stats = await researchIngredientWithStats(
            {
              id: ing.id,
              canonical: ing.canonical,
              displayName: ing.displayName,
              slug: ing.slug,
              synonyms: ing.synonyms,
              pubmedTerms: ing.pubmedTerms,
              lastResearchedAt: ing.lastResearchedAt,
            },
            { llm },
            { force },
          );

          const counts = { A: 0, B: 0, C: 0, D: 0 };
          for (const claim of stats.claims) {
            counts[claim.evidenceLevel] += 1;
          }

          return {
            name: ing.displayName,
            articlesFetched: stats.articlesFetched,
            claimsCount: stats.claims.length,
            breakdown: `A:${counts.A} B:${counts.B} C:${counts.C} D:${counts.D}`,
            claims: stats.claims,
          };
        }),
      ),
    );

    console.log("\nIngredient | Articles | Claims | Levels");
    console.log("-----------|----------|--------|----------------");
    for (const row of rows) {
      console.log(
        `${row.name} | ${row.articlesFetched} | ${row.claimsCount} | ${row.breakdown}`,
      );
    }

    if (only && rows[0] && rows[0].claims.length > 0) {
      console.log("\nSample claims:");
      for (const claim of rows[0].claims.slice(0, 3)) {
        console.log(
          `- [${claim.evidenceLevel}] (${claim.concern} / ${claim.effect}) "${claim.plainText}" — PMID ${claim.pmid}`,
        );
      }
    }
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("warm-cache failed:", err);
  process.exit(1);
});

