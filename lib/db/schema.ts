import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const ingredients = pgTable("ingredients", {
  id: uuid("id").primaryKey().defaultRandom(),
  canonical: text("canonical").notNull().unique(),
  displayName: text("display_name").notNull(),
  slug: text("slug").notNull().unique(),
  synonyms: text("synonyms")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  role: text("role").notNull(),
  activeClass: text("active_class"),
  isCuratedActive: boolean("is_curated_active").notNull().default(false),
  isFlagged: boolean("is_flagged").notNull().default(false),
  cosingFunctions: text("cosing_functions")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  pubmedTerms: text("pubmed_terms")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  lastResearchedAt: timestamp("last_researched_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const citations = pgTable("citations", {
  id: uuid("id").primaryKey().defaultRandom(),
  pmid: text("pmid").notNull().unique(),
  doi: text("doi"),
  title: text("title").notNull(),
  journal: text("journal").notNull(),
  year: integer("year"),
  publicationTypes: text("publication_types").array().notNull(),
  abstract: text("abstract").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ingredientClaims = pgTable(
  "ingredient_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    citationId: uuid("citation_id")
      .notNull()
      .references(() => citations.id, { onDelete: "cascade" }),
    concern: text("concern").notNull(),
    effect: text("effect").notNull(),
    claimText: text("claim_text").notNull(),
    plainText: text("plain_text").notNull(),
    sampleSize: integer("sample_size"),
    concentration: text("concentration"),
    durationWeeks: real("duration_weeks"),
    population: text("population").notNull(),
    evidenceLevel: text("evidence_level").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("ingredient_claims_ingredient_idx").on(table.ingredientId)],
);

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  productKey: text("product_key").notNull().unique(),
  brand: text("brand"),
  name: text("name").notNull(),
  barcode: text("barcode").unique(),
  imageUrl: text("image_url"),
  inciRaw: text("inci_raw").notNull(),
  source: text("source").notNull(),
  sourceUrls: text("source_urls")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  sourceDomains: text("source_domains")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  confidence: text("confidence").notNull(),
  confirmedCount: integer("confirmed_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const analyses = pgTable(
  "analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    productId: uuid("product_id").references(() => products.id),
    profileHash: text("profile_hash").notNull(),
    inputHash: text("input_hash").notNull(),
    report: jsonb("report").notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("analyses_lookup_idx").on(
      table.kind,
      table.inputHash,
      table.profileHash,
    ),
  ],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    ipHash: text("ip_hash").notNull(),
    day: date("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.ipHash, table.day] })],
);

export const ruleCitations = pgTable(
  "rule_citations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ruleId: text("rule_id").notNull(),
    citationId: uuid("citation_id").references(() => citations.id),
    supports: text("supports"),
    quote: text("quote"),
    researchedAt: timestamp("researched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("rule_citations_rule_idx").on(table.ruleId)],
);

