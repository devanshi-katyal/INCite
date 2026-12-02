
# INCIte — Full Build Specification (v1)

> **Who this is for:** an AI coding agent (Gemini) implementing this project milestone by milestone.
> **Golden rule:** this document is the source of truth. If something is not specified, choose the
> simplest option, write it down in `DECISIONS.md` (one line: what + why), and continue.
> Do NOT add features, libraries, pages, or abstractions that are not listed here.

---

## 0. Product summary

INCIte tells a person whether a skincare product (or their whole routine) suits **their** skin,
using **real, verified research papers**. Every claim in the UI links to a real PubMed article that
our code actually fetched. The language is plain enough for anyone.

Two features:
1. **Product check** — find a product (search by name / scan barcode / photo of label) → confirm
   the ingredient list with one tap → get a personalised, cited report.
2. **Routine check** — add the products you use (AM/PM) → get conflicts, gaps, redundancies,
   suggested order, all cited.

Before either, the user fills a **2-minute skin profile** (stored only in their browser).

### Non-negotiable principles
1. **The LLM never invents citations.** It may only reference citation IDs that our code fetched
   from PubMed and passed to it. Code verifies every citation after generation.
2. **Code decides, LLM explains.** Parsing, classification, scoring, verdicts, routine rules, and
   timelines are deterministic TypeScript. The LLM does exactly four jobs:
   (a) extract structured claims from abstracts, (b) find an ingredient list via grounded web
   search, (c) read a label photo, (d) write plain-language explanations of already-computed results.
3. **Every LLM output is validated with Zod.** Invalid output → one retry with the error → then fail
   gracefully.
4. **Plain language.** Users see "Strong evidence", "Dark spots", "Breakouts" — never "Level A",
   "hyperpigmentation", "acne vulgaris lesions".
5. **No health data on the server.** The skin profile lives in `localStorage`. The server receives it
   per request, uses it, and stores only a SHA-256 hash of it (for caching).

---

## 1. Tech stack (exact)

| Concern | Choice | Notes |
|---|---|---|
| Runtime | Node.js 22 LTS | |
| Package manager | **pnpm** | |
| Framework | **Next.js (latest stable), App Router**, TypeScript | No `src/` dir. Use the `app/` dir at root. |
| TS config | `"strict": true`, `"noUncheckedIndexedAccess": true` | No `any`. Use `unknown` + Zod. |
| Styling | Tailwind CSS (whatever version `create-next-app` installs) | |
| UI kit | **shadcn/ui** | Components listed in §11.1 only |
| Icons | `lucide-react` | |
| Validation | **Zod v4** | Use `z.toJSONSchema()` for LLM schemas |
| DB | **Supabase Postgres** (free tier) | Only used as a Postgres host. Do NOT use Supabase Auth/Storage/JS client. |
| ORM | **Drizzle ORM** + `drizzle-kit` + `postgres` (postgres.js driver) | |
| LLM | **`@google/genai`** (official Google Gen AI SDK) | Model name from env `GEMINI_MODEL` |
| XML parsing | `fast-xml-parser` | For PubMed efetch |
| Fuzzy matching | `fastest-levenshtein` | |
| Concurrency | `p-limit` | |
| Barcode | `@zxing/browser` | |
| Readability | `text-readability` | evals only |
| Scripts runner | `tsx` | |
| Unit tests | **Vitest** + `@testing-library/react` + `jsdom` | |
| E2E | **Playwright** | One happy-path test only |
| Lint/format | ESLint (Next default config) + Prettier | |
| CI | GitHub Actions | lint, typecheck, unit tests |
| Deploy | Vercel | |

**Do not install:** Redux, Zustand, React Query, tRPC, LangChain, LlamaIndex, Prisma, axios, lodash,
moment, any vector DB, any auth library. Use `fetch`, React state, and server components.

---

## 2. Environment variables

`.env.example` (commit this; never commit `.env.local`):

```
# Gemini
GEMINI_API_KEY=
GEMINI_MODEL=            # e.g. the model id you have access to

# Database (Supabase → Project Settings → Database → Connection string → "Transaction pooler" URI)
DATABASE_URL=

# PubMed (https://www.ncbi.nlm.nih.gov/account/ → API key). Email is required by NCBI usage policy.
NCBI_API_KEY=
NCBI_EMAIL=

# Open Beauty Facts asks for an identifying User-Agent
OBF_USER_AGENT=INCIte/0.1 (contact: your-email@example.com)

# Abuse protection
IP_HASH_SALT=            # any long random string
DAILY_ANALYSIS_LIMIT=30

# Testing (optional: "0" | "1", default "0")
# MOCK_EXTERNAL=0
```

`lib/env.ts` parses `process.env` with Zod at import time and exports a typed `env` object.
`MOCK_EXTERNAL` is optional (`z.enum(["0", "1"]).default("0")`).
Missing required var → throw with a clear message. Server-only: add `import "server-only";` at top.

---

## 3. Folder structure (exact — create files with these names)

```
incite/
├─ app/
│  ├─ layout.tsx                         # Inter font, <SiteHeader/>, <Toaster/>, <SiteFooter/>
│  ├─ page.tsx                           # Landing
│  ├─ globals.css
│  ├─ profile/page.tsx                   # Skin profile wizard
│  ├─ analyze/page.tsx                   # Find product → confirm → analyze
│  ├─ analyze/[analysisId]/page.tsx      # Product report (server component, loads from DB)
│  ├─ routine/page.tsx                   # Routine builder + report
│  ├─ ingredient/[slug]/page.tsx         # Ingredient evidence page (server component)
│  ├─ about/page.tsx                     # How it works + limitations + disclaimer
│  └─ api/
│     ├─ products/resolve/route.ts       # POST
│     ├─ products/ocr/route.ts           # POST (multipart)
│     ├─ products/[productId]/route.ts   # PATCH (user edits ingredient list), GET
│     ├─ products/[productId]/confirm/route.ts  # POST (increments confirmed_count)
│     ├─ analyze/product/route.ts        # POST (streams NDJSON)
│     ├─ analyze/routine/route.ts        # POST (streams NDJSON)
│     └─ ingredients/[slug]/route.ts     # GET
├─ components/
│  ├─ layout/
│  │  ├─ site-header.tsx
│  │  └─ site-footer.tsx
│  ├─ profile/
│  │  ├─ skin-profile-wizard.tsx
│  │  ├─ skin-type-step.tsx
│  │  ├─ sensitivity-step.tsx
│  │  ├─ concerns-step.tsx
│  │  ├─ safety-step.tsx
│  │  ├─ review-step.tsx
│  │  └─ profile-summary-card.tsx
│  ├─ analyze/
│  │  ├─ product-finder.tsx
│  │  ├─ barcode-scanner-dialog.tsx
│  │  ├─ label-photo-dialog.tsx
│  │  ├─ product-candidate-list.tsx
│  │  ├─ confirm-ingredients-card.tsx
│  │  ├─ ingredient-source-badge.tsx
│  │  └─ ingredient-list-editor-dialog.tsx
│  ├─ report/
│  │  ├─ product-report.tsx
│  │  ├─ verdict-banner.tsx
│  │  ├─ bottom-line.tsx
│  │  ├─ concern-fit-grid.tsx
│  │  ├─ expectation-timeline.tsx
│  │  ├─ ingredient-section.tsx
│  │  ├─ ingredient-card.tsx
│  │  ├─ evidence-badge.tsx
│  │  ├─ citation-chip.tsx
│  │  ├─ citation-sheet.tsx
│  │  ├─ risk-flag-list.tsx
│  │  ├─ general-notes.tsx
│  │  └─ caveats-panel.tsx
│  ├─ routine/
│  │  ├─ routine-builder.tsx
│  │  ├─ routine-step-row.tsx
│  │  ├─ add-product-dialog.tsx
│  │  ├─ routine-report.tsx
│  │  ├─ routine-issue-list.tsx
│  │  └─ suggested-order.tsx
│  ├─ common/
│  │  ├─ disclaimer.tsx
│  │  ├─ jargon-term.tsx
│  │  ├─ streaming-status.tsx
│  │  └─ error-card.tsx
│  └─ ui/                                # shadcn generated — do not hand-edit
├─ hooks/
│  ├─ use-skin-profile.ts
│  ├─ use-routine.ts
│  └─ use-ndjson-stream.ts
├─ lib/
│  ├─ env.ts
│  ├─ logger.ts
│  ├─ schemas.ts                         # ALL Zod schemas + inferred types
│  ├─ errors.ts                          # AppError class + error codes
│  ├─ hash.ts                            # sha256(), stableStringify()
│  ├─ rate-limit.ts
│  ├─ text/
│  │  ├─ similarity.ts                   # tokenSetSimilarity()
│  │  └─ slug.ts
│  ├─ inci/
│  │  ├─ parse-inci.ts
│  │  ├─ normalize-inci.ts
│  │  ├─ classify-ingredient.ts
│  │  └─ synonyms.ts                     # builds synonym map from data files
│  ├─ data/
│  │  ├─ curated-actives.json
│  │  ├─ flagged-ingredients.json
│  │  ├─ base-synonyms.json
│  │  ├─ routine-rules.json
│  │  ├─ glossary.json
│  │  ├─ concerns.ts                     # plain-language concern labels
│  │  └─ copy.ts                         # all user-facing template strings
│  ├─ sources/
│  │  ├─ pubmed.ts
│  │  ├─ open-beauty-facts.ts
│  │  └─ web-ingredient-search.ts
│  ├─ llm/
│  │  ├─ provider.ts                     # interface
│  │  ├─ gemini-provider.ts
│  │  ├─ fake-provider.ts                # for tests
│  │  ├─ get-provider.ts
│  │  └─ prompts/
│  │     ├─ extract-claims.ts
│  │     ├─ find-ingredients.ts
│  │     ├─ read-label.ts
│  │     ├─ narrate-product.ts
│  │     ├─ narrate-routine.ts
│  │     └─ check-rule-support.ts
│  ├─ pipeline/
│  │  ├─ resolve-product.ts
│  │  ├─ check-ingredient-list.ts
│  │  ├─ research-ingredient.ts
│  │  ├─ grade-evidence.ts
│  │  ├─ score-product.ts
│  │  ├─ build-risk-flags.ts
│  │  ├─ build-timeline.ts
│  │  ├─ narrate.ts
│  │  ├─ verify-citations.ts
│  │  ├─ analyze-product.ts
│  │  ├─ categorize-product.ts
│  │  ├─ routine-rules-engine.ts
│  │  ├─ research-rule.ts
│  │  └─ analyze-routine.ts
│  └─ db/
│     ├─ schema.ts
│     ├─ client.ts
│     └─ queries.ts
├─ drizzle/                              # generated migrations (+ one custom SQL migration)
├─ scripts/
│  ├─ seed-ingredients.ts
│  ├─ import-cosing.ts
│  ├─ import-obf-dump.ts
│  ├─ warm-cache.ts
│  └─ verify-rule-citations.ts
├─ evals/
│  ├─ golden-products.json
│  ├─ run-evals.ts
│  └─ results.md                         # generated
├─ tests/
│  ├─ fixtures/                          # recorded API responses (xml/json)
│  ├─ unit/                              # *.test.ts
│  └─ e2e/happy-path.spec.ts
├─ data/raw/                             # gitignored: downloaded dumps (cosing.csv, obf dump)
├─ .github/workflows/ci.yml
├─ .env.example
├─ drizzle.config.ts
├─ vitest.config.ts
├─ playwright.config.ts
├─ SPEC.md
├─ GEMINI.md
├─ DECISIONS.md
└─ README.md
```

File naming: **kebab-case** files; React components are **PascalCase named exports**
(`export function VerdictBanner()`); no default exports except Next.js `page.tsx`/`layout.tsx`.

---

## 4. Domain schemas (`lib/schemas.ts`) — implement EXACTLY

