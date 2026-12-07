export const FULL_HD_LONG_EDGE = 1920;
export const MAX_OPTIMIZED_LONG_EDGE = 2560;
export const MAX_RAW_UPLOAD_BYTES = 25 * 1024 * 1024;

const BASE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type HdImageOptions = {
  maxBytes: number;
  compressAboveBytes?: number;
  allowGif?: boolean;
  maxLongEdge?: number;
};

function isAllowedType(type: string, allowGif: boolean) {
  if (BASE_IMAGE_TYPES.includes(type as (typeof BASE_IMAGE_TYPES)[number])) return true;
  return allowGif && type === "image/gif";
}

function extensionForMime(mime: string) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  return "jpg";
}

function replaceExtension(name: string, ext: string) {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  return `${base}.${ext}`;
}

async function decodeImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  close: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Gambar tidak dapat dibaca."));
      element.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number) {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let i = 3; i < data.length; i += 4) {
      if ((data[i] ?? 255) < 255) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Preserves crisp original files that already fit within `compressAboveBytes` / `maxBytes`,
 * and automatically compresses oversized photos/logos at Full HD+ resolution using
 * high-quality resampling and WebP/JPEG encoding without visibly sacrificing sharpness.
 */
export async function prepareHdImage(file: File, options: HdImageOptions): Promise<File> {
  const allowGif = options.allowGif ?? false;
  if (!isAllowedType(file.type, allowGif)) {
    throw new Error(
      allowGif
        ? "Gunakan gambar JPG, PNG, WebP, atau GIF."
        : "Foto harus berupa JPG, PNG, atau WebP.",
    );
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error("Ukuran gambar mentah maksimal 25 MB.");
  }
  const triggerBytes = Math.min(options.maxBytes, options.compressAboveBytes ?? options.maxBytes);
  if (file.size <= triggerBytes) {
    return file;
  }
  if (file.type === "image/gif" || typeof document === "undefined") {
    if (file.size <= options.maxBytes) {
      return file;
    }
    const limitMb = Math.round(options.maxBytes / (1024 * 1024));
    throw new Error(`Ukuran gambar maksimal ${limitMb} MB.`);
  }

  const decoded = await decodeImage(file);
  try {
    const srcLongEdge = Math.max(decoded.width, decoded.height);
    if (!srcLongEdge) {
      throw new Error("Dimensi gambar tidak valid.");
    }

    const maxTargetEdge = Math.min(srcLongEdge, options.maxLongEdge ?? MAX_OPTIMIZED_LONG_EDGE);
    const candidateEdges = [
      ...new Set(
        [maxTargetEdge, Math.min(srcLongEdge, FULL_HD_LONG_EDGE)].filter((edge) => edge > 0),
      ),
    ];

    const softCompressOnly = file.size <= options.maxBytes && options.compressAboveBytes != null;
    const qualities = softCompressOnly ? [0.88, 0.84, 0.8] : [0.94, 0.9, 0.86, 0.82];

    for (const targetLongEdge of candidateEdges) {
      const scale = targetLongEdge < srcLongEdge ? targetLongEdge / srcLongEdge : 1;
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Browser tidak mendukung pemrosesan gambar.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      decoded.draw(ctx, width, height);

      const transparent =
        (file.type === "image/png" || file.type === "image/webp") &&
        hasTransparency(ctx, width, height);
      const outputMime = "image/webp";

      for (const quality of qualities) {
        let blob = await canvasToBlob(canvas, outputMime, quality);
        let actualMime = outputMime;
        if ((!blob || (blob.type && blob.type !== "image/webp")) && !transparent) {
          blob = await canvasToBlob(canvas, "image/jpeg", quality);
          actualMime = "image/jpeg";
        }
        if (blob && blob.size <= options.maxBytes) {
          if (softCompressOnly && blob.size >= file.size) {
            return file;
          }
          return new File([blob], replaceExtension(file.name, extensionForMime(actualMime)), {
            type: actualMime,
            lastModified: file.lastModified,
          });
        }
      }

      if (transparent) {
        const pngBlob = await canvasToBlob(canvas, "image/png");
        if (pngBlob && pngBlob.size <= options.maxBytes) {
          if (softCompressOnly && pngBlob.size >= file.size) {
            return file;
          }
          return new File([pngBlob], replaceExtension(file.name, "png"), {
            type: "image/png",
            lastModified: file.lastModified,
          });
        }
      }
    }

    if (softCompressOnly) {
      return file;
    }

    const limitMb = Math.round(options.maxBytes / (1024 * 1024));
    throw new Error(
      `Gambar terlalu besar untuk dioptimalkan di bawah ${limitMb} MB pada kualitas Full HD.`,
    );
  } finally {
    decoded.close();
  }
}

export async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number } | null> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) return null;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error("unreadable"));
      img.src = url;
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
