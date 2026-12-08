import { supabase } from "@/integrations/supabase/client";
import { prepareHdImage } from "./image-hd";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const WEB_TARGET_MEDIA_BYTES = 900 * 1024;

/** Uploads an image and returns its publication-checked public endpoint. */
export async function uploadContentImage(
  file: File,
  folder: "news" | "pages" | "inline" | "banners" | "home",
) {
  const ready = await prepareHdImage(file, {
    maxBytes: WEB_TARGET_MEDIA_BYTES,
    allowGif: true,
    maxLongEdge: 1920,
  });
  const ext =
    ready.type === "image/png"
      ? "png"
      : ready.type === "image/webp"
        ? "webp"
        : ready.type === "image/gif"
          ? "gif"
          : "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("content-media")
    .upload(path, ready, { contentType: ready.type });
  if (error) throw new Error("Gambar belum dapat diunggah.");
  return `${window.location.origin}/api/public/media/${path}`;
}
