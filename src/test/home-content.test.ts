import { describe, expect, it } from "vitest";
import { isBannerActive, toYoutubeEmbedUrl, toYoutubeThumbnailUrl } from "@/lib/home-content";

const now = new Date("2026-12-04T13:52:00.000Z");
const published = {
  status: "published",
  published_at: "2026-12-01T00:00:00.000Z",
  starts_at: null,
  ends_at: null,
};

describe("Jadwal banner WITA", () => {
  it("menampilkan banner ketika waktu tayang sudah dimulai", () => {
    expect(isBannerActive({ ...published, starts_at: "2026-12-04T13:00:00.000Z" }, now)).toBe(true);
  });

  it("menyembunyikan banner sebelum jadwal mulai", () => {
    expect(isBannerActive({ ...published, starts_at: "2026-12-04T14:00:00.000Z" }, now)).toBe(
      false,
    );
  });

  it("menyembunyikan banner tepat saat jadwal berakhir", () => {
    expect(isBannerActive({ ...published, ends_at: "2026-12-04T13:52:00.000Z" }, now)).toBe(false);
  });

  it("tidak menampilkan draf meskipun jadwalnya aktif", () => {
    expect(isBannerActive({ ...published, status: "draft" }, now)).toBe(false);
  });
});

describe("Video fakultas", () => {
  it("mengubah tautan YouTube menjadi sematan privat", () => {
    expect(toYoutubeEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
  });

  it("menolak tautan yang bukan YouTube", () => {
    expect(toYoutubeEmbedUrl("https://example.com/video")).toBeNull();
  });

  it("membuat gambar kecil dari video YouTube yang valid", () => {
    expect(toYoutubeThumbnailUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
  });
});
