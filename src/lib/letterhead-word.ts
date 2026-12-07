import PizZip from "pizzip";
import { supabase } from "@/integrations/supabase/client";
import { uploadContentImage } from "./content-media";

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function convertDocxPartFallback(zip: PizZip): Promise<string> {
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) return "";
  const relsMap = new Map<string, string>();
  const relsXml = zip.file("word/_rels/document.xml.rels")?.asText();
  if (relsXml) {
    const relsDoc = new DOMParser().parseFromString(relsXml, "application/xml");
    for (const rel of Array.from(relsDoc.getElementsByTagName("Relationship"))) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id && target) {
        const clean = target.startsWith("/")
          ? target.slice(1)
          : target.startsWith("word/")
            ? target
            : `word/${target.replace(/^\.\//, "")}`;
        relsMap.set(id, clean);
      }
    }
  }

  const doc = new DOMParser().parseFromString(docXml, "application/xml");
  const body = doc.getElementsByTagName("w:body")[0] ?? doc.documentElement;
  const uploadCache = new Map<string, string>();

  async function resolveImgSrc(relId: string): Promise<string | null> {
    const path = relsMap.get(relId);
    if (!path) return null;
    if (uploadCache.has(path)) return uploadCache.get(path)!;
    const entry = zip.file(path);
    if (!entry) return null;
    const bytes = entry.asUint8Array();
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    const lower = path.toLowerCase();
    const mime = lower.endsWith(".png")
      ? "image/png"
      : lower.endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const uploaded = await uploadContentImage(
      new File([copy], `kop.${ext}`, { type: mime }),
      "home",
    );
    uploadCache.set(path, uploaded);
    return uploaded;
  }

  async function renderParagraph(p: Element): Promise<string> {
    const chunks: string[] = [];
    for (const child of Array.from(p.children)) {
      if (child.tagName !== "w:r") continue;
      const rPr = child.getElementsByTagName("w:rPr")[0];
      const bold = Boolean(rPr?.getElementsByTagName("w:b").length);
      const italic = Boolean(rPr?.getElementsByTagName("w:i").length);
      let piece = "";
      for (const rc of Array.from(child.children)) {
        if (rc.tagName === "w:t") {
          piece += escapeHtmlText(rc.textContent ?? "");
        } else if (rc.tagName === "w:br") {
          piece += "<br/>";
        } else if (rc.tagName === "w:drawing" || rc.tagName === "w:pict") {
          const blip = rc.getElementsByTagName("a:blip")[0];
          const relId =
            blip?.getAttribute("r:embed") ??
            rc.getElementsByTagName("v:imagedata")[0]?.getAttribute("r:id");
          if (relId) {
            const src = await resolveImgSrc(relId);
            if (src) piece += `<img src="${escapeHtmlText(src)}" alt="" />`;
          }
        }
      }
      if (piece) {
        if (bold) piece = `<strong>${piece}</strong>`;
        if (italic) piece = `<em>${piece}</em>`;
        chunks.push(piece);
      }
    }
    const jc = p.getElementsByTagName("w:jc")[0]?.getAttribute("w:val");
    const align = jc === "center" ? "center" : jc === "right" ? "right" : undefined;
    return `<p${align ? ` style="text-align:${align}"` : ""}>${chunks.join("")}</p>`;
  }

  async function renderContainer(container: Element): Promise<string> {
    const out: string[] = [];
    for (const el of Array.from(container.children)) {
      if (el.tagName === "w:p") {
        out.push(await renderParagraph(el));
      } else if (el.tagName === "w:tbl") {
        const rows: string[] = [];
        for (const tr of Array.from(el.children).filter((c) => c.tagName === "w:tr")) {
          const cells: string[] = [];
          for (const tc of Array.from(tr.children).filter((c) => c.tagName === "w:tc")) {
            cells.push(`<td>${await renderContainer(tc)}</td>`);
          }
          rows.push(`<tr>${cells.join("")}</tr>`);
        }
        out.push(`<table>${rows.join("")}</table>`);
      }
    }
    return out.join("");
  }

  return renderContainer(body);
}

export async function importWordLetterhead(file: File, existingPath?: string) {
  if (!file.name.toLowerCase().endsWith(".docx") || file.size > 10 * 1024 * 1024)
    throw new Error("Gunakan file Word .docx, maksimal 10 MB.");
  const buffer = await file.arrayBuffer();
  const zip = new PizZip(buffer);
  if (!zip.file("word/document.xml")) throw new Error("File Word tidak dapat dibaca.");
  const header = Object.keys(zip.files)
    .filter((name) => /^word\/header\d+\.xml$/.test(name))
    .sort()[0];
  const footer = Object.keys(zip.files)
    .filter((name) => /^word\/footer\d+\.xml$/.test(name))
    .sort()[0];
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
    try {
      const mammoth = (await import("mammoth/mammoth.browser")).default;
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
    } catch {
      return convertDocxPartFallback(documentZip);
    }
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
  return { template_html, footer_html, template_name: file.name, template_path: path };
}
