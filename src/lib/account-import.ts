// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import PizZip from "pizzip";
import { z } from "zod";
import {
  accountIdentityFields,
  accountRoles,
  MAX_ACCOUNT_IMPORT_ROWS,
  type ImportAccountRowInput,
} from "@/lib/account-create-schema";
import { parseCsvMatrix } from "@/lib/lecturer-import";
import { workbook } from "@/lib/report-workbook";

export { MAX_ACCOUNT_IMPORT_ROWS };

export type AccountImportRole = (typeof accountRoles)[number];

export const ACCOUNT_ROLE_LABELS: Record<AccountImportRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  lecturer: "Dosen",
  tendik: "Tendik",
  student: "Mahasiswa",
};

export const ACCOUNT_TEMPLATE_HEADERS = [
  "Nama Lengkap",
  "Email",
  "Peran",
  "NIM",
  "NIDN",
  "Username",
  "Kata Sandi",
] as const;

export type AccountImportExisting = {
  email: string;
  username?: string | null;
  nim?: string | null;
  nidn?: string | null;
};

export type ParsedAccountRow = {
  rowNumber: number;
  displayName: string;
  email: string | null;
  roles: AccountImportRole[];
  nim: string | null;
  nidn: string | null;
  username: string | null;
  password: string;
  errors: string[];
};

export type ParsedAccountSheet = {
  name: string;
  headers: string[];
  matrix: string[][];
};

export type AccountImportFileData = {
  fileName: string;
  sheets: ParsedAccountSheet[];
  selectedSheet: string;
};

type AccountColumnKey =
  "displayName" | "email" | "roles" | "nim" | "nidn" | "username" | "password" | "ignore";

const emailSchema = z.string().email();

const COLUMN_ALIASES: Record<Exclude<AccountColumnKey, "ignore">, string[]> = {
  displayName: [
    "nama lengkap",
    "nama",
    "nama user",
    "nama pengguna",
    "nama akun",
    "full name",
    "fullname",
    "display name",
    "displayname",
    "name",
  ],
  email: ["email", "e mail", "alamat email", "surat elektronik", "surel"],
  roles: ["peran", "role", "roles", "hak akses", "jabatan akun", "kelompok"],
  nim: ["nim", "nomor induk mahasiswa", "no induk mahasiswa"],
  nidn: ["nidn", "nomor induk dosen nasional", "nuptk"],
  username: ["username", "user name", "nama login", "id login"],
  password: [
    "kata sandi",
    "kata sandi sementara",
    "kata sandi awal",
    "password",
    "sandi",
    "pass",
    "pwd",
  ],
};

const ROLE_ALIASES: Record<string, AccountImportRole> = {
  super_admin: "super_admin",
  "super admin": "super_admin",
  superadmin: "super_admin",
  admin: "admin",
  administrator: "admin",
  lecturer: "lecturer",
  dosen: "lecturer",
  tendik: "tendik",
  "tenaga kependidikan": "tendik",
  staf: "tendik",
  staff: "tendik",
  student: "student",
  mahasiswa: "student",
  mhs: "student",
};

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\((?:wajib|opsional|optional|required)\)/gi, " ")
    .replace(/[*[\]]/g, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildAccountColumnMapper() {
  const exactMap = new Map<string, AccountColumnKey>();
  for (const alias of ["no", "no.", "no urut", "nomor urut", "#"]) {
    exactMap.set(normalizeHeader(alias), "ignore");
  }
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES) as Array<
    [Exclude<AccountColumnKey, "ignore">, string[]]
  >) {
    for (const alias of aliases) {
      exactMap.set(normalizeHeader(alias), key);
    }
  }
  return (header: string): AccountColumnKey => {
    const normalized = normalizeHeader(header);
    if (!normalized) return "ignore";
    return exactMap.get(normalized) ?? "ignore";
  };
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

function parseRolesCell(
  raw: string,
  defaultRole?: AccountImportRole | null,
): { roles: AccountImportRole[]; errors: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (defaultRole) return { roles: [defaultRole], errors: [] };
    return { roles: [], errors: ["Peran wajib diisi."] };
  }

  const tokens = trimmed
    .split(/[,;|]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const roles: AccountImportRole[] = [];
  const unknown: string[] = [];

  for (const token of tokens) {
    const normalized = token
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const mapped = ROLE_ALIASES[normalized] ?? ROLE_ALIASES[normalized.replace(/\s+/g, "_")];
    if (mapped) {
      if (!roles.includes(mapped)) roles.push(mapped);
    } else {
      unknown.push(token);
    }
  }

  const errors: string[] = [];
  if (unknown.length > 0) {
    errors.push(
      `Peran "${unknown.join(", ")}" tidak dikenali (gunakan: Mahasiswa, Dosen, Tendik, Admin, atau Super Admin).`,
    );
  } else if (roles.length === 0) {
    errors.push("Pilih setidaknya satu peran.");
  }

  return { roles, errors };
}

export function evaluateAccountMatrix(
  matrix: string[][],
  options?: {
    defaultRole?: AccountImportRole | null;
    defaultPassword?: string;
    existingAccounts?: ReadonlyArray<AccountImportExisting>;
  },
): { headers: string[]; rows: ParsedAccountRow[]; missingColumns: string[] } {
  if (matrix.length === 0) return { headers: [], rows: [], missingColumns: [] };
  const rawHeaders = (matrix[0] ?? []).map((cell) => cell.trim());
  const mapper = buildAccountColumnMapper();
  const columnKeys = rawHeaders.map(mapper);

  const missingColumns: string[] = [];
  if (!columnKeys.includes("displayName")) missingColumns.push("Nama Lengkap");
  if (
    !columnKeys.includes("email") &&
    !columnKeys.includes("nim") &&
    !columnKeys.includes("nidn") &&
    !columnKeys.includes("username")
  ) {
    missingColumns.push("Email atau NIM/NIDN/Username");
  }

  const existingEmails = new Set<string>();
  const existingUsernames = new Set<string>();
  const existingNims = new Set<string>();
  const existingNidns = new Set<string>();

  for (const account of options?.existingAccounts ?? []) {
    const email = account.email.trim().toLowerCase();
    if (email) existingEmails.add(email);
    const username = account.username?.trim().toLowerCase();
    if (username) existingUsernames.add(username);
    const nim = account.nim?.trim().toUpperCase();
    if (nim) existingNims.add(nim);
    const nidn = account.nidn?.trim().toUpperCase();
    if (nidn) existingNidns.add(nidn);
  }

  const seenEmails = new Set<string>();
  const seenUsernames = new Set<string>();
  const seenNims = new Set<string>();
  const seenNidns = new Set<string>();

  const defaultPassword =
    options?.defaultPassword && options.defaultPassword.trim() !== ""
      ? options.defaultPassword
      : "";

  const dataRows = matrix.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));

  const rows: ParsedAccountRow[] = dataRows.map((cells, index) => {
    const errors: string[] = [];
    let displayName = "";
    let rawEmail = "";
    let rawRoles = "";
    let rawNim = "";
    let rawNidn = "";
    let rawUsername = "";
    let rawPassword = "";

    columnKeys.forEach((key, colIndex) => {
      const rawValue = cells[colIndex] ?? "";
      const trimmed = rawValue.trim();
      if (!trimmed) return;

      if (key === "displayName") displayName = trimmed;
      else if (key === "email") rawEmail = trimmed;
      else if (key === "roles") rawRoles = trimmed;
      else if (key === "nim") rawNim = trimmed;
      else if (key === "nidn") rawNidn = trimmed;
      else if (key === "username") rawUsername = trimmed;
      else if (key === "password") rawPassword = rawValue;
    });

    if (!displayName) {
      errors.push("Nama lengkap wajib diisi.");
    } else if (displayName.length > 150) {
      errors.push("Nama maksimal 150 karakter.");
    }

    const email = rawEmail ? rawEmail.toLowerCase() : null;
    if (email) {
      if (email.length > 255 || !emailSchema.safeParse(email).success) {
        errors.push("Format email tidak valid.");
      } else if (existingEmails.has(email)) {
        errors.push("Email sudah terdaftar.");
      } else if (seenEmails.has(email)) {
        errors.push("Email duplikat di dalam berkas.");
      } else {
        seenEmails.add(email);
      }
    }

    const parsedRoles = parseRolesCell(rawRoles, options?.defaultRole ?? null);
    errors.push(...parsedRoles.errors);
    const roles = parsedRoles.roles;

    const fields = accountIdentityFields(roles);

    let hasIdentifierValidationError = false;

    let nim: string | null = null;
    if (fields.nim && rawNim) {
      if (rawNim.length > 30) {
        errors.push("NIM maksimal 30 karakter.");
        hasIdentifierValidationError = true;
      } else {
        nim = rawNim.toUpperCase();
        if (existingNims.has(nim)) {
          errors.push("NIM sudah digunakan akun lain.");
          hasIdentifierValidationError = true;
        } else if (seenNims.has(nim)) {
          errors.push("NIM duplikat di dalam berkas.");
          hasIdentifierValidationError = true;
        } else {
          seenNims.add(nim);
        }
      }
    }

    let nidn: string | null = null;
    if (fields.nidn && rawNidn) {
      if (rawNidn.length > 30) {
        errors.push("NIDN maksimal 30 karakter.");
        hasIdentifierValidationError = true;
      } else {
        nidn = rawNidn.toUpperCase();
        if (existingNidns.has(nidn)) {
          errors.push("NIDN sudah digunakan akun lain.");
          hasIdentifierValidationError = true;
        } else if (seenNidns.has(nidn)) {
          errors.push("NIDN duplikat di dalam berkas.");
          hasIdentifierValidationError = true;
        } else {
          seenNidns.add(nidn);
        }
      }
    }

    let username: string | null = null;
    if (fields.username && rawUsername) {
      if (rawUsername.length > 30) {
        errors.push("Username maksimal 30 karakter.");
        hasIdentifierValidationError = true;
      } else if (!/^[a-zA-Z0-9._-]+$/.test(rawUsername)) {
        errors.push(
          "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
        );
        hasIdentifierValidationError = true;
      } else {
        username = rawUsername.toLowerCase();
        if (existingUsernames.has(username)) {
          errors.push("Username sudah digunakan akun lain.");
          hasIdentifierValidationError = true;
        } else if (seenUsernames.has(username)) {
          errors.push("Username duplikat di dalam berkas.");
          hasIdentifierValidationError = true;
        } else {
          seenUsernames.add(username);
        }
      }
    }

    if (!email && roles.length > 0 && !hasIdentifierValidationError) {
      const hasAltIdentifier = Boolean(
        (fields.nim && nim) || (fields.nidn && nidn) || (fields.username && username),
      );
      if (!hasAltIdentifier) {
        errors.push(
          fields.nim
            ? "Isi Email atau NIM sebagai identitas masuk."
            : "Isi Email atau identitas masuk (NIM/NIDN/Username).",
        );
      }
    }

    const password = rawPassword || defaultPassword;
    if (!password || password.length < 6) {
      errors.push("Kata sandi minimal 6 karakter.");
    } else if (password.length > 72) {
      errors.push("Kata sandi maksimal 72 karakter.");
    }

    return {
      rowNumber: index + 2,
      displayName,
      email,
      roles,
      nim,
      nidn,
      username,
      password,
      errors,
    };
  });

  return { headers: rawHeaders, rows, missingColumns };
}

export function toCreateAccountInput(row: ParsedAccountRow): ImportAccountRowInput {
  return {
    displayName: row.displayName,
    email: row.email,
    nim: row.nim,
    nidn: row.nidn,
    username: row.username,
    password: row.password,
    roles: row.roles,
  };
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Gagal membaca berkas."));
    reader.readAsText(file);
  });
}

async function readFileArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error("Gagal membaca isi berkas Excel."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Gagal membaca berkas."));
    reader.readAsArrayBuffer(file);
  });
}

export async function parseAccountImportFile(file: File): Promise<AccountImportFileData> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xls")) {
    throw new Error(
      "Format .xls lama belum didukung. Simpan sebagai .xlsx atau .csv terlebih dahulu.",
    );
  }

  if (lower.endsWith(".csv") || file.type === "text/csv") {
    const text = await readFileText(file);
    const matrix = parseCsvMatrix(text);
    const headers = (matrix[0] ?? []).map((cell) => cell.trim());
    return {
      fileName: file.name,
      sheets: [{ name: "CSV", headers, matrix }],
      selectedSheet: "CSV",
    };
  }

  if (
    lower.endsWith(".xlsx") ||
    file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    const buffer = await readFileArrayBuffer(file);
    const zip = new PizZip(buffer);
    const sharedStrings = readSharedStrings(zip);
    const sheetEntries = readWorkbookSheets(zip);
    const sheets: ParsedAccountSheet[] = sheetEntries.map((entry) => {
      const matrix = parseWorksheetMatrix(zip, entry.path, sharedStrings);
      const headers = (matrix[0] ?? []).map((cell) => cell.trim());
      return { name: entry.name, headers, matrix };
    });

    const preferred =
      sheets.find((sheet) => {
        const name = normalizeHeader(sheet.name);
        return name.includes("akun") || name.includes("user") || name.includes("pengguna");
      }) ?? sheets[0];

    return {
      fileName: file.name,
      sheets,
      selectedSheet: preferred?.name ?? "Sheet1",
    };
  }

  throw new Error("Format berkas harus berupa .xlsx atau .csv.");
}

export function buildAccountTemplateXlsx(): Uint8Array {
  return workbook([
    {
      name: "Akun Pengguna",
      headers: [...ACCOUNT_TEMPLATE_HEADERS],
      rows: [],
    },
  ]);
}

export function buildAccountTemplateCsv(): string {
  const escaped = ACCOUNT_TEMPLATE_HEADERS.map((h) => `"${h.replaceAll('"', '""')}"`).join(",");
  return `\uFEFF${escaped}\r\n`;
}
