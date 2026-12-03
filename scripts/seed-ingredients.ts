import { sql } from "drizzle-orm";

import baseSynonymsJson from "@/lib/data/base-synonyms.json";
import curatedActivesJson from "@/lib/data/curated-actives.json";
import flaggedIngredientsJson from "@/lib/data/flagged-ingredients.json";
import { closeDb, db } from "@/lib/db/client";
import { ingredients } from "@/lib/db/schema";
import { slugify } from "@/lib/text/slug";

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (match, sep: string, char: string) => {
      void match;
      return `${sep}${char.toUpperCase()}`;
    });
}

interface SeedRow {
  canonical: string;
  displayName: string;
  slug: string;
  synonyms: string[];
  role: string;
  activeClass: string | null;
  isCuratedActive: boolean;
  isFlagged: boolean;
  pubmedTerms: string[];
}

function buildSeedRows(): SeedRow[] {
  const rows: SeedRow[] = [];

  for (const item of curatedActivesJson) {
    const canonical = item.canonical.toLowerCase().trim();
    rows.push({
      canonical,
      displayName: item.displayName,
      slug: slugify(canonical),
      synonyms: item.synonyms.map((s) => s.toLowerCase().trim()),
      role: item.activeClass === "uv_filter" ? "uv_filter" : "active",
      activeClass: item.activeClass,
      isCuratedActive: true,
      isFlagged: false,
      pubmedTerms: item.pubmedTerms,
    });
  }

  for (const item of flaggedIngredientsJson) {
    const canonical = item.canonical.toLowerCase().trim();
    rows.push({
      canonical,
      displayName: item.displayName,
      slug: slugify(canonical),
      synonyms: item.synonyms.map((s) => s.toLowerCase().trim()),
      role: item.role,
      activeClass: null,
      isCuratedActive: false,
      isFlagged: true,
      pubmedTerms: item.pubmedTerms,
    });
  }

  const baseGrouped = new Map<
    string,
    { role: string; synonyms: Set<string> }
  >();
  for (const [variant, entry] of Object.entries(baseSynonymsJson)) {
    const canonical = entry.canonical.toLowerCase().trim();
    const existing = baseGrouped.get(canonical);
    const key = variant.toLowerCase().trim();
    if (!existing) {
      const synSet = new Set<string>();
      if (key !== canonical) {
        synSet.add(key);
      }
      baseGrouped.set(canonical, { role: entry.role, synonyms: synSet });
    } else if (key !== canonical) {
      existing.synonyms.add(key);
    }
  }

  for (const [canonical, info] of baseGrouped.entries()) {
    rows.push({
      canonical,
      displayName: toTitleCase(canonical),
      slug: slugify(canonical),
      synonyms: Array.from(info.synonyms),
      role: info.role,
      activeClass: null,
      isCuratedActive: false,
      isFlagged: false,
      pubmedTerms: [],
    });
  }

  return rows;
}

async function main(): Promise<void> {
  const seedRows = buildSeedRows();

  try {
    await db
      .insert(ingredients)
      .values(seedRows)
      .onConflictDoUpdate({
        target: ingredients.canonical,
        set: {
          displayName: sql`excluded.display_name`,
          slug: sql`excluded.slug`,
          synonyms: sql`excluded.synonyms`,
          role: sql`excluded.role`,
          activeClass: sql`excluded.active_class`,
          isCuratedActive: sql`excluded.is_curated_active`,
          isFlagged: sql`excluded.is_flagged`,
          pubmedTerms: sql`excluded.pubmed_terms`,
        },
      });

    console.log(
      `Seeded ${seedRows.length} ingredients (${curatedActivesJson.length} curated, ${flaggedIngredientsJson.length} flagged, ${seedRows.length - curatedActivesJson.length - flaggedIngredientsJson.length} base).`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("Failed to seed ingredients:", err);
  process.exit(1);
});