```ts
import { z } from "zod";

// ---------- Profile ----------
export const SkinType = z.enum(["oily", "dry", "combination", "normal"]);

export const Concern = z.enum([
  "acne",                 // "Breakouts"
  "oiliness",             // "Oiliness & shine"
  "dark_spots",           // "Dark spots & uneven tone"
  "post_acne_marks",      // "Marks left after breakouts"
  "melasma",              // "Melasma (patchy brown areas)"
  "fine_lines",           // "Fine lines & wrinkles"
  "redness",              // "Redness"
  "dryness",              // "Dryness & dehydration"
  "texture",              // "Rough or bumpy texture"
  "enlarged_pores",       // "Visible pores"
  "barrier_damage",       // "Irritated or damaged skin barrier"
]);

export const RxMedication = z.enum([
  "tretinoin", "adapalene", "tazarotene", "isotretinoin_oral",
  "benzoyl_peroxide_rx", "clindamycin", "azelaic_acid_rx", "hydroquinone",
]);

export const SkinProfile = z.object({
  version: z.literal(1),
  skinType: SkinType,
  isSensitive: z.boolean(),
  concerns: z.array(Concern).min(1).max(3),
  pregnancyStatus: z.enum(["pregnant_or_breastfeeding", "no", "prefer_not_to_say"]),
  currentRx: z.array(RxMedication).max(8),
  knownAllergies: z.array(z.string().trim().min(2).max(60)).max(10),
});

// ---------- Ingredients ----------
export const IngredientRole = z.enum([
  "active", "humectant", "emollient", "occlusive", "emulsifier", "surfactant",
  "preservative", "fragrance", "fragrance_allergen", "essential_oil", "drying_alcohol",
  "uv_filter", "solvent", "thickener", "ph_adjuster", "colorant", "plant_extract",
  "other", "unknown",
]);

export const ActiveClass = z.enum([
  "retinoid", "aha", "bha", "pha", "vitamin_c", "niacinamide", "azelaic_acid",
  "benzoyl_peroxide", "brightening", "humectant_active", "barrier_lipid", "soothing",
  "antioxidant", "peptide", "uv_filter", "sulfur", "antimicrobial", "hydroquinone",
]);

export const ParsedIngredient = z.object({
  position: z.number().int().min(0),       // 0-based order on label
  raw: z.string(),                          // as written on label
  canonical: z.string(),                    // lowercase canonical INCI
  displayName: z.string(),                  // Title Case for UI
  slug: z.string(),
  role: IngredientRole,
  activeClass: ActiveClass.nullable(),
  isCuratedActive: z.boolean(),
  isFlagged: z.boolean(),
  matched: z.boolean(),                     // false = unknown to our DB
  notes: z.array(z.string()),               // e.g. ["nano"]
});

// ---------- Evidence ----------
export const CitationLevel = z.enum(["A", "B", "C", "D"]);
export const EvidenceLevel = z.enum(["A", "B", "C", "D", "E"]);
export const ClaimEffect = z.enum(["benefit", "risk", "no_effect"]);

export const Citation = z.object({
  id: z.string(),                 // per-report short id: "c1", "c2", ...
  pmid: z.string(),
  doi: z.string().nullable(),
  title: z.string(),
  journal: z.string(),
  year: z.number().int().nullable(),
  url: z.string().url(),          // https://pubmed.ncbi.nlm.nih.gov/{pmid}/
  evidenceLevel: CitationLevel,
  studyTypeLabel: z.string(),     // plain: "Review of many studies", "Placebo-controlled trial", ...
});

export const Claim = z.object({
  ingredientSlug: z.string(),
  concern: Concern,
  effect: ClaimEffect,
  claimText: z.string(),          // technical, from extraction
  plainText: z.string(),          // plain language, from extraction
  sampleSize: z.number().int().nullable(),
  concentration: z.string().nullable(),
  durationWeeks: z.number().nullable(),
  evidenceLevel: CitationLevel,
  citationId: z.string(),         // "c3"
});

// ---------- Report ----------
export const ConcernFitLevel = z.enum(["likely_helps", "may_help", "weak_evidence", "not_enough_evidence"]);
export const Verdict = z.enum(["good_fit", "mixed", "poor_fit", "insufficient_evidence"]);
export const RiskSeverity = z.enum(["warning", "caution", "info"]);

export const RiskFlag = z.object({
  id: z.string(),                 // "f1", "f2"
  code: z.string(),               // e.g. "fragrance_sensitive"
  severity: RiskSeverity,
  ingredientSlugs: z.array(z.string()),
  message: z.string(),            // plain language, from lib/data/copy.ts
  citationIds: z.array(z.string()),
});

export const ConcernFit = z.object({
  concern: Concern,
  level: ConcernFitLevel,
  score: z.number(),
  topIngredientSlugs: z.array(z.string()).max(3),
  note: z.string().nullable(),    // LLM-written, verified
  citationIds: z.array(z.string()),
});

export const TimelineItem = z.object({
  ingredientSlug: z.string(),
  concern: Concern,
  weeks: z.number(),
  text: z.string(),               // template-generated
  citationIds: z.array(z.string()),
});

export const NarrativeItem = z.object({
  text: z.string(),
  citationIds: z.array(z.string()),
  flagIds: z.array(z.string()),
});

export const ProductReport = z.object({
  reportVersion: z.literal(1),
  product: z.object({
    id: z.string().uuid(),
    brand: z.string().nullable(),
    name: z.string(),
    imageUrl: z.string().url().nullable(),
    source: z.enum(["obf", "web_search", "ocr", "user_edit"]),
    sourceUrls: z.array(z.string()),
    category: z.enum(["cleanser", "toner", "serum", "treatment", "eye", "moisturizer", "oil", "sunscreen", "mask", "other"]),
    isRinseOff: z.boolean(),
  }),
  verdict: Verdict,
  verdictText: z.string(),                      // template
  bottomLine: z.array(NarrativeItem).max(3),    // LLM, verified
  summary: z.array(NarrativeItem).max(5),       // LLM, verified
  concernFits: z.array(ConcernFit),
  timeline: z.array(TimelineItem),
  ingredients: z.array(ParsedIngredient),
  mayContain: z.array(z.string()),
  claims: z.array(Claim),
  riskFlags: z.array(RiskFlag),
  generalNotes: z.array(z.string()).max(3),     // LLM, uncited, shown as "Not backed by studies we found"
  caveats: z.array(z.string()),                 // template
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

// ---------- Routine ----------
export const Slot = z.enum(["AM", "PM", "both"]);
export const Frequency = z.enum(["daily", "alternate", "twice_weekly", "weekly"]);

export const RoutineStepInput = z.object({
  productId: z.string().uuid(),
  slot: Slot,
  frequency: Frequency,
  categoryOverride: ProductReport.shape.product.shape.category.nullable(),
});

export const RoutineIssueKind = z.enum(["conflict", "gap", "redundancy", "safety", "over_exfoliation", "good_combo"]);

export const RoutineIssue = z.object({
  id: z.string(),
  ruleId: z.string(),
  kind: RoutineIssueKind,
  severity: RiskSeverity,
  productIds: z.array(z.string()),
  slot: Slot.nullable(),
  message: z.string(),            // from rule JSON
  citations: z.array(Citation),
});

export const RoutineReport = z.object({
  reportVersion: z.literal(1),
  steps: z.array(z.object({
    productId: z.string(), productName: z.string(), brand: z.string().nullable(),
    slot: Slot, frequency: Frequency, category: ProductReport.shape.product.shape.category,
    verdict: Verdict, analysisId: z.string().uuid(),
  })),
  issues: z.array(RoutineIssue),
  concernCoverage: z.array(z.object({
    concern: Concern, coveredBy: z.array(z.string()), level: ConcernFitLevel,
  })),
  suggestedOrder: z.object({ AM: z.array(z.string()), PM: z.array(z.string()) }), // productIds
  summary: z.array(NarrativeItem).max(5),
  generalNotes: z.array(z.string()).max(3),
  citations: z.array(Citation),
  createdAt: z.string(),
});

// ---------- Streaming ----------
export const StreamEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"),
    step: z.enum(["parsing", "researching", "scoring", "writing", "verifying", "saving", "products", "rules"]),
    message: z.string(), current: z.number().int().optional(), total: z.number().int().optional() }),
  z.object({ type: z.literal("result"), analysisId: z.string().uuid().optional(), report: z.unknown() }),
  z.object({ type: z.literal("error"), code: z.string(), message: z.string() }),
]);

// Export inferred types for every schema: export type SkinProfile = z.infer<typeof SkinProfile>; etc.
```

---

## 5. Database (`lib/db/schema.ts`, Drizzle, Postgres)

```
ingredients
  id                 uuid pk default gen_random_uuid()
  canonical          text not null unique          -- lowercase INCI, e.g. "niacinamide"
  display_name       text not null
  slug               text not null unique
  synonyms           text[] not null default '{}'
  role               text not null                  -- IngredientRole
  active_class       text null                      -- ActiveClass
  is_curated_active  boolean not null default false
  is_flagged         boolean not null default false
  cosing_functions   text[] not null default '{}'
  pubmed_terms       text[] not null default '{}'
  last_researched_at timestamptz null
  created_at         timestamptz not null default now()

citations
  id                 uuid pk
  pmid               text not null unique
  doi                text null
  title              text not null
  journal            text not null
  year               int null
  publication_types  text[] not null
  abstract           text not null
  created_at         timestamptz not null default now()

ingredient_claims
  id                 uuid pk
  ingredient_id      uuid not null fk → ingredients.id on delete cascade
  citation_id        uuid not null fk → citations.id on delete cascade
  concern            text not null
  effect             text not null
  claim_text         text not null
  plain_text         text not null
  sample_size        int null
  concentration      text null
  duration_weeks     real null
  population         text not null                  -- human | animal | in_vitro | unclear
  evidence_level     text not null                  -- A-D
  created_at         timestamptz not null default now()
  index (ingredient_id)

products
  id                 uuid pk
  product_key        text not null unique           -- slug(brand + " " + name)
  brand              text null
  name               text not null
  barcode            text null unique
  image_url          text null
  inci_raw           text not null
  source             text not null                  -- obf | web_search | ocr | user_edit
  source_urls        text[] not null default '{}'
  source_domains     text[] not null default '{}'
  confidence         text not null                  -- high | medium | low
  confirmed_count    int not null default 0
  created_at         timestamptz not null default now()
  updated_at         timestamptz not null default now()

analyses
  id                 uuid pk
  kind               text not null                  -- product | routine
  product_id         uuid null fk → products.id
  profile_hash       text not null
  input_hash         text not null                  -- product: product_id+inci_raw hash; routine: steps hash
  report             jsonb not null
  model              text not null
  created_at         timestamptz not null default now()
  index (kind, input_hash, profile_hash)

rate_limits
  ip_hash            text not null
  day                date not null
  count              int not null default 0
  primary key (ip_hash, day)
```

**Custom SQL migration** (`drizzle/0001_trgm.sql`, create via `drizzle-kit generate --custom`):
```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS products_search_trgm ON products
  USING gin ((coalesce(brand,'') || ' ' || name) gin_trgm_ops);
```

`lib/db/client.ts`: `postgres(env.DATABASE_URL, { prepare: false })` (required for Supabase
transaction pooler) → `drizzle(client, { schema })`. Export singleton `db`.

`lib/db/queries.ts` — implement exactly these functions (all typed):
- `findProductByBarcode(barcode)`
- `searchProductsByText(query, limit = 5)` → uses `similarity(coalesce(brand,'')||' '||name, $q)`, returns rows + `sim`, ordered desc, `sim > 0.3`
- `getProduct(id)`, `upsertProduct(input)` (conflict on `product_key` → update inci_raw/source/source_urls/source_domains/confidence/updated_at only if new confidence ≥ old), `updateProductInci(id, inciRaw)` (sets source `user_edit`, source_domains `[]`, confidence `high`), `incrementConfirmed(id)`
- `getIngredientsByCanonical(names[])`, `getAllIngredientNames()` (canonical + synonyms, for normalizer cache)
- `getClaimsForIngredients(ingredientIds[])` → claims joined with citations
- `saveResearch(ingredientId, citations[], claims[])` → transaction: upsert citations by pmid, delete old claims for ingredient, insert new, set `last_researched_at = now()`
- `findCachedAnalysis(kind, inputHash, profileHash, maxAgeDays = 30)`, `saveAnalysis(...)` → returns id, `getAnalysis(id)`
- `incrementRateLimit(ipHash)` → upsert, returns new count

---

## 6. Data files (create with this content)

### 6.1 `lib/data/curated-actives.json`
Array of `{ canonical, displayName, synonyms[], activeClass, pubmedTerms[] }`.
`pubmedTerms` are what we search PubMed for. Create exactly these entries:

