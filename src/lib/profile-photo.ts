import { normalizePublicMediaText } from "./public-media-url";

/** Legacy lecturer uploads remain private storage paths, never public bucket URLs. */
export function isPrivateProfilePhoto(value: string | null | undefined): value is string {
  return (
    typeof value === "string" &&
    /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp|gif)$/.test(value)
  );
}

export function profilePhotoSource(value: string | null | undefined): string | null {
  if (!value || isPrivateProfilePhoto(value)) return null;
  const base = import.meta.env["VITE_SUPABASE_URL"];
  if (base) {
    try {
      const source = new URL(value, base);
      const current = new URL(base);
      const portalHosts = new Set([
        "f87f2c3a-1035-4fb3-acbf-cc792d715133.lovableproject.com",
        "id-preview--f87f2c3a-1035-4fb3-acbf-cc792d715133.lovable.app",
        "kendari-law-hub.lovable.app",
      ]);
      if ((source.host === current.host || portalHosts.has(source.host)) &&
        /^\/storage\/v1\/object\/public\/profile-photos\/[a-f0-9-]{36}\/[^/]+$/.test(source.pathname)) {
        return new URL(source.pathname, current).href;
      }
    } catch {
      // Blob previews and external images keep their original sources.
    }
  }
  return normalizePublicMediaText(value);
}

export function publicTendikPhoto(profile: {
  id: string;
  user_id: string | null;
  photo_url: string | null;
}): string | null {
  if (isPrivateProfilePhoto(profile.photo_url)) {
    return profile.user_id && profile.photo_url.startsWith(`${profile.user_id}/`)
      ? `/api/public/tendik-photo/${profile.id}`
      : null;
  }
  return profilePhotoSource(profile.photo_url);
}
