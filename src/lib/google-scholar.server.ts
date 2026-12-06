import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeLink } from "@/lib/link-normalize";

export type ScholarSyncInfo = {
  last_synced_at: string | null;
  citations: number | null;
  h_index: number | null;
  i10_index: number | null;
};

export type ScholarArticle = {
  citationId: string | null;
  title: string;
  year: number | null;
  journalName: string;
  authors: string;
  citationsCount: number | null;
  publicUrl: string | null;
};

export type ExistingJournalEntry = {
  id: string;
  title: string;
  year: number | null;
  details: unknown;
  public_url: string | null;
  status: string;
};

export type ReconciledSyncPlan = {
  toInsert: Array<{
    title: string;
    year: number | null;
    details: Record<string, string>;
    public_url: string | null;
  }>;
  toUpdate: Array<{
    id: string;
    title: string;
    year: number | null;
    details: Record<string, string>;
    public_url: string | null;
  }>;
  skippedManualCount: number;
  skippedDuplicateCount: number;
};

const SCHOLAR_HOST_REGEX = /^scholar\.google\.[a-z.]+$/i;
const AUTHOR_ID_REGEX = /^[A-Za-z0-9_-]{4,40}$/;

export function extractGoogleScholarAuthorId(rawUrl: string): {
  normalizedUrl: string;
  authorId: string;
} {
  const normalized = normalizeLink(rawUrl);
  if (!normalized) {
    throw new Error("URL Google Scholar wajib diisi.");
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(
      "URL Google Scholar tidak valid. Contoh: https://scholar.google.com/citations?user=XXXX",
    );
  }
  if (parsed.protocol !== "https:" || !SCHOLAR_HOST_REGEX.test(parsed.hostname)) {
    throw new Error(
      "Gunakan URL profil Google Scholar resmi (contoh: https://scholar.google.com/citations?user=XXXX).",
    );
  }
  const authorId = parsed.searchParams.get("user")?.trim() ?? "";
  if (!AUTHOR_ID_REGEX.test(authorId)) {
    throw new Error(
      "Parameter ?user=... pada URL Google Scholar tidak ditemukan atau tidak valid.",
    );
  }
  return { normalizedUrl: parsed.toString(), authorId };
}

export function normalizePublicationTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseMetricNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function parseScholarMetrics(table: unknown): {
  citations: number | null;
  h_index: number | null;
  i10_index: number | null;
} {
  let citations: number | null = null;
  let hIndex: number | null = null;
  let i10Index: number | null = null;

  if (!Array.isArray(table)) return { citations, h_index: hIndex, i10_index: i10Index };

  for (const row of table) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    if (record["citations"] && typeof record["citations"] === "object") {
      const val = parseMetricNumber((record["citations"] as Record<string, unknown>)["all"]);
      if (val !== null) citations = val;
    }
    if (record["h_index"] && typeof record["h_index"] === "object") {
      const val = parseMetricNumber((record["h_index"] as Record<string, unknown>)["all"]);
      if (val !== null) hIndex = val;
    }
    if (record["i10_index"] && typeof record["i10_index"] === "object") {
      const val = parseMetricNumber((record["i10_index"] as Record<string, unknown>)["all"]);
      if (val !== null) i10Index = val;
    }
  }

  return { citations, h_index: hIndex, i10_index: i10Index };
}

function safeHttpsLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = normalizeLink(value);
  if (!normalized) return null;
  try {
    return new URL(normalized).protocol === "https:" ? normalized : null;
  } catch {
    return null;
  }
}

function parseScholarArticles(rawArticles: unknown): ScholarArticle[] {
  if (!Array.isArray(rawArticles)) return [];
  const results: ScholarArticle[] = [];

  for (const item of rawArticles) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = typeof record["title"] === "string" ? record["title"].trim().slice(0, 500) : "";
    if (!title) continue;

    const rawYear = record["year"];
    const yearNum =
      typeof rawYear === "number"
        ? rawYear
        : typeof rawYear === "string" && /^\d{4}$/.test(rawYear.trim())
          ? Number(rawYear.trim())
          : NaN;
    const year = Number.isInteger(yearNum) && yearNum >= 1000 && yearNum <= 9999 ? yearNum : null;

    const citationId =
      typeof record["citation_id"] === "string" && record["citation_id"].trim()
        ? record["citation_id"].trim().slice(0, 200)
        : null;

    const journalName =
      typeof record["publication"] === "string" ? record["publication"].trim().slice(0, 2000) : "";
    const authors =
      typeof record["authors"] === "string" ? record["authors"].trim().slice(0, 2000) : "";

    let citationsCount: number | null = null;
    if (record["cited_by"] && typeof record["cited_by"] === "object") {
      citationsCount = parseMetricNumber((record["cited_by"] as Record<string, unknown>)["value"]);
    }

    const fallbackCitationUrl = citationId
      ? `https://scholar.google.com/citations?view_op=view_citation&citation_for_view=${encodeURIComponent(citationId)}`
      : null;
    const publicUrl = safeHttpsLink(record["link"]) ?? fallbackCitationUrl;

    results.push({
      citationId,
      title,
      year,
      journalName,
      authors,
      citationsCount,
      publicUrl,
    });
  }

  return results;
}

