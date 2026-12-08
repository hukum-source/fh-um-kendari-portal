import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>> }));
vi.mock("./partners.functions", () => ({
  listPublicPartners: async () => ({
    partners: (state.tables["partners"] ?? []).filter((row) => row["status"] === "active"),
    error: null,
  }),
}));
vi.mock("./portal-data.server", () => ({
  createPublicPortalClient: () => ({
    from: (name: string) => {
      let rows = [...(state.tables[name] ?? [])];
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          rows = rows.filter((row) => row[key] === value);
          return query;
        },
        lte: (key: string, value: string) => {
          rows = rows.filter((row) => typeof row[key] === "string" && String(row[key]) <= value);
          return query;
        },
        ilike: (key: string, value: string) => {
          rows = rows.filter((row) => String(row[key] ?? "").includes(value.replaceAll("%", "")));
          return query;
        },
        or: (expression: string) => {
          rows = rows.filter((row) =>
            expression.split(",").some((part) => {
              const match = /^(\w+)\.(ilike|is|lte|gte)\.(.+)$/.exec(part);
              if (!match) return false;
              const [, key, op, value] = match;
              if (!key || !value) return false;
              if (op === "is") return row[key] == null;
              if (op === "ilike") return String(row[key] ?? "").includes(value.replaceAll("%", ""));
              return (
                typeof row[key] === "string" &&
                (op === "lte" ? String(row[key]) <= value : String(row[key]) >= value)
              );
            }),
          );
          return query;
        },
        limit: async () => ({ data: rows, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      };
      return query;
    },
  }),
}));
import {
  invalidatePublishedMediaSnapshot,
  publishedMedia,
  publishedLecturerPhoto,
  publishedTendikPhoto,
} from "./media-access.server";

const id = "00000000-0000-4000-8000-000000000001";
const owner = "00000000-0000-4000-8000-000000000002";
const path = `news/${id}.jpg`;
beforeEach(() => {
  state.tables = {};
});
describe("Media publik mengikuti izin publikasi terbaru", () => {
  it("foto tendik privat hanya terbuka saat terbit dan milik akun yang terhubung", async () => {
    const photo = `${owner}/${id}.jpg`;
    const row = { id, user_id: owner, photo_url: photo, is_published: false };
    state.tables["tendik_profiles"] = [row];
    expect(await publishedTendikPhoto(id)).toBeNull();
    row.is_published = true;
    expect(await publishedTendikPhoto(id)).toBe(photo);
    row.user_id = id;
    expect(await publishedTendikPhoto(id)).toBeNull();
  });
  it("membuka logo identitas tersimpan dan menutup logo yang telah diganti", async () => {
    const logoPath = `home/${id}.png`;
    const identity = { logo_url: `/api/public/media/${logoPath}` };
    state.tables["portal_settings"] = [{ is_public: true, value: identity }];
    expect(await publishedMedia(logoPath)).toBe(true);
    identity.logo_url = "";
    expect(await publishedMedia(logoPath)).toBe(false);
  });
  it("menolak gambar draf, membuka yang terbit, lalu menolak ketika ditarik", async () => {
    const row = {
      id,
      status: "draft",
      cover_image_url: `/media/${path}`,
      published_at: "2020-01-01T00:00:00Z",
    };
    state.tables["news_posts"] = [row];
    expect(await publishedMedia(path)).toBe(false);
    row.status = "published";
    expect(await publishedMedia(path)).toBe(true);
    row.status = "draft";
    expect(await publishedMedia(path)).toBe(false);
  });
  it("menolak gambar berita yang belum waktunya terbit", async () => {
    state.tables["news_posts"] = [
      {
        status: "published",
        cover_image_url: `/media/${path}`,
        published_at: "2999-01-01T00:00:00Z",
      },
    ];
    expect(await publishedMedia(path)).toBe(false);
  });
  it("membuka media terbit dari alamat editor lama dan alamat publik baru", async () => {
    const row = {
      status: "published",
      published_at: "2020-01-01T00:00:00Z",
      cover_image_url: `https://f87f2c3a-1035-4fb3-acbf-cc792d715133.lovableproject.com/media/${path}`,
    };
    state.tables["news_posts"] = [row];
    expect(await publishedMedia(path)).toBe(true);
    row.cover_image_url = `/api/public/media/${path}`;
    expect(await publishedMedia(path)).toBe(true);
    row.status = "draft";
    expect(await publishedMedia(path)).toBe(false);
  });
  it("tidak membuka template atau hasil mahasiswa melalui alamat media publik", async () => {
    expect(await publishedMedia(`letter-templates/${id}.docx`)).toBe(false);
    expect(await publishedMedia(`../news/${id}.jpg`)).toBe(false);
  });
  it("membuka logo dan tautan media mitra aktif saja", async () => {
    const row = { status: "active", logo_url: `/media/${path}` };
    state.tables["partners"] = [row];
    expect(await publishedMedia(path)).toBe(true);
    row.status = "inactive";
    expect(await publishedMedia(path)).toBe(false);
  });
  it("foto hanya tersedia untuk profil terbit aktif dan path pemiliknya", async () => {
    const photo = `${owner}/${id}.jpg`;
    const row = { id, user_id: owner, photo_url: photo, status: "published", is_active: true };
    state.tables["lecturer_profiles"] = [row];
    expect(await publishedLecturerPhoto(id)).toBe(photo);
    row.is_active = false;
    expect(await publishedLecturerPhoto(id)).toBeNull();
    row.is_active = true;
    row.photo_url = `${id}/${id}.jpg`;
    expect(await publishedLecturerPhoto(id)).toBeNull();
  });
  it("membersihkan cache snapshot media publik saat invalidatePublishedMediaSnapshot dipanggil", async () => {
    const row = {
      id,
      status: "published",
      cover_image_url: `/media/${path}`,
      published_at: "2020-01-01T00:00:00Z",
    };
    state.tables["news_posts"] = [row];
    expect(await publishedMedia(path)).toBe(true);
    row.status = "draft";
    invalidatePublishedMediaSnapshot();
    expect(await publishedMedia(path)).toBe(false);
  });
});
