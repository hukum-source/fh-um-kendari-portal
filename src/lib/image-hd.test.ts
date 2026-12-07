import { describe, expect, it } from "vitest";
import { FULL_HD_LONG_EDGE, prepareHdImage } from "./image-hd";

describe("prepareHdImage", () => {
  it("mempertahankan berkas asli tanpa kompresi ulang jika masih di bawah batas ukuran", async () => {
    const file = new File([new Uint8Array(1024)], "banner.png", { type: "image/png" });
    const result = await prepareHdImage(file, { maxBytes: 5 * 1024 * 1024, allowGif: true });
    expect(result).toBe(file);
    expect(FULL_HD_LONG_EDGE).toBe(1920);
  });

  it("menolak jenis berkas di luar format gambar yang diizinkan", async () => {
    const file = new File([new Uint8Array(64)], "dokumen.pdf", { type: "application/pdf" });
    await expect(prepareHdImage(file, { maxBytes: 5 * 1024 * 1024 })).rejects.toThrow(
      /JPG, PNG, atau WebP/i,
    );
  });

  it("menolak berkas mentah di atas 25 MB", async () => {
    const big = new File([new Uint8Array(16)], "huge.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 26 * 1024 * 1024 });
    await expect(prepareHdImage(big, { maxBytes: 5 * 1024 * 1024 })).rejects.toThrow(/25 MB/i);
  });
});
