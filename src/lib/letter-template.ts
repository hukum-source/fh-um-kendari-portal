import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

export type TemplateField = { key: string; label: string };

/** Placeholders filled automatically from the letter record, so the form does not ask for them. */
export const autoFields: Record<string, string> = {
  nomor_surat: "Nomor surat",
  perihal: "Perihal",
  jenis_surat: "Jenis surat",
  tanggal: "Tanggal surat",
  tanggal_surat: "Tanggal terbit surat",
  tempat_surat: "Tempat terbit surat",
  kota_surat: "Kota terbit surat",
  penerima: "Nama penerima",
  identitas_penerima: "Identitas / instansi penerima",
  penandatangan: "Nama penandatangan",
  nama_pejabat: "Nama pejabat penandatangan",
  jabatan_penandatangan: "Jabatan penandatangan",
  jabatan_pejabat: "Jabatan pejabat penandatangan",
  nip_pejabat: "NIP/NIDN/NBM pejabat",
  nidn_pejabat: "NIDN pejabat penandatangan",
  pangkat_pejabat: "Pangkat/golongan pejabat",
  tanda_tangan_pejabat: "Keterangan tanda tangan pejabat",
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

const WORD_XML_PART_RE = /^word\/(document|header\d*|footer\d*)\.xml$/;

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function encodeXmlText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function coalesceParagraphOwnRuns(
  paragraphXml: string,
  childSpans: Array<{ start: number; end: number }> = [],
): string {
  if (!paragraphXml.includes("{")) return paragraphXml;

  const isInsideChild = (index: number) =>
    childSpans.some((span) => index >= span.start && index < span.end);

  const wtMatches: Array<{
    start: number;
    end: number;
    openTag: string;
    rawInner: string;
    text: string;
  }> = [];

  const wtRegex = /(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g;
  let m: RegExpExecArray | null;
  while ((m = wtRegex.exec(paragraphXml)) !== null) {
    if (isInsideChild(m.index)) continue;
    wtMatches.push({
      start: m.index,
      end: m.index + m[0].length,
      openTag: m[1]!,
      rawInner: m[2]!,
      text: decodeXmlEntities(m[2]!),
    });
  }

  if (wtMatches.length === 0) return paragraphXml;

  let fullText = "";
  const spans: Array<{ idx: number; from: number; to: number }> = [];
  for (let i = 0; i < wtMatches.length; i++) {
    const len = wtMatches[i]!.text.length;
    spans.push({ idx: i, from: fullText.length, to: fullText.length + len });
    fullText += wtMatches[i]!.text;
  }

  if (!fullText.includes("{{")) return paragraphXml;

  const mutableTexts = wtMatches.map((w) => w.text);
  const matches = [...fullText.matchAll(/\{\{\s*([A-Za-z0-9_.-]{1,60})\s*\}\}/g)];
  if (matches.length === 0) return paragraphXml;

  let changed = false;
  // Iterate from right to left so mutating a shared <w:t> never shifts earlier match offsets.
  for (let idx = matches.length - 1; idx >= 0; idx--) {
    const match = matches[idx]!;
    const mStart = match.index ?? 0;
    const mEnd = mStart + match[0].length;
    const normalizedToken = `{{${match[1]!}}}`;

    const affected = spans.filter((s) => s.to > mStart && s.from < mEnd);
    if (affected.length === 0) continue;

    if (affected.length === 1) {
      if (match[0] !== normalizedToken) {
        const s = affected[0]!;
        const localStart = mStart - s.from;
        const localEnd = mEnd - s.from;
        const cur = mutableTexts[s.idx]!;
        mutableTexts[s.idx] = cur.slice(0, localStart) + normalizedToken + cur.slice(localEnd);
        changed = true;
      }
      continue;
    }

    changed = true;
    const first = affected[0]!;
    const last = affected[affected.length - 1]!;
    const firstLocalStart = mStart - first.from;
    const lastLocalEnd = mEnd - last.from;

    const firstPrefix = mutableTexts[first.idx]!.slice(0, firstLocalStart);
    const lastSuffix = mutableTexts[last.idx]!.slice(lastLocalEnd);

    mutableTexts[first.idx] = firstPrefix + normalizedToken;
    for (let k = 1; k < affected.length - 1; k++) {
      mutableTexts[affected[k]!.idx] = "";
    }
    mutableTexts[last.idx] = lastSuffix;
  }

  if (!changed) return paragraphXml;

  let out = "";
  let cursor = 0;
  for (let i = 0; i < wtMatches.length; i++) {
    const node = wtMatches[i]!;
    out += paragraphXml.slice(cursor, node.start);
    const nextText = mutableTexts[i]!;
    let openTag = node.openTag;
    if ((nextText.startsWith(" ") || nextText.endsWith(" ")) && !openTag.includes("xml:space")) {
      openTag = openTag.replace(/<w:t\b/, '<w:t xml:space="preserve"');
    }
    out += `${openTag}${encodeXmlText(nextText)}</w:t>`;
    cursor = node.end;
  }
  out += paragraphXml.slice(cursor);
  return out;
}

/**
 * Normalizes split Word XML runs inside each <w:p> so that placeholders like
 * `{{nama_mahasiswa}}` split across `<w:r><w:t>` elements or interrupted by
 * `<w:proofErr/>` are coalesced cleanly into a single `<w:t>` node while
 * preserving the surrounding run styling (`<w:rPr>`).
 */
export function coalesceSplitPlaceholdersInXml(xml: string): string {
  const cleaned = xml.replace(/<w:proofErr\b[^>]*\/?>/g, "");
  if (!cleaned.includes("{")) return cleaned;

  type ParagraphNode = {
    start: number;
    end: number;
    children: ParagraphNode[];
  };

  const roots: ParagraphNode[] = [];
  const stack: ParagraphNode[] = [];
  const pTagRe = /<w:p(?:\s[^>]*?)?(?<!\/)>|<\/w:p>/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = pTagRe.exec(cleaned)) !== null) {
    if (tagMatch[0].startsWith("</")) {
      const open = stack.pop();
      if (open) {
        open.end = tagMatch.index + tagMatch[0].length;
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(open);
        else roots.push(open);
      }
    } else {
      stack.push({ start: tagMatch.index, end: tagMatch.index, children: [] });
    }
  }

  if (roots.length === 0) return cleaned;

  const transformNode = (node: ParagraphNode): string => {
    const raw = cleaned.slice(node.start, node.end);
    if (node.children.length === 0) {
      return coalesceParagraphOwnRuns(raw);
    }
    // Transform direct child <w:p> elements first and track their new relative spans
    let rebuilt = "";
    let cursor = node.start;
    const newChildSpans: Array<{ start: number; end: number }> = [];
    for (const child of node.children) {
      rebuilt += cleaned.slice(cursor, child.start);
      const childOut = transformNode(child);
      const relStart = rebuilt.length;
      rebuilt += childOut;
      newChildSpans.push({ start: relStart, end: rebuilt.length });
      cursor = child.end;
    }
    rebuilt += cleaned.slice(cursor, node.end);
    return coalesceParagraphOwnRuns(rebuilt, newChildSpans);
  };

  let out = "";
  let cursor = 0;
  for (const root of roots) {
    out += cleaned.slice(cursor, root.start);
    out += transformNode(root);
    cursor = root.end;
  }
  out += cleaned.slice(cursor);
  return out;
}

