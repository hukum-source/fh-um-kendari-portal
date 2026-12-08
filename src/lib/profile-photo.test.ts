import { describe, expect, it, vi } from "vitest";
import { isPrivateProfilePhoto, profilePhotoSource, publicTendikPhoto } from "./profile-photo";
const user = "00000000-0000-4000-8000-000000000001";
const path = `${user}/00000000-0000-4000-8000-000000000002.png`;
describe("foto akun dan direktori bersama", () => {
  it("foto akun dari host preview lama memakai penyimpanan situs aktif", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://current-storage.example.com");
    try {
      expect(profilePhotoSource(`https://id-preview--f87f2c3a-1035-4fb3-acbf-cc792d715133.lovable.app/storage/v1/object/public/profile-photos/${user}/avatar-123.png`)).toBe(
        `https://current-storage.example.com/storage/v1/object/public/profile-photos/${user}/avatar-123.png`,
      );
      expect(profilePhotoSource("blob:https://example.com/preview")).toBe("blob:https://example.com/preview");
      expect(profilePhotoSource(`https://other.example.com/storage/v1/object/public/profile-photos/${user}/avatar-123.png`)).toBe(
        `https://other.example.com/storage/v1/object/public/profile-photos/${user}/avatar-123.png`,
      );
    } finally { vi.unstubAllEnvs(); }
  });
  it("foto dosen privat tidak menjadi tautan bucket publik", () => {
    expect(isPrivateProfilePhoto(path)).toBe(true);
    expect(profilePhotoSource(path)).toBeNull();
  });
  it("tendik memakai jalur yang memeriksa penerbitan untuk foto privat milik akun yang sama", () => {
    expect(publicTendikPhoto({ id: "profil", user_id: user, photo_url: path })).toBe(
      "/api/public/tendik-photo/profil",
    );
    expect(publicTendikPhoto({ id: "profil", user_id: "akun-lain", photo_url: path })).toBeNull();
  });
  it("foto akun dan foto konten tetap ditampilkan tanpa pemindahan berkas", () => {
    expect(profilePhotoSource("https://example.com/avatar.png")).toBe(
      "https://example.com/avatar.png",
    );
    expect(profilePhotoSource("/media/home/00000000-0000-4000-8000-000000000002.png")).toBe(
      "/api/public/media/home/00000000-0000-4000-8000-000000000002.png",
    );
  });
});
