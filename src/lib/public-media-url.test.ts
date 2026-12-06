import { describe, expect, it } from 'vitest';
import { normalizePublicMediaText, normalizePublicMediaValue } from './public-media-url';

const path = 'news/3650f773-e1de-459a-9f61-7677246b68be.jpeg';
const old = `https://f87f2c3a-1035-4fb3-acbf-cc792d715133.lovableproject.com/media/${path}`;
const current = `/api/public/media/${path}`;
describe('Media publik menggunakan alamat situs yang sedang dibuka', () => {
  it('memulihkan gambar dari alamat editor lama', () => {
    expect(normalizePublicMediaText(old)).toBe(current);
  });
  it('memulihkan media dan tautan pada HTML dokumen publik', () => {
    expect(normalizePublicMediaText(`<a href="${old}"><img src="/media/${path}"></a>`)).toBe(`<a href="${current}"><img src="${current}"></a>`);
  });
  it('mencakup nilai bertingkat tanpa mengubah data non-tautan', () => {
    expect(normalizePublicMediaValue({ value: { image: old }, count: 23, empty: null })).toEqual({ value: { image: current }, count: 23, empty: null });
  });
  it('tidak mengubah domain luar atau tautan dokumen privat', () => {
    const external = `https://example.com/media/${path}`;
    expect(normalizePublicMediaText(external)).toBe(external);
    expect(normalizePublicMediaText('https://example.com/storage/v1/object/letter-templates/private.docx')).toBe('https://example.com/storage/v1/object/letter-templates/private.docx');
  });
});