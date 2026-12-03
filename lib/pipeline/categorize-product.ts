import type { ParsedIngredient, ProductReport } from "@/lib/schemas";

export type ProductCategory = ProductReport["product"]["category"];

const CATEGORY_RULES: ReadonlyArray<{
  pattern: RegExp;
  category: ProductCategory;
}> = [
  {
    pattern: /spf|sunscreen|sun (cream|fluid|gel|stick)|uv /,
    category: "sunscreen",
  },
  {
    pattern: /cleanser|cleansing|face wash|wash|foam|micellar/,
    category: "cleanser",
  },
  {
    pattern: /mask|peel-off|clay/,
    category: "mask",
  },
  {
    pattern: /eye/,
    category: "eye",
  },
  {
    pattern: /toner|essence|tonic|mist/,
    category: "toner",
  },
  {
    pattern: /serum|ampoule|booster|drops/,
    category: "serum",
  },
  {
    pattern: /treatment|spot|gel(?! cream)/,
    category: "treatment",
  },
  {
    pattern: /oil/,
    category: "oil",
  },
  {
    pattern: /cream|moisturi[sz]er|lotion|balm|emulsion|gel cream/,
    category: "moisturizer",
  },
];

export function categorizeProduct(
  name: string,
  ingredients: ParsedIngredient[] = [],
): { category: ProductCategory; isRinseOff: boolean } {
  const lower = name.toLowerCase();
  let category: ProductCategory = "other";

  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(lower)) {
      category = rule.category;
      break;
    }
  }

  const hasTopUvFilter = ingredients.some(
    (ing) => ing.activeClass === "uv_filter" && ing.position < 15,
  );
  if (hasTopUvFilter) {
    category = "sunscreen";
  }

  const isRinseOff = category === "cleanser" || category === "mask";
  return { category, isRinseOff };
}