```json
[
 {"canonical":"retinol","displayName":"Retinol","synonyms":["vitamin a"],"activeClass":"retinoid","pubmedTerms":["retinol"]},
 {"canonical":"retinal","displayName":"Retinal","synonyms":["retinaldehyde"],"activeClass":"retinoid","pubmedTerms":["retinaldehyde"]},
 {"canonical":"retinyl palmitate","displayName":"Retinyl Palmitate","synonyms":[],"activeClass":"retinoid","pubmedTerms":["retinyl palmitate"]},
 {"canonical":"hydroxypinacolone retinoate","displayName":"Hydroxypinacolone Retinoate","synonyms":["granactive retinoid"],"activeClass":"retinoid","pubmedTerms":["hydroxypinacolone retinoate"]},
 {"canonical":"adapalene","displayName":"Adapalene","synonyms":[],"activeClass":"retinoid","pubmedTerms":["adapalene"]},
 {"canonical":"bakuchiol","displayName":"Bakuchiol","synonyms":[],"activeClass":"antioxidant","pubmedTerms":["bakuchiol"]},
 {"canonical":"glycolic acid","displayName":"Glycolic Acid","synonyms":[],"activeClass":"aha","pubmedTerms":["glycolic acid"]},
 {"canonical":"lactic acid","displayName":"Lactic Acid","synonyms":[],"activeClass":"aha","pubmedTerms":["lactic acid"]},
 {"canonical":"mandelic acid","displayName":"Mandelic Acid","synonyms":[],"activeClass":"aha","pubmedTerms":["mandelic acid"]},
 {"canonical":"salicylic acid","displayName":"Salicylic Acid","synonyms":["bha","beta hydroxy acid"],"activeClass":"bha","pubmedTerms":["salicylic acid"]},
 {"canonical":"gluconolactone","displayName":"Gluconolactone","synonyms":["pha"],"activeClass":"pha","pubmedTerms":["gluconolactone","polyhydroxy acid"]},
 {"canonical":"lactobionic acid","displayName":"Lactobionic Acid","synonyms":[],"activeClass":"pha","pubmedTerms":["lactobionic acid"]},
 {"canonical":"ascorbic acid","displayName":"Vitamin C (Ascorbic Acid)","synonyms":["l-ascorbic acid","vitamin c"],"activeClass":"vitamin_c","pubmedTerms":["ascorbic acid","vitamin C"]},
 {"canonical":"sodium ascorbyl phosphate","displayName":"Sodium Ascorbyl Phosphate","synonyms":[],"activeClass":"vitamin_c","pubmedTerms":["sodium ascorbyl phosphate"]},
 {"canonical":"magnesium ascorbyl phosphate","displayName":"Magnesium Ascorbyl Phosphate","synonyms":[],"activeClass":"vitamin_c","pubmedTerms":["magnesium ascorbyl phosphate"]},
 {"canonical":"ascorbyl glucoside","displayName":"Ascorbyl Glucoside","synonyms":[],"activeClass":"vitamin_c","pubmedTerms":["ascorbyl glucoside"]},
 {"canonical":"3-o-ethyl ascorbic acid","displayName":"Ethyl Ascorbic Acid","synonyms":["ethyl ascorbic acid"],"activeClass":"vitamin_c","pubmedTerms":["ethyl ascorbic acid"]},
 {"canonical":"tetrahexyldecyl ascorbate","displayName":"Tetrahexyldecyl Ascorbate","synonyms":["ascorbyl tetraisopalmitate"],"activeClass":"vitamin_c","pubmedTerms":["tetrahexyldecyl ascorbate","ascorbyl tetraisopalmitate"]},
 {"canonical":"niacinamide","displayName":"Niacinamide","synonyms":["nicotinamide","vitamin b3"],"activeClass":"niacinamide","pubmedTerms":["niacinamide","nicotinamide"]},
 {"canonical":"azelaic acid","displayName":"Azelaic Acid","synonyms":[],"activeClass":"azelaic_acid","pubmedTerms":["azelaic acid"]},
 {"canonical":"benzoyl peroxide","displayName":"Benzoyl Peroxide","synonyms":[],"activeClass":"benzoyl_peroxide","pubmedTerms":["benzoyl peroxide"]},
 {"canonical":"tranexamic acid","displayName":"Tranexamic Acid","synonyms":[],"activeClass":"brightening","pubmedTerms":["tranexamic acid"]},
 {"canonical":"alpha-arbutin","displayName":"Alpha-Arbutin","synonyms":["alpha arbutin"],"activeClass":"brightening","pubmedTerms":["alpha-arbutin","arbutin"]},
 {"canonical":"arbutin","displayName":"Arbutin","synonyms":[],"activeClass":"brightening","pubmedTerms":["arbutin"]},
 {"canonical":"kojic acid","displayName":"Kojic Acid","synonyms":[],"activeClass":"brightening","pubmedTerms":["kojic acid"]},
 {"canonical":"glycyrrhiza glabra root extract","displayName":"Licorice Root Extract","synonyms":["licorice extract","glabridin"],"activeClass":"brightening","pubmedTerms":["licorice extract","glabridin"]},
 {"canonical":"hydroquinone","displayName":"Hydroquinone","synonyms":[],"activeClass":"hydroquinone","pubmedTerms":["hydroquinone"]},
 {"canonical":"sodium hyaluronate","displayName":"Hyaluronic Acid (Sodium Hyaluronate)","synonyms":["hyaluronic acid","hydrolyzed hyaluronic acid","sodium hyaluronate crosspolymer"],"activeClass":"humectant_active","pubmedTerms":["hyaluronic acid topical"]},
 {"canonical":"panthenol","displayName":"Panthenol (Vitamin B5)","synonyms":["d-panthenol","dexpanthenol","provitamin b5"],"activeClass":"soothing","pubmedTerms":["dexpanthenol"]},
 {"canonical":"urea","displayName":"Urea","synonyms":[],"activeClass":"humectant_active","pubmedTerms":["urea cream"]},
 {"canonical":"ceramide np","displayName":"Ceramide NP","synonyms":["ceramide 3"],"activeClass":"barrier_lipid","pubmedTerms":["ceramide"]},
 {"canonical":"ceramide ap","displayName":"Ceramide AP","synonyms":["ceramide 6 ii"],"activeClass":"barrier_lipid","pubmedTerms":["ceramide"]},
 {"canonical":"ceramide eop","displayName":"Ceramide EOP","synonyms":["ceramide 1"],"activeClass":"barrier_lipid","pubmedTerms":["ceramide"]},
 {"canonical":"cholesterol","displayName":"Cholesterol","synonyms":[],"activeClass":"barrier_lipid","pubmedTerms":["ceramide cholesterol fatty acid"]},
 {"canonical":"allantoin","displayName":"Allantoin","synonyms":[],"activeClass":"soothing","pubmedTerms":["allantoin"]},
 {"canonical":"centella asiatica extract","displayName":"Centella Asiatica (Cica)","synonyms":["centella asiatica leaf extract","cica"],"activeClass":"soothing","pubmedTerms":["centella asiatica"]},
 {"canonical":"madecassoside","displayName":"Madecassoside","synonyms":[],"activeClass":"soothing","pubmedTerms":["madecassoside"]},
 {"canonical":"avena sativa kernel flour","displayName":"Colloidal Oatmeal","synonyms":["colloidal oatmeal","avena sativa (oat) kernel flour"],"activeClass":"soothing","pubmedTerms":["colloidal oatmeal"]},
 {"canonical":"zinc pca","displayName":"Zinc PCA","synonyms":[],"activeClass":"antimicrobial","pubmedTerms":["zinc PCA","topical zinc"]},
 {"canonical":"sulfur","displayName":"Sulfur","synonyms":["sulphur"],"activeClass":"sulfur","pubmedTerms":["sulfur acne"]},
 {"canonical":"melaleuca alternifolia leaf oil","displayName":"Tea Tree Oil","synonyms":["tea tree oil"],"activeClass":"antimicrobial","pubmedTerms":["tea tree oil"]},
 {"canonical":"camellia sinensis leaf extract","displayName":"Green Tea Extract","synonyms":["green tea extract"],"activeClass":"antioxidant","pubmedTerms":["green tea topical","camellia sinensis"]},
 {"canonical":"resveratrol","displayName":"Resveratrol","synonyms":[],"activeClass":"antioxidant","pubmedTerms":["resveratrol topical"]},
 {"canonical":"ferulic acid","displayName":"Ferulic Acid","synonyms":[],"activeClass":"antioxidant","pubmedTerms":["ferulic acid"]},
 {"canonical":"tocopherol","displayName":"Vitamin E (Tocopherol)","synonyms":["vitamin e","tocopheryl acetate"],"activeClass":"antioxidant","pubmedTerms":["topical vitamin E","tocopherol"]},
 {"canonical":"copper tripeptide-1","displayName":"Copper Peptide","synonyms":["ghk-cu"],"activeClass":"peptide","pubmedTerms":["GHK-Cu","copper peptide"]},
 {"canonical":"palmitoyl pentapeptide-4","displayName":"Palmitoyl Pentapeptide-4","synonyms":["matrixyl"],"activeClass":"peptide","pubmedTerms":["palmitoyl pentapeptide"]},
 {"canonical":"acetyl hexapeptide-8","displayName":"Acetyl Hexapeptide-8","synonyms":["argireline","acetyl hexapeptide-3"],"activeClass":"peptide","pubmedTerms":["acetyl hexapeptide"]},
 {"canonical":"ectoin","displayName":"Ectoin","synonyms":["ectoine"],"activeClass":"soothing","pubmedTerms":["ectoine"]},
 {"canonical":"polyglutamic acid","displayName":"Polyglutamic Acid","synonyms":["sodium polyglutamate"],"activeClass":"humectant_active","pubmedTerms":["polyglutamic acid skin"]},
 {"canonical":"snail secretion filtrate","displayName":"Snail Mucin","synonyms":["snail mucin"],"activeClass":"soothing","pubmedTerms":["snail secretion"]},
 {"canonical":"zinc oxide","displayName":"Zinc Oxide","synonyms":[],"activeClass":"uv_filter","pubmedTerms":["zinc oxide sunscreen"]},
 {"canonical":"titanium dioxide","displayName":"Titanium Dioxide","synonyms":[],"activeClass":"uv_filter","pubmedTerms":["titanium dioxide sunscreen"]},
 {"canonical":"butyl methoxydibenzoylmethane","displayName":"Avobenzone","synonyms":["avobenzone"],"activeClass":"uv_filter","pubmedTerms":["avobenzone"]},
 {"canonical":"bis-ethylhexyloxyphenol methoxyphenyl triazine","displayName":"Bemotrizinol (Tinosorb S)","synonyms":["bemotrizinol","tinosorb s"],"activeClass":"uv_filter","pubmedTerms":["bemotrizinol"]},
 {"canonical":"methylene bis-benzotriazolyl tetramethylbutylphenol","displayName":"Bisoctrizole (Tinosorb M)","synonyms":["bisoctrizole","tinosorb m"],"activeClass":"uv_filter","pubmedTerms":["bisoctrizole"]},
 {"canonical":"diethylamino hydroxybenzoyl hexyl benzoate","displayName":"Uvinul A Plus","synonyms":["uvinul a plus"],"activeClass":"uv_filter","pubmedTerms":["diethylamino hydroxybenzoyl hexyl benzoate"]},
 {"canonical":"ethylhexyl methoxycinnamate","displayName":"Octinoxate","synonyms":["octinoxate","octyl methoxycinnamate"],"activeClass":"uv_filter","pubmedTerms":["octinoxate"]},
 {"canonical":"homosalate","displayName":"Homosalate","synonyms":[],"activeClass":"uv_filter","pubmedTerms":["homosalate"]},
 {"canonical":"octocrylene","displayName":"Octocrylene","synonyms":[],"activeClass":"uv_filter","pubmedTerms":["octocrylene"]}
]
```

### 6.2 `lib/data/flagged-ingredients.json`
Array of `{ canonical, displayName, synonyms[], role, pubmedTerms[] }` where role ∈
`fragrance | fragrance_allergen | essential_oil | drying_alcohol | preservative`.

```json
[
 {"canonical":"parfum","displayName":"Fragrance","synonyms":["fragrance","perfume","aroma"],"role":"fragrance","pubmedTerms":["fragrance contact dermatitis"]},
 {"canonical":"linalool","displayName":"Linalool","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["linalool contact allergy"]},
 {"canonical":"limonene","displayName":"Limonene","synonyms":["d-limonene"],"role":"fragrance_allergen","pubmedTerms":["limonene contact allergy"]},
 {"canonical":"citronellol","displayName":"Citronellol","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"geraniol","displayName":"Geraniol","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["geraniol contact allergy"]},
 {"canonical":"eugenol","displayName":"Eugenol","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["eugenol contact allergy"]},
 {"canonical":"isoeugenol","displayName":"Isoeugenol","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["isoeugenol contact allergy"]},
 {"canonical":"coumarin","displayName":"Coumarin","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"citral","displayName":"Citral","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["citral contact allergy"]},
 {"canonical":"cinnamal","displayName":"Cinnamal","synonyms":["cinnamaldehyde"],"role":"fragrance_allergen","pubmedTerms":["cinnamal contact allergy"]},
 {"canonical":"hexyl cinnamal","displayName":"Hexyl Cinnamal","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"benzyl salicylate","displayName":"Benzyl Salicylate","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"benzyl benzoate","displayName":"Benzyl Benzoate","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"farnesol","displayName":"Farnesol","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"hydroxycitronellal","displayName":"Hydroxycitronellal","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["hydroxycitronellal allergy"]},
 {"canonical":"alpha-isomethyl ionone","displayName":"Alpha-Isomethyl Ionone","synonyms":[],"role":"fragrance_allergen","pubmedTerms":["fragrance allergens contact dermatitis"]},
 {"canonical":"evernia prunastri extract","displayName":"Oakmoss Extract","synonyms":["oakmoss"],"role":"fragrance_allergen","pubmedTerms":["oak moss contact allergy"]},
 {"canonical":"lavandula angustifolia oil","displayName":"Lavender Oil","synonyms":["lavender oil"],"role":"essential_oil","pubmedTerms":["lavender oil contact dermatitis"]},
 {"canonical":"citrus aurantium bergamia peel oil","displayName":"Bergamot Oil","synonyms":["bergamot oil"],"role":"essential_oil","pubmedTerms":["bergamot phototoxicity"]},
 {"canonical":"citrus limon peel oil","displayName":"Lemon Peel Oil","synonyms":["lemon oil"],"role":"essential_oil","pubmedTerms":["citrus oil phototoxicity"]},
 {"canonical":"mentha piperita oil","displayName":"Peppermint Oil","synonyms":["peppermint oil"],"role":"essential_oil","pubmedTerms":["peppermint oil contact dermatitis"]},
 {"canonical":"eucalyptus globulus leaf oil","displayName":"Eucalyptus Oil","synonyms":["eucalyptus oil"],"role":"essential_oil","pubmedTerms":["eucalyptus oil contact dermatitis"]},
 {"canonical":"alcohol denat.","displayName":"Denatured Alcohol","synonyms":["alcohol denat","sd alcohol","sd alcohol 40","ethanol","alcohol"],"role":"drying_alcohol","pubmedTerms":["ethanol skin barrier"]},
 {"canonical":"isopropyl alcohol","displayName":"Isopropyl Alcohol","synonyms":[],"role":"drying_alcohol","pubmedTerms":["ethanol skin barrier"]},
 {"canonical":"methylisothiazolinone","displayName":"Methylisothiazolinone","synonyms":["mit"],"role":"preservative","pubmedTerms":["methylisothiazolinone contact allergy"]},
 {"canonical":"methylchloroisothiazolinone","displayName":"Methylchloroisothiazolinone","synonyms":[],"role":"preservative","pubmedTerms":["methylchloroisothiazolinone contact allergy"]},
 {"canonical":"dmdm hydantoin","displayName":"DMDM Hydantoin","synonyms":[],"role":"preservative","pubmedTerms":["formaldehyde releaser contact allergy"]},
 {"canonical":"imidazolidinyl urea","displayName":"Imidazolidinyl Urea","synonyms":[],"role":"preservative","pubmedTerms":["formaldehyde releaser contact allergy"]},
 {"canonical":"diazolidinyl urea","displayName":"Diazolidinyl Urea","synonyms":[],"role":"preservative","pubmedTerms":["formaldehyde releaser contact allergy"]},
 {"canonical":"quaternium-15","displayName":"Quaternium-15","synonyms":[],"role":"preservative","pubmedTerms":["formaldehyde releaser contact allergy"]}
]
```
Note: "alcohol" as a synonym of denatured alcohol is only applied when the token is exactly
`alcohol`. Fatty alcohols (cetyl, cetearyl, stearyl, behenyl alcohol) must NOT match — add them to
`base-synonyms.json` as role `emollient`.

