// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import { Blob as NodeBlob } from "node:buffer";
import PizZip from "pizzip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  coalesceSplitPlaceholdersInXml,
  extractAllPlaceholderKeys,
  extractFields,
} from "./letter-template";
import { renderStudentLetter } from "./student-letter-document.server";
import { buildDocxPreviewHtml, convertDocxBytesToPdf } from "./suket-pdf-generator.server";
import {
  SUKET_PLACEHOLDER_DICTIONARY,
  analyzeSuketPlaceholders,
  buildStudentLetterData,
  emptyActiveLetterSettings,
  resolveStudentSubmissionFields,
} from "./student-letter-schema";

const state = vi.hoisted(() => ({
  disableAdmin: false,
  simulatePre0058: false,
  failMammoth: false,
  roles: new Map<string, Set<string>>(),
  tables: {
    profiles: [] as Array<Record<string, unknown>>,
    study_programs: [] as Array<Record<string, unknown>>,
    portal_settings: [] as Array<Record<string, unknown>>,
    letter_templates: [] as Array<Record<string, unknown>>,
    student_letters: [] as Array<Record<string, unknown>>,
    student_letter_events: [] as Array<Record<string, unknown>>,
    letters: [] as Array<Record<string, unknown>>,
    notifications: [] as Array<Record<string, unknown>>,
    user_roles: [] as Array<Record<string, unknown>>,
  },
  storage: new Map<string, Uint8Array>(),
}));

type TableName = keyof typeof state.tables;

const PRE0058_COLUMNS = [
  "letter_category",
  "version_number",
  "file_name",
  "is_active",
  "archived_at",
  "uploaded_by_name",
  "placeholder_diagnostics",
];

