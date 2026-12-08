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
  return normalizePublicMediaText(value);
}

export function publicTendikPhoto(profile: {
  id: string;
  user_id: string | null;
  photo_url: string | null;
  updated_at?: string | null | undefined;
}): string | null {
  if (isPrivateProfilePhoto(profile.photo_url)) {
    if (!profile.user_id || !profile.photo_url.startsWith(`${profile.user_id}/`)) return null;
    const base = `/api/public/tendik-photo/${profile.id}`;
    return profile.updated_at ? `${base}?v=${encodeURIComponent(profile.updated_at)}` : base;
  }
  return profilePhotoSource(profile.photo_url);
}
