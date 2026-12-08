import { profilePhotoSource } from "./profile-photo";

export function ownsLecturerPhoto(path: string | null, userId: string) {
  if (!path || !path.startsWith(`${userId}/`)) return false;
  return /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp|gif)$/.test(path);
}

export function publicLecturerPhoto(profile: {
  id: string;
  user_id: string;
  photo_url: string | null;
  updated_at?: string | null | undefined;
}) {
  if (!profile.photo_url) return null;
  if (ownsLecturerPhoto(profile.photo_url, profile.user_id)) {
    const base = `/api/public/lecturer-photo/${profile.id}`;
    return profile.updated_at ? `${base}?v=${encodeURIComponent(profile.updated_at)}` : base;
  }
  return profilePhotoSource(profile.photo_url);
}
