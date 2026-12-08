import PizZip from "pizzip";
import { supabase } from "@/integrations/supabase/client";
import { uploadContentImage } from "./content-media";
import { detectDocxOrientation } from "./letterhead";

function hasVisiblePartContent(xml: string | undefined): boolean {
  if (!xml) return false;
  if (/<(?:w:drawing|w:pict|a:blip|v:imagedata)\b/i.test(xml)) return true;
  return (
    xml
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim().length > 0
  );
}

export async function importWordLetterhead(file: File, existingPath?: string) {
  if (!file.name.toLowerCase().endsWith(".docx") || file.size > 10 * 1024 * 1024)
    throw new Error("Gunakan file Word .docx, maksimal 10 MB.");
  const buffer = await file.arrayBuffer();
  const zip = new PizZip(buffer);
  if (!zip.file("word/document.xml")) throw new Error("File Word tidak dapat dibaca.");
  const detected_orientation = detectDocxOrientation(zip);
  const header = Object.keys(zip.files)
    .filter((name) => /^word\/header\d+\.xml$/.test(name))
    .sort()
    .find((name) => hasVisiblePartContent(zip.file(name)?.asText()));
  const footer = Object.keys(zip.files)
    .filter((name) => /^word\/footer\d+\.xml$/.test(name))
    .sort()
    .find((name) => hasVisiblePartContent(zip.file(name)?.asText()));
  const mammoth = (await import("mammoth/mammoth.browser")).default;
  async function convertPart(name?: string) {
    const documentZip = new PizZip(buffer);
    const part = name ? documentZip.file(name) : null;
    if (part) {
      const xml = part
        .asText()
        .replace(/<w:(?:hdr|ftr)\b([^>]*)>/, "<w:document$1><w:body>")
        .replace(/<\/w:(?:hdr|ftr)>/, "</w:body></w:document>");
      documentZip.file("word/document.xml", xml);
      const rels = documentZip.file(`word/_rels/${name?.split("/").pop()}.rels`);
      documentZip.file(
        "word/_rels/document.xml.rels",
        rels?.asText() ??
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
      );
    }
    const result = await mammoth.convertToHtml(
      { arrayBuffer: documentZip.generate({ type: "arraybuffer" }) },
      {
        externalFileAccess: false,
        convertImage: mammoth.images.imgElement(async (image) => {
          const bytes = await image.readAsArrayBuffer();
          const extension =
            image.contentType === "image/png"
              ? "png"
              : image.contentType === "image/jpeg"
                ? "jpg"
                : "webp";
          return {
            src: await uploadContentImage(
              new File([bytes], `kop.${extension}`, { type: image.contentType }),
              "home",
            ),
          };
        }),
      },
    );
    return result.value;
  }
  const template_html = await convertPart(header);
  const footer_html = footer ? await convertPart(footer) : "";
  if (!template_html.trim()) throw new Error("Kop tidak ditemukan dalam file Word.");
  const path = existingPath || `${crypto.randomUUID()}.docx`;
  if (!existingPath) {
    const { error } = await supabase.storage.from("letter-templates").upload(path, file, {
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    if (error) throw new Error("Template Word belum dapat diunggah.");
  }
  return {
    template_html,
    footer_html,
    template_name: file.name,
    template_path: path,
    detected_orientation,
  };
}
