import { createPublicPortalClient } from "./portal-data.server";
import { isBannerActive } from "./home-content";
import { ownsLecturerPhoto } from "./lecturer-photo-path";
import { normalizePublicMediaText } from "./public-media-url";
import { listPublicPartners } from "./partners.functions";

function containsMedia(value: unknown, ref: string): boolean {
  if (typeof value === "string") return normalizePublicMediaText(value).includes(ref);
  if (Array.isArray(value)) return value.some((item) => containsMedia(item, ref));
  if (value && typeof value === "object")
    return Object.values(value).some((item) => containsMedia(item, ref));
  return false;
}

const PUBLISHED_SNAPSHOT_TTL_MS = 15_000;
let snapshotCache: { expiresAt: number; refs: unknown[] } | null = null;
let snapshotPromise: Promise<unknown[] | null> | null = null;

export function invalidatePublishedMediaSnapshot() {
  snapshotCache = null;
  snapshotPromise = null;
}

function isTestRuntime() {
  return typeof process !== "undefined" && Boolean(process.env["VITEST"]);
}

async function loadPublishedMediaSources(): Promise<unknown[] | null> {
  if (!isTestRuntime() && snapshotCache && snapshotCache.expiresAt > Date.now()) {
    return snapshotCache.refs;
  }
  if (!isTestRuntime() && snapshotPromise) {
    return snapshotPromise;
  }

  const run = async (): Promise<unknown[] | null> => {
    const client = createPublicPortalClient();
    if (!client) return null;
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

    const refs: unknown[] = [];
    for (const result of [pages, news, home, tendik]) {
      if (!result.error && result.data) refs.push(result.data);
    }
    if (!banners.error && banners.data) {
      refs.push(banners.data.filter((banner) => isBannerActive(banner, new Date(now))));
    }
    if (!settings.error && settings.data) {
      refs.push(settings.data.map((row) => row.value));
    }
    if (!partners.error && partners.partners) {
      refs.push(partners.partners);
    }

    if (!isTestRuntime()) {
      snapshotCache = { expiresAt: Date.now() + PUBLISHED_SNAPSHOT_TTL_MS, refs };
    }
    return refs;
  };

  if (isTestRuntime()) return run();
  snapshotPromise = run().finally(() => {
    snapshotPromise = null;
  });
  return snapshotPromise;
}

/**
 * Public media is served only when a currently published record references
 * the exact /media path. Compare returned values in application code rather
 * than relying on a compound PostgREST OR/ILIKE expression.
 */
export async function publishedMedia(path: string) {
  if (!/^(news|pages|inline|banners|home)\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(path)) return false;
  const refs = await loadPublishedMediaSources();
  if (!refs) return false;
  const ref = `/api/public/media/${path}`;
  return containsMedia(refs, ref);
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