### 6.3 `lib/data/base-synonyms.json`
`{ "<variant>": { "canonical": "...", "role": "..." } }`. Include at least:
```json
{
 "aqua": {"canonical":"water","role":"solvent"},
 "water": {"canonical":"water","role":"solvent"},
 "eau": {"canonical":"water","role":"solvent"},
 "glycerin": {"canonical":"glycerin","role":"humectant"},
 "glycerine": {"canonical":"glycerin","role":"humectant"},
 "butylene glycol": {"canonical":"butylene glycol","role":"humectant"},
 "propanediol": {"canonical":"propanediol","role":"humectant"},
 "propylene glycol": {"canonical":"propylene glycol","role":"humectant"},
 "pentylene glycol": {"canonical":"pentylene glycol","role":"humectant"},
 "squalane": {"canonical":"squalane","role":"emollient"},
 "dimethicone": {"canonical":"dimethicone","role":"occlusive"},
 "petrolatum": {"canonical":"petrolatum","role":"occlusive"},
 "cetyl alcohol": {"canonical":"cetyl alcohol","role":"emollient"},
 "cetearyl alcohol": {"canonical":"cetearyl alcohol","role":"emollient"},
 "stearyl alcohol": {"canonical":"stearyl alcohol","role":"emollient"},
 "behenyl alcohol": {"canonical":"behenyl alcohol","role":"emollient"},
 "caprylic/capric triglyceride": {"canonical":"caprylic/capric triglyceride","role":"emollient"},
 "phenoxyethanol": {"canonical":"phenoxyethanol","role":"preservative"},
 "ethylhexylglycerin": {"canonical":"ethylhexylglycerin","role":"preservative"},
 "sodium benzoate": {"canonical":"sodium benzoate","role":"preservative"},
 "potassium sorbate": {"canonical":"potassium sorbate","role":"preservative"},
 "xanthan gum": {"canonical":"xanthan gum","role":"thickener"},
 "carbomer": {"canonical":"carbomer","role":"thickener"},
 "sodium hydroxide": {"canonical":"sodium hydroxide","role":"ph_adjuster"},
 "citric acid": {"canonical":"citric acid","role":"ph_adjuster"},
 "disodium edta": {"canonical":"disodium edta","role":"other"},
 "sodium laureth sulfate": {"canonical":"sodium laureth sulfate","role":"surfactant"},
 "sodium lauryl sulfate": {"canonical":"sodium lauryl sulfate","role":"surfactant"},
 "cocamidopropyl betaine": {"canonical":"cocamidopropyl betaine","role":"surfactant"}
}
```

### 6.4 `lib/data/concerns.ts`
```ts
export const CONCERN_LABELS: Record<Concern, { label: string; short: string; description: string }> = {
  acne:            { label: "Breakouts", short: "breakouts", description: "Pimples, blackheads or whiteheads" },
  oiliness:        { label: "Oiliness & shine", short: "oiliness", description: "Skin gets shiny or greasy during the day" },
  dark_spots:      { label: "Dark spots & uneven tone", short: "dark spots", description: "Sun spots or patches darker than the rest of your skin" },
  post_acne_marks: { label: "Marks left after breakouts", short: "post-breakout marks", description: "Brown, pink or red marks that stay after a pimple heals" },
  melasma:         { label: "Melasma", short: "melasma", description: "Patchy brown areas, often on cheeks or forehead" },
  fine_lines:      { label: "Fine lines & wrinkles", short: "fine lines", description: "Lines around eyes, forehead or mouth" },
  redness:         { label: "Redness", short: "redness", description: "Skin that looks flushed or red" },
  dryness:         { label: "Dryness & dehydration", short: "dryness", description: "Skin feels tight, flaky or rough" },
  texture:         { label: "Rough or bumpy texture", short: "rough texture", description: "Skin doesn't feel smooth" },
  enlarged_pores:  { label: "Visible pores", short: "visible pores", description: "Pores that look large, often on nose and cheeks" },
  barrier_damage:  { label: "Irritated skin barrier", short: "irritation", description: "Skin stings, burns or reacts easily" },
};
export const DERM_NUDGE_CONCERNS: Concern[] = ["melasma"]; // show "consider a dermatologist" card
```

### 6.5 `lib/data/routine-rules.json`
Citations are found **automatically** by `lib/pipeline/research-rule.ts` (see §8.14) using each
rule's `pubmedQuery`, and stored in the `rule_citations` table. The `pmids` array is an OPTIONAL
manual override (leave empty; if non-empty, those PMIDs are used instead of the search).
**The AI agent must NOT type PMIDs into this file** — they come from PubMed at runtime.
Rules with zero verified citations still run and show the "Not backed by studies we found" badge.

Add a `pubmedQuery` field to each rule with exactly these values:
| rule id | pubmedQuery |
|---|---|
| missing_spf_am | `sunscreen[tiab] AND (photoaging[tiab] OR hyperpigmentation[tiab] OR "skin aging"[tiab]) AND (randomized controlled trial[pt] OR systematic review[pt])` |
| retinoid_with_aha_bha_same_slot | `(retinoid[tiab] OR retinol[tiab] OR tretinoin[tiab]) AND ("glycolic acid"[tiab] OR "salicylic acid"[tiab] OR "alpha hydroxy"[tiab]) AND (irritation[tiab] OR tolerability[tiab])` |
| retinoid_with_bpo_same_slot | `tretinoin[tiab] AND "benzoyl peroxide"[tiab] AND (stability[tiab] OR degradation[tiab] OR combination[tiab])` |
| multiple_retinoids | `(retinoid[tiab] OR retinol[tiab]) AND (irritation[tiab] OR "retinoid dermatitis"[tiab]) AND topical[tiab]` |
| multiple_vitamin_c | `"ascorbic acid"[tiab] AND topical[tiab] AND (concentration[tiab] OR "dose response"[tiab])` |
| multiple_niacinamide | `niacinamide[tiab] AND topical[tiab] AND (concentration[tiab] OR tolerability[tiab])` |
| pregnancy_retinoid | `(retinoid[tiab] OR tretinoin[tiab]) AND topical[tiab] AND pregnancy[tiab]` |
| pregnancy_hydroquinone | `hydroquinone[tiab] AND pregnancy[tiab]` |
| over_exfoliation | `(chemical peel[tiab] OR "alpha hydroxy acid"[tiab] OR exfoliation[tiab]) AND (irritation[tiab] OR "skin barrier"[tiab] OR "adverse effects"[tiab])` |
| vitc_niacinamide_ok | `niacinamide[tiab] AND ("ascorbic acid"[tiab] OR "vitamin C"[tiab]) AND (combination[tiab] OR stability[tiab] OR formulation[tiab])` |

```json
[
 {"id":"missing_spf_am","kind":"gap","severity":"warning","type":"missing_in_slot","params":{"activeClass":"uv_filter","slot":"AM"},
  "message":"Your morning routine has no sunscreen. Daily sunscreen is one of the best-supported steps for preventing dark spots and early ageing.","pubmedQuery":"sunscreen[tiab] AND (photoaging[tiab] OR hyperpigmentation[tiab] OR \"skin aging\"[tiab]) AND (randomized controlled trial[pt] OR systematic review[pt])","pmids":[]},
 {"id":"retinoid_with_aha_bha_same_slot","kind":"conflict","severity":"caution","type":"same_slot_pair","params":{"a":["retinoid"],"b":["aha","bha"]},
  "message":"Using a retinoid and an exfoliating acid in the same routine can increase irritation. Try them on different nights.","pubmedQuery":"(retinoid[tiab] OR retinol[tiab] OR tretinoin[tiab]) AND (\"glycolic acid\"[tiab] OR \"salicylic acid\"[tiab] OR \"alpha hydroxy\"[tiab]) AND (irritation[tiab] OR tolerability[tiab])","pmids":[]},
 {"id":"retinoid_with_bpo_same_slot","kind":"conflict","severity":"info","type":"same_slot_pair","params":{"a":["retinoid"],"b":["benzoyl_peroxide"]},
  "message":"Benzoyl peroxide can make some retinoids less stable and the pair can be drying. Many people use one in the morning and one at night.","pubmedQuery":"tretinoin[tiab] AND \"benzoyl peroxide\"[tiab] AND (stability[tiab] OR degradation[tiab] OR combination[tiab])","pmids":[]},
 {"id":"multiple_retinoids","kind":"redundancy","severity":"caution","type":"duplicate_class","params":{"activeClass":"retinoid","minCount":2},
  "message":"More than one product has a retinoid. Stacking them usually adds irritation, not results.","pubmedQuery":"(retinoid[tiab] OR retinol[tiab]) AND (irritation[tiab] OR \"retinoid dermatitis\"[tiab]) AND topical[tiab]","pmids":[]},
 {"id":"multiple_vitamin_c","kind":"redundancy","severity":"info","type":"duplicate_class","params":{"activeClass":"vitamin_c","minCount":2},
  "message":"More than one product has vitamin C. One is usually enough.","pubmedQuery":"\"ascorbic acid\"[tiab] AND topical[tiab] AND (concentration[tiab] OR \"dose response\"[tiab])","pmids":[]},
 {"id":"multiple_niacinamide","kind":"redundancy","severity":"info","type":"duplicate_class","params":{"activeClass":"niacinamide","minCount":3},
  "message":"Three or more products contain niacinamide. That's more than you need.","pubmedQuery":"niacinamide[tiab] AND topical[tiab] AND (concentration[tiab] OR tolerability[tiab])","pmids":[]},
 {"id":"pregnancy_retinoid","kind":"safety","severity":"warning","type":"profile_class","params":{"profile":"pregnant_or_breastfeeding","activeClass":["retinoid"]},
  "message":"Retinoids are generally avoided during pregnancy and breastfeeding. Please check with your doctor.","pubmedQuery":"(retinoid[tiab] OR tretinoin[tiab]) AND topical[tiab] AND pregnancy[tiab]","pmids":[]},
 {"id":"pregnancy_hydroquinone","kind":"safety","severity":"warning","type":"profile_class","params":{"profile":"pregnant_or_breastfeeding","activeClass":["hydroquinone"]},
  "message":"Hydroquinone is often avoided during pregnancy. Please check with your doctor.","pubmedQuery":"hydroquinone[tiab] AND pregnancy[tiab]","pmids":[]},
 {"id":"over_exfoliation","kind":"over_exfoliation","severity":"caution","type":"weekly_exfoliation","params":{"classes":["aha","bha","pha","retinoid"],"maxPerWeekSensitive":3,"maxPerWeek":7},
  "message":"You're exfoliating a lot each week. Too much can cause redness, stinging and peeling.","pubmedQuery":"(chemical peel[tiab] OR \"alpha hydroxy acid\"[tiab] OR exfoliation[tiab]) AND (irritation[tiab] OR \"skin barrier\"[tiab] OR \"adverse effects\"[tiab])","pmids":[]},
 {"id":"vitc_niacinamide_ok","kind":"good_combo","severity":"info","type":"pair_present","params":{"a":["vitamin_c"],"b":["niacinamide"]},
  "message":"Good news: vitamin C and niacinamide can be used together. The old advice to keep them apart isn't supported by current evidence.","pubmedQuery":"niacinamide[tiab] AND (\"ascorbic acid\"[tiab] OR \"vitamin C\"[tiab]) AND (combination[tiab] OR stability[tiab] OR formulation[tiab])","pmids":[]}
]
```
Concern gaps are computed (not a JSON rule) — see §8.12.

### 6.6 `lib/data/glossary.json`
`{ "<term>": "<one-sentence plain definition>" }`. Include exactly:
retinoid, exfoliant, AHA, BHA, PHA, humectant, emollient, occlusive, skin barrier, antioxidant,
broad-spectrum, SPF, comedogenic, fragrance allergen, essential oil, placebo, randomized controlled
trial, meta-analysis, in vitro, INCI, concentration, pH, purging, patch test, peptide.
Write each definition in ≤ 20 words at a 12-year-old reading level.

### 6.7 `lib/data/copy.ts` — all user-facing templates (use these exact strings)
```ts
export const VERDICT_TEXT = {
  good_fit: (skin: string) => `A good match for your ${skin} skin.`,
  mixed: (skin: string) => `Some good points for your ${skin} skin, with a few things to watch.`,
  poor_fit: (skin: string) => `Probably not the best choice for your skin right now.`,
  insufficient_evidence: (skin: string) => `We couldn't find enough research to judge this for your ${skin} skin.`,
};
export const SKIN_TYPE_TEXT = { oily: "oily", dry: "dry", combination: "combination", normal: "normal" };
// When isSensitive: prefix "sensitive, " → "sensitive, oily"

export const FIT_LABEL = {
  likely_helps: "Likely helps", may_help: "May help",
  weak_evidence: "Weak evidence", not_enough_evidence: "Not enough evidence",
};
export const EVIDENCE_LABEL = {
  A: { label: "Strong evidence", tip: "Many studies on people, reviewed together, point the same way." },
  B: { label: "Good evidence", tip: "Tested on people and compared against a placebo or another treatment." },
  C: { label: "Early evidence", tip: "Some results in people, but the studies are small or less controlled." },
  D: { label: "Lab evidence only", tip: "Only tested on cells or animals so far. It may not work the same on your skin." },
  E: { label: "Not backed by studies we found", tip: "Commonly said, but we couldn't find research to cite." },
};
export const STUDY_TYPE_LABEL = {
  A: "Review of many studies", B: "Placebo-controlled trial", C: "Small or open study in people", D: "Lab or animal study",
};
export const TIMELINE_TEXT = (concernShort: string, weeks: number) =>
  `In studies, people noticed less ${concernShort} after about ${weeks} weeks.`;
