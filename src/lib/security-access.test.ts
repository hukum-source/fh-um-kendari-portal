import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it } from "vitest";
import { recoveryRedirect } from "./recovery-redirect";
import { ownsLecturerPhoto, publicLecturerPhoto } from "./lecturer-photo-path";
import { filePayload, payloadBlob } from "./file-payload";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const photo = `${owner}/00000000-0000-4000-8000-000000000003.jpg`;

describe("Pemulihan akun", () => {
  it("hanya menerima laman pemulihan pada asal aplikasi yang sama", () => {
    expect(
      recoveryRedirect("https://portal.example/dashboard", "https://portal.example/reset-password"),
    ).toBe("https://portal.example/reset-password");
    expect(() =>
      recoveryRedirect(
        "https://portal.example/dashboard",
        "https://attacker.example/reset-password",
      ),
    ).toThrow();
    expect(() =>
      recoveryRedirect(
        "https://portal.example/dashboard",
        "https://portal.example/reset-password?redirect=evil",
      ),
    ).toThrow();
  });
});
describe("Foto dosen", () => {
  it("tidak mengizinkan path foto milik akun lain", () => {
    expect(ownsLecturerPhoto(photo, owner)).toBe(true);
    expect(ownsLecturerPhoto(photo, other)).toBe(false);
    expect(ownsLecturerPhoto(`${owner}/../other.jpg`, owner)).toBe(false);
  });
  it("memberikan alamat pemeriksaan profil, bukan tautan penyimpanan bertanda tangan", () => {
    const profile = { id: other, user_id: owner, photo_url: photo };
    expect(publicLecturerPhoto(profile)).toBe(`/api/public/lecturer-photo/${other}`);
    expect(publicLecturerPhoto({ ...profile, user_id: other })).toBeNull();
  });
});
describe("Unduhan privat", () => {
  it("mengirim isi berkas tanpa tautan akses yang dapat dipakai ulang", async () => {
    const data = await filePayload(
      new NodeBlob(["private"], { type: "text/plain" }) as unknown as Blob,
      "dokumen.txt",
    );
    expect(data).not.toHaveProperty("url");
    expect(atob(data.base64)).toBe("private");
    expect(payloadBlob(data).type).toBe("text/plain");
  });
});
