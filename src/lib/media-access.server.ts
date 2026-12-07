import { createPublicPortalClient } from "./portal-data.server";
import { isBannerActive } from "./home-content";
import { ownsLecturerPhoto } from "./lecturer-photo-path";
import { normalizePublicMediaText } from "./public-media-url";
import { listPublicPartners } from "./partners.functions";

const PUBLISHED_INDEX_TTL_MS = 10_000;
let cachedSnapshot: { strings: string[]; expiresAt: number } | null = null;
let inflightSnapshot: Promise<string[]> | null = null;

function collectMediaStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    const normalized = normalizePublicMediaText(value);
    if (normalized.includes("/api/public/media/")) out.push(normalized);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectMediaStrings(item, out);
    return;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectMediaStrings(item, out);
  }
}

async function fetchPublishedMediaStrings(): Promise<string[]> {
  const client = createPublicPortalClient();
  if (!client) return [];
  const now = new Date().toISOString();
  const [pages, news, home, banners, tendik, settings, partners] = await Promise.all([
    client.from("cms_pages").select("cover_image_url,body").eq("status", "published").limit(1000),
    client
      .from("news_posts")
      .select("cover_image_url,body")
      .eq("status", "published")
      .lte("published_at", now)
      .limit(1000),
    client
      .from("home_content_items")
      .select("media_url,body")
      .eq("status", "published")
      .lte("published_at", now)
      .limit(1000),
    client
      .from("banners")
      .select(
        "image_url,link_url,placement,priority,frequency,starts_at,ends_at,status,published_at",
      )
      .eq("status", "published")
      .lte("published_at", now)
      .limit(500),
    client.from("tendik_profiles").select("photo_url").eq("is_published", true).limit(1000),
    client.from("portal_settings").select("value").eq("is_public", true).limit(100),
    listPublicPartners(),
  ]);

  const strings: string[] = [];
  for (const result of [pages, news, home, tendik]) {
    if (!result.error) {
      for (const row of result.data ?? []) collectMediaStrings(row, strings);
    }
  }
  if (!banners.error) {
    const nowDate = new Date(now);
    for (const banner of banners.data ?? []) {
      if (isBannerActive(banner, nowDate)) collectMediaStrings(banner, strings);
    }
  }
  if (!settings.error) {
    for (const row of settings.data ?? []) collectMediaStrings(row.value, strings);
  }
  if (!partners.error) {
    for (const row of partners.partners) collectMediaStrings(row, strings);
  }
  return strings;
}

/**
 * Public media is served only when a currently published record references
 * the exact /media path. Compare returned values in application code rather
 * than relying on a compound PostgREST OR/ILIKE expression.
 */
export async function publishedMedia(path: string) {
  if (!/^(news|pages|inline|banners|home)\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(path)) return false;
  const ref = `/api/public/media/${path}`;
  const isTest = typeof process !== "undefined" && Boolean(process.env["VITEST"]);
  if (isTest) {
    const strings = await fetchPublishedMediaStrings();
    return strings.some((entry) => entry.includes(ref));
  }

  const nowMs = Date.now();
  if (cachedSnapshot && cachedSnapshot.expiresAt > nowMs) {
    return cachedSnapshot.strings.some((entry) => entry.includes(ref));
  }

  if (!inflightSnapshot) {
    inflightSnapshot = fetchPublishedMediaStrings()
      .then((strings) => {
        cachedSnapshot = { strings, expiresAt: Date.now() + PUBLISHED_INDEX_TTL_MS };
        return strings;
      })
      .finally(() => {
        inflightSnapshot = null;
      });
  }

  const strings = await inflightSnapshot;
  return strings.some((entry) => entry.includes(ref));
}

export async function publishedLecturerPhoto(id: string) {
  const client = createPublicPortalClient();
  if (!client) return null;
  const result = await client
    .from("lecturer_profiles")
    .select("user_id,photo_url")
    .eq("id", id)
    .eq("status", "published")
    .eq("is_active", true)
    .maybeSingle();
  const profile = result.data;
  if (result.error || !profile || !ownsLecturerPhoto(profile.photo_url, profile.user_id))
    return null;
  return profile.photo_url;
}

export async function publishedTendikPhoto(id: string) {
  const client = createPublicPortalClient();
  if (!client) return null;
  const result = await client
    .from("tendik_profiles")
    .select("user_id,photo_url")
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();
  const profile = result.data;
  if (result.error || !profile?.user_id || !ownsLecturerPhoto(profile.photo_url, profile.user_id))
    return null;
  return profile.photo_url;
}
