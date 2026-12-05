import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));
vi.mock('./portal-data.server', () => ({ createPublicPortalClient: () => ({ from: (name: string) => {
  let rows = [...(state.tables[name] ?? [])];
  const query = {
    select: () => query,
    eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return query; },
    lte: (key: string, value: string) => { rows = rows.filter(row => typeof row[key] === 'string' && String(row[key]) <= value); return query; },
    ilike: (key: string, value: string) => { rows = rows.filter(row => String(row[key] ?? '').includes(value.replaceAll('%', ''))); return query; },
    or: (expression: string) => {
      rows = rows.filter(row => expression.split(',').some(part => {
        const match = /^(\w+)\.(ilike|is|lte|gte)\.(.+)$/.exec(part);
        if (!match) return false;
        const [, key, op, value] = match;
        if (!key || !value) return false;
        if (op === 'is') return row[key] == null;
        if (op === 'ilike') return String(row[key] ?? '').includes(value.replaceAll('%', ''));
        return typeof row[key] === 'string' && (op === 'lte' ? String(row[key]) <= value : String(row[key]) >= value);
      }));
      return query;
    },
    limit: async () => ({ data: rows, error: null }),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
  };
  return query;
} }) }));
import { publishedMedia, publishedLecturerPhoto } from './media-access.server';

const id = '00000000-0000-4000-8000-000000000001';
const owner = '00000000-0000-4000-8000-000000000002';
const path = `news/${id}.jpg`;
beforeEach(() => { state.tables = {}; });
describe('Media publik mengikuti izin publikasi terbaru', () => {
  it('menolak gambar draf, membuka yang terbit, lalu menolak ketika ditarik', async () => {
    const row = { id, status: 'draft', cover_image_url: `/media/${path}`, published_at: '2020-01-01T00:00:00Z' };
    state.tables['news_posts'] = [row];
    expect(await publishedMedia(path)).toBe(false);
    row.status = 'published';
    expect(await publishedMedia(path)).toBe(true);
    row.status = 'draft';
    expect(await publishedMedia(path)).toBe(false);
  });
  it('menolak gambar berita yang belum waktunya terbit', async () => {
    state.tables['news_posts'] = [{ status: 'published', cover_image_url: `/media/${path}`, published_at: '2999-01-01T00:00:00Z' }];
    expect(await publishedMedia(path)).toBe(false);
  });
  it('foto hanya tersedia untuk profil terbit aktif dan path pemiliknya', async () => {
    const photo = `${owner}/${id}.jpg`;
    const row = { id, user_id: owner, photo_url: photo, status: 'published', is_active: true };
    state.tables['lecturer_profiles'] = [row];
    expect(await publishedLecturerPhoto(id)).toBe(photo);
    row.is_active = false;
    expect(await publishedLecturerPhoto(id)).toBeNull();
    row.is_active = true;
    row.photo_url = `${id}/${id}.jpg`;
    expect(await publishedLecturerPhoto(id)).toBeNull();
  });
});