function makeQuery(table: TableName, actorUserId: string | null) {
  let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: Record<string, unknown> | Array<Record<string, unknown>> | null = null;
  let selectCols = "";
  const filterCols: string[] = [];
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let orderField: string | null = null;
  let orderAsc = true;
  let limitCount: number | null = null;

  const isStaff = () => {
    if (!actorUserId) return false;
    const userRoles = state.roles.get(actorUserId);
    return Boolean(userRoles?.has("admin") || userRoles?.has("super_admin"));
  };

  const canRead = (row: Record<string, unknown>) => {
    if (!actorUserId) return true;
    if (isStaff()) return true;
    if (table === "student_letters" || table === "profiles") {
      return row["user_id"] === actorUserId;
    }
    return true;
  };

  const detectMissingPre0058Column = (): string | null => {
    if (!state.simulatePre0058 || table !== "letter_templates") return null;
    for (const col of PRE0058_COLUMNS) {
      if (selectCols.includes(col)) return col;
      if (filterCols.includes(col)) return col;
      if (orderField === col) return col;
      if (payload) {
        const items = Array.isArray(payload) ? payload : [payload];
        if (items.some((item) => col in item)) return col;
      }
    }
    return null;
  };

  const exec = (): { data: unknown; error: null | { code?: string; message: string } } => {
    const missingCol = detectMissingPre0058Column();
    if (missingCol) {
      return {
        data: null,
        error: {
          code: "42703",
          message: `column letter_templates.${missingCol} does not exist`,
        },
      };
    }
    const rows = state.tables[table];
    if (op === "insert" && payload) {
      const items = Array.isArray(payload) ? payload : [payload];
      const inserted: Array<Record<string, unknown>> = [];
      for (const item of items) {
        const id = (item["id"] as string) || crypto.randomUUID();
        const now = new Date().toISOString();
        const nextRow: Record<string, unknown> = {
          admin_note: "",
          created_at: now,
          updated_at: now,
          ...item,
          id,
        };
        rows.push(nextRow);
        inserted.push({ ...nextRow });
      }
      return { data: inserted, error: null };
    }

    if (op === "upsert" && payload) {
      const items = Array.isArray(payload) ? payload : [payload];
      const upserted: Array<Record<string, unknown>> = [];
      for (const item of items) {
        const key = item["key"];
        const existingIndex = key !== undefined ? rows.findIndex((r) => r["key"] === key) : -1;
        if (existingIndex >= 0) {
          rows[existingIndex] = { ...rows[existingIndex], ...item };
          upserted.push({ ...rows[existingIndex]! });
        } else {
          const nextRow = { id: crypto.randomUUID(), ...item };
          rows.push(nextRow);
          upserted.push(nextRow);
        }
      }
      return { data: upserted, error: null };
    }

    if (op === "update" && payload && !Array.isArray(payload)) {
      const updated: Array<Record<string, unknown>> = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        if (canRead(row) && filters.every((fn) => fn(row))) {
          rows[i] = { ...row, ...payload };
          updated.push({ ...rows[i]! });
        }
      }
      return { data: updated, error: null };
    }

    if (op === "delete") {
      const deleted: Array<Record<string, unknown>> = [];
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i]!;
        if (canRead(row) && filters.every((fn) => fn(row))) {
          deleted.push(row);
          rows.splice(i, 1);
        }
      }
      return { data: deleted, error: null };
    }

    let matched = rows.filter((row) => canRead(row) && filters.every((fn) => fn(row)));
    if (orderField) {
      const field = orderField;
      matched = [...matched].sort((a, b) => {
        const av = String(a[field] ?? "");
        const bv = String(b[field] ?? "");
        return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    if (limitCount !== null) matched = matched.slice(0, limitCount);
    return { data: matched.map((r) => ({ ...r })), error: null };
  };

  const builder: Record<string, unknown> = {
    select: (cols = "*") => {
      selectCols = cols;
      return builder;
    },
    insert: (row: Record<string, unknown> | Array<Record<string, unknown>>) => {
      op = "insert";
      payload = row;
      return builder;
    },
    update: (row: Record<string, unknown>) => {
      op = "update";
      payload = row;
      return builder;
    },
    upsert: (row: Record<string, unknown> | Array<Record<string, unknown>>) => {
      op = "upsert";
      payload = row;
      return builder;
    },
    delete: () => {
      op = "delete";
      return builder;
    },
    eq: (col: string, val: unknown) => {
      filterCols.push(col);
      filters.push((row) => row[col] === val);
      return builder;
    },
    is: (col: string, val: unknown) => {
      filters.push((row) => (row[col] ?? null) === val);
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((row) => vals.includes(row[col]));
      return builder;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderField = col;
      orderAsc = opts?.ascending ?? true;
      return builder;
    },
    limit: (n: number) => {
      limitCount = n;
      return builder;
    },
    range: (from: number, to: number) => {
      limitCount = to - from + 1;
      return builder;
    },
    maybeSingle: async () => {
      const res = exec();
      if (res.error) return { data: null, error: res.error };
      const arr = Array.isArray(res.data) ? (res.data as Array<Record<string, unknown>>) : [];
      return { data: arr[0] ?? null, error: null };
    },
    single: async () => {
      const res = exec();
      if (res.error) return { data: null, error: res.error };
      const arr = Array.isArray(res.data) ? (res.data as Array<Record<string, unknown>>) : [];
      if (!arr[0]) return { data: null, error: { message: "Not found" } };
      return { data: arr[0], error: null };
    },
    then: (
      onFulfilled: (val: { data: unknown; error: null | { message: string } }) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(exec()).then(onFulfilled, onRejected),
  };
  return builder;
}

function makeClient(actorUserId: string | null) {
  return {
    rpc: async (fn: string, args: { _user_id: string; _role: string }) => {
      if (fn !== "has_role") return { data: false, error: null };
      const set = state.roles.get(args._user_id);
      return { data: Boolean(set?.has(args._role)), error: null };
    },
    from: (table: TableName) => makeQuery(table, actorUserId),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Uint8Array) => {
          state.storage.set(`${bucket}/${path}`, bytes);
          return { data: { path }, error: null };
        },
        download: async (path: string) => {
          const bytes = state.storage.get(`${bucket}/${path}`);
          if (!bytes) return { data: null, error: new Error("Not found") };
          return { data: new NodeBlob([bytes]) as unknown as Blob, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) state.storage.delete(`${bucket}/${p}`);
          return { data: null, error: null };
        },
      }),
    },
  };
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: ((input: unknown) => unknown) | undefined;
    const builder = {
      middleware: () => builder,
      inputValidator: (v: (input: unknown) => unknown) => {
        validator = v;
        return builder;
      },
      handler:
        (fn: (args: { data: unknown; context: unknown }) => Promise<unknown>) =>
        async (args: { data?: unknown; context: unknown }) => {
          const data = validator ? validator(args.data) : args.data;
          return fn({ data, context: args.context });
        },
    };
    return builder;
  },
}));

