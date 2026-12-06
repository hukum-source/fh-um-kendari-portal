import { supabase } from "@/integrations/supabase/client";

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;
const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Uploads an image and returns its publication-checked public endpoint. */
export async function uploadContentImage(
  file: File,
  folder: "news" | "pages" | "inline" | "banners" | "home",
) {
  if (!allowed.includes(file.type)) throw new Error("Gunakan gambar JPG, PNG, WebP, atau GIF.");
  if (file.size > MAX_MEDIA_BYTES) throw new Error("Ukuran gambar maksimal 5 MB.");
  const ext =
    file.name
      .split(".")
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("content-media")
    .upload(path, file, { contentType: file.type });
  if (error) throw new Error("Gambar belum dapat diunggah.");
  return `${window.location.origin}/api/public/media/${path}`;
}
