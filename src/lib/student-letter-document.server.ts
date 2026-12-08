import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

/** Preserve the approved Word layout and kop; enforce portal paper margins. */
export function renderStudentLetter(buffer: ArrayBuffer, data: Record<string, string>) {
  const doc = new Docxtemplater(new PizZip(buffer), {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  const zip = doc.getZip();
  const document = zip.file("word/document.xml");
  if (!document) throw new Error("Template Word tidak valid.");
  // Twips: top/left 4 cm, right/bottom 3 cm.
  const margins =
    '<w:pgMar w:top="2268" w:right="1701" w:bottom="1701" w:left="2268" w:header="720" w:footer="720" w:gutter="0"/>';
  let xml = document.asText().replace(/<w:pgMar\b[^>]*\/>/g, margins);
  xml = xml.replace(
    /<w:sectPr([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
    (full, attrs: string, body: string) =>
      body.includes("<w:pgMar") ? full : `<w:sectPr${attrs}>${body}${margins}</w:sectPr>`,
  );
  zip.file("word/document.xml", xml);
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}
