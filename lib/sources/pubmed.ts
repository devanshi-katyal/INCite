import "server-only";

import { XMLParser } from "fast-xml-parser";
import pLimit from "p-limit";
import { z } from "zod";

import { env } from "@/lib/env";

const PUBMED_BASE = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const RETRY_DELAYS_MS = [1000, 2000] as const;
const pubmedLimit = pLimit(5);

const EsearchResponseSchema = z.object({
  esearchresult: z.object({
    idlist: z.array(z.string()).default([]),
  }),
});

export interface PubMedArticle {
  pmid: string;
  title: string;
  abstract: string;
  journal: string;
  year: number | null;
  publicationTypes: string[];
  doi: string | null;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  stopNodes: ["*.ArticleTitle", "*.AbstractText"],
  isArray: (name) =>
    [
      "PubmedArticle",
      "AbstractText",
      "PublicationType",
      "ArticleId",
      "Author",
    ].includes(name),
});

function cleanXmlText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appendNcbiParams(url: string): string {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}tool=incite&email=${encodeURIComponent(env.NCBI_EMAIL)}&api_key=${encodeURIComponent(env.NCBI_API_KEY)}`;
}

async function fetchWithRetry(url: string): Promise<Response> {
  const fullUrl = appendNcbiParams(url);

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    const response = await fetch(fullUrl, {
      signal: AbortSignal.timeout(15000),
    });

    if (response.ok) {
      return response;
    }

    const shouldRetry = response.status === 429 || response.status >= 500;
    const delayMs = RETRY_DELAYS_MS[attempt];

    if (shouldRetry && delayMs !== undefined) {
      await sleep(delayMs);
      continue;
    }

    throw new Error(
      `PubMed request failed with HTTP ${response.status} ${response.statusText}`,
    );
  }

  throw new Error("PubMed request failed after retries");
}

export function textOf(node: unknown): string {
  if (node === null || node === undefined) {
    return "";
  }
  if (typeof node === "string") {
    return node;
  }
  if (typeof node === "number" || typeof node === "boolean") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node
      .map((item) => textOf(item))
      .filter((part) => part.length > 0)
      .join(" ");
  }
  if (typeof node === "object") {
    const record = node as Record<string, unknown>;
    const parts: string[] = [];

    if ("#text" in record) {
      const text = textOf(record["#text"]);
      if (text) parts.push(text);
    }

    for (const [key, value] of Object.entries(record)) {
      if (key === "#text" || key.startsWith("@_")) {
        continue;
      }
      const text = textOf(value);
      if (text) parts.push(text);
    }

    return parts.join(" ");
  }

  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function extractYear(pubDate: unknown): number | null {
  const record = asRecord(pubDate);
  if (!record) return null;

  const yearText = textOf(record.Year).trim();
  if (/^\d{4}$/.test(yearText)) {
    return Number.parseInt(yearText, 10);
  }

  const medlineText = textOf(record.MedlineDate).trim();
  const match = /\b(\d{4})\b/.exec(medlineText);
  if (match?.[1]) {
    return Number.parseInt(match[1], 10);
  }

  return null;
}

function extractAbstract(abstractNode: unknown): string {
  const record = asRecord(abstractNode);
  if (!record) return "";

  const rawItems = record.AbstractText;
  const items = Array.isArray(rawItems)
    ? rawItems
    : rawItems !== undefined
      ? [rawItems]
      : [];

  const sections: string[] = [];
  for (const item of items) {
    const itemRec = asRecord(item);
    const label =
      itemRec && typeof itemRec["@_Label"] === "string"
        ? itemRec["@_Label"].trim()
        : "";
    const body = cleanXmlText(textOf(item));
    if (!body) continue;
    sections.push(label ? `${label}: ${body}` : body);
  }

  return sections.join("\n");
}

function extractDoi(pubmedData: unknown): string | null {
  const dataRec = asRecord(pubmedData);
  const idListRec = asRecord(dataRec?.ArticleIdList);
  const rawIds = idListRec?.ArticleId;
  const ids = Array.isArray(rawIds)
    ? rawIds
    : rawIds !== undefined
      ? [rawIds]
      : [];

  for (const entry of ids) {
    const entryRec = asRecord(entry);
    if (entryRec?.["@_IdType"] === "doi") {
      const doi = textOf(entryRec).trim();
      return doi || null;
    }
  }

  return null;
}

export async function searchPubMed(
  query: string,
  retmax: number,
): Promise<string[]> {
  return pubmedLimit(async () => {
    const url = `${PUBMED_BASE}esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${retmax}&term=${encodeURIComponent(query)}`;
    const response = await fetchWithRetry(url);
    const json: unknown = await response.json();
    const parsed = EsearchResponseSchema.parse(json);
    return parsed.esearchresult.idlist;
  });
}

export async function fetchArticles(pmids: string[]): Promise<PubMedArticle[]> {
  if (pmids.length === 0) {
    return [];
  }

  return pubmedLimit(async () => {
    const url = `${PUBMED_BASE}efetch.fcgi?db=pubmed&retmode=xml&id=${encodeURIComponent(pmids.join(","))}`;
    const response = await fetchWithRetry(url);
    const xml = await response.text();
    const parsed: unknown = xmlParser.parse(xml);

    const root = asRecord(parsed);
    const articleSet = asRecord(root?.PubmedArticleSet);
    const rawArticles = articleSet?.PubmedArticle;
    const articleNodes = Array.isArray(rawArticles)
      ? rawArticles
      : rawArticles !== undefined
        ? [rawArticles]
        : [];

    const articles: PubMedArticle[] = [];

    for (const node of articleNodes) {
      const nodeRec = asRecord(node);
      const medline = asRecord(nodeRec?.MedlineCitation);
      const article = asRecord(medline?.Article);
      if (!medline || !article) continue;

      const abstract = extractAbstract(article.Abstract);
      if (!abstract.trim()) {
        continue;
      }

      const pmid = textOf(medline.PMID).trim();
      if (!pmid) continue;

      const title = cleanXmlText(textOf(article.ArticleTitle));
      const journalRec = asRecord(article.Journal);
      const journal = textOf(journalRec?.Title).replace(/\s+/g, " ").trim();
      const issueRec = asRecord(journalRec?.JournalIssue);
      const year = extractYear(issueRec?.PubDate);

      const ptListRec = asRecord(article.PublicationTypeList);
      const rawTypes = ptListRec?.PublicationType;
      const typeNodes = Array.isArray(rawTypes)
        ? rawTypes
        : rawTypes !== undefined
          ? [rawTypes]
          : [];
      const publicationTypes = typeNodes
        .map((pt) => textOf(pt).replace(/\s+/g, " ").trim())
        .filter(Boolean);

      const doi = extractDoi(nodeRec?.PubmedData);

      articles.push({
        pmid,
        title,
        abstract,
        journal,
        year,
        publicationTypes,
        doi,
      });
    }

    return articles;
  });
}

export function buildQueries(terms: string[]): {
  humanQuery: string;
  broadQuery: string;
} {
  const termsPart = "(" + terms.map((t) => `"${t}"[tiab]`).join(" OR ") + ")";
  const skinPart =
    "(skin[tiab] OR topical[tiab] OR cutaneous[tiab] OR dermal[tiab] OR facial[tiab] OR acne[tiab] OR hyperpigmentation[tiab] OR photoaging[tiab])";
  const humanQuery = `${termsPart} AND ${skinPart} AND (meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR clinical trial[pt] OR controlled clinical trial[pt]) AND english[la]`;
  const broadQuery = `${termsPart} AND ${skinPart} AND english[la] NOT review[pt]`;

  return { humanQuery, broadQuery };
}

export function isNarrativeReview(publicationTypes: string[]): boolean {
  const normalized = publicationTypes.map((pt) => pt.trim().toLowerCase());
  const hasReview = normalized.includes("review");
  const isSystematicOrMeta =
    normalized.includes("systematic review") ||
    normalized.includes("meta-analysis");
  return hasReview && !isSystematicOrMeta;
}
