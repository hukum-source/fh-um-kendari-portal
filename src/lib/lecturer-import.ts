import PizZip from "pizzip";
import { getLecturerCategory, type LecturerCategory } from "@/lib/lecturer";
import { normalizeLink } from "@/lib/link-normalize";
import { workbook } from "@/lib/report-workbook";

export const MAX_IMPORT_ROWS = 200;

export type ImportedAcademicRow = {
  rowNumber: number;
  title: string;
  year: number | null;
  details: Record<string, string>;
  public_url: string | null;
  errors: string[];
};

export type ParsedSheet = {
  name: string;
  headers: string[];
  rows: ImportedAcademicRow[];
};

export type AcademicImportParseResult = {
  sheets: ParsedSheet[];
  selectedSheet: string;
};

type ColumnRole =
  | { kind: "title" }
  | { kind: "year" }
  | { kind: "url" }
  | { kind: "detail"; key: string }
  | { kind: "ignore" };

const FIELD_ALIASES: Record<string, string[]> = {
  role: ["peran", "peran dosen", "peran penulis", "role", "posisi"],
  funding: ["pendanaan", "sumber pendanaan", "skema", "skema pendanaan", "funding"],
  activity_status: ["status", "status penelitian", "status kegiatan", "activity status"],
  partner: ["mitra", "sasaran", "mitra atau sasaran", "partner"],
  location: ["lokasi", "lokasi atau negara", "negara", "tempat", "location"],
  output: ["luaran", "output", "hasil"],
  book_type: ["jenis buku", "kategori buku", "book type"],
  publisher: ["penerbit", "publisher"],
  isbn: ["isbn"],
  journal_name: ["nama jurnal", "jurnal", "journal", "journal name"],
  volume: ["volume", "vol"],
  issue: ["nomor", "issue"],
  indexing: ["indeksasi", "peringkat", "indeksasi atau peringkat", "sinta", "scopus", "indexing"],
  award_category: ["kategori", "kategori penghargaan", "award category"],
  level: ["tingkat", "level", "skala"],
  issuer: ["lembaga", "lembaga pemberi", "lembaga penerbit", "penyelenggara", "issuer"],
  competency: ["kompetensi", "bidang kompetensi", "competency"],
  validity: ["masa berlaku", "berlaku", "validity"],
  ip_type: ["jenis hki", "jenis", "ip type"],
  registration_number: [
    "nomor permohonan",
    "nomor pencatatan",
    "no pendaftaran",
    "no pencatatan",
    "registration number",
  ],
  related_research: ["penelitian terkait", "related research"],
  activity_type: ["jenis kegiatan", "activity type"],
  institution: ["institusi", "institusi penyelenggara", "lembaga", "institution"],
  field: ["bidang", "bidang studi", "field"],
  period: ["periode", "waktu", "period"],
  completion_status: ["status penyelesaian", "status", "completion status"],
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\((?:wajib|opsional|https)\)/gi, " ")
    .replace(/[*[\]]/g, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildColumnMapper(category: LecturerCategory) {
  const definition = getLecturerCategory(category);
  const exactMap = new Map<string, ColumnRole>();

  const titleAliases = [
    definition.titleLabel,
    "judul",
    "judul penelitian",
    "judul pengabdian",
    "judul buku",
    "judul artikel",
    "nama penghargaan",
    "nama sertifikasi",
    "judul invensi atau karya",
    "judul invensi",
    "nama program",
    "title",
    "nama",
  ];
  for (const alias of titleAliases) {
    exactMap.set(normalizeHeader(alias), { kind: "title" });
  }

  for (const alias of ["tahun", "year", "thn"]) {
    exactMap.set(normalizeHeader(alias), { kind: "year" });
  }

  const urlAliases = [
    definition.urlLabel,
    "tautan",
    "tautan hasil",
    "tautan luaran",
    "doi atau tautan",
    "doi",
    "url",
    "public url",
    "link",
    "link publik",
  ];
  for (const alias of urlAliases) {
    exactMap.set(normalizeHeader(alias), { kind: "url" });
  }

  for (const alias of ["no", "no.", "no urut", "nomor urut", "#"]) {
    exactMap.set(normalizeHeader(alias), { kind: "ignore" });
  }

  for (const field of definition.fields) {
    exactMap.set(normalizeHeader(field.label), { kind: "detail", key: field.key });
    exactMap.set(normalizeHeader(field.key), { kind: "detail", key: field.key });
    const aliases = FIELD_ALIASES[field.key] ?? [];
    for (const alias of aliases) {
      if (!exactMap.has(normalizeHeader(alias))) {
        exactMap.set(normalizeHeader(alias), { kind: "detail", key: field.key });
      }
    }
  }

  return (header: string): ColumnRole => {
    const normalized = normalizeHeader(header);
    if (!normalized) return { kind: "ignore" };
    return exactMap.get(normalized) ?? { kind: "ignore" };
  };
}

function detectCsvDelimiter(text: string): string {
  const clean = text.replace(/^\uFEFF/, "");
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (clean[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    if (!inQuotes) {
      if (ch === ",") commas++;
      else if (ch === ";") semicolons++;
      else if (ch === "\t") tabs++;
    }
  }
  if (tabs > commas && tabs > semicolons) return "\t";
  if (semicolons > commas) return ";";
  return ",";
}

export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  if (!text.trim()) return [];
  const delimiter = detectCsvDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

function columnLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (!letters) return -1;
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseXmlDocument(xml: string): Document {
  if (typeof DOMParser === "undefined") {
    throw new Error("Lingkungan browser tidak mendukung pembacaan XML spreadsheet.");
  }
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("Berkas Excel tidak valid atau rusak.");
  }
  return doc;
}

function readSharedStrings(zip: PizZip): string[] {
  const entry = zip.file("xl/sharedStrings.xml");
  if (!entry) return [];
  const doc = parseXmlDocument(entry.asText());
  const items = Array.from(doc.getElementsByTagName("si"));
  return items.map((si) => {
    const texts = Array.from(si.getElementsByTagName("t"));
    return texts.map((node) => node.textContent ?? "").join("");
  });
}

function readWorkbookSheets(zip: PizZip): Array<{ name: string; path: string }> {
  const workbookFile = zip.file("xl/workbook.xml");
  if (!workbookFile) {
    const fallback = zip.file("xl/worksheets/sheet1.xml");
    if (!fallback) throw new Error("Berkas Excel tidak memiliki lembar kerja.");
    return [{ name: "Sheet1", path: "xl/worksheets/sheet1.xml" }];
  }

  const relsMap = new Map<string, string>();
  const relsFile = zip.file("xl/_rels/workbook.xml.rels");
  if (relsFile) {
    const relsDoc = parseXmlDocument(relsFile.asText());
    const rels = Array.from(relsDoc.getElementsByTagName("Relationship"));
    for (const rel of rels) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id && target) {
        const cleanTarget = target.startsWith("/")
          ? target.slice(1)
          : `xl/${target.replace(/^xl\//, "")}`;
        relsMap.set(id, cleanTarget);
      }
    }
  }

  const wbDoc = parseXmlDocument(workbookFile.asText());
  const sheetElements = Array.from(wbDoc.getElementsByTagName("sheet"));
  const sheets: Array<{ name: string; path: string }> = [];

  sheetElements.forEach((sheet, idx) => {
    const name = sheet.getAttribute("name")?.trim() || `Sheet ${idx + 1}`;
    const rid =
      sheet.getAttribute("r:id") ??
      sheet.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id",
      );
    const path = (rid && relsMap.get(rid)) || `xl/worksheets/sheet${idx + 1}.xml`;
    if (zip.file(path)) {
      sheets.push({ name, path });
    }
  });

  if (sheets.length === 0) {
    const fallback = zip.file("xl/worksheets/sheet1.xml");
    if (fallback) return [{ name: "Sheet1", path: "xl/worksheets/sheet1.xml" }];
    throw new Error("Berkas Excel tidak memiliki lembar kerja yang dapat dibaca.");
  }

  return sheets;
}

