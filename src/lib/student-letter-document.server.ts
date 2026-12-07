import Docxtemplater from "docxtemplater";
import { prepareDocxZipForTemplating } from "./letter-template";

export type RenderStudentLetterOptions = {
  /**
   * When true, preserves the uploaded DOCX template's exact margins, layout, kop,
   * tables, and signature positioning without overriding page margins.
   */
  preserveLayout?: boolean;
};

/**
 * Renders a DOCX template with actual data.
 * Coalesces split XML runs across document.xml, header*.xml, and footer*.xml
 * before rendering so placeholders split by Word formatting/spellcheck still populate cleanly.
 */
export function renderStudentLetter(
  buffer: ArrayBuffer,
  data: Record<string, string>,
  options?: RenderStudentLetterOptions,
) {
  const zip = prepareDocxZipForTemplating(buffer);
  const doc = new Docxtemplater(zip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  const outZip = doc.getZip();
  const document = outZip.file("word/document.xml");
  if (!document) throw new Error("Template Word tidak valid.");

  if (!options?.preserveLayout) {
    // Legacy behavior preserved for service-result.server.ts and existing tests:
    // Twips: top/left 4 cm, right/bottom 3 cm.
    const margins =
      '<w:pgMar w:top="2268" w:right="1701" w:bottom="1701" w:left="2268" w:header="720" w:footer="720" w:gutter="0"/>';
    let xml = document.asText().replace(/<w:pgMar\b[^>]*\/>/g, margins);
    xml = xml.replace(
      /<w:sectPr([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
      (full, attrs: string, body: string) =>
        body.includes("<w:pgMar") ? full : `<w:sectPr${attrs}>${body}${margins}</w:sectPr>`,
    );
    outZip.file("word/document.xml", xml);
  }

  return outZip.generate({ type: "uint8array", compression: "DEFLATE" });
}
