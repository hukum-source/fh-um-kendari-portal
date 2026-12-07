import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

export type TemplateField = { key: string; label: string };

/** Placeholders filled automatically from the letter record, so the form does not ask for them. */
export const autoFields: Record<string, string> = {
  nomor_surat: "Nomor surat",
  perihal: "Perihal",
  jenis_surat: "Jenis surat",
  tanggal: "Tanggal surat",
  penerima: "Nama penerima",
  identitas_penerima: "Identitas / instansi penerima",
  penandatangan: "Nama penandatangan",
  jabatan_penandatangan: "Jabatan penandatangan",
  isi_surat: "Isi / ringkasan surat",
  kode_verifikasi: "Kode verifikasi publik",
  url_verifikasi: "Tautan verifikasi publik",
};

export function humanize(key: string) {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Finds {{placeholder}} names in Word XML text (tags split across runs are joined first). */
export function extractPlaceholderKeysFromXml(xml: string): string[] {
  const text = xml.replace(/<[^>]+>/g, "");
  const keys = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*([A-Za-z0-9_.-]{1,60})\s*\}\}/g)) keys.add(m[1]!);
  return [...keys];
}

export function extractFieldsFromXml(xml: string): TemplateField[] {
  return extractPlaceholderKeysFromXml(xml)
    .filter((k) => !(k in autoFields))
    .map((key) => ({ key, label: humanize(key) }));
}

export function extractFields(buffer: ArrayBuffer): TemplateField[] {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  const all = new Map<string, TemplateField>();
  for (const p of parts)
    for (const f of extractFieldsFromXml(zip.file(p)!.asText())) all.set(f.key, f);
  return [...all.values()];
}

export function extractTemplateOverview(buffer: ArrayBuffer): {
  fields: TemplateField[];
  detectedAutoKeys: string[];
} {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  const allKeys = new Set<string>();
  for (const p of parts) {
    for (const key of extractPlaceholderKeysFromXml(zip.file(p)!.asText())) {
      allKeys.add(key);
    }
  }
  const fields: TemplateField[] = [];
  const detectedAutoKeys: string[] = [];
  for (const key of allKeys) {
    if (key in autoFields) detectedAutoKeys.push(key);
    else fields.push({ key, label: humanize(key) });
  }
  return { fields, detectedAutoKeys };
}

export function fillTemplate(buffer: ArrayBuffer, data: Record<string, string>) {
  const doc = new Docxtemplater(new PizZip(buffer), {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }) as Blob;
}
