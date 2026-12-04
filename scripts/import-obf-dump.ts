import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";

import { buildProductKey } from "@/lib/db/queries";
import { products } from "@/lib/db/schema";

const OBF_DUMP_PATH = path.resolve(process.cwd(), "data/raw/obf-products.csv");
const DEFAULT_LIMIT = 50_000;
const BATCH_SIZE = 500;

function parseLimit(argv: string[]): number {
  for (const arg of argv) {
    if (arg.startsWith("--limit=")) {
      const val = Number.parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(val) && val > 0) {
        return val;
      }
    }
  }
  return DEFAULT_LIMIT;
}

function filterObfImage(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (
      (u.protocol === "https:" || u.protocol === "http:") &&
      (host === "openbeautyfacts.org" || host.endsWith(".openbeautyfacts.org"))
    ) {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

interface ObfDumpRow {
  productKey: string;
  brand: string | null;
  name: string;
  barcode: string;
  imageUrl: string | null;
  inciRaw: string;
  source: "obf";
  sourceUrls: string[];
  sourceDomains: string[];
  confidence: "medium";
}

async function main(): Promise<void> {
  if (!existsSync(OBF_DUMP_PATH)) {
    console.log(
      "Open Beauty Facts dump not found at data/raw/obf-products.csv.",
    );
    console.log(
      "To import OBF products, download the CSV export from https://world.openbeautyfacts.org/data (tab-separated), save it to data/raw/obf-products.csv, and re-run `pnpm import:obf`.",
    );
    return;
  }

  const limit = parseLimit(process.argv.slice(2));
  const { closeDb, db } = await import("@/lib/db/client");

  const rl = readline.createInterface({
    input: createReadStream(OBF_DUMP_PATH, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let headerProcessed = false;
  let codeIdx = -1;
  let nameIdx = -1;
  let brandsIdx = -1;
  let ingIdx = -1;
  let imageIdx = -1;

  let linesRead = 0;
  let importedCount = 0;
  let skippedCount = 0;
  let batch: ObfDumpRow[] = [];
  const seenKeysInBatch = new Set<string>();
  const seenBarcodesInBatch = new Set<string>();

  async function flushBatch(): Promise<void> {
    if (batch.length === 0) return;
    await db.insert(products).values(batch).onConflictDoNothing();
    importedCount += batch.length;
    batch = [];
    seenKeysInBatch.clear();
    seenBarcodesInBatch.clear();
  }

  try {
    for await (const line of rl) {
      if (!headerProcessed) {
        headerProcessed = true;
        const cols = line.split("\t").map((c) => c.trim().toLowerCase());
        codeIdx = cols.indexOf("code");
        nameIdx = cols.indexOf("product_name");
        brandsIdx = cols.indexOf("brands");
        ingIdx = cols.indexOf("ingredients_text");
        imageIdx = cols.indexOf("image_front_url");

        if (codeIdx === -1 || nameIdx === -1 || ingIdx === -1) {
          throw new Error(
            "Missing required columns (code, product_name, ingredients_text) in data/raw/obf-products.csv",
          );
        }
        continue;
      }

      linesRead += 1;
      const cols = line.split("\t");
      const code = (cols[codeIdx] ?? "").trim();
      const name = (cols[nameIdx] ?? "").trim();
      const brandsRaw = brandsIdx >= 0 ? (cols[brandsIdx] ?? "").trim() : "";
      const inciRaw = (cols[ingIdx] ?? "").trim();
      const imageRaw = imageIdx >= 0 ? (cols[imageIdx] ?? "").trim() : "";

      if (!code || !name || inciRaw.length < 20) {
        skippedCount += 1;
        continue;
      }

      const brand = brandsRaw ? brandsRaw.split(",")[0]?.trim() || null : null;
      const productKey = buildProductKey(brand, name);
      if (
        !productKey ||
        seenKeysInBatch.has(productKey) ||
        seenBarcodesInBatch.has(code)
      ) {
        skippedCount += 1;
        continue;
      }

      seenKeysInBatch.add(productKey);
      seenBarcodesInBatch.add(code);

      batch.push({
        productKey,
        brand,
        name,
        barcode: code,
        imageUrl: filterObfImage(imageRaw),
        inciRaw,
        source: "obf",
        sourceUrls: [`https://world.openbeautyfacts.org/product/${code}`],
        sourceDomains: ["openbeautyfacts.org"],
        confidence: "medium",
      });

      if (batch.length >= BATCH_SIZE) {
        await flushBatch();
        if (importedCount % 5000 === 0) {
          console.log(
            `Progress: ${importedCount} rows queued/inserted (${linesRead} lines read)...`,
          );
        }
      }

      if (importedCount + batch.length >= limit) {
        break;
      }
    }

    await flushBatch();
    console.log(
      `OBF import finished: ${linesRead} lines read, ${importedCount} rows processed, ${skippedCount} skipped (limit=${limit}).`,
    );
  } finally {
    rl.close();
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("import-obf-dump failed:", err);
  process.exit(1);
});
