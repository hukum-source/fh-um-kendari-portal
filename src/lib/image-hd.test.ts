import { describe, expect, it, vi } from "vitest";
import { FULL_HD_LONG_EDGE, prepareHdImage } from "./image-hd";

describe("prepareHdImage", () => {
  it("mempertahankan berkas asli tanpa kompresi ulang jika masih di bawah batas ukuran", async () => {
    const file = new File([new Uint8Array(1024)], "banner.png", { type: "image/png" });
    const result = await prepareHdImage(file, { maxBytes: 5 * 1024 * 1024, allowGif: true });
    expect(result).toBe(file);
    expect(FULL_HD_LONG_EDGE).toBe(1920);
  });

  it("mempertahankan berkas di bawah ambang compressAboveBytes tanpa mengubah kualitas", async () => {
    const file = new File([new Uint8Array(200 * 1024)], "foto.jpg", { type: "image/jpeg" });
    const result = await prepareHdImage(file, {
      maxBytes: 5 * 1024 * 1024,
      compressAboveBytes: 450 * 1024,
    });
    expect(result).toBe(file);
  });

  it("mengompres berkas di atas compressAboveBytes menjadi WebP bila menghasilkan ukuran lebih kecil", async () => {
    const bigBytes = new Uint8Array(700 * 1024);
    const file = new File([bigBytes], "berita.png", { type: "image/png" });
    const compressedBlob = new Blob([new Uint8Array(180 * 1024)], { type: "image/webp" });
    const origCreateImageBitmap = globalThis.createImageBitmap;
    const origCreateElement = document.createElement.bind(document);

    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 2400,
      height: 1600,
      close: vi.fn(),
    }) as unknown as typeof createImageBitmap;
    const spyCreateElement = vi.spyOn(document, "createElement").mockImplementation(((
      tag: string,
    ) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            imageSmoothingEnabled: false,
            imageSmoothingQuality: "low",
            drawImage: vi.fn(),
            getImageData: () => ({ data: new Uint8ClampedArray([255, 255, 255, 255]) }),
          }),
          toBlob: (cb: (b: Blob | null) => void) => cb(compressedBlob),
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    }) as typeof document.createElement);

    try {
      const result = await prepareHdImage(file, {
        maxBytes: 5 * 1024 * 1024,
        compressAboveBytes: 450 * 1024,
        maxLongEdge: 1920,
      });
      expect(result.type).toBe("image/webp");
      expect(result.name).toBe("berita.webp");
      expect(result.size).toBe(compressedBlob.size);
    } finally {
      spyCreateElement.mockRestore();
      globalThis.createImageBitmap = origCreateImageBitmap;
    }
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
