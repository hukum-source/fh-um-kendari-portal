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

/**
 * Public media is served only when a currently published record references
 * the exact /media path. Compare returned values in application code rather
 * than relying on a compound PostgREST OR/ILIKE expression.
 */
export async function publishedMedia(path: string) {
  if (!/^(news|pages|inline|banners|home)\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(path)) return false;
  const client = createPublicPortalClient();
  if (!client) return false;
  const ref = `/api/public/media/${path}`;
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

  const referenced = [pages, news, home, tendik].some(
    (result) => !result.error && (result.data ?? []).some((row) => containsMedia(row, ref)),
  );
  const activeBannerReferences =
    !banners.error &&
    (banners.data ?? []).some(
      (banner) => isBannerActive(banner, new Date(now)) && containsMedia(banner, ref),
    );
  const publicSettingReferences =
    !settings.error && (settings.data ?? []).some((row) => containsMedia(row.value, ref));
  const activePartnerReferences =
    !partners.error && partners.partners.some((row) => containsMedia(row, ref));
  return referenced || activeBannerReferences || publicSettingReferences || activePartnerReferences;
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
