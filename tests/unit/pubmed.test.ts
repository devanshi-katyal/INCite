import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    NCBI_API_KEY: "test-ncbi-key",
    NCBI_EMAIL: "test@example.com",
  },
}));

import {
  buildQueries,
  fetchArticles,
  isNarrativeReview,
  searchPubMed,
  textOf,
} from "@/lib/sources/pubmed";

function readFixture(name: string): string {
  return readFileSync(
    path.resolve(process.cwd(), "tests/fixtures", name),
    "utf8",
  );
}

describe("pubmed client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("builds exact humanQuery and broadQuery strings", () => {
    const { humanQuery, broadQuery } = buildQueries([
      "niacinamide",
      "nicotinamide",
    ]);

    expect(humanQuery).toBe(
      '("niacinamide"[tiab] OR "nicotinamide"[tiab]) AND (skin[tiab] OR topical[tiab] OR cutaneous[tiab] OR dermal[tiab] OR facial[tiab] OR acne[tiab] OR hyperpigmentation[tiab] OR photoaging[tiab]) AND (meta-analysis[pt] OR systematic review[pt] OR randomized controlled trial[pt] OR clinical trial[pt] OR controlled clinical trial[pt]) AND english[la]',
    );
    expect(broadQuery).toBe(
      '("niacinamide"[tiab] OR "nicotinamide"[tiab]) AND (skin[tiab] OR topical[tiab] OR cutaneous[tiab] OR dermal[tiab] OR facial[tiab] OR acne[tiab] OR hyperpigmentation[tiab] OR photoaging[tiab]) AND english[la] NOT review[pt]',
    );
  });

  it("searchPubMed parses recorded esearch fixture and sends required NCBI params", async () => {
    const fixtureJson = readFixture("esearch-niacinamide.json");
    const parsedFixture = JSON.parse(fixtureJson) as {
      esearchresult: { idlist: string[] };
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(fixtureJson, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { humanQuery } = buildQueries(["niacinamide", "nicotinamide"]);
    const pmids = await searchPubMed(humanQuery, 5);

    expect(pmids).toEqual(parsedFixture.esearchresult.idlist);
    expect(pmids.length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain("esearch.fcgi");
    expect(calledUrl).toContain("retmax=5");
    expect(calledUrl).toContain("tool=incite");
    expect(calledUrl).toContain("email=test%40example.com");
    expect(calledUrl).toContain("api_key=test-ncbi-key");
  });

  it("fetchArticles parses recorded efetch-niacinamide.xml fixture", async () => {
    const xml = readFixture("efetch-niacinamide.xml");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(xml, {
        status: 200,
        headers: { "content-type": "application/xml" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const articles = await fetchArticles(["1", "2"]);
    expect(articles.length).toBeGreaterThan(0);

    for (const article of articles) {
      expect(article.pmid).toMatch(/^\d+$/);
      expect(article.title.length).toBeGreaterThan(0);
      expect(article.abstract.length).toBeGreaterThan(0);
      expect(article.journal.length).toBeGreaterThan(0);
      expect(Array.isArray(article.publicationTypes)).toBe(true);
    }
  });

  it("fetchArticles parses single-article efetch-single.xml fixture", async () => {
    const xml = readFixture("efetch-single.xml");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(xml, {
        status: 200,
        headers: { "content-type": "application/xml" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const articles = await fetchArticles(["single"]);
    expect(articles).toHaveLength(1);
    expect(articles[0]?.pmid).toMatch(/^\d+$/);
    expect(articles[0]?.title.length).toBeGreaterThan(0);
    expect(articles[0]?.abstract.length).toBeGreaterThan(0);
  });

  it("handles labeled abstracts, MedlineDate year fallback, doi, nested tags, and empty abstracts", async () => {
    const inlineXml = `<?xml version="1.0" encoding="UTF-8"?>
<PubmedArticleSet>
  <PubmedArticle>
    <MedlineCitation>
      <PMID Version="1">TEST-100</PMID>
      <Article>
        <Journal>
          <JournalIssue>
            <PubDate>
              <MedlineDate>2021 Jan-Feb</MedlineDate>
            </PubDate>
          </JournalIssue>
          <Title>Journal of Synthetic Testing</Title>
        </Journal>
        <ArticleTitle>Effect of <i>topical</i> ingredient A</ArticleTitle>
        <Abstract>
          <AbstractText Label="BACKGROUND">Dry skin is common.</AbstractText>
          <AbstractText Label="RESULTS">Hydration improved in <sup>human</sup> skin.</AbstractText>
        </Abstract>
        <PublicationTypeList>
          <PublicationType>Randomized Controlled Trial</PublicationType>
          <PublicationType>Journal Article</PublicationType>
        </PublicationTypeList>
      </Article>
    </MedlineCitation>
    <PubmedData>
      <ArticleIdList>
        <ArticleId IdType="pubmed">TEST-100</ArticleId>
        <ArticleId IdType="doi">10.1000/test.100</ArticleId>
      </ArticleIdList>
    </PubmedData>
  </PubmedArticle>
  <PubmedArticle>
    <MedlineCitation>
      <PMID>TEST-101</PMID>
      <Article>
        <Journal>
          <JournalIssue>
            <PubDate><Year>2022</Year></PubDate>
          </JournalIssue>
          <Title>No Abstract Journal</Title>
        </Journal>
        <ArticleTitle>Article without abstract</ArticleTitle>
        <PublicationTypeList>
          <PublicationType>Journal Article</PublicationType>
        </PublicationTypeList>
      </Article>
    </MedlineCitation>
    <PubmedData>
      <ArticleIdList>
        <ArticleId IdType="pubmed">TEST-101</ArticleId>
      </ArticleIdList>
    </PubmedData>
  </PubmedArticle>
</PubmedArticleSet>`;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(inlineXml, { status: 200 })),
    );

    const articles = await fetchArticles(["TEST-100", "TEST-101"]);
    expect(articles).toHaveLength(1);
    expect(articles[0]).toEqual({
      pmid: "TEST-100",
      title: "Effect of topical ingredient A",
      abstract:
        "BACKGROUND: Dry skin is common.\nRESULTS: Hydration improved in human skin.",
      journal: "Journal of Synthetic Testing",
      year: 2021,
      publicationTypes: ["Randomized Controlled Trial", "Journal Article"],
      doi: "10.1000/test.100",
    });
  });

  it("textOf recursively flattens strings, #text, and arrays", () => {
    expect(textOf("plain")).toBe("plain");
    expect(textOf({ "#text": "hello", "@_Label": "IGNORE" })).toBe("hello");
    expect(textOf(["one", { "#text": "two" }, { b: "three" }])).toBe(
      "one two three",
    );
  });

  it("isNarrativeReview drops Review unless Systematic Review or Meta-Analysis", () => {
    expect(isNarrativeReview(["Review", "Journal Article"])).toBe(true);
    expect(isNarrativeReview(["Review", "Systematic Review"])).toBe(false);
    expect(isNarrativeReview(["Review", "Meta-Analysis"])).toBe(false);
    expect(isNarrativeReview(["Randomized Controlled Trial"])).toBe(false);
  });

  it("retries on HTTP 429 then succeeds", async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ esearchresult: { idlist: ["TEST-1"] } }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const promise = searchPubMed("niacinamide", 5);
    await vi.advanceTimersByTimeAsync(1000);
    const pmids = await promise;

    expect(pmids).toEqual(["TEST-1"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries after 1s then 2s and throws after 3 failures", async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("err1", { status: 503 }))
      .mockResolvedValueOnce(new Response("err2", { status: 500 }))
      .mockResolvedValueOnce(new Response("err3", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    const promise = searchPubMed("niacinamide", 5);
    const rejection = expect(promise).rejects.toThrow(/502/);

    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(2000);
    await rejection;

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
