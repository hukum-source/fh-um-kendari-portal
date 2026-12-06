import { describe, expect, it } from "vitest";
import {
  extractGoogleScholarAuthorId,
  normalizePublicationTitle,
  parseScholarMetrics,
  reconcileScholarJournalEntries,
  resolveScholarServerConfig,
} from "./google-scholar.server";

describe("google-scholar helper", () => {
  it("mengekstrak author_id dari URL Google Scholar yang valid dan menolak host lain", () => {
    expect(
      extractGoogleScholarAuthorId("https://scholar.google.co.id/citations?user=AbCdEf1234&hl=id"),
    ).toEqual({
      normalizedUrl: "https://scholar.google.co.id/citations?user=AbCdEf1234&hl=id",
      authorId: "AbCdEf1234",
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

  it("membaca konfigurasi API key dan provider dari environment server", () => {
    const prevGoogle = process.env["GOOGLE_SCHOLAR_API_KEY"];
    const prevSerp = process.env["SERPAPI_API_KEY"];
    const prevSearch = process.env["SEARCHAPI_API_KEY"];
    const prevProvider = process.env["GOOGLE_SCHOLAR_API_PROVIDER"];

    try {
      delete process.env["GOOGLE_SCHOLAR_API_KEY"];
      delete process.env["SERPAPI_API_KEY"];
      delete process.env["SEARCHAPI_API_KEY"];
      delete process.env["GOOGLE_SCHOLAR_API_PROVIDER"];

      process.env["SEARCHAPI_API_KEY"] = "test-searchapi-key";
      expect(resolveScholarServerConfig()).toEqual({
        apiKey: "test-searchapi-key",
        provider: "searchapi",
      });

      process.env["GOOGLE_SCHOLAR_API_KEY"] = "test-google-key";
      expect(resolveScholarServerConfig()).toEqual({
        apiKey: "test-google-key",
        provider: "serpapi",
      });
    } finally {
      if (prevGoogle === undefined) delete process.env["GOOGLE_SCHOLAR_API_KEY"];
      else process.env["GOOGLE_SCHOLAR_API_KEY"] = prevGoogle;
      if (prevSerp === undefined) delete process.env["SERPAPI_API_KEY"];
      else process.env["SERPAPI_API_KEY"] = prevSerp;
      if (prevSearch === undefined) delete process.env["SEARCHAPI_API_KEY"];
      else process.env["SEARCHAPI_API_KEY"] = prevSearch;
      if (prevProvider === undefined) delete process.env["GOOGLE_SCHOLAR_API_PROVIDER"];
      else process.env["GOOGLE_SCHOLAR_API_PROVIDER"] = prevProvider;
    }
  });
});
