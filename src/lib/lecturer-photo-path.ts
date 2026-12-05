export function ownsLecturerPhoto(path: string | null, userId: string) {
  if (!path || !path.startsWith(`${userId}/`)) return false;
  return /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp|gif)$/.test(path);
}

export function publicLecturerPhoto(profile: { id: string; user_id: string; photo_url: string | null }) {
  if (!profile.photo_url) return null;
  if (profile.photo_url.startsWith('https://')) return profile.photo_url;
  return ownsLecturerPhoto(profile.photo_url, profile.user_id) ? `/api/public/lecturer-photo/${profile.id}` : null;
}