const ENV_FILENAMES = [".env.local", ".env.development.local", ".env.development", ".env"];

function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line
      .slice(0, eqIdx)
      .replace(/^export\s+/, "")
      .trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    if (key && val) result[key] = val;
  }
  return result;
}

function readServerEnvMap(): Record<string, string> {
  const merged: Record<string, string> = {};
  try {
    const cwd = process.cwd();
    for (const fileName of [...ENV_FILENAMES].reverse()) {
      const fullPath = resolve(cwd, fileName);
      if (!existsSync(fullPath)) continue;
      const parsed = parseEnvContent(readFileSync(fullPath, "utf8"));
      Object.assign(merged, parsed);
    }
  } catch {
    // Ignore filesystem read errors on read-only/edge runtimes
  }
  return merged;
}

export function resolveScholarServerConfig(): {
  apiKey: string;
  provider: "serpapi" | "searchapi";
} {
  const fileEnv = readServerEnvMap();
  const readVar = (name: string) => process.env[name]?.trim() || fileEnv[name]?.trim() || "";

  const googleKey = readVar("GOOGLE_SCHOLAR_API_KEY");
  const serpKey = readVar("SERPAPI_API_KEY") || readVar("SERP_API_KEY");
  const searchApiKey = readVar("SEARCHAPI_API_KEY") || readVar("SEARCH_API_KEY");
  const apiKey = googleKey || serpKey || searchApiKey;

  if (!apiKey) {
    throw new Error(
      "Layanan sinkronisasi Google Scholar belum dikonfigurasi (API key belum tersedia di server).",
    );
  }

  const explicitProvider = readVar("GOOGLE_SCHOLAR_API_PROVIDER").toLowerCase();
  const provider: "serpapi" | "searchapi" =
    explicitProvider === "searchapi" ||
    (!explicitProvider && !googleKey && !serpKey && Boolean(searchApiKey))
      ? "searchapi"
      : "serpapi";

  return { apiKey, provider };
}

export async function fetchGoogleScholarAuthor(authorId: string): Promise<{
  metrics: { citations: number | null; h_index: number | null; i10_index: number | null };
  articles: ScholarArticle[];
}> {
  const { apiKey, provider } = resolveScholarServerConfig();

  const baseEndpoint =
    provider === "searchapi"
      ? "https://www.searchapi.io/api/v1/search"
      : "https://serpapi.com/search.json";

  const allArticles: ScholarArticle[] = [];
  let metrics: { citations: number | null; h_index: number | null; i10_index: number | null } = {
    citations: null,
    h_index: null,
    i10_index: null,
  };

  for (let page = 0; page < 3; page++) {
    const start = page * 100;
    const url = new URL(baseEndpoint);
    url.search = new URLSearchParams({
      engine: "google_scholar_author",
      author_id: authorId,
      api_key: apiKey,
      start: String(start),
      num: "100",
    }).toString();

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        redirect: "error",
      });
    } catch {
      throw new Error(
        "Koneksi ke layanan Google Scholar terputus atau melebihi batas waktu. Coba lagi nanti.",
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error("Kunci API penyedia Google Scholar tidak valid atau ditolak.");
    }
    if (response.status === 429) {
      throw new Error(
        "Kuota permintaan penyedia Google Scholar sedang penuh. Silakan coba beberapa saat lagi.",
      );
    }
    if (!response.ok) {
      throw new Error(
        "Gagal mengambil data dari penyedia Google Scholar. Pastikan URL profil benar.",
      );
    }

    let payload: Record<string, unknown>;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new Error("Respons penyedia Google Scholar tidak valid.");
    }

    if (typeof payload["error"] === "string" && payload["error"].trim()) {
      throw new Error("Profil Google Scholar tidak ditemukan atau tidak dapat diakses.");
    }

    if (page === 0) {
      const citedBy = payload["cited_by"] as Record<string, unknown> | undefined;
      metrics = parseScholarMetrics(citedBy?.["table"]);
    }

    const pageArticles = parseScholarArticles(payload["articles"]);
    allArticles.push(...pageArticles);

    const pagination =
      (payload["serpapi_pagination"] as Record<string, unknown> | undefined) ??
      (payload["pagination"] as Record<string, unknown> | undefined);
    if (!pagination?.["next"] || pageArticles.length < 100) {
      break;
    }
  }

  return { metrics, articles: allArticles };
}