export const CAVEATS = {
  concentration: "Labels don't show how much of each ingredient is inside. We use the order on the label as a rough guide.",
  rinseOff: "This is a rinse-off product, so ingredients spend less time on your skin.",
  formulaChanges: "Brands sometimes change formulas by country or year. Check your bottle matches.",
  notMedical: "This is information, not medical advice. For skin conditions, see a dermatologist.",
  unknownIngredients: (n: number) => `We didn't recognise ${n} ingredient${n === 1 ? "" : "s"}, so they weren't checked.`,
};
export const RISK_TEXT = {
  fragrance_sensitive: "Contains fragrance or fragrance ingredients, which can irritate sensitive skin.",
  known_allergy: (name: string) => `Contains ${name}, which you told us you're allergic to.`,
  pregnancy_retinoid: "Contains a retinoid. These are generally avoided during pregnancy and breastfeeding — check with your doctor.",
  pregnancy_hydroquinone: "Contains hydroquinone, which is often avoided during pregnancy — check with your doctor.",
  pregnancy_salicylic: "Contains salicylic acid near the top of the list. Ask your doctor if it's okay during pregnancy.",
  rx_irritation: "You use a prescription skin treatment. Combining it with this product's exfoliating ingredients may cause irritation.",
  isotretinoin: "You take isotretinoin, which makes skin very sensitive. Strong exfoliants or retinoids may be too harsh.",
  drying_alcohol: "Has drying alcohol near the top of the list, which may feel harsh on dry or sensitive skin.",
  essential_oil_phototoxic: "Contains citrus oil, which can make skin more sensitive to the sun.",
  research_risk: (ingredient: string) => `Some studies report irritation or reactions with ${ingredient}.`,
};
export const DISCLAIMER = "INCIte shares published research in plain language. It is not medical advice and doesn't replace a dermatologist.";
```

---

## 7. External integrations (exact)

### 7.1 PubMed (`lib/sources/pubmed.ts`)
Base: `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/`
Always append `&tool=incite&email=${NCBI_EMAIL}&api_key=${NCBI_API_KEY}`.
Every request: `AbortSignal.timeout(15000)`. On HTTP 429 or 5xx: retry after 1s, then 2s, then throw.
Global concurrency for PubMed: `p-limit(5)` (module-level).

**`searchPubMed(query: string, retmax: number): Promise<string[]>`**
`GET esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax={retmax}&term={encodeURIComponent(query)}`
→ return `json.esearchresult.idlist`.

**`fetchArticles(pmids: string[]): Promise<PubMedArticle[]>`**
`GET efetch.fcgi?db=pubmed&retmode=xml&id={pmids.join(",")}`. Parse with
`new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", isArray: (name) => ["PubmedArticle","AbstractText","PublicationType","ArticleId","Author"].includes(name) })`.
For each `PubmedArticleSet.PubmedArticle[]`:
- `pmid` = `MedlineCitation.PMID["#text"] ?? MedlineCitation.PMID`
- `title` = text of `MedlineCitation.Article.ArticleTitle` (may be object with `#text`; flatten)
- `abstract` = join `Article.Abstract.AbstractText[]` → for each: if it has `@_Label`, prefix `"LABEL: "`; take `#text` or string. Join with `"\n"`. **Skip article if abstract is empty.**
- `journal` = `Article.Journal.Title`
- `year` = `Article.Journal.JournalIssue.PubDate.Year` → else first 4 digits of `PubDate.MedlineDate` → else null
- `publicationTypes` = `Article.PublicationTypeList.PublicationType[]` → `#text`
- `doi` = `PubmedData.ArticleIdList.ArticleId[]` where `@_IdType === "doi"` → `#text`, else null

Write a helper `textOf(node: unknown): string` that recursively flattens strings / `#text` / arrays.

**Query builder `buildQueries(terms: string[])`** returns two queries:
```
termsPart = "(" + terms.map(t => `"${t}"[tiab]`).join(" OR ") + ")"
skinPart  = "(skin[tiab] OR topical[tiab] OR cutaneous[tiab] OR dermal[tiab] OR facial[tiab] OR acne[tiab] OR hyperpigmentation[tiab] OR photoaging[tiab])"
humanQuery = `${termsPart} AND ${skinPart} AND (meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR clinical trial[pt] OR controlled clinical trial[pt]) AND english[la]`
broadQuery = `${termsPart} AND ${skinPart} AND english[la] NOT review[pt]`
```
Research step: run `humanQuery` with retmax 8. If fewer than 3 PMIDs, also run `broadQuery` with
retmax 5 and merge (dedupe, keep human-query PMIDs first). Max 10 PMIDs total.
After fetching: **drop** any article whose publication types include `"Review"` but NOT
`"Systematic Review"` or `"Meta-Analysis"` (narrative reviews are excluded).

### 7.2 Open Beauty Facts (`lib/sources/open-beauty-facts.ts`)
Header on every request: `User-Agent: ${env.OBF_USER_AGENT}`. Timeout 10s. No retry.
- **By barcode:** `GET https://world.openbeautyfacts.org/api/v2/product/{barcode}.json?fields=code,product_name,brands,ingredients_text,ingredients_text_en,image_front_url`
  → if `status === 1` and ingredient text non-empty → return `{ barcode, name, brand, inciRaw, imageUrl, sourceUrl: "https://world.openbeautyfacts.org/product/{barcode}" }`.
  Use `ingredients_text_en || ingredients_text`. `brand` = first item of `brands.split(",")`, trimmed.
- **By text:** `GET https://world.openbeautyfacts.org/cgi/search.pl?search_terms={q}&search_simple=1&action=process&json=1&page_size=10&fields=code,product_name,brands,ingredients_text,ingredients_text_en,image_front_url`
  → keep products with ingredient text → compute `tokenSetSimilarity(query, brand + " " + name)` → return sorted desc.
- Only accept `image_front_url` if hostname ends with `openbeautyfacts.org`; otherwise null.

### 7.3 Grounded web search (`lib/sources/web-ingredient-search.ts`)
`findIngredientsOnWeb(query: string): Promise<{ inciRaw: string; brand: string|null; name: string; sources: {uri: string; domain: string}[] } | null>`
1. Call `provider.generateGroundedText({ system: FIND_INGREDIENTS_SYSTEM, user: FIND_INGREDIENTS_USER(query) })`.
2. If response text contains `NOT_FOUND` → return null.
3. Call `provider.generateJson({ schema: WebIngredientExtraction, system: EXTRACT_FOUND_LIST_SYSTEM, user: text })`.
4. `sources` = grounding chunks. **Domain:** grounding `web.uri` values may be Google redirect links;
   use `web.title` as the domain when it looks like a hostname (contains a dot, no spaces); else parse
   hostname from `uri`.

### 7.4 Gemini provider (`lib/llm/`)
```ts
// provider.ts
export interface LLMProvider {
  readonly modelName: string;
  generateJson<T>(args: {
    system: string; user: string; schema: z.ZodType<T>;
    images?: { mimeType: string; base64: string }[]; temperature?: number;
  }): Promise<T>;
  generateGroundedText(args: { system: string; user: string }): Promise<{
    text: string; sources: { uri: string; title: string | null }[];
  }>;
}
```
`gemini-provider.ts`:
- `const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })`.
- `generateJson`: `ai.models.generateContent({ model: env.GEMINI_MODEL, contents: [{ role: "user", parts: [...images as inlineData, { text: user }] }], config: { systemInstruction: system, temperature: temperature ?? 0.2, responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema) } })`.
  Parse `response.text` with `JSON.parse` then `schema.safeParse`. On failure: retry ONCE, appending
  to the user text: `"\n\nYour previous output was invalid: <zod error message, max 500 chars>. Return ONLY valid JSON matching the schema."`.
  Second failure → `throw new AppError("LLM_INVALID_OUTPUT", ...)`.
  If the SDK rejects `responseJsonSchema` for this model, fall back to `responseSchema` with the
  same JSON schema object and log one warning. Record which one worked in `DECISIONS.md`.
- `generateGroundedText`: `config: { systemInstruction, temperature: 0.1, tools: [{ googleSearch: {} }] }`.
  `sources` from `response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []` → `chunk.web?.uri`, `chunk.web?.title`.
- Timeouts: wrap calls in a 45s timeout (`Promise.race`). Throw `AppError("LLM_TIMEOUT")`.
- `fake-provider.ts`: constructor takes a map `{ [promptName]: unknown }` and returns canned data; used in all unit tests. Prompts export a `name` constant to key this map.
- `get-provider.ts`: returns `GeminiProvider` singleton; tests inject `FakeProvider` via function params (every pipeline function takes `deps: { llm: LLMProvider }` as last arg).

---

## 8. Pipeline logic (exact algorithms)

### 8.1 `parseInci(input: string): { tokens: RawToken[]; mayContain: string[] }`
`RawToken = { raw: string; position: number; notes: string[] }`
Steps, in order:
1. Normalize unicode (NFKC), replace `\r\n`/`\n`/`\t` with space, collapse spaces.
2. If the first 40 chars contain `ingredients` (case-insensitive) followed by `:`, drop everything up to and including that colon.
3. Split off may-contain: find first match of `/(\[\s*\+\/-\s*\]|\(\s*\+\/-\s*\)|\+\/-|may contain\s*:?)/i`. Text after it → `mayContain` (split the same way as below). Text before → main.
4. Split main on separators **at bracket depth 0**: `,` `;` `•` `·` and ` | `. Track depth for `(`/`)` and `[`/`]`.
5. For each piece: trim; strip trailing `.`; remove `*`, `†`, `‡`, `°`; if piece matches `/\((nano)\)/i` → remove it and add note `"nano"`; remove trailing footnote numbers like `¹²³`; drop empty pieces; drop pieces longer than 120 chars (garbage).
6. Positions are 0-based in final order.

### 8.2 `normalizeInci(tokens, lookup): ParsedIngredient[]`
`lookup` is built once per process (memoized) from: curated actives + flagged + base-synonyms +
`getAllIngredientNames()` (DB). Keys are lowercase names and synonyms → canonical.
For each token:
1. `key = raw.toLowerCase().trim()`, collapse spaces, normalise `( ` → `(`.
2. If `key` contains `/` and is not a known key as-is (e.g. `aqua/water/eau`), split on `/` and use the first part that is a known key.
3. If `key` contains parentheses and isn't known as-is, try (a) the text outside parentheses, (b) the text inside parentheses. First known wins. (e.g. `butyrospermum parkii (shea) butter`, `tocopherol (vitamin e)`.)
4. Exact lookup → matched.
5. Else, if `key.length >= 8`: Levenshtein distance ≤ 2 against all keys with length within ±2 → best (lowest distance) → matched.
6. Else unmatched: `canonical = key`, `matched = false`.
7. `displayName`: from data files if known, else Title Case of `raw`. `slug = slugify(canonical)`.
8. Deduplicate by canonical (keep first position).

### 8.3 `classifyIngredient(canonical, ctx): { role, activeClass, isCuratedActive, isFlagged }`
Priority (first hit wins):
1. In curated actives → `role: "active"` (or `"uv_filter"` if activeClass is `uv_filter`), `activeClass` from file, `isCuratedActive: true`.
2. In flagged → role from file, `isFlagged: true`.
3. In base-synonyms → role from file.
4. DB row has `cosing_functions` → map first matching function (uppercase compare, `includes`) in this priority order:
   `UV FILTER|UV ABSORBER → uv_filter`, `PRESERVATIVE → preservative`, `PERFUMING → fragrance`,
   `HUMECTANT → humectant`, `OCCLUSIVE|FILM FORMING → occlusive`, `EMOLLIENT → emollient`,
   `SURFACTANT|CLEANSING|FOAMING → surfactant`, `EMULSIFYING → emulsifier`, `SOLVENT → solvent`,
   `VISCOSITY CONTROLLING|GEL FORMING → thickener`, `BUFFERING|PH ADJUSTER → ph_adjuster`,
   `COLORANT → colorant`, anything else → `other`.
5. Heuristics on the name: ends with ` oil` → `emollient`; contains ` extract` → `plant_extract`; ends with ` butter` → `emollient`; contains `ci 7` or `ci 1` or starts with `ci ` → `colorant`.
6. Else `unknown`.

### 8.4 `gradeEvidence(publicationTypes: string[], population: string): "A"|"B"|"C"|"D"`
- includes `Meta-Analysis` or `Systematic Review` → A
- includes `Randomized Controlled Trial` → B (if population ≠ human → D)
- includes any of `Clinical Trial`, `Clinical Trial, Phase II`, `Clinical Trial, Phase III`, `Clinical Trial, Phase IV`, `Controlled Clinical Trial` → C (if population ≠ human → D)
- else population === `human` → C
- else → D

### 8.5 `researchIngredient(ingredient, deps)` (cache-first)
1. If `ingredient.last_researched_at` is within 90 days → return DB claims. Done.
2. `pmids` = per §7.1. If 0 → `saveResearch(id, [], [])` (marks researched) → return [].
3. `articles = fetchArticles(pmids)`, drop narrative reviews.
4. ONE LLM call per ingredient: `generateJson({ schema: ExtractClaimsOutput, system: EXTRACT_CLAIMS_SYSTEM, user: EXTRACT_CLAIMS_USER(ingredient, articles) })`.
5. Validate: drop articles whose `pmid` is not in the input set; drop claims with concern `other`; drop articles with `relevant: false`.
6. Grade each claim with `gradeEvidence(article.publicationTypes, article.population)`.
7. `saveResearch(...)`, return claims.
Run research for all needed ingredients with `p-limit(3)`, emitting a `progress` event per ingredient:
`{ step: "researching", message: "Checking research on Niacinamide", current: i, total: n }`.

**Which ingredients are researched:** `isCuratedActive || isFlagged`. Max 12 per product (by position). Never research water, glycerin, etc.

### 8.6 `scoreProduct(ingredients, claimsByIngredient, profile, product)`
Constants (in the file, exported):
```ts
LEVEL_WEIGHT = { A: 4, B: 3, C: 1.5, D: 0.5, E: 0 }
positionFactor(pos) = pos < 5 ? 1.0 : pos < 15 ? 0.7 : 0.4
RINSE_OFF_FACTOR = 0.5   // applied when product.isRinseOff
CONCERN_SCORE_CAP = 6
```
For each `concern` in `profile.concerns`:
1. For each researched ingredient:
   - `benefit = claims where concern matches && effect === "benefit"`
   - if none → strength 0
   - `strength = max(LEVEL_WEIGHT[c.evidenceLevel] for c in benefit)`
   - if count of benefit claims with level A or B ≥ 3 → `strength += 0.5`
   - if any claim with same concern, effect `no_effect`, level A or B → `strength = max(0, strength - 1)`
   - `contribution = strength * positionFactor(position) * (isRinseOff ? 0.5 : 1)`
2. `score = min(CONCERN_SCORE_CAP, sum(contributions))`, rounded to 1 decimal.
3. Level: `score >= 4 → likely_helps`, `>= 1.5 → may_help`, `> 0 → weak_evidence`, `0 → not_enough_evidence`.
4. `topIngredientSlugs` = top 3 contributors with contribution > 0.
5. `citationIds` = citations of the benefit claims of top ingredients (max 4, prefer higher level).