export function prepareDocxZipForTemplating(buffer: ArrayBuffer): PizZip {
  const zip = new PizZip(buffer);
  for (const name of Object.keys(zip.files)) {
    if (!WORD_XML_PART_RE.test(name)) continue;
    const file = zip.file(name);
    if (!file) continue;
    const xml = file.asText();
    const normalized = coalesceSplitPlaceholdersInXml(xml);
    if (normalized !== xml) {
      zip.file(name, normalized);
    }
  }
  return zip;
}

export function extractAllPlaceholderKeys(buffer: ArrayBuffer): string[] {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) => WORD_XML_PART_RE.test(n));
  const keys = new Set<string>();
  for (const p of parts) {
    const file = zip.file(p);
    if (!file) continue;
    for (const key of extractPlaceholderKeysFromXml(file.asText())) {
      keys.add(key);
    }
  }
  return [...keys];
}

export function extractFields(buffer: ArrayBuffer): TemplateField[] {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) => WORD_XML_PART_RE.test(n));
  const all = new Map<string, TemplateField>();
  for (const p of parts)
    for (const f of extractFieldsFromXml(zip.file(p)!.asText())) all.set(f.key, f);
  return [...all.values()];
}

export function extractTemplateOverview(buffer: ArrayBuffer): {
  fields: TemplateField[];
  detectedAutoKeys: string[];
} {
  const allKeys = extractAllPlaceholderKeys(buffer);
  const fields: TemplateField[] = [];
  const detectedAutoKeys: string[] = [];
  for (const key of allKeys) {
    if (key in autoFields) detectedAutoKeys.push(key);
    else fields.push({ key, label: humanize(key) });
  }
  return { fields, detectedAutoKeys };
}

export function fillTemplate(buffer: ArrayBuffer, data: Record<string, string>) {
  const zip = prepareDocxZipForTemplating(buffer);
  const doc = new Docxtemplater(zip, {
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