function readDetailsRecord(details: unknown): Record<string, string> {
  if (!details || typeof details !== "object" || Array.isArray(details)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(details)) {
    if (typeof v === "string") result[k] = v;
  }
  return result;
}

export function reconcileScholarJournalEntries(
  existingEntries: readonly ExistingJournalEntry[],
  scholarArticles: readonly ScholarArticle[],
  syncedAtIso: string,
): ReconciledSyncPlan {
  const byCitationId = new Map<string, ExistingJournalEntry>();
  const byNormalizedTitle = new Map<string, ExistingJournalEntry>();

  for (const entry of existingEntries) {
    const details = readDetailsRecord(entry.details);
    const citationId = details["scholar_citation_id"];
    if (citationId) byCitationId.set(citationId, entry);
    const normTitle = normalizePublicationTitle(entry.title);
    if (normTitle && !byNormalizedTitle.has(normTitle)) {
      byNormalizedTitle.set(normTitle, entry);
    }
  }

  const seenCitationIds = new Set<string>();
  const seenNormalizedTitles = new Set<string>();
  const toInsert: ReconciledSyncPlan["toInsert"] = [];
  const toUpdate: ReconciledSyncPlan["toUpdate"] = [];
  let skippedManualCount = 0;
  let skippedDuplicateCount = 0;

  for (const article of scholarArticles) {
    const normTitle = normalizePublicationTitle(article.title);
    if (!normTitle) continue;

    if (
      (article.citationId && seenCitationIds.has(article.citationId)) ||
      seenNormalizedTitles.has(normTitle)
    ) {
      skippedDuplicateCount++;
      continue;
    }
    if (article.citationId) seenCitationIds.add(article.citationId);
    seenNormalizedTitles.add(normTitle);

    const existing =
      (article.citationId ? byCitationId.get(article.citationId) : undefined) ??
      byNormalizedTitle.get(normTitle);

    if (existing) {
      const existingDetails = readDetailsRecord(existing.details);
      const isScholarEntry = existingDetails["scholar_source"] === "google_scholar";
      if (!isScholarEntry) {
        // Never overwrite or remove manual entries
        skippedManualCount++;
        continue;
      }

      const nextDetails: Record<string, string> = {
        ...existingDetails,
        scholar_source: "google_scholar",
        scholar_synced_at: syncedAtIso,
        ...(article.citationId ? { scholar_citation_id: article.citationId } : {}),
        ...(article.journalName ? { journal_name: article.journalName } : {}),
        ...(article.authors ? { scholar_authors: article.authors } : {}),
        ...(article.citationsCount !== null
          ? { scholar_citations: String(article.citationsCount) }
          : {}),
      };
      const nextUrl = article.publicUrl ?? existing.public_url;
      const nextYear = article.year ?? existing.year;

      const changed =
        existing.title !== article.title ||
        existing.year !== nextYear ||
        existing.public_url !== nextUrl ||
        existingDetails["journal_name"] !== nextDetails["journal_name"] ||
        existingDetails["scholar_citations"] !== nextDetails["scholar_citations"];

      if (changed) {
        toUpdate.push({
          id: existing.id,
          title: article.title,
          year: nextYear,
          details: nextDetails,
          public_url: nextUrl,
        });
      }
      continue;
    }

    const details: Record<string, string> = {
      scholar_source: "google_scholar",
      scholar_synced_at: syncedAtIso,
      ...(article.citationId ? { scholar_citation_id: article.citationId } : {}),
      ...(article.journalName ? { journal_name: article.journalName } : {}),
      ...(article.authors ? { scholar_authors: article.authors } : {}),
      ...(article.citationsCount !== null
        ? { scholar_citations: String(article.citationsCount) }
        : {}),
    };

    toInsert.push({
      title: article.title,
      year: article.year,
      details,
      public_url: article.publicUrl,
    });
  }

  return { toInsert, toUpdate, skippedManualCount, skippedDuplicateCount };
}
