import { isNotNull } from "drizzle-orm";

import { closeDb, db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { getProvider } from "@/lib/llm/get-provider";
import {
  resolveProduct,
  type ResolveProductBody,
} from "@/lib/pipeline/resolve-product";

async function runCase(
  label: string,
  input: ResolveProductBody,
): Promise<void> {
  const llm = getProvider();
  console.log(`\n=== ${label} ===`);
  try {
    const res = await resolveProduct(input, { llm });
    console.log(`status: ${res.status}`);
    if (res.status === "found") {
      const p = res.product;
      console.log(
        `brand/name: ${p.brand ?? "(none)"} — ${p.name} | source: ${p.source} | confidence: ${p.confidence}`,
      );
      console.log(`sourceDomains: [${p.sourceDomains.join(", ")}]`);
      console.log(`ingredientCount: ${p.ingredientCount}`);
      console.log(
        `first 5 ingredients: ${p.ingredientsPreview.slice(0, 5).join(", ")}`,
      );
    } else if (res.status === "candidates") {
      console.log(`candidates (${res.candidates.length}):`);
      for (const c of res.candidates) {
        console.log(
          `- ${c.brand ?? ""} ${c.name} (${c.barcode ?? c.productId})`,
        );
      }
    }
  } catch (err: unknown) {
    console.log(`error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main(): Promise<void> {
  try {
    await runCase("1. CeraVe Foaming Facial Cleanser", {
      query: "CeraVe Foaming Facial Cleanser",
    });

    await runCase("2. The Ordinary Niacinamide 10% + Zinc 1%", {
      query: "The Ordinary Niacinamide 10% + Zinc 1%",
    });

    await runCase("3. Minimalist Niacinamide 10% (forceWebSearch)", {
      query: "Minimalist Niacinamide 10%",
      forceWebSearch: true,
    });

    const obfRow = await db
      .select({ barcode: products.barcode })
      .from(products)
      .where(isNotNull(products.barcode))
      .limit(1);

    const barcode = obfRow[0]?.barcode;
    if (barcode) {
      await runCase(`4. Barcode (${barcode})`, { barcode });
    } else {
      console.log(
        "\n=== 4. Barcode ===\nNo product with barcode in DB yet (OBF dump not imported). Trying OBF live barcode 3337875597395:",
      );
      await runCase("4. Barcode fallback (3337875597395)", {
        barcode: "3337875597395",
      });
    }
  } finally {
    await closeDb();
  }
}

main().catch((err: unknown) => {
  console.error("smoke-resolve failed:", err);
  process.exit(1);
});
