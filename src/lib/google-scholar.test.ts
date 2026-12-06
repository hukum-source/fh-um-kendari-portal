import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractGoogleScholarAuthorId,
  fetchGoogleScholarAuthor,
  normalizePublicationTitle,
  parseScholarMetrics,
  reconcileScholarJournalEntries,
  resolveScholarServerConfig,
} from "./google-scholar.server";

describe("google-scholar helper", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mengekstrak author_id vtW-bxYAAAAJ dari URL Google Scholar dan menolak host lain", () => {
    expect(
      extractGoogleScholarAuthorId("https://scholar.google.com/citations?user=vtW-bxYAAAAJ&hl=id"),
    ).toEqual({
      normalizedUrl: "https://scholar.google.com/citations?user=vtW-bxYAAAAJ&hl=id",
      authorId: "vtW-bxYAAAAJ",
    });

    expect(extractGoogleScholarAuthorId("vtW-bxYAAAAJ")).toEqual({
      normalizedUrl: "https://scholar.google.com/citations?user=vtW-bxYAAAAJ&hl=id",
      authorId: "vtW-bxYAAAAJ",
    });

    expect(extractGoogleScholarAuthorId("scholar.google.com/citations?user=XYZ_9876")).toEqual({
      normalizedUrl: "https://scholar.google.com/citations?user=XYZ_9876",
      authorId: "XYZ_9876",
    });

    expect(() =>
      extractGoogleScholarAuthorId("https://evil.example.com/citations?user=AbCdEf1234"),
    ).toThrow(/Google Scholar resmi/i);

    expect(() => extractGoogleScholarAuthorId("https://scholar.google.com/citations")).toThrow(
      /user/i,
    );
  });

  it("membaca metrik sitasi, h-index, dan i10-index dari tabel cited_by", () => {
    expect(
      parseScholarMetrics([
        { citations: { all: 412, since_2020: 290 } },
        { h_index: { all: 11, since_2020: 9 } },
        { i10_index: { all: 14, since_2020: 10 } },
      ]),
    ).toEqual({
      citations: 412,
      h_index: 11,
      i10_index: 14,
    });

    expect(parseScholarMetrics(null)).toEqual({
      citations: null,
      h_index: null,
      i10_index: null,
    });
  });

  it("menghindari duplikat, mempertahankan entri manual, dan memperbarui entri Scholar yang berubah", () => {
    const existing = [
      {
        id: "manual-1",
        title: "Perlindungan Hukum Konsumen Digital",
        year: 2023,
        details: { journal_name: "Jurnal Hukum Manual", volume: "5" },
        public_url: "https://fh.umkendari.ac.id/manual",
        status: "published",
      },
      {
        id: "scholar-1",
        title: "Penegakan Hukum Lingkungan Pertambangan",
        year: 2022,
        details: {
          scholar_source: "google_scholar",
          scholar_citation_id: "cit-1",
          journal_name: "Jurnal Lama",
          scholar_citations: "4",
        },
        public_url:
          "https://scholar.google.com/citations?view_op=view_citation&citation_for_view=cit-1",
        status: "published",
      },
    ];

    const incoming = [
      {
        citationId: "cit-manual-dup",
        title: "Perlindungan Hukum Konsumen Digital!",
        year: 2023,
        journalName: "Jurnal Dari Scholar",
        authors: "Budi",
        citationsCount: 10,
        publicUrl: "https://scholar.google.com/1",
      },
      {
        citationId: "cit-1",
        title: "Penegakan Hukum Lingkungan Pertambangan",
        year: 2022,
        journalName: "Jurnal Hukum Lingkungan",
        authors: "Budi",
        citationsCount: 9,
        publicUrl:
          "https://scholar.google.com/citations?view_op=view_citation&citation_for_view=cit-1",
      },
      {
        citationId: "cit-2",
        title: "Artikel Baru Hukum Tata Negara",
        year: 2025,
        journalName: "Jurnal Konstitusi",
        authors: "Budi",
        citationsCount: 2,
        publicUrl: "https://scholar.google.com/2",
      },
      {
        citationId: "cit-2",
        title: "Artikel Baru Hukum Tata Negara",
        year: 2025,
        journalName: "Jurnal Konstitusi",
        authors: "Budi",
        citationsCount: 2,
        publicUrl: "https://scholar.google.com/2",
      },
    ];

    const plan = reconcileScholarJournalEntries(existing, incoming, "2026-12-06T12:00:00.000Z");

    expect(plan.skippedManualCount).toBe(1);
    expect(plan.skippedDuplicateCount).toBe(1);
    expect(plan.toUpdate).toHaveLength(1);
    expect(plan.toUpdate[0]).toMatchObject({
      id: "scholar-1",
      details: expect.objectContaining({
        scholar_source: "google_scholar",
        journal_name: "Jurnal Hukum Lingkungan",
        scholar_citations: "9",
      }),
    });
    expect(plan.toInsert).toHaveLength(1);
    expect(plan.toInsert[0]).toMatchObject({
      title: "Artikel Baru Hukum Tata Negara",
      year: 2025,
      details: expect.objectContaining({
        scholar_source: "google_scholar",
        scholar_citation_id: "cit-2",
        journal_name: "Jurnal Konstitusi",
      }),
    });
    expect(normalizePublicationTitle("Hukum & Keadilan!")).toBe("hukum keadilan");
  });

  it("memprioritaskan SERPAPI_API_KEY dan mewajibkan ketersediaannya", () => {
    const prevGoogle = process.env["GOOGLE_SCHOLAR_API_KEY"];
    const prevSerp = process.env["SERPAPI_API_KEY"];

    try {
      delete process.env["GOOGLE_SCHOLAR_API_KEY"];
      delete process.env["SERPAPI_API_KEY"];

      expect(() => resolveScholarServerConfig()).toThrow(/SERPAPI_API_KEY/);

      process.env["GOOGLE_SCHOLAR_API_KEY"] = "fallback-key";
      expect(resolveScholarServerConfig()).toEqual({
        apiKey: "fallback-key",
        provider: "serpapi",
      });

      process.env["SERPAPI_API_KEY"] = "primary-serpapi-key";
      expect(resolveScholarServerConfig()).toEqual({
        apiKey: "primary-serpapi-key",
        provider: "serpapi",
      });
    } finally {
      if (prevGoogle === undefined) delete process.env["GOOGLE_SCHOLAR_API_KEY"];
      else process.env["GOOGLE_SCHOLAR_API_KEY"] = prevGoogle;
      if (prevSerp === undefined) delete process.env["SERPAPI_API_KEY"];
      else process.env["SERPAPI_API_KEY"] = prevSerp;
    }
  });

  it("memanggil SerpApi google_scholar_author dengan hl=id, memvalidasi search_metadata.status/author, dan tidak membocorkan API key ke log", async () => {
    const prevSerp = process.env["SERPAPI_API_KEY"];
    process.env["SERPAPI_API_KEY"] = "secret-serpapi-token-xyz";

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            search_metadata: { status: "Success" },
            author: { name: "Dosen FH UMK" },
            cited_by: {
              table: [
                { citations: { all: 85, sejak_2021: 60 } },
                { h_index: { all: 5, sejak_2021: 4 } },
                { i10_index: { all: 2, sejak_2021: 1 } },
              ],
            },
            articles: [
              {
                citation_id: "vtW-bxYAAAAJ:u5HHmVD_uO8C",
                title: "Pengawasan Pertambangan Nikel di Sulawesi Tenggara",
                year: "2024",
                publication: "Jurnal Hukum Lingkungan Indonesia",
                authors: "Dosen FH UMK",
                cited_by: { value: 12 },
                link: "https://scholar.google.com/citations?view_op=view_citation&citation_for_view=vtW-bxYAAAAJ:u5HHmVD_uO8C",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            search_metadata: { status: "Error" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    try {
      const result = await fetchGoogleScholarAuthor("vtW-bxYAAAAJ");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const calledUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
      expect(calledUrl.origin + calledUrl.pathname).toBe("https://serpapi.com/search.json");
      expect(calledUrl.searchParams.get("engine")).toBe("google_scholar_author");
      expect(calledUrl.searchParams.get("author_id")).toBe("vtW-bxYAAAAJ");
      expect(calledUrl.searchParams.get("hl")).toBe("id");
      expect(calledUrl.searchParams.get("api_key")).toBe("secret-serpapi-token-xyz");

      expect(result).toEqual({
        authorName: "Dosen FH UMK",
        metrics: { citations: 85, h_index: 5, i10_index: 2 },
        articles: [
          expect.objectContaining({
            citationId: "vtW-bxYAAAAJ:u5HHmVD_uO8C",
            title: "Pengawasan Pertambangan Nikel di Sulawesi Tenggara",
            year: 2024,
            journalName: "Jurnal Hukum Lingkungan Indonesia",
          }),
        ],
      });

      const loggedText = JSON.stringify([infoSpy.mock.calls, errorSpy.mock.calls]);
      expect(loggedText).not.toContain("secret-serpapi-token-xyz");

      await expect(fetchGoogleScholarAuthor("vtW-bxYAAAAJ")).rejects.toThrow(
        /Status pencarian SerpApi tidak berhasil/i,
      );
    } finally {
      vi.unstubAllGlobals();
      if (prevSerp === undefined) delete process.env["SERPAPI_API_KEY"];
      else process.env["SERPAPI_API_KEY"] = prevSerp;
    }
  });
});