### 8.7 `buildRiskFlags(ingredients, claims, profile, product)` → `RiskFlag[]`
Evaluate in this order; ids `f1`, `f2`…; messages from `RISK_TEXT`:
1. For each `knownAllergies` entry `a`: if any ingredient's canonical or displayName (lowercase) includes `a.toLowerCase()` → `warning known_allergy`.
2. `pregnancyStatus === "pregnant_or_breastfeeding"`: any `retinoid` → `warning pregnancy_retinoid`; any `hydroquinone` → `warning pregnancy_hydroquinone`; `salicylic acid` at position < 5 and not rinse-off → `caution pregnancy_salicylic`.
3. `isSensitive` and any role in `fragrance | fragrance_allergen | essential_oil` → `caution fragrance_sensitive` (ingredientSlugs = all of them). If not rinse-off.
4. Any of `citrus aurantium bergamia peel oil`, `citrus limon peel oil` and not rinse-off → `caution essential_oil_phototoxic`.
5. `currentRx` contains `tretinoin|adapalene|tazarotene` and product has class `aha|bha|retinoid` and not rinse-off → `caution rx_irritation`.
6. `currentRx` contains `isotretinoin_oral` and product has class `aha|bha|retinoid|benzoyl_peroxide` → `caution isotretinoin`.
7. (`skinType === "dry"` or `isSensitive`) and a `drying_alcohol` at position < 5 and not rinse-off → `caution drying_alcohol`.
8. For each researched ingredient with ≥1 claim `effect === "risk"` at level A–C → `info research_risk` with those claim citationIds. (If profile.isSensitive → severity `caution`.)

### 8.8 `computeVerdict(concernFits, riskFlags)`
1. any flag `warning` → `poor_fit`
2. all concernFits `not_enough_evidence` → `insufficient_evidence`
3. `helps = count(level in [likely_helps, may_help])`, `cautions = count(flag severity caution)`
4. `helps >= ceil(concerns.length / 2)` and `cautions <= 1` → `good_fit`
5. else `mixed`

### 8.9 `buildTimeline(claims, profile)`
For each (ingredient, concern) pair where concern ∈ profile.concerns and claims are `benefit`,
level A–C, `durationWeeks` not null: `weeks = round(median(durations))`. Keep top 4 by
(evidence level, then position). `text = TIMELINE_TEXT(CONCERN_LABELS[c].short, weeks)`.
Sort by weeks ascending.

### 8.10 `categorizeProduct(name: string)`
Lowercase name, first rule that matches:
`/spf|sunscreen|sun (cream|fluid|gel|stick)|uv /` → sunscreen;
`/cleanser|cleansing|face wash|wash|foam|micellar/` → cleanser (isRinseOff true);
`/mask|peel-off|clay/` → mask (isRinseOff true);
`/eye/` → eye; `/toner|essence|tonic|mist/` → toner;
`/serum|ampoule|booster|drops/` → serum;
`/treatment|spot|gel(?! cream)/` → treatment;
`/oil/` → oil; `/cream|moisturi[sz]er|lotion|balm|emulsion|gel cream/` → moisturizer;
else other. Additionally if any ingredient has class `uv_filter` within top 15 → sunscreen.

### 8.11 Narrate + verify (`narrate.ts`, `verify-citations.ts`)
**Narrate input** (JSON, built by code): profile summary (plain words), verdict, concernFits (with
plain labels), riskFlags (id + message), top claims (max 20: id, ingredient displayName, concern
label, effect, plainText, evidence label, citationId), and citation list (id, title, year, evidence label).
**Narrate output schema** `NarrateProductOutput`:
```ts
{ bottomLine: NarrativeItem[] (max 3), summary: NarrativeItem[] (max 5),
  concernNotes: { concern: Concern, text: string, citationIds: string[] }[],
  generalNotes: string[] (max 3) }
```
**Verification algorithm** (`verifyNarrative(output, ctx)`) — pure function, heavily unit-tested:
First, apply to **all** items (`bottomLine`, `summary`, `concernNotes`, and `generalNotes`): drop any item whose text contains `"clinically proven"` or `"proven"` (case-insensitive) or whose text is empty after trimming.
Then, for every item (`bottomLine`, `summary`, `concernNotes`):
1. Remove citationIds not in `ctx.citationIds` → count as stripped. Remove flagIds not in `ctx.flagIds`.
2. (Product narration only — **skip for routine narration**) Find ingredient mentions: any curated/flagged displayName, canonical, or synonym present in `item.text` (case-insensitive, word boundary).
3. (Product narration only — **skip for routine narration**) For each remaining citationId: if mentions exist, the citation's `title + abstract` must contain at least one mentioned ingredient's canonical name or synonym (case-insensitive). Otherwise strip it.
4. If the item now has **no citationIds and no flagIds** → move text to `generalNotes` (`movedToGeneral++`). When a `concernNote` is moved to `generalNotes`, set `ConcernFit.note = null` while keeping `ConcernFit.citationIds` from deterministic scoring (§8.6).
5. If > 30% of items lost a citation in pass 1 → re-run narrate ONCE with a note listing the
   invalid ids, then verify again (`retried = true`). Use the second result regardless.
6. Cap `generalNotes` at 3.

### 8.12 Routine (`routine-rules-engine.ts`, `analyze-routine.ts`)
1. Validate 1–12 steps. For each step: `analyzeProduct` (cached) with progress
   `{ step: "products", message: "Checking <name>", current, total }`.
2. Build per-step facts: `classes: Set<ActiveClass>` (from ingredients with activeClass, position < 25),
   `slots: ("AM"|"PM")[]` (`both` → both), `timesPerWeek`: daily 7, alternate 3.5, twice_weekly 2, weekly 1.
   Category = `categoryOverride ?? report.product.category`. `isRinseOff` is derived from the **final** category (`category === "cleanser" || category === "mask"`). Rinse-off products are ignored for
   `same_slot_pair` and `weekly_exfoliation`.
3. Rule types:
   - `missing_in_slot`: no step in `slot` has `activeClass` → issue (productIds empty).
   - `same_slot_pair`: for slot in AM, PM: exists step with a class in `a` AND a different-or-same step with a class in `b` in that slot → one issue per slot.
   - `duplicate_class`: steps with class ≥ `minCount` → issue listing them.
   - `profile_class`: profile matches and any step has class → issue.
   - `weekly_exfoliation`: sum of `timesPerWeek * (slot === "both" ? 2 : 1)` for steps with any of `classes` > (isSensitive ? sensitive max : max) → issue (`slot: "both"` counts twice: AM + PM = two applications).
   - `pair_present`: both present anywhere → info issue.
4. Concern coverage: for each profile concern, best ConcernFit level across products, coveredBy =
   products whose level is likely_helps/may_help. If none → computed issue `{ ruleId: "concern_gap", kind: "gap", severity: "info", message: "Nothing in your routine has good research behind it for " + label + ".", citations: [] }`.
   Assign sequential `RoutineIssue.id` values `"i1", "i2", ...` after all issues are computed.
5. Suggested order: AM order `cleanser, mask, toner, serum, treatment, eye, moisturizer, oil, sunscreen`;
   PM order `cleanser, mask, toner, serum, treatment, eye, moisturizer, oil, sunscreen` (sunscreen in PM goes last; mask in AM goes right after cleanser). `other` goes before `moisturizer`. Stable within category. Never drop a user's product from `suggestedOrder`.
6. Rule citations: for each triggered JSON rule issue (do NOT call `getRuleCitations` for computed issues like `concern_gap`; their `citations = []`), call `getRuleCitations(ruleId)` (§8.14). Cached in DB, so
   this is instant after the first run (or after `pnpm warm-cache`).
   Assign routine citations their own short ids `"c1".."cn"` over the union of all issue citations, deduped by `pmid`, ordered by evidence level then year desc, and store them in `RoutineReport.citations`. `RoutineIssue.citations` use these same ids.
7. Narrate routine (`narrate-routine.ts`) with issues + coverage; verify like §8.11 skipping step 3 (ingredient-mention check; only check that ids exist). `narrate-routine` may ONLY cite the routine citation ids in `RoutineReport.citations` (not product-report citation ids); `flagIds = issue ids`.
8. Cache routine analyses by `input_hash = sha256(stableStringify(sorted steps + each product's inci hash))`.

### 8.14 `research-rule.ts` — automatic, verified citations for routine rules
`getRuleCitations(ruleId, deps): Promise<Citation[]>`
1. If `rule_citations` has rows for this rule researched within 180 days → return them.
2. If the rule's `pmids` override is non-empty → fetch those articles; else
   `searchPubMed(rule.pubmedQuery + " AND english[la]", 8)` → `fetchArticles` → drop narrative reviews.
3. ONE LLM call (`check-rule-support` prompt, §9.6) with the rule message + all abstracts. For each
   article it returns `{ pmid, supports: "yes" | "partly" | "no", quote: string }` where `quote` is a
   sentence copied word-for-word from the abstract that supports the rule.
4. **Code verification** (this is what makes it trustworthy):
   - pmid must be in the input set;
   - `supports` must be `"yes"` or `"partly"`;
   - `quote` must be ≥ 40 chars and appear in the abstract after normalising both
     (lowercase, collapse whitespace, strip punctuation) — exact substring match.
     If the quote isn't really in the abstract → reject that article.
5. Keep max 3 verified articles, ordered by evidence level (§8.4 with population "human") then year desc.
   Save to `rule_citations` (rule_id, citation_id, supports, quote, researched_at). Also save a row
   with citation_id NULL if zero verified, so we don't re-search every request.
6. In the UI, under each routine issue, show the citation chips; in the `CitationSheet`, show the
   verified `quote` under "What this study found" (in quotes, so users see the exact source text).

DB addition (§5):
```
rule_citations
  id            uuid pk
  rule_id       text not null
  citation_id   uuid null fk → citations.id
  supports      text null        -- yes | partly
  quote         text null
  researched_at timestamptz not null default now()
  index (rule_id)
```

### 8.13 `analyzeProduct(productId, profile, deps, emit)` orchestration
1. `emit(progress parsing)`. Load product. `profileHash = sha256(stableStringify(profile))`,
   `inputHash = sha256(productId + inciRaw)`. Cached analysis (≤30 days) → emit result, return.
2. parse (`mayContain` tokens are excluded from scoring and research) → normalize → classify. Category via §8.10.
3. Ensure each researched ingredient exists in `ingredients` table (insert from data files if missing).
4. Research (§8.5). 5. Score, flags, verdict, timeline (`emit scoring`).
6. Assign citation short ids `c1..cn` ordered by evidence level then year desc. Build `Claim[]`.
7. Narrate + verify (`emit writing`, `emit verifying`). If the LLM fails entirely → continue with
   empty bottomLine/summary and add generalNotes `[]`; the report still renders (deterministic parts).
8. Caveats: always `concentration`, `formulaChanges`, `notMedical`; `rinseOff` if rinse-off;
   `unknownIngredients(n)` if n > 0.
9. Validate final object with `ProductReport.parse` (including `mayContain`) → save → emit result with analysisId.

---

## 9. Prompts (put each in its own file; export `name`, `system`, and a `user(...)` builder)

### 9.1 `extract-claims.ts`
```
SYSTEM:
You are a careful research assistant. You read scientific abstracts about skincare ingredients
and extract ONLY what each abstract explicitly reports. You never add outside knowledge.

Rules:
- Judge each article separately. Mark relevant=false if it is not about the named ingredient
  applied to skin (topically) or tested for skin effects.
- population: "human" if people were studied, "animal", "in_vitro" (cells/lab), or "unclear".
- concern must be one of: acne, oiliness, dark_spots, post_acne_marks, melasma, fine_lines,
  redness, dryness, texture, enlarged_pores, barrier_damage, or "other".
  Mapping hints: hyperpigmentation/solar lentigines/uneven tone → dark_spots;
  post-inflammatory hyperpigmentation/erythema after acne → post_acne_marks;
  wrinkles/photoaging/elasticity → fine_lines; sebum → oiliness; TEWL/skin barrier/irritant
  dermatitis → barrier_damage; hydration/xerosis → dryness; rosacea/erythema → redness.
  Contact dermatitis / allergy / irritation caused BY the ingredient → effect "risk", concern "barrier_damage".
- effect: "benefit" (improved vs control or baseline), "no_effect" (no significant difference),
  "risk" (irritation, allergy, adverse effects).
- claimText: ≤ 25 words, technical, faithful to the abstract.
- plainText: ≤ 20 words, for a 12-year-old. No numbers except weeks. No jargon.
  Use "dark spots", "breakouts", "redness", "dryness", "fine lines".
- sampleSize, concentration (e.g. "4%"), durationWeeks: ONLY if written in the abstract, else null.
  Convert days to weeks (divide by 7, 1 decimal) and months to weeks (×4.3, round).
- Max 3 claims per article. Return every input pmid exactly once.

USER:
Ingredient: {displayName} (also known as: {synonyms joined by ", "})

Articles:
---
PMID: {pmid}
Title: {title}
Publication types: {types}
Abstract: {abstract}
---
(repeat)
```
Schema:
```ts
ExtractClaimsOutput = z.object({ articles: z.array(z.object({
  pmid: z.string(), relevant: z.boolean(),
  population: z.enum(["human","animal","in_vitro","unclear"]),
  claims: z.array(z.object({
    concern: z.union([Concern, z.literal("other")]), effect: ClaimEffect,
    claimText: z.string().max(250), plainText: z.string().max(200),
    sampleSize: z.number().int().nullable(), concentration: z.string().nullable(),
    durationWeeks: z.number().nullable(),
  })).max(3),
})) })
```

### 9.2 `find-ingredients.ts` (grounded)
```
SYSTEM:
You find the official full ingredient (INCI) list for a skincare product using web search.
Prefer, in order: the brand's official website, then large retailers, then Open Beauty Facts or INCIDecoder.
Copy the ingredient list EXACTLY as written, in the same order. Do not shorten, translate, or reorder.
If you cannot find the exact product (right brand, right product, right variant), reply with exactly: NOT_FOUND
Never guess or reconstruct an ingredient list from similar products.

USER:
Product: "{query}"
Reply in this format:
BRAND: <brand>
PRODUCT: <full product name>
INGREDIENTS: <full list exactly as written>
SOURCE: <the page you copied it from>
```
Then `EXTRACT_FOUND_LIST_SYSTEM`: "Convert the text into JSON. Copy the ingredient list verbatim
into inciRaw. If the text says NOT_FOUND or has no ingredient list, set found=false."
Schema `WebIngredientExtraction = { found: boolean, brand: string|null, name: string, inciRaw: string }`.