function parseWorksheetMatrix(zip: PizZip, path: string, sharedStrings: string[]): string[][] {
  const file = zip.file(path);
  if (!file) return [];
  const doc = parseXmlDocument(file.asText());
  const rowElements = Array.from(doc.getElementsByTagName("row"));
  const matrix: string[][] = [];

  for (const rowEl of rowElements) {
    const rowCells: string[] = [];
    const cellElements = Array.from(rowEl.getElementsByTagName("c"));
    let fallbackIndex = 0;

    for (const cellEl of cellElements) {
      const ref = cellEl.getAttribute("r");
      const colIndex = ref ? columnLettersToIndex(ref) : fallbackIndex;
      const targetIndex = colIndex >= 0 ? colIndex : fallbackIndex;
      fallbackIndex = targetIndex + 1;

      while (rowCells.length <= targetIndex) {
        rowCells.push("");
      }

      const type = cellEl.getAttribute("t");
      let value = "";
      if (type === "s") {
        const idxText = cellEl.getElementsByTagName("v")[0]?.textContent ?? "";
        const idx = Number(idxText);
        value = Number.isInteger(idx) ? (sharedStrings[idx] ?? "") : "";
      } else if (type === "inlineStr") {
        const isEl = cellEl.getElementsByTagName("is")[0];
        if (isEl) {
          const texts = Array.from(isEl.getElementsByTagName("t"));
          value = texts.map((node) => node.textContent ?? "").join("");
        }
      } else if (type === "b") {
        const raw = cellEl.getElementsByTagName("v")[0]?.textContent?.trim();
        value = raw === "1" ? "Ya" : raw === "0" ? "Tidak" : "";
      } else {
        value = cellEl.getElementsByTagName("v")[0]?.textContent ?? "";
      }

      rowCells[targetIndex] = value;
    }

    if (rowCells.some((cell) => cell.trim() !== "")) {
      matrix.push(rowCells);
    }
  }

  return matrix;
}

function normalizeImportedUrl(rawValue: string): { value: string | null; error?: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) return { value: null };
  const candidate = /^10\.\d{4,9}\/\S+$/i.test(trimmed)
    ? `https://doi.org/${trimmed}`
    : normalizeLink(trimmed);
  if (!candidate) return { value: null };
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") {
      return { value: candidate, error: "URL/tautan harus menggunakan alamat HTTPS yang valid." };
    }
    return { value: candidate };
  } catch {
    return { value: candidate, error: "URL/tautan tidak valid." };
  }
}

export function mapMatrixToAcademicRows(
  matrix: string[][],
  category: LecturerCategory,
): { headers: string[]; rows: ImportedAcademicRow[] } {
  if (matrix.length === 0) return { headers: [], rows: [] };
  const rawHeaders = (matrix[0] ?? []).map((cell) => cell.trim());
  const mapper = buildColumnMapper(category);
  const roles = rawHeaders.map(mapper);
  const definition = getLecturerCategory(category);

  const dataRows = matrix.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));
  const mapped: ImportedAcademicRow[] = dataRows.map((cells, index) => {
    const errors: string[] = [];
    let title = "";
    let year: number | null = null;
    let publicUrl: string | null = null;
    const details: Record<string, string> = {};

    roles.forEach((role, colIndex) => {
      const value = (cells[colIndex] ?? "").trim();
      if (!value) return;

      if (role.kind === "title") {
        title = value;
      } else if (role.kind === "year") {
        const parsedYear = Number(value);
        if (!Number.isInteger(parsedYear) || parsedYear < 1000 || parsedYear > 9999) {
          errors.push("Tahun harus berupa angka 4 digit (mis. 2025).");
        } else {
          year = parsedYear;
        }
      } else if (role.kind === "url") {
        const normalized = normalizeImportedUrl(value);
        if (normalized.error) {
          errors.push(normalized.error);
        } else {
          publicUrl = normalized.value;
        }
      } else if (role.kind === "detail") {
        if (value.length > 2000) {
          errors.push(`Isian kolom melebihi 2000 karakter.`);
        } else {
          details[role.key] = value;
        }
      }
    });

    if (!title) {
      errors.unshift(`${definition.titleLabel} wajib diisi.`);
    } else if (title.length > 500) {
      errors.push(`${definition.titleLabel} maksimal 500 karakter.`);
    }

    return {
      rowNumber: index + 2,
      title,
      year,
      details,
      public_url: publicUrl,
      errors,
    };
  });

  return { headers: rawHeaders, rows: mapped };
}

export async function parseAcademicImportFile(
  file: File,
  category: LecturerCategory,
): Promise<AcademicImportParseResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xls")) {
    throw new Error(
      "Format .xls lama belum didukung. Simpan sebagai .xlsx atau .csv terlebih dahulu.",
    );
  }

  if (lower.endsWith(".csv") || file.type === "text/csv") {
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const { headers, rows } = mapMatrixToAcademicRows(matrix, category);
    return {
      sheets: [{ name: "CSV", headers, rows }],
      selectedSheet: "CSV",
    };
  }

  if (
    lower.endsWith(".xlsx") ||
    file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    const buffer = await file.arrayBuffer();
    const zip = new PizZip(buffer);
    const sharedStrings = readSharedStrings(zip);
    const sheetEntries = readWorkbookSheets(zip);
    const sheets: ParsedSheet[] = sheetEntries.map((entry) => {
      const matrix = parseWorksheetMatrix(zip, entry.path, sharedStrings);
      const { headers, rows } = mapMatrixToAcademicRows(matrix, category);
      return { name: entry.name, headers, rows };
    });

    const definition = getLecturerCategory(category);
    const targetName = normalizeHeader(definition.label);
    const matching =
      sheets.find((sheet) => {
        const name = normalizeHeader(sheet.name);
        return (
          name === targetName ||
          name === normalizeHeader(category) ||
          (category === "community_service" && (name === "pkm" || name.includes("pengabdian"))) ||
          (category === "intellectual_property" && name.includes("hki"))
        );
      }) ?? sheets[0];

    return {
      sheets,
      selectedSheet: matching?.name ?? "Sheet1",
    };
  }

  throw new Error("Format berkas harus berupa .xlsx atau .csv.");
}

export function getAcademicTemplateHeaders(category: LecturerCategory): string[] {
  const definition = getLecturerCategory(category);
  return [
    definition.titleLabel,
    "Tahun",
    ...definition.fields.map((field) => field.label),
    definition.urlLabel,
  ];
}

export function buildAcademicTemplateXlsx(category: LecturerCategory): Uint8Array {
  const definition = getLecturerCategory(category);
  const headers = getAcademicTemplateHeaders(category);
  return workbook([
    {
      name: definition.label,
      headers,
      rows: [],
    },
  ]);
}

export function buildAcademicTemplateCsv(category: LecturerCategory): string {
  const headers = getAcademicTemplateHeaders(category);
  const escaped = headers.map((h) => `"${h.replaceAll('"', '""')}"`).join(",");
  return `\uFEFF${escaped}\r\n`;
}
