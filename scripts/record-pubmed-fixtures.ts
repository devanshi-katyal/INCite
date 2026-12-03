import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

const PUBMED_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";

const EsearchSchema = z.object({
  esearchresult: z.object({
    idlist: z.array(z.string()),
  }),
});

async function main(): Promise<void> {
  if (existsSync(".env.local")) {
    process.loadEnvFile(".env.local");
  }

  const { buildQueries, fetchArticles } = await import("@/lib/sources/pubmed");
  const { env } = await import("@/lib/env");

  const fixturesDir = path.resolve(process.cwd(), "tests/fixtures");
  mkdirSync(fixturesDir, { recursive: true });

  const { humanQuery } = buildQueries(["niacinamide", "nicotinamide"]);
  const authParams = `tool=incite&email=${encodeURIComponent(env.NCBI_EMAIL)}&api_key=${encodeURIComponent(env.NCBI_API_KEY)}`;

  const esearchUrl = `${PUBMED_BASE}esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=5&term=${encodeURIComponent(humanQuery)}&${authParams}`;
  const esearchRes = await fetch(esearchUrl, {
    signal: AbortSignal.timeout(15000),
  });
  if (!esearchRes.ok) {
    throw new Error(`esearch failed: HTTP ${esearchRes.status}`);
  }
  const esearchText = await esearchRes.text();
  writeFileSync(
    path.join(fixturesDir, "esearch-niacinamide.json"),
    esearchText,
    "utf8",
  );

  const esearchParsed = EsearchSchema.parse(JSON.parse(esearchText));
  const pmids = esearchParsed.esearchresult.idlist;
  console.log(`Found ${pmids.length} PMIDs: ${pmids.join(", ")}`);

  if (pmids.length === 0) {
    throw new Error("No PMIDs returned for niacinamide fixture query");
  }

  const efetchUrl = `${PUBMED_BASE}efetch.fcgi?db=pubmed&retmode=xml&id=${encodeURIComponent(pmids.join(","))}&${authParams}`;
  const efetchRes = await fetch(efetchUrl, {
    signal: AbortSignal.timeout(15000),
  });
  if (!efetchRes.ok) {
    throw new Error(`efetch failed: HTTP ${efetchRes.status}`);
  }
  const efetchXml = await efetchRes.text();
  writeFileSync(
    path.join(fixturesDir, "efetch-niacinamide.xml"),
    efetchXml,
    "utf8",
  );

  const singlePmid = pmids[0]!;
  const singleUrl = `${PUBMED_BASE}efetch.fcgi?db=pubmed&retmode=xml&id=${encodeURIComponent(singlePmid)}&${authParams}`;
  const singleRes = await fetch(singleUrl, {
    signal: AbortSignal.timeout(15000),
  });
  if (!singleRes.ok) {
    throw new Error(`single efetch failed: HTTP ${singleRes.status}`);
  }
  const singleXml = await singleRes.text();
  writeFileSync(path.join(fixturesDir, "efetch-single.xml"), singleXml, "utf8");

  const articles = await fetchArticles(pmids);
  console.log(`Parsed ${articles.length} articles from PubMed:`);
  for (const article of articles) {
    console.log(
      `- [${article.pmid}] ${article.title} | types: ${article.publicationTypes.join(", ")}`,
    );
  }
}

main().catch((err: unknown) => {
  console.error("Failed to record PubMed fixtures:", err);
  process.exit(1);
});
