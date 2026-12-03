import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { sql } from "drizzle-orm";

import { classifyIngredient } from "@/lib/inci/classify-ingredient";
import { slugify } from "@/lib/text/slug";
import { findCosingHeaderRow, parseCsv } from "@/scripts/lib/csv";

const COSING_PATH = path.resolve(process.cwd(), "data/raw/cosing.csv");
const BATCH_SIZE = 500;

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (match, sep: string, char: string) => {
      void match;
      return `${sep}${char.toUpperCase()}`;
    });
}

async function main(): Promise<void> {
  if (!existsSync(COSING_PATH)) {
    console.log("CosIng file not found at data/raw/cosing.csv.");
    console.log(
      "To import CosIng ingredients, download the CSV export from the European Commission CosIng website (https://ec.europa.eu/growth/tools-databases/cosing/), save it to data/raw/cosing.csv, and re-run `pnpm import:cosing`.",
    );
    return;
  }

  const raw = readFileSync(COSING_PATH, "utf8");
  const rows = parseCsv(raw);
  const header = findCosingHeaderRow(rows);

  if (!header) {
    throw new Error(
      'Could not find a header row with "INCI name" and "Function" within the first 30 lines of data/raw/cosing.csv.',
    );
  }

  const byCanonical = new Map<string, Set<string>>();
  let parsedRows = 0;

  for (let i = header.headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;

    const inciRaw = (row[header.inciIndex] ?? "").trim();
    if (!inciRaw) continue;
    parsedRows += 1;

    const canonical = inciRaw.toLowerCase().replace(/\s+/g, " ");
    const functionsRaw = row[header.functionIndex] ?? "";
    const functions = functionsRaw
      .split(",")
      .map((fn) => fn.trim())
      .filter(Boolean);

    const existing = byCanonical.get(canonical) ?? new Set<string>();
    for (const fn of functions) {
      existing.add(fn);
    }
    byCanonical.set(canonical, existing);
  }

  const { closeDb, db } = await import("@/lib/db/client");
  const { ingredients } = await import("@/lib/db/schema");

  try {
    const existingRows = await db
      .select({ canonical: ingredients.canonical, slug: ingredients.slug })
      .from(ingredients);
    const existingSlugByCanonical = new Map<string, string>();
    const usedSlugs = new Set<string>();
    for (const row of existingRows) {
      existingSlugByCanonical.set(row.canonical, row.slug);
      usedSlugs.add(row.slug);
    }

    const entries = Array.from(byCanonical.entries()).map(
      ([canonical, fnSet]) => {
        const cosingFunctions = Array.from(fnSet);
        const { role } = classifyIngredient(canonical, { cosingFunctions });
        let slug = existingSlugByCanonical.get(canonical);
        if (!slug) {
          slug = slugify(canonical);
          if (!slug || usedSlugs.has(slug)) {
            let suffix = 2;
            while (usedSlugs.has(`${slug || "ing"}-${suffix}`)) {
              suffix += 1;
            }
            slug = `${slug || "ing"}-${suffix}`;
          }
          usedSlugs.add(slug);
        }

        return {
          canonical,
          displayName: toTitleCase(canonical),
          slug,
          role,
          cosingFunctions,
        };
      },
    );

    let upserted = 0;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = entries.slice(i, i + BATCH_SIZE);
      await db
        .insert(ingredients)
        .values(batch)
        .onConflictDoUpdate({
          target: ingredients.canonical,
          set: {
            cosingFunctions: sql`excluded.cosing_functions`,
          },
        });
      upserted += batch.length;
    }

    console.log(
      `CosIng import complete: ${parsedRows} CSV rows read, ${entries.length} unique ingredients, ${upserted} upserted.`,
    );
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("Failed to import CosIng:", err);
  process.exit(1);
});
