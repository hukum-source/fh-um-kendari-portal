export const homeSections = [
  "hero",
  "statistics",
  "quick_access",
  "dean_welcome",
  "program_leaders",
  "about",
  "partnerships",
  "video",
] as const;

export type HomeSection = (typeof homeSections)[number];

export const homeSectionLabels: Record<HomeSection, string> = {
  hero: "Slider utama",
  statistics: "Statistik fakultas",
  quick_access: "Akses cepat",
  dean_welcome: "Sambutan Dekan",
  program_leaders: "Pimpinan program studi",
  about: "Tentang fakultas",
  partnerships: "Kemitraan",
  video: "Video fakultas",
};

export function isBannerActive(
  banner: {
    status: string;
    published_at: string | null;
    starts_at: string | null;
    ends_at: string | null;
  },
  now: Date,
) {
  if (banner.status !== "published" || !banner.published_at) return false;
  const time = now.getTime();
  const publishedAt = Date.parse(banner.published_at);
  const startsAt = banner.starts_at ? Date.parse(banner.starts_at) : null;
  const endsAt = banner.ends_at ? Date.parse(banner.ends_at) : null;
  if (!Number.isFinite(publishedAt) || publishedAt > time) return false;
  if (startsAt !== null && (!Number.isFinite(startsAt) || startsAt > time)) return false;
  if (endsAt !== null && (!Number.isFinite(endsAt) || endsAt <= time)) return false;
  return true;
}

export function toYoutubeVideoId(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? null;
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (url.pathname === "/watch") id = url.searchParams.get("v");
      const parts = url.pathname.split("/").filter(Boolean);
      if ((parts[0] === "shorts" || parts[0] === "embed") && parts[1]) id = parts[1];
    }
    if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
    return id;
  } catch {
    return null;
  }
}

export function toYoutubeEmbedUrl(value: string | null) {
  const id = toYoutubeVideoId(value);
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

export function toYoutubeThumbnailUrl(value: string | null) {
  const id = toYoutubeVideoId(value);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

export function toYoutubeHdThumbnailUrl(value: string | null) {
  const id = toYoutubeVideoId(value);
  return id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : null;
}
