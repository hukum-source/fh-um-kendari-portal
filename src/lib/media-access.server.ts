import { createPublicPortalClient } from './portal-data.server';
import { ownsLecturerPhoto } from './lecturer-photo-path';

export async function publishedMedia(path: string) {
  const client = createPublicPortalClient();
  if (!client) return false;
  const ref = `/media/${path}`;
  const results = await Promise.all([
    client.from('cms_pages').select('id').eq('status', 'published').or(`cover_image_url.ilike.%${ref}%,body.ilike.%${ref}%`).limit(1),
    client.from('news_posts').select('id').eq('status', 'published').lte('published_at', new Date().toISOString()).or(`cover_image_url.ilike.%${ref}%,body.ilike.%${ref}%`).limit(1),
    client.from('home_content_items').select('id').eq('status', 'published').lte('published_at', new Date().toISOString()).or(`media_url.ilike.%${ref}%,body.ilike.%${ref}%`).limit(1),
    client.from('banners').select('id').eq('status', 'published').lte('published_at', new Date().toISOString()).or(`starts_at.is.null,starts_at.lte.${new Date().toISOString()}`).or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`).ilike('image_url', `%${ref}%`).limit(1),
    client.from('tendik_profiles').select('id').eq('is_published', true).ilike('photo_url', `%${ref}%`).limit(1),
    client.from('portal_settings').select('value').eq('is_public', true).limit(100),
  ]);
  return results.some((result, index) => !result.error && (index === 5
    ? (result.data ?? []).some(row => JSON.stringify(row).includes(ref))
    : Boolean(result.data?.length)));
}

export async function publishedLecturerPhoto(id: string) {
  const client = createPublicPortalClient();
  if (!client) return null;
  const result = await client.from('lecturer_profiles').select('user_id,photo_url').eq('id', id).eq('status', 'published').eq('is_active', true).maybeSingle();
  const profile = result.data;
  if (result.error || !profile || !ownsLecturerPhoto(profile.photo_url, profile.user_id)) return null;
  return profile.photo_url;
}