vi.mock("mammoth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mammoth")>();
  return {
    ...actual,
    convertToHtml: async (...args: Parameters<typeof actual.convertToHtml>) => {
      if (state.failMammoth) {
        throw new TypeError("ExternalPromise.resolve is not a function");
      }
      return actual.convertToHtml(...args);
    },
  };
});

vi.mock("@/lib/auth-mfa-middleware", () => ({ requireAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: makeClient(null),
}));
vi.mock("@/lib/supabase-admin.server", () => ({
  getSupabaseAdmin: async () => (state.disableAdmin ? null : makeClient(null)),
}));

import {
  activateSuketTemplate,
  deleteSuketTemplateVersion,
  getStudentLetterDownload,
  getStudentLetterWorkspace,
  issueStudentLetter,
  previewSuketTemplate,
  resubmitStudentLetter,
  reviewStudentLetter,
  saveStudentLetterSettings,
  uploadSuketTemplate,
} from "./student-letters.functions";

function buildComplexDocxBuffer(options?: {
  splitRuns?: boolean;
  includeUnknown?: boolean;
  extraBodyXml?: string;
}): Uint8Array {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdH1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/></Relationships>',
  );
  zip.file(
    "word/header1.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI — {{nomor_surat}}</w:t></w:r></w:p></w:hdr>',
  );

  const splitNamaXml = options?.splitRuns
    ? '<w:r><w:t>{{na</w:t></w:r><w:proofErr w:type="spellStart"/><w:r><w:t>ma}}</w:t></w:r><w:proofErr w:type="spellEnd"/>'
    : "<w:r><w:t>{{nama}}</w:t></w:r>";
  const unknownXml = options?.includeUnknown
    ? "<w:p><w:r><w:t>Kolom asing: {{variabel_tidak_dikenal}}</w:t></w:r></w:p>"
    : "";

  // Custom margins (top 2000 twips, left 1800 twips) must stay untouched when preserveLayout is true!
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <w:body>
      <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>SURAT KETERANGAN AKTIF KULIAH</w:t></w:r></w:p>
      <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>Nomor: {{nomor_surat}}</w:t></w:r></w:p>
      <w:tbl>
        <w:tblGrid><w:gridCol w:w="2800"/><w:gridCol w:w="5600"/></w:tblGrid>
        <w:tr><w:tc><w:p><w:r><w:t>Nama</w:t></w:r></w:p></w:tc><w:tc><w:p>${splitNamaXml}</w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>NIM / Prodi</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{nim}} / {{program_studi}}</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>Keperluan</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{keperluan}}</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
      ${unknownXml}
      ${options?.extraBodyXml ?? ""}
      <w:p><w:r><w:t>{{tempat_surat}}, {{tanggal_surat}} — {{nama_pejabat}} ({{jabatan_pejabat}})</w:t></w:r></w:p>
      <w:sectPr>
        <w:headerReference w:type="default" r:id="rIdH1"/>
        <w:pgSz w:w="11906" w:h="16838"/>
        <w:pgMar w:top="2000" w:right="1440" w:bottom="1440" w:left="1800"/>
      </w:sectPr>
    </w:body>
  </w:document>`;
  zip.file("word/document.xml", docXml);
  return zip.generate({ type: "uint8array" });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const studentId = "11111111-1111-4111-8111-111111111111";
const student2Id = "12121212-1212-4121-8121-121212121212";
const adminId = "22222222-2222-4222-8222-222222222222";
const superAdminId = "99999999-9999-4999-8999-999999999999";
const programId = "33333333-3333-4333-8333-333333333333";

const callFn = <TIn, TOut>(
  fn: unknown,
  data: TIn,
  userId: string,
  claims?: Record<string, unknown>,
) =>
  (
    fn as unknown as (args: {
      data: TIn;
      context: {
        userId: string;
        supabase: ReturnType<typeof makeClient>;
        claims?: Record<string, unknown>;
      };
    }) => Promise<TOut>
  )({
    data,
    context: {
      userId,
      supabase: makeClient(userId),
      ...(claims ? { claims } : {}),
    },
  });

describe("perombakan menyeluruh Suket Aktif: DOCX split-run, PDF renderer, RBAC Super Admin, versi template & alur pengajuan", () => {
  beforeEach(() => {
    state.disableAdmin = false;
    state.simulatePre0058 = false;
    state.failMammoth = false;
    state.roles.clear();
    state.roles.set(studentId, new Set(["student"]));
    state.roles.set(student2Id, new Set(["student"]));
    state.roles.set(adminId, new Set(["admin"]));
    state.roles.set(superAdminId, new Set(["super_admin"]));
    state.storage.clear();
    for (const key of Object.keys(state.tables) as TableName[]) {
      state.tables[key].length = 0;
    }
    state.tables.study_programs.push({ id: programId, name: "Ilmu Hukum", degree: "S1" });
    state.tables.profiles.push(
      {
        user_id: studentId,
        display_name: "Andi Pratama",
        nim: "22101001",
        study_program_id: programId,
        nim_verified: true,
      },
      {
        user_id: student2Id,
        display_name: "Siti Rahma",
        nim: "22101002",
        study_program_id: programId,
        nim_verified: false,
      },
    );
  });

  it("menggabungkan placeholder terpisah antar XML runs dan mempertahankan margin asli DOCX serta menghasilkan PDF valid", async () => {
    const rawBytes = buildComplexDocxBuffer({ splitRuns: true });
    const rawXml = new PizZip(rawBytes).file("word/document.xml")!.asText();
    expect(coalesceSplitPlaceholdersInXml(rawXml)).toContain("{{nama}}");

    const allKeys = extractAllPlaceholderKeys(rawBytes.buffer as ArrayBuffer);
    expect(allKeys).toEqual(
      expect.arrayContaining(["nomor_surat", "nama", "nim", "program_studi", "keperluan"]),
    );
    const extracted = extractFields(rawBytes.buffer as ArrayBuffer);
    expect(extracted.map((f) => f.key)).toEqual(
      expect.arrayContaining(["nama", "nim", "program_studi", "keperluan"]),
    );

    const rendered = renderStudentLetter(
      rawBytes.buffer as ArrayBuffer,
      {
        nomor_surat: "001/KET/FH/2026",
        nama: "Andi Pratama",
        nim: "22101001",
        program_studi: "Ilmu Hukum",
        keperluan: "Beasiswa Unggulan",
        tempat_surat: "Kendari",
        tanggal_surat: "7 Desember 2026",
        nama_pejabat: "Dr. Dekan",
        jabatan_pejabat: "Dekan Fakultas Hukum",
      },
      { preserveLayout: true },
    );

    const outDocXml = new PizZip(rendered).file("word/document.xml")!.asText();
    expect(outDocXml).toContain("Andi Pratama");
    expect(outDocXml).toContain('w:top="2000"');
    expect(outDocXml).toContain('w:left="1800"');

    const headerXml = new PizZip(rendered).file("word/header1.xml")!.asText();
    expect(headerXml).toContain("001/KET/FH/2026");

    const pdfBytes = await convertDocxBytesToPdf(rendered);
    expect(new TextDecoder().decode(pdfBytes.subarray(0, 5))).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(800);
  });

  it("mendeteksi placeholder tidak dikenali / belum dikonfigurasi serta melewati isian semester jika sudah tersedia di profil", () => {
    const unknownDocx = buildComplexDocxBuffer({ includeUnknown: true });
    const diagnostics = analyzeSuketPlaceholders(unknownDocx.buffer as ArrayBuffer, {
      ...emptyActiveLetterSettings,
      signer_name: "",
      signer_title: "",
    });
    expect(diagnostics.unknownKeys).toContain("variabel_tidak_dikenal");
    expect(diagnostics.missingDataWarnings.length).toBeGreaterThanOrEqual(2);

    const fieldsWithProfileSemester = resolveStudentSubmissionFields({
      templateFields: [
        { key: "semester", label: "Semester" },
        { key: "keperluan", label: "Keperluan" },
      ],
      settings: emptyActiveLetterSettings,
      identity: { semester: "6", academicYear: "2026/2027" },
    });
    expect(fieldsWithProfileSemester.map((f) => f.key)).toEqual(["keperluan"]);

    const fieldsWithoutProfileSemester = resolveStudentSubmissionFields({
      templateFields: [
        { key: "semester", label: "Semester" },
        { key: "keperluan", label: "Keperluan" },
      ],
      settings: emptyActiveLetterSettings,
      identity: { semester: "", academicYear: "" },
    });
    expect(fieldsWithoutProfileSemester.map((f) => f.key)).toEqual(["keperluan", "semester"]);
  });

  it("membatasi upload, pratinjau, aktivasi, dan hapus template khusus Super Admin, serta melindungi arsip template yang sudah dipakai", async () => {
    const docxBytes = buildComplexDocxBuffer({ splitRuns: true });
    const base64 = uint8ToBase64(docxBytes);

    // Admin biasa ditolak mengunggah template Suket Aktif
    await expect(
      callFn(
        uploadSuketTemplate,
        {
          name: "Template Coba Admin",
          file_name: "coba.docx",
          file_base64: base64,
          activate_immediately: true,
        },
        adminId,
      ),
    ).rejects.toThrow("Super Admin");

    // Super Admin unggah v1 tanpa langsung aktif, lalu pratinjau PDF/HTML sebelum aktivasi
    const v1 = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string; version_number: number }
    >(
      uploadSuketTemplate,
      {
        name: "Template Suket Resmi v1",
        file_name: "suket-v1.docx",
        file_base64: base64,
        activate_immediately: false,
      },
      superAdminId,
    );
    expect(v1.version_number).toBe(1);

    const preview = await callFn<
      { template_id: string },
      { pdfBase64: string; htmlPreview: string; versionNumber: number }
    >(previewSuketTemplate, { template_id: v1.id }, superAdminId);
    expect(preview.versionNumber).toBe(1);
    const previewPdf = Uint8Array.from(atob(preview.pdfBase64), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(previewPdf.subarray(0, 5))).toBe("%PDF-");
    expect(preview.htmlPreview).toContain("SURAT KETERANGAN AKTIF KULIAH");

    // Simpan pengaturan pejabat & aktifkan v1 dalam mode otomatis
    await callFn(
      saveStudentLetterSettings,
      {
        ...emptyActiveLetterSettings,
        enabled: true,
        template_id: v1.id,
        issuance_mode: "automatic",
        number_prefix: "SKAK/FH",
        signer_name: "Dr. Dekan FH, S.H., M.H.",
        signer_title: "Dekan Fakultas Hukum",
      },
      superAdminId,
    );
    await callFn(activateSuketTemplate, { template_id: v1.id, active: true }, superAdminId);

    // Mahasiswa menerbitkan surat otomatis memakai v1 -> menghasilkan PDF + nomor unik
    const req1Id = "aaaaaaaa-1111-4111-8111-111111111111";
    const req2Id = "bbbbbbbb-2222-4222-8222-222222222222";
    const r1 = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean; letterNumber: string }
    >(
      issueStudentLetter,
      { request_id: req1Id, answers: { keperluan: "Beasiswa Daerah" } },
      studentId,
    );
    const r2 = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean; letterNumber: string }
    >(
      issueStudentLetter,
      { request_id: req2Id, answers: { keperluan: "Tunjangan Orang Tua" } },
      student2Id,
    );
    expect(r1.automatic).toBe(true);
    expect(r2.automatic).toBe(true);
    expect(r1.letterNumber).not.toBe(r2.letterNumber);

    // Mahasiswa 1 dapat mengunduh PDF asli; Mahasiswa 2 ditolak mengunduh surat Mahasiswa 1
    const pdfDl = await callFn<{ id: string; format: "pdf" }, { base64: string; filename: string }>(
      getStudentLetterDownload,
      { id: req1Id, format: "pdf" },
      studentId,
    );
    expect(pdfDl.filename).toBe(`surat-aktif-kuliah-${req1Id}.pdf`);
    const dlPdfBytes = Uint8Array.from(atob(pdfDl.base64), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(dlPdfBytes.subarray(0, 5))).toBe("%PDF-");

    await expect(
      callFn(getStudentLetterDownload, { id: req1Id, format: "pdf" }, student2Id),
    ).rejects.toThrow("tidak memiliki akses");

    // Super Admin unggah v2 dan langsung aktifkan -> v1 menjadi arsip
    const v2 = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string; version_number: number }
    >(
      uploadSuketTemplate,
      {
        name: "Template Suket Resmi v2",
        file_name: "suket-v2.docx",
        file_base64: base64,
        activate_immediately: true,
      },
      superAdminId,
    );
    expect(v2.version_number).toBe(2);

    // Surat lama tetap menyimpan template_version = 1 & PDF lama tidak berubah
    const issuedRow = state.tables.student_letters.find((row) => row["id"] === req1Id);
    expect(issuedRow?.["template_version"]).toBe(1);

    // v1 tidak bisa dihapus karena pernah digunakan untuk menerbitkan surat
    await expect(
      callFn(deleteSuketTemplateVersion, { template_id: v1.id }, superAdminId),
    ).rejects.toThrow("arsip versi");

    // v3 yang belum pernah dipakai dapat dihapus setelah tidak aktif
    const v3 = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string; version_number: number }
    >(
      uploadSuketTemplate,
      {
        name: "Template Draft v3",
        file_name: "suket-v3.docx",
        file_base64: base64,
        activate_immediately: false,
      },
      superAdminId,
    );
    const delRes = await callFn<{ template_id: string }, { deleted: boolean }>(
      deleteSuketTemplateVersion,
      { template_id: v3.id },
      superAdminId,
    );
    expect(delRes.deleted).toBe(true);
  });

  it("mendukung mode Verifikasi Admin: pengajuan -> minta perbaikan -> kirim ulang mahasiswa -> setujui & terbitkan PDF otomatis", async () => {
    const docxBytes = buildComplexDocxBuffer();
    const tpl = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string }
    >(
      uploadSuketTemplate,
      {
        name: "Template Verifikasi Admin",
        file_name: "suket-verif.docx",
        file_base64: uint8ToBase64(docxBytes),
        activate_immediately: true,
      },
      superAdminId,
    );

    await callFn(
      saveStudentLetterSettings,
      {
        ...emptyActiveLetterSettings,
        enabled: true,
        template_id: tpl.id,
        issuance_mode: "admin_verification",
        number_prefix: "SKAK/FH",
        signer_name: "Dr. Dekan FH",
        signer_title: "Dekan Fakultas Hukum",
      },
      superAdminId,
    );

    const reqId = "cccccccc-3333-4333-8333-333333333333";
    const sub = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean }
    >(
      issueStudentLetter,
      { request_id: reqId, answers: { keperluan: "Surat pengantar magang" } },
      studentId,
    );
    expect(sub.automatic).toBe(false);

    // Admin meminta perbaikan
    await callFn(
      reviewStudentLetter,
      {
        id: reqId,
        status: "revision",
        note: "Sebutkan nama instansi tujuan magang secara spesifik.",
      },
      adminId,
    );

    // Mahasiswa memperbaiki dan mengirim ulang
    await callFn(
      resubmitStudentLetter,
      {
        id: reqId,
        answers: { keperluan: "Persyaratan magang di Pengadilan Negeri Kendari" },
      },
      studentId,
    );

    // Admin menyetujui tanpa unggah file manual -> sistem generate PDF & nomor otomatis dari template aktif!
    const approved = await callFn<
      { id: string; status: "approved"; note: string },
      { saved: boolean; letter_number: string }
    >(
      reviewStudentLetter,
      {
        id: reqId,
        status: "approved",
        note: "Pengajuan disetujui dan surat diterbitkan.",
      },
      adminId,
    );
    expect(approved.saved).toBe(true);
    expect(approved.letter_number).toContain("SKAK/FH/");

    const dlPdf = await callFn<{ id: string; format: "pdf" }, { base64: string; filename: string }>(
      getStudentLetterDownload,
      { id: reqId, format: "pdf" },
      studentId,
    );
    expect(dlPdf.filename).toBe(`surat-aktif-kuliah-${reqId}.pdf`);

    const ws = await callFn<undefined, Awaited<ReturnType<typeof getStudentLetterWorkspace>>>(
      getStudentLetterWorkspace,
      undefined,
      studentId,
    );
    expect(ws.letters[0]?.events?.length).toBeGreaterThanOrEqual(4);
  });

  it("tetap menyimpan, mengaktifkan, melihat pratinjau, dan menghapus template saat getSupabaseAdmin null maupun pada skema DB pra-0058", async () => {
    state.disableAdmin = true;
    state.simulatePre0058 = true;

    const docxBytes = buildComplexDocxBuffer({ splitRuns: true });
    const base64 = uint8ToBase64(docxBytes);

    const v1 = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string; version_number: number }
    >(
      uploadSuketTemplate,
      {
        name: "Template Fallback Pra-0058",
        file_name: "suket-fallback.docx",
        file_base64: base64,
        activate_immediately: true,
      },
      superAdminId,
    );
    expect(v1.version_number).toBe(1);

    const wsAfterUpload = await callFn<
      undefined,
      Awaited<ReturnType<typeof getStudentLetterWorkspace>>
    >(getStudentLetterWorkspace, undefined, superAdminId);
    expect(wsAfterUpload.templateVersions).toHaveLength(1);
    expect(wsAfterUpload.templateVersions[0]?.is_active).toBe(true);
    expect(wsAfterUpload.templateVersions[0]?.file_name).toBe("suket-fallback.docx");

    // Pengaturan tetap dapat disimpan saat template aktif meski pejabat/awalan belum diisi (memberi warning diagnostik tanpa memblokir)
    const savedSettings = await callFn<
      typeof emptyActiveLetterSettings,
      { saved: boolean; diagnostics: { missingDataWarnings: string[] } | null }
    >(
      saveStudentLetterSettings,
      {
        ...emptyActiveLetterSettings,
        enabled: true,
        template_id: v1.id,
        issuance_mode: "admin_verification",
        number_prefix: "",
        signer_name: "",
        signer_title: "",
      },
      superAdminId,
    );
    expect(savedSettings.saved).toBe(true);
    expect(savedSettings.diagnostics?.missingDataWarnings.length).toBeGreaterThanOrEqual(1);

    const v2 = await callFn<
      { name: string; file_name: string; file_base64: string; activate_immediately: boolean },
      { id: string; version_number: number }
    >(
      uploadSuketTemplate,
      {
        name: "Template Draft v2",
        file_name: "suket-draft-v2.docx",
        file_base64: base64,
        activate_immediately: false,
      },
      superAdminId,
    );
    expect(v2.version_number).toBe(2);

    await callFn(activateSuketTemplate, { template_id: v2.id, active: true }, superAdminId);
    const delV1 = await callFn<{ template_id: string }, { deleted: boolean }>(
      deleteSuketTemplateVersion,
      { template_id: v1.id },
      superAdminId,
    );
    expect(delV1.deleted).toBe(true);
  });

  it("menggabungkan placeholder terpisah di dalam kotak teks XML bersarang (<w:p> di dalam <w:txbxContent>) dan multi-placeholder dalam satu node <w:t>", () => {
    const nestedXml = `
      <w:p>
        <w:r><w:t>{{na</w:t></w:r>
        <w:r><w:t>ma}} &amp; {{ni</w:t></w:r>
        <w:r><w:t>m}}</w:t></w:r>
        <w:r>
          <mc:AlternateContent>
            <w:txbxContent>
              <w:p>
                <w:r><w:t>{{program_</w:t></w:r>
                <w:r><w:t>studi}}</w:t></w:r>
              </w:p>
            </w:txbxContent>
          </mc:AlternateContent>
        </w:r>
      </w:p>
    `;
    const coalesced = coalesceSplitPlaceholdersInXml(nestedXml);
    expect(coalesced).toContain("{{nama}}");
    expect(coalesced).toContain("{{nim}}");
    expect(coalesced).toContain("{{program_studi}}");
  });

  it("mengenali placeholder {{tempat_lahir}}, {{tanggal_lahir}}, dan {{nidn_pejabat}} dalam kamus sistem, diagnostik, formulir, dan render data surat", () => {
    const dictKeys = SUKET_PLACEHOLDER_DICTIONARY.map((d) => d.key);
    expect(dictKeys).toEqual(
      expect.arrayContaining(["tempat_lahir", "tanggal_lahir", "nidn_pejabat"]),
    );

    const docxWithTtlNidn = buildComplexDocxBuffer({
      extraBodyXml:
        "<w:p><w:r><w:t>TTL: {{tempat_lahir}}, {{tanggal_lahir}} — NIDN: {{nidn_pejabat}}</w:t></w:r></w:p>",
    });

    const diagWithoutNip = analyzeSuketPlaceholders(docxWithTtlNidn.buffer as ArrayBuffer, {
      ...emptyActiveLetterSettings,
      signer_name: "Dr. Dekan",
      signer_title: "Dekan FH",
      signer_nip: "",
    });
    expect(diagWithoutNip.unknownKeys).toEqual([]);
    expect(diagWithoutNip.knownKeys).toEqual(
      expect.arrayContaining(["tempat_lahir", "tanggal_lahir", "nidn_pejabat"]),
    );
    expect(diagWithoutNip.missingDataWarnings.some((w) => w.includes("{{nidn_pejabat}}"))).toBe(
      true,
    );

    const diagWithNip = analyzeSuketPlaceholders(docxWithTtlNidn.buffer as ArrayBuffer, {
      ...emptyActiveLetterSettings,
      signer_name: "Dr. Dekan",
      signer_title: "Dekan FH",
      signer_nip: "0912038401",
    });
    expect(diagWithNip.missingDataWarnings.some((w) => w.includes("{{nidn_pejabat}}"))).toBe(false);

    const extractedKeys = extractFields(docxWithTtlNidn.buffer as ArrayBuffer).map((f) => f.key);
    expect(extractedKeys).toContain("tempat_lahir");
    expect(extractedKeys).toContain("tanggal_lahir");
    expect(extractedKeys).not.toContain("nidn_pejabat");

    const fieldsMissingTtl = resolveStudentSubmissionFields({
      templateFields: [
        { key: "tempat_lahir", label: "Tempat lahir" },
        { key: "tanggal_lahir", label: "Tanggal lahir" },
        { key: "keperluan", label: "Keperluan" },
      ],
      settings: emptyActiveLetterSettings,
      identity: {},
    });
    expect(fieldsMissingTtl.find((f) => f.key === "tempat_lahir")?.label).toBe("Tempat Lahir");
    expect(fieldsMissingTtl.find((f) => f.key === "tanggal_lahir")?.type).toBe("date");

    const fieldsWithProfileTtl = resolveStudentSubmissionFields({
      templateFields: [
        { key: "tempat_lahir", label: "Tempat lahir" },
        { key: "tanggal_lahir", label: "Tanggal lahir" },
        { key: "keperluan", label: "Keperluan" },
      ],
      settings: emptyActiveLetterSettings,
      identity: { birthPlace: "Kendari", birthDate: "2004-08-15" },
    });
    expect(fieldsWithProfileTtl.map((f) => f.key)).toEqual(["keperluan"]);

    const renderedData = buildStudentLetterData(
      { tempat_lahir: "Kendari", tanggal_lahir: "2004-08-15", keperluan: "Beasiswa" },
      { name: "Andi Pratama", nim: "22101001", program: "Ilmu Hukum" },
      { ...emptyActiveLetterSettings, signer_nip: "0912038401" },
      "001/SKAK/FH/2026",
      new Date("2026-12-07T00:00:00Z"),
    );
    expect(renderedData["tempat_lahir"]).toBe("Kendari");
    expect(renderedData["tanggal_lahir"]).toBe("15 Agustus 2004");
    expect(renderedData["nidn_pejabat"]).toBe("0912038401");
  });

  it("tetap menghasilkan HTML pratinjau valid melalui fallback XML jika mammoth melempar ExternalPromise.resolve is not a function", async () => {
    state.failMammoth = true;
    try {
      const docxBytes = buildComplexDocxBuffer();
      const html = await buildDocxPreviewHtml(docxBytes.buffer as ArrayBuffer);
      expect(html).toContain("SURAT KETERANGAN AKTIF KULIAH");
      expect(html).toContain("<table>");
      expect(html).toContain("NIM / Prodi");
      expect(html).toContain("Keperluan");
    } finally {
      state.failMammoth = false;
    }
  });
});