### 9.3 `read-label.ts` (vision)
```
SYSTEM:
You read photos of skincare packaging. Extract the ingredient list exactly as printed, in order.
If the text is cut off, blurry, or not an ingredient list, set readable=false. Do not guess missing words.
Also extract brand and product name if visible.
USER: "Read the ingredient list from this photo."  (+ image part)
```
Schema `ReadLabelOutput = { readable: boolean, brand: string|null, name: string|null, inciRaw: string }`.

### 9.4 `narrate-product.ts`
```
SYSTEM:
You explain skincare research to everyday people. You will receive DATA computed by our system.
Use ONLY facts in DATA. Never mention studies, numbers, or ingredients that are not in DATA.

Writing rules:
- Reading level of a 12–14 year old. Short sentences (≤ 20 words). Friendly, calm, honest.
- Say "dark spots" not "hyperpigmentation"; "breakouts" not "acne lesions"; "redness" not
  "erythema"; "irritation" not "dermatitis". Explain "retinoid" as "a vitamin A ingredient".
- Never say "proven" or "clinically proven". Say "studies suggest" for Strong/Good evidence,
  and "early studies suggest" for Early evidence. Do not make claims from Lab evidence only —
  say "only tested in the lab so far".
- Speak to the user ("your skin"). Start with what matters most for their concerns.
- Every bottomLine/summary/concernNotes item MUST have citationIds (from CITATIONS) or flagIds
  (from FLAGS). Only use ids that appear in DATA.
- bottomLine: exactly 3 items if possible: (1) the main benefit for their concerns,
  (2) the main thing to watch out for (a flag) or a neutral note, (3) what to expect or how to use it.
- generalNotes: at most 3 short, cautious, generally accepted tips WITHOUT citations
  (e.g. patch testing). These are shown as "not backed by studies we found".
- Never diagnose. Never tell the user to stop a prescription.

USER:
DATA:
{JSON.stringify(narrateInput, null, 2)}
```

### 9.5 `narrate-routine.ts`
Same writing rules. Input: profile summary, steps (name, slot, category, verdict), issues
(id, kind, severity, message, citationIds), coverage. Output `{ summary: NarrativeItem[] (max 5), generalNotes: string[] (max 3) }`.
Instruction: "Start with the single most important change. Then mention what's already working.
Use flagIds = issue ids."

### 9.6 `check-rule-support.ts`
```
SYSTEM:
You check whether scientific abstracts support a specific skincare guideline.
Judge each abstract on its own. Use only what the abstract says.
- supports: "yes" if the abstract directly supports the guideline, "partly" if it supports part of
  it or supports it indirectly, "no" otherwise (including if unrelated).
- quote: copy ONE sentence from the abstract WORD FOR WORD that best shows the support.
  Do not paraphrase, shorten, or fix typos. If supports is "no", quote is "".
Return every input pmid exactly once.

USER:
Guideline: "{rule.message}"
Articles:
---
PMID: {pmid}
Title: {title}
Abstract: {abstract}
---
(repeat)
```
Schema: `{ articles: { pmid: string, supports: "yes"|"partly"|"no", quote: string }[] }`

---

## 10. API routes (exact contracts)

All routes: Node runtime (`export const runtime = "nodejs"`), `export const maxDuration = 60`.
Request bodies validated with Zod; on failure → 400 `{ error: { code: "BAD_REQUEST", message } }`.
`AppError` codes: `BAD_REQUEST, NOT_FOUND, RATE_LIMITED, UPSTREAM_ERROR, LLM_INVALID_OUTPUT, LLM_TIMEOUT, INTERNAL`.

**Rate limiting** (`lib/rate-limit.ts`): `ipHash = sha256(ip + IP_HASH_SALT)` where ip =
first entry of `x-forwarded-for` or `"local"`. Applies to `/api/analyze/*`, `/api/products/ocr`,
and resolve requests that reach the web-search step. Over `DAILY_ANALYSIS_LIMIT` → 429 `RATE_LIMITED`.
Cached analyses do not count.

### `POST /api/products/resolve`
Body: `{ query: string (2–120 chars) } | { barcode: string (8–14 digits) } | { productId: string (uuid) } | { query: string (2–120 chars), forceWebSearch: true }` (exactly one variant).
Algorithm (`resolve-product.ts`):
0. `productId`: load from DB (`getProduct(productId)`) → `{ status: "found", product }` or 404 `{ error: { code: "NOT_FOUND", message } }`.
1. `barcode`: DB by barcode → OBF by barcode (save with `source_domains: ["openbeautyfacts.org"]`) → return.
2. `query` (if `forceWebSearch` is true, skip steps 2–4 and go straight to step 5): `searchProductsByText` → if top `sim >= 0.6` and (no 2nd or top − 2nd ≥ 0.1) → `found`.
   If any results with sim ≥ 0.3 → keep as candidates.
3. OBF text search → if top `tokenSetSimilarity >= 0.6` → save (`source_domains: ["openbeautyfacts.org"]`) → `found`. Else add up to 5 to candidates.
4. If candidates.length > 0 → return `candidates` (user picks; picking an OBF candidate calls resolve with its barcode; picking a DB candidate calls resolve with its `productId`).
5. Web search (§7.3) → `checkIngredientList` (computing `sourceDomains` via §7.3 domain rule) → if confidence `high|medium` → save (`source_domains` stored on `products`) → `found`.
6. → `not_found`.
Response:
```ts
| { status: "found"; product: ProductDTO }
| { status: "candidates"; candidates: { productId?: string; barcode?: string; brand: string|null; name: string; imageUrl: string|null }[] }
| { status: "not_found" }
ProductDTO = { id, brand, name, imageUrl, inciRaw, ingredientsPreview: string[] /* displayNames, first 8 */, ingredientCount, source, sourceDomains: string[] /* read from products.source_domains */, confidence }
```

### `check-ingredient-list.ts` → `"high" | "medium" | "low"`
Parse + normalize the list (`mayContain` tokens are excluded from `total` and `matchRate`). Compute `matchRate = matched / total` using `sourceDomains`.
- `total < 4 || total > 80` → low
- duplicates (same canonical) > 2 → low
- `matchRate < 0.6` → low
- `matchRate >= 0.8` and any domain in `sourceDomains` includes the brand name (lowercase, spaces removed) → high
- `matchRate >= 0.8` and ≥ 2 distinct domains in `sourceDomains` → high
- else medium

### `POST /api/products/ocr` (multipart/form-data)
Fields: `image` (File, ≤ 5 MB, `image/jpeg|image/png|image/webp|image/heic`), `hint` (optional
product name). LLM read-label → if `!readable` → 422 `{ error: { code: "UNREADABLE", message: "We couldn't read that photo. Try a sharper, closer shot of the ingredient list." } }`.
Else save product (source `ocr`, `source_domains: []`, confidence from `checkIngredientList`, but never below `medium`
because the user is holding it; if `brand` AND `name` are both missing with no `hint`, set `product_key = "ocr-" + sha256(inciRaw).slice(0, 12)` and `name = "Unnamed product"`; otherwise `name = hint || name`) → `{ status: "found", product }`.

### `GET /api/products/[productId]` → `ProductDTO`, or 404 `{ error: { code: "NOT_FOUND", message } }`.
### `PATCH /api/products/[productId]` — body `{ inciRaw: string (10–5000) }` → `updateProductInci` → ProductDTO.
### `POST /api/products/[productId]/confirm` → `incrementConfirmed` → 204.

### `POST /api/analyze/product`
Body `{ productId: uuid, profile: SkinProfile }`. Response: `Content-Type: application/x-ndjson`,
a `ReadableStream` writing one `StreamEvent` JSON per line. Errors inside the stream → emit
`{type:"error"}` then close. Never leak stack traces.

### `POST /api/analyze/routine`
Body `{ steps: RoutineStepInput[] (1–12), profile: SkinProfile }`. NDJSON like above. Result
event has `report: RoutineReport` (routine analyses are saved; `analysisId` included).

### `GET /api/ingredients/[slug]` → `{ ingredient, claims: Claim[], citations: Citation[] }` (research on demand if not cached and it's a curated/flagged ingredient; else 404).

---

## 11. Frontend

### 11.1 shadcn components to add (only these)
`button card input textarea badge dialog sheet tooltip accordion select radio-group checkbox
progress skeleton separator sonner label alert`

### 11.2 Design tokens (in `globals.css` as CSS variables + Tailwind theme)
| Token | Hex |
|---|---|
| background | `#FAFAF7` |
| surface (cards) | `#FFFFFF` |
| text | `#1F2421` |
| muted text | `#6B7280` |
| border | `#E7E5E0` |
| accent (sage) | `#3F7D6E` |
| accent-soft | `#E6F0EC` |
| warning text / bg | `#B45309` / `#FEF3C7` |
| danger text / bg | `#B91C1C` / `#FEE2E2` |
| evidence strong | `#15803D` |
| evidence good | `#0F766E` |
| evidence early | `#CA8A04` |
| evidence lab | `#9CA3AF` |
| evidence none | `#9CA3AF` dashed outline |

Font: Inter via `next/font/google`. Base size 16px. Cards `rounded-2xl border bg-white p-5 shadow-sm`.
Report & forms max width `max-w-2xl mx-auto px-4`. Mobile-first; test at 375px wide.
Verdict colors: good_fit accent, mixed warning, poor_fit danger, insufficient_evidence muted.

### 11.3 Layout
`SiteHeader`: logo text "INCIte" (font-semibold, accent) left; links right: "Check a product"
(/analyze), "Check my routine" (/routine), "My skin" (/profile). On mobile: same links as icons
(`Search`, `ListChecks`, `User`) with labels below.
`SiteFooter`: `DISCLAIMER` + link to /about. Small, muted.

### 11.4 Pages

**`/` Landing**
- H1: "Is this product actually good for *your* skin?"
- Sub: "We read the research so you don't have to — and show you every source."
- Two big cards: "Check a product" (icon `Search`) → /analyze; "Check my routine" (icon `ListChecks`) → /routine.
- "How it works" 3 steps: "Tell us about your skin" → "Find your product" → "Get a plain-English answer with sources".
- If no profile saved: small banner "Start with a 2-minute skin profile" → /profile.

**`/profile` — `SkinProfileWizard`** (5 steps, progress bar at top, Back/Next buttons, Next disabled until valid)
1. `SkinTypeStep` — two radio questions:
   Q1 "About 2 hours after washing your face (no products), how does it feel?"
   - "Tight, rough or flaky" → dry · "Shiny or greasy all over" → oily · "Shiny on forehead and nose, normal or dry elsewhere" → combination · "Comfortable — not oily, not tight" → normal
   Q2 "By the middle of the day, your skin usually looks…"
   - "Dull or flaky" → dry · "Shiny everywhere" → oily · "Shiny only in the middle of the face" → combination · "About the same as the morning" → normal
   Result: if Q1 == Q2 → that type; else Q1's answer, unless one of them is combination → combination.
   Show "Your skin type: **Combination**" with a `Select` "Not right? Change it".
2. `SensitivityStep` — "Do skincare products often sting, burn, itch or turn your skin red?"
   "Often" / "Sometimes" → `isSensitive = true`; "Rarely or never" → false.
3. `ConcernsStep` — chip grid of the 11 concerns (label + description small), select 1–3,
   counter "2 of 3 selected". If melasma selected → `Alert`: "Melasma can be stubborn. A dermatologist can help a lot alongside skincare."
4. `SafetyStep` — pregnancy radio (3 options); checkbox list of RxMedication with plain labels
   ("Tretinoin (Retin-A)", "Adapalene (Differin)", "Tazarotene", "Isotretinoin tablets (Accutane)",
   "Prescription benzoyl peroxide", "Clindamycin", "Prescription azelaic acid", "Hydroquinone");
   allergies: input + "Add" → chips (max 10). Note under section: "This stays on your device. We never store it."
5. `ReviewStep` — `ProfileSummaryCard` + "Save my profile" → `localStorage["incite.profile.v1"]` →
   toast "Profile saved" → redirect to `?next=` param or `/analyze`.

`useSkinProfile()` hook: `{ profile, setProfile, clearProfile, isLoaded }`. Reads/writes
`localStorage` key `incite.profile.v1`, validates with `SkinProfile.safeParse` (invalid → null).

**`/analyze`** — state machine (`useState<Phase>`): `"find" | "pick" | "confirm" | "analyzing" | "error"`.
- If `isLoaded && !profile` → redirect `/profile?next=/analyze`.
- `ProductFinder`: one `Input` placeholder "Search a product, e.g. CeraVe Foaming Cleanser",
  submit button "Find", and two icon buttons: `ScanBarcode` (opens `BarcodeScannerDialog`) and
  `Camera` (opens `LabelPhotoDialog`). Under it, muted text: "Or scan the barcode / snap the ingredient list."
  While resolving, show `Skeleton` card + text "Looking for the ingredient list…" (web search can take ~10s; after 4s change text to "Searching the web for the official ingredient list…").
- `pick` → `ProductCandidateList`: up to 5 rows (image 48px, brand muted, name) → click → resolve by `productId`/`barcode`. Last row: "None of these — search the web" (calls resolve with `{ query, forceWebSearch: true }` to force step 5) and "Snap the label instead".
- `not_found` → card: "We couldn't find this one yet." + buttons "Snap the ingredient list" / "Try another search".
- `confirm` → `ConfirmIngredientsCard`:
  - image (if any), brand, name, `IngredientSourceBadge` ("From the brand's website" if a source domain contains the brand; "From the web" for other web_search; "From Open Beauty Facts"; "Read from your photo"; "Edited by you").
  - "{n} ingredients" + first 8 displayNames as small badges + "Show all" (expands).
  - If confidence is `medium`: `Alert` (warning style) "Please give this a quick check — we're fairly but not fully sure this is the right list."
  - muted: `CAVEATS.formulaChanges`.
  - Primary `Button` "Looks right — analyze" → POST confirm (fire-and-forget) → phase `analyzing`.
  - Ghost button "Something's off" → `IngredientListEditorDialog` (Textarea prefilled with inciRaw; Save → PATCH → back to confirm) with secondary link "Snap the label instead".
- `analyzing` → `StreamingStatus`: progress bar (current/total when present), current message,
  checklist of completed steps with `Check` icons. Uses `useNdjsonStream`. On `result` → `router.push("/analyze/" + analysisId)`.
- `error` → `ErrorCard` with plain message and "Try again". For `RATE_LIMITED`: "You've hit today's limit. Please come back tomorrow."

**`BarcodeScannerDialog`**: `@zxing/browser` `BrowserMultiFormatReader.decodeFromVideoDevice(undefined, videoEl, cb)`, prefer rear camera (`facingMode: "environment"`). On first decode with 8–14 digits → stop scanner → close → resolve by barcode. If camera permission denied → message "Camera access is blocked. You can search by name instead." Always stop tracks on close.

**`LabelPhotoDialog`**: `<input type="file" accept="image/*" capture="environment">`, preview,
optional "Product name (optional)" input, "Read ingredients" → POST /api/products/ocr. Client-side:
if file > 5 MB, downscale with canvas to max 2000px long edge, JPEG 0.85, before upload.

**`/analyze/[analysisId]`** (server component): `getAnalysis(id)` → 404 if missing → `<ProductReport report={...} />`.
`ProductReport` section order:
1. `VerdictBanner` — colored card: icon (`CheckCircle2` / `AlertTriangle` / `XCircle` / `HelpCircle`), `verdictText`, product brand + name below, image right (64px).
2. `BottomLine` — title "The bottom line"; up to 3 rows with icon (precedence: `flagIds` non-empty → `⚠`; else text mentions weeks → `⏳`; else `citationIds` non-empty → `✓`; else no icon); each ends with `CitationChip`s and, if a cited claim exists, the strongest `EvidenceBadge`.
3. `ProfileSummaryCard` (compact, "Based on: sensitive, oily skin · Breakouts, Dark spots" + "Edit" link).
4. `ConcernFitGrid` — 1 column mobile / 2 columns ≥640px. Tile: concern label, `FIT_LABEL` with colored dot, top ingredient names, note text + chips.
5. `RiskFlagList` — only if flags; warning first. `Alert` per flag, with ingredient names and chips.
6. `ExpectationTimeline` — vertical line with dots: "~4 weeks", "~8 weeks", text + chips. Hidden if empty.
7. `IngredientSection` — `Accordion` with three groups: "Key ingredients" (curated actives, open by default), "Worth knowing" (flagged), "Everything else" (rest; simple list with role in plain words: humectant → "draws in water", emollient → "softens", occlusive → "seals in moisture", preservative → "keeps it safe from germs", surfactant → "cleanses", solvent → "base", thickener → "texture", ph_adjuster → "balances pH", colorant → "color", plant_extract → "plant extract", emulsifier → "mixes oil and water", unknown → "not recognised").
   `IngredientCard` (key ingredients): name (links to /ingredient/[slug]), position "#3 on the list", role in plain words, then each claim relevant to the user's concerns first: plainText + `EvidenceBadge` + `CitationChip`. Max 4 claims, "See all research" link to ingredient page.
   At the end of `IngredientSection`, if `mayContain` is non-empty, show `"May contain: …"` in muted text.
8. `GeneralNotes` — title "General tips"; each note with `EvidenceBadge level="E"`.
9. `CaveatsPanel` — muted list with `Info` icon.
10. `Disclaimer`.
11. Footer actions: "Add to my routine" (adds to `useRoutine`, toast), "Check another product".

`EvidenceBadge`: small pill; dot color per level; text `EVIDENCE_LABEL[level].label`; `Tooltip` with tip.
`CitationChip`: `[1]` style superscript button (number = index in report citations + 1). Click opens
`CitationSheet` (`Sheet` side right, `w-full sm:max-w-md`): "What this study found" (plainText of the
claim(s) citing it, in bold), then title, journal · year, study type label + `EvidenceBadge`,
sample size and concentration if present, button "Read on PubMed" (`target=_blank rel="noopener noreferrer"`).
`JargonTerm`: dotted underline span with `Tooltip` showing glossary definition. Use it in
IngredientCard role text and CaveatsPanel where glossary terms appear (simple word match, first occurrence only).

**`/routine`**
- `useRoutine()` hook: `localStorage["incite.routine.v1"]` → `{ steps: (RoutineStepInput & { productName: string; brand: string|null })[] }`, methods `addStep, updateStep, removeStep, clear`.
- `RoutineBuilder`: two columns ≥768px ("Morning ☀️", "Evening 🌙"), stacked on mobile. Steps with slot `both` appear in both columns with a "Both" badge.
- `RoutineStepRow`: product name, `Select` slot (Morning / Evening / Both), `Select` frequency (Every day / Every other day / Twice a week / Once a week), `Select` type (category; default "Auto"), remove button (`Trash2`).
- "Add a product" → `AddProductDialog` (reuses `ProductFinder` + confirm flow, but on confirm adds the step instead of analyzing; default slot by category: sunscreen → AM, others → both).
- "Check my routine" (disabled if 0 steps) → stream → render `RoutineReport` below the builder:
  1. Summary items with chips; 2. `RoutineIssueList` grouped: "Fix these first" (warning), "Worth changing" (caution), "Good to know" (info, includes good_combo with a green `ThumbsUp`); each issue shows product names and citation chips, or `EvidenceBadge E` if it is a JSON rule with no citations (computed issues like `concern_gap` show no evidence badge at all); 3. Concern coverage table (concern → "Covered by X" with fit label, or "Not covered"); 4. `SuggestedOrder` numbered lists for AM / PM; 5. links to each product report; 6. Disclaimer.

**`/ingredient/[slug]`**: name, synonyms, role in plain words, claims grouped by concern (plain
label) sorted by evidence level, each with badge + chip; citations list at bottom. `generateMetadata` title "{Name} — what the research says | INCIte".

**`/about`**: sections "How INCIte works" (the pipeline in 5 plain steps), "How we grade evidence"
(the EVIDENCE_LABEL table), "Limitations" (concentrations unknown; many skincare studies are small
or industry-funded; formulas change; we only search English PubMed abstracts; AI can still make
mistakes — every claim links to its source so you can check), "Privacy" (profile stays in browser), Disclaimer.

### 11.5 `useNdjsonStream()`
`start(url, body)` → `fetch` POST → `res.body.getReader()` → `TextDecoder` → buffer → split on
`\n` → parse each line with `StreamEvent.safeParse` → update state `{ events, latest, result, error, isRunning }`.
Non-2xx before stream → read JSON error → set error. Abort via `AbortController` on unmount.

### 11.6 Accessibility
All buttons have accessible names; dialogs trap focus (shadcn default); color is never the only
signal (badges have text); images have alt text (`"{brand} {name}"`); tap targets ≥ 44px.

---

## 12. Scripts

- `seed-ingredients.ts` — upsert every entry from curated-actives, flagged, base-synonyms into
  `ingredients` (role/class/synonyms/pubmed_terms). Idempotent.
- `import-cosing.ts` — reads `data/raw/cosing.csv` (developer downloads the CosIng ingredient export
  from the European Commission CosIng website manually). Detect header columns case-insensitively:
  the one containing `inci name` and the one containing `function`. Functions split on `,`.
  Upsert `ingredients` by canonical (lowercase INCI): only set `cosing_functions` (+ create row with
  role from §8.3 step 4 mapping if new). Batch 500. Print counts. If file missing, print instructions and exit 0.
- `import-obf-dump.ts` — reads `data/raw/` Open Beauty Facts export (developer downloads the CSV
  export from openbeautyfacts.org/data). Stream with `readline` (tab-separated); columns `code`,
  `product_name`, `brands`, `ingredients_text`, `image_front_url`. Keep rows with non-empty name and
  ingredients text (≥ 20 chars). Upsert products with `source: "obf"`, `confidence: "medium"`.
  `--limit=N` flag (default 50000). Print progress every 5000.
- `warm-cache.ts` — runs `researchIngredient` for every curated active and flagged ingredient
  (concurrency 2), then `getRuleCitations` for every routine rule; prints a table: name, #articles,
  #claims (or #verified rule citations), levels breakdown.
- `verify-rule-citations.ts` — prints, for each rule, its verified citations (PMID, title, quote) so
  you can optionally skim them. No manual work required; exit code 0 always.

`package.json` scripts:
```
dev, build, start, lint, typecheck ("tsc --noEmit"), test ("vitest run"), test:watch,
test:e2e ("playwright test"), db:generate ("drizzle-kit generate"), db:migrate ("drizzle-kit migrate"),
seed ("tsx scripts/seed-ingredients.ts"), import:cosing, import:obf, warm-cache, verify-rules, evals ("tsx evals/run-evals.ts")
```

---

## 13. Testing (minimum required tests)

Use `FakeProvider` and fixtures — **unit tests never call real APIs or the real DB**. DB-touching
functions are tested by mocking `lib/db/queries.ts` with `vi.mock`.

| File | Must cover |
|---|---|
| `parse-inci.test.ts` | "Ingredients:" prefix; commas inside parentheses; `Aqua/Water/Eau`; may-contain `[+/-]`; asterisks; `(nano)` note; `•` separators; trailing period; empty input → [] ; 15+ cases |
| `normalize-inci.test.ts` | synonym map (vitamin b3 → niacinamide); slash handling; parentheses fallback; Levenshtein typo ("niacinamde"); short names don't fuzzy match; fatty alcohols ≠ drying alcohol; dedupe |
| `classify-ingredient.test.ts` | priority order; cosing mapping; heuristics |
| `pubmed.test.ts` | parse recorded `tests/fixtures/efetch-niacinamide.xml` (record once with a real request): labeled abstracts, MedlineDate year, doi, single-article arrays; query builder output |
| `grade-evidence.test.ts` | every branch |
| `score-product.test.ts` | thresholds; position factor; rinse-off; no_effect penalty; cap |
| `build-risk-flags.test.ts` | each rule fires and doesn't fire |
| `verdict.test.ts` | each verdict |
| `verify-citations.test.ts` | fake id stripped; id citing wrong ingredient stripped; item moved to general; flagIds allowed; "proven" sentence removed; retry trigger at >30% |
| `check-ingredient-list.test.ts` | high/medium/low cases |
| `research-rule.test.ts` | quote not in abstract → rejected; quote with different whitespace/punctuation → accepted; supports "no" → rejected; unknown pmid → rejected; max 3 kept; zero verified → sentinel row saved |
| `routine-rules-engine.test.ts` | each rule type; `both` slot; rinse-off ignored; weekly exfoliation math; suggested order |
| `categorize-product.test.ts` | 12+ product names |
| `use-ndjson-stream.test.ts` | split chunks across line boundaries |
| `e2e/happy-path.spec.ts` | with `MOCK_EXTERNAL=1` env (route handlers use FakeProvider + fixture OBF response): profile → search → confirm → report shows verdict + at least one citation chip |

CI (`.github/workflows/ci.yml`): on push/PR → pnpm install (cache) → lint → typecheck → test. No secrets needed.

---

## 14. Evals (`evals/`)

`golden-products.json` — the HUMAN fills 30–40 entries; the agent creates the file with 3 example
entries and the schema:
```json
[{ "query": "CeraVe Foaming Facial Cleanser", "barcode": null,
   "mustContain": ["niacinamide", "ceramide np", "sodium hyaluronate"],
   "expectedCategory": "cleanser" }]
```
`run-evals.ts` (uses real APIs; run manually) with a fixed test profile
`{ skinType: "oily", isSensitive: true, concerns: ["acne","dark_spots"], pregnancyStatus: "no", currentRx: [], knownAllergies: [] }`. For each entry:
resolve → record found/not, source, confidence; ingredient recall on `mustContain`; analyze →
record `verification` stats, evidence level distribution of claims, Flesch-Kincaid grade of all
bottomLine + summary text (`text-readability`), latency (cold), then analyze again (warm latency).
Write `evals/results.md` with a summary table:
`Resolve rate | Avg ingredient recall | Citation validity (verified/total items before retry) | % claims Strong/Good | Avg reading grade | Median latency cold / warm` plus per-product rows.

---

## 15. Milestones (one branch + PR each; do them in order; stop after each)

| # | Name | Done when |
|---|---|---|
| 1 | Scaffold | Next.js app runs; Tailwind+shadcn installed (§11.1); ESLint/Prettier; Vitest+Playwright configs; `lib/env.ts`; `.env.example`; CI green; README stub; `DECISIONS.md`; folder skeleton with empty placeholder files is NOT needed — create files when used |
| 2 | Schemas + data files | `lib/schemas.ts` exactly as §4; all §6 data files; `copy.ts`; `concerns.ts`; a test that parses every data JSON with a Zod schema |
| 3 | INCI parsing | §8.1–8.3 + tests (§13) |
| 4 | Database | Drizzle schema §5, migrations incl. trgm, `queries.ts`, `seed-ingredients.ts`, `import-cosing.ts` |
| 5 | PubMed + grading | §7.1, §8.4, fixtures, tests |
| 6 | LLM layer | provider, gemini, fake, prompts §9.1, `researchIngredient` §8.5, `warm-cache.ts` |
| 7 | Scoring engine | §8.6–8.10 + tests |
| 8 | Narrate + verify | §8.11, prompts §9.4, `analyzeProduct` §8.13, NDJSON route, tests |
| 9 | Product resolution | §7.2, §7.3, §9.2, §9.3, resolve/ocr/patch/confirm routes, `check-ingredient-list`, `import-obf-dump.ts`, rate limit |
| 10 | Profile UI | layout, landing, `/profile` wizard, hooks |
| 11 | Analyze UI | `/analyze` flow incl. barcode + photo dialogs, streaming status |
| 12 | Report UI | `/analyze/[id]`, all report components, ingredient page, about page |
| 13 | Routine | engine §8.12, rule research §8.14 + prompt §9.6 + `rule_citations` table, prompt §9.5, route, `/routine` UI, `verify-rule-citations.ts` |
| 14 | Evals + E2E | §14, Playwright happy path with `MOCK_EXTERNAL=1` |
| 15 | Polish + deploy | README (pitch, GIF placeholder, architecture diagram in Mermaid, eval table, limitations), Vercel deploy notes, metadata/OG tags, 404 page |

---

## 16. Out of scope for v1 (do NOT build)
Accounts/login, saving history server-side, selfie skin analysis, product recommendations /
affiliate links, price comparison, non-English labels, dark mode, push notifications, admin panel,
chat interface.

