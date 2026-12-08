import { Blob as NodeBlob } from "node:buffer";
import PizZip from "pizzip";
import { beforeEach, describe, expect, it, vi } from "vitest";

if (typeof File !== "undefined" && typeof File.prototype.arrayBuffer !== "function") {
  File.prototype.arrayBuffer = function () {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}

const state = vi.hoisted(() => ({
  roles: new Map<string, Set<string>>(),
  tables: {
    profiles: [] as Array<Record<string, unknown>>,
    study_programs: [] as Array<Record<string, unknown>>,
    portal_settings: [] as Array<Record<string, unknown>>,
    letter_templates: [] as Array<Record<string, unknown>>,
    letter_template_versions: [] as Array<Record<string, unknown>>,
    service_requests: [] as Array<Record<string, unknown>>,
    service_request_events: [] as Array<Record<string, unknown>>,
    service_catalog: [] as Array<Record<string, unknown>>,
    service_catalog_submissions: [] as Array<Record<string, unknown>>,
    student_letters: [] as Array<Record<string, unknown>>,
    letters: [] as Array<Record<string, unknown>>,
    notifications: [] as Array<Record<string, unknown>>,
    user_roles: [] as Array<Record<string, unknown>>,
    audit_logs: [] as Array<Record<string, unknown>>,
  },
  storage: new Map<string, Uint8Array>(),
}));

type TableName = keyof typeof state.tables;

function makeQuery(table: TableName, actorUserId: string | null) {
  let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: Record<string, unknown> | Array<Record<string, unknown>> | null = null;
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
    if (!actorUserId) return true; // service role
    if (isStaff()) return true;
    if (table === "service_requests" || table === "service_catalog_submissions") {
      return row["student_id"] === actorUserId;
    }
    if (table === "student_letters") {
      return row["user_id"] === actorUserId;
    }
    if (table === "profiles") {
      return row["user_id"] === actorUserId;
    }
    return true;
  };

  const exec = (): { data: unknown; error: null | { message: string } } => {
    const rows = state.tables[table];
    if (op === "insert" && payload) {
      const items = Array.isArray(payload) ? payload : [payload];
      const inserted: Array<Record<string, unknown>> = [];
      for (const item of items) {
        const id = (item["id"] as string) || crypto.randomUUID();
        const now = new Date().toISOString();
        const codePrefix =
          table === "service_requests"
            ? "LYN-"
            : table === "service_catalog_submissions"
              ? "KST-"
              : "";
        const nextRow: Record<string, unknown> = {
          admin_note: "",
          result_value: "",
          result_file_path: null,
          result_template_id: null,
          reviewed_at: null,
          archived_at: null,
          archived_by: null,
          created_at: now,
          updated_at: now,
          ...(codePrefix ? { code: `${codePrefix}${rows.length + 1}` } : {}),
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
    select: () => builder,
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
      const arr = res.data as Array<Record<string, unknown>>;
      return { data: arr[0] ?? null, error: res.error };
    },
    single: async () => {
      const res = exec();
      const arr = res.data as Array<Record<string, unknown>>;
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
    auth: {
      getUser: async () => ({
        data: { user: actorUserId ? { id: actorUserId } : null },
        error: null,
      }),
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
          if (!bytes) return { data: null, error: new Error("File not found") };
          return { data: new NodeBlob([bytes]) as unknown as Blob, error: null };
        },
        info: async (path: string) => {
          const bytes = state.storage.get(`${bucket}/${path}`);
          if (!bytes) return { data: null, error: new Error("File not found") };
          return { data: { size: bytes.length }, error: null };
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

vi.mock("@/lib/auth-mfa-middleware", () => ({ requireAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: makeClient(null),
}));
vi.mock("@/lib/supabase-admin.server", () => ({
  getSupabaseAdmin: async () => makeClient(null),
}));

import {
  listMyServiceRequests,
  reviewServiceRequest,
  submitServiceRequest,
} from "./services.functions";
import {
  getServiceResultDownload,
  saveResultTemplateSettings,
  uploadServiceResult,
} from "./service-results.functions";
import {
  reviewCustomServiceSubmission,
  submitCustomServiceRequest,
} from "./service-catalog.functions";
import {
  deleteSuketTemplateVersion,
  getStudentLetterDownload,
  getStudentLetterPrintPreview,
  issueStudentLetter,
  previewSuketTemplate,
  reviewStudentLetter,
  reviseStudentLetter,
  saveStudentLetterSettings,
  uploadSuketTemplate,
} from "./student-letters.functions";
import { extractFields } from "./letter-template";

function buildDocxBuffer(text: string): Uint8Array {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>',
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p><w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generate({ type: "uint8array" });
}

const studentId = "11111111-1111-4111-8111-111111111111";
const adminId = "22222222-2222-4222-8222-222222222222";
const superAdminId = "99999999-9999-4999-8999-999999999999";
const programId = "33333333-3333-4333-8333-333333333333";
const templateId = "44444444-4444-4444-8444-444444444444";
const customServiceId = "55555555-5555-4555-8555-555555555555";

const callFn = <TIn, TOut>(fn: unknown, data: TIn, userId: string) =>
  (
    fn as unknown as (args: {
      data: TIn;
      context: { userId: string; supabase: ReturnType<typeof makeClient> };
    }) => Promise<TOut>
  )({
    data,
    context: { userId, supabase: makeClient(userId) },
  });

describe("pengujian alur layanan mahasiswa dari pengajuan hingga hasil layanan", () => {
  beforeEach(() => {
    state.roles.clear();
    state.roles.set(studentId, new Set(["student"]));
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
      },
      {
        user_id: superAdminId,
        display_name: "Super Admin FH",
        nim: "",
        study_program_id: null,
      },
    );
    state.tables.user_roles.push(
      { user_id: studentId, role: "student" },
      { user_id: adminId, role: "admin" },
      { user_id: superAdminId, role: "super_admin" },
    );
  });

  it("layanan bawaan manual: pengajuan -> perlu revisi -> kirim ulang -> tinjau -> unggah PDF hasil -> unduh mahasiswa", async () => {
    const submitted = await callFn<
      {
        service: "cek_plagiasi";
        title: string;
        details: Record<string, string>;
        file_path: string | null;
      },
      { id: string; status: string; automatic: boolean }
    >(
      submitServiceRequest,
      {
        service: "cek_plagiasi",
        title: "",
        details: {
          nama_lengkap: "Nama Palsu",
          nim: "000",
          konsentrasi: "Hukum Pidana",
          plagiasi_ke: "1",
        },
        file_path: `${studentId}/naskah-v1.pdf`,
      },
      studentId,
    );

    expect(submitted.automatic).toBe(false);
    expect(submitted.status).toBe("submitted");

    // Admin meminta revisi pengajuan
    await callFn(
      reviewServiceRequest,
      {
        id: submitted.id,
        status: "revision",
        note: "Unggah naskah bab 1 sampai 5 dalam satu PDF.",
        result_value: "",
      },
      adminId,
    );

    // Mahasiswa tidak bisa mengunduh hasil sebelum disetujui & ada file hasil
    await expect(
      callFn(getServiceResultDownload, { id: submitted.id, kind: "builtin" }, studentId),
    ).rejects.toThrow("Hasil belum tersedia");

    // Mahasiswa memperbaiki pengajuan saat status revision
    const revised = await callFn<
      {
        id: string;
        service: "cek_plagiasi";
        title: string;
        details: Record<string, string>;
        file_path: string | null;
      },
      { id: string; status: string; automatic: boolean }
    >(
      submitServiceRequest,
      {
        id: submitted.id,
        service: "cek_plagiasi",
        title: "",
        details: {
          nama_lengkap: "Nama Palsu",
          nim: "000",
          konsentrasi: "Hukum Pidana",
          plagiasi_ke: "2",
        },
        file_path: `${studentId}/naskah-v2.pdf`,
      },
      studentId,
    );
    expect(revised.status).toBe("submitted");

    // Admin meninjau dan mencantumkan nilai kemiripan
    await callFn(
      reviewServiceRequest,
      {
        id: submitted.id,
        status: "in_review",
        note: "Sedang diperiksa Turnitin.",
        result_value: "14%",
      },
      adminId,
    );

    // Admin mengunggah dokumen PDF hasil layanan
    const pdfBytes = new TextEncoder().encode("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF");
    const pdfFile = new File([pdfBytes], "hasil-plagiasi.pdf", { type: "application/pdf" });
    const formData = new FormData();
    formData.set("id", submitted.id);
    formData.set("kind", "builtin");
    formData.set("file", pdfFile);

    const uploaded = await callFn<FormData, { saved: boolean; result_file_path: string }>(
      uploadServiceResult,
      formData,
      adminId,
    );
    expect(uploaded.saved).toBe(true);
    expect(uploaded.result_file_path).toContain(studentId);

    // Hasil yang sudah diterbitkan tidak bisa ditimpa ulang
    const secondForm = new FormData();
    secondForm.set("id", submitted.id);
    secondForm.set("kind", "builtin");
    secondForm.set("file", pdfFile);
    await expect(callFn(uploadServiceResult, secondForm, adminId)).rejects.toThrow(
      "sudah memiliki hasil",
    );

    // Mahasiswa melihat riwayat lengkap dan mengunduh hasil layanan
    const mine = await callFn<
      undefined,
      { requests: Array<{ status: string; events: unknown[] }> }
    >(listMyServiceRequests, undefined, studentId);
    expect(mine.requests[0]?.status).toBe("approved");
    expect(mine.requests[0]?.events.length).toBeGreaterThanOrEqual(4);

    const download = await callFn<
      { id: string; kind: "builtin" },
      { base64: string; filename: string; mime: string }
    >(getServiceResultDownload, { id: submitted.id, kind: "builtin" }, studentId);
    expect(download.filename).toBe(`hasil-layanan-${submitted.id}.pdf`);
    expect(download.mime).toBe("application/pdf");
    expect(atob(download.base64)).toContain("%PDF-1.4");

    const adminNotifs = state.tables.notifications.filter((n) => n["recipient_id"] === adminId);
    const studentNotifs = state.tables.notifications.filter((n) => n["recipient_id"] === studentId);
    expect(adminNotifs.some((n) => String(n["title"]).includes("Pengajuan baru"))).toBe(true);
    expect(adminNotifs.some((n) => String(n["title"]).includes("Revisi"))).toBe(true);
    expect(studentNotifs.some((n) => String(n["title"]).includes("perlu revisi"))).toBe(true);
    expect(studentNotifs.some((n) => String(n["title"]).includes("sedang ditinjau"))).toBe(true);
    expect(studentNotifs.some((n) => String(n["title"]).includes("Hasil layanan tersedia"))).toBe(
      true,
    );
  });

  it("layanan bawaan dengan template otomatis: pengajuan langsung menerbitkan hasil Word dan dapat diunduh", async () => {
    const tplBytes = buildDocxBuffer(
      "Nomor {{nomor_surat}} Mahasiswa {{nama_mahasiswa}} ({{nim}}) Jurnal {{nama_jurnal}} Judul {{judul_artikel}} TTD {{penandatangan}}",
    );
    state.storage.set("letter-templates/tpl-jurnal.docx", tplBytes);
    state.tables.letter_templates.push({
      id: templateId,
      name: "Suket Validasi Jurnal",
      fields: [{ key: "nama_jurnal", label: "Nama jurnal" }],
      file_path: "tpl-jurnal.docx",
    });

    await callFn(
      saveResultTemplateSettings,
      {
        service: "validasi_jurnal",
        value: {
          template_id: templateId,
          numbering_scheme_id: "surat-keterangan",
          number_prefix: "SJ/FH-UMK",
          signer_name: "Dr. Dekan Uji",
          signer_title: "Dekan",
          field_mapping: { nama_jurnal: "nama_jurnal" },
          constants: {},
        },
      },
      adminId,
    );

    const submitted = await callFn<
      {
        service: "validasi_jurnal";
        title: string;
        details: Record<string, string>;
        file_path: string | null;
      },
      { id: string; status: string; automatic: boolean }
    >(
      submitServiceRequest,
      {
        service: "validasi_jurnal",
        title: "Perlindungan Data Pribadi di Indonesia",
        details: {
          nama_jurnal: "Jurnal Hukum Halu Oleo",
          autor_correspondence: "Andi Pratama",
          bulan_tahun_terbit: "Desember 2026",
          peringkat: "SINTA 2",
          issn: "2502-1234",
          terbitan: "Vol 10 No 2",
          url_artikel: "jurnal.fh.umkendari.ac.id/artikel/1",
        },
        file_path: null,
      },
      studentId,
    );

    expect(submitted.automatic).toBe(true);
    expect(submitted.status).toBe("approved");

    const download = await callFn<
      { id: string; kind: "builtin" },
      { base64: string; filename: string; mime: string }
    >(getServiceResultDownload, { id: submitted.id, kind: "builtin" }, studentId);

    expect(download.filename).toBe(`hasil-layanan-${submitted.id}.docx`);
    const binary = Uint8Array.from(atob(download.base64), (c) => c.charCodeAt(0));
    const xml = new PizZip(binary).file("word/document.xml")?.asText() ?? "";
    expect(xml).toContain("Andi Pratama");
    expect(xml).toContain("22101001");
    expect(xml).toContain("Jurnal Hukum Halu Oleo");
    expect(xml).toContain("Dr. Dekan Uji");
    expect(xml).toContain('w:left="2268"');
  });

  it("layanan formulir tambahan (custom): pengajuan dengan lampiran -> petugas unggah hasil DOCX -> unduh mahasiswa", async () => {
    const fields = [
      {
        id: "keperluan",
        label: "Keperluan",
        type: "short_text",
        required: true,
        options: [],
        helpText: "",
      },
      {
        id: "berkas",
        label: "Lampiran PDF",
        type: "file",
        required: true,
        options: [],
        helpText: "",
      },
    ];
    state.tables.service_catalog.push({
      id: customServiceId,
      slug: "izin-penelitian",
      title: "Surat Izin Penelitian",
      fields,
      is_published: true,
    });

    const docPath = `${studentId}/00000000-0000-4000-8000-000000000099.pdf`;
    state.storage.set(`custom-service-files/${docPath}`, new Uint8Array([37, 80, 68, 70, 45]));

    const created = await callFn<
      { slug: string; answers: Record<string, string> },
      { id: string; code: string; status: string; automatic: boolean }
    >(
      submitCustomServiceRequest,
      {
        slug: "izin-penelitian",
        answers: {
          keperluan: "Observasi Pengadilan Negeri Kendari",
          berkas: JSON.stringify({ path: docPath, name: "proposal.pdf", size: 5 }),
        },
      },
      studentId,
    );
    expect(created.status).toBe("submitted");
    expect(created.automatic).toBe(false);

    const resultDocx = buildDocxBuffer("Surat Izin Penelitian Resmi");
    const resultFile = new File([new Uint8Array(resultDocx)], "izin-penelitian.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const formData = new FormData();
    formData.set("id", created.id);
    formData.set("kind", "custom");
    formData.set("file", resultFile);

    const uploaded = await callFn<FormData, { saved: boolean }>(
      uploadServiceResult,
      formData,
      adminId,
    );
    expect(uploaded.saved).toBe(true);

    const download = await callFn<
      { id: string; kind: "custom" },
      { base64: string; filename: string; mime: string }
    >(getServiceResultDownload, { id: created.id, kind: "custom" }, studentId);
    expect(download.filename).toBe(`hasil-layanan-${created.id}.docx`);
    const binary = Uint8Array.from(atob(download.base64), (c) => c.charCodeAt(0));
    expect(extractFields(binary.buffer as ArrayBuffer)).toEqual([]);
  });

  it("layanan formulir tambahan: validasi angka/tanggal dan peninjauan status Admin (diproses/ditolak/disetujui) serta blokir tinjau sendiri", async () => {
    state.tables.service_catalog.push({
      id: customServiceId,
      slug: "legal-clinic",
      title: "Klinik Hukum",
      fields: [
        {
          id: "semester",
          label: "Semester",
          type: "number",
          required: true,
          options: [],
          helpText: "",
        },
        {
          id: "tanggal_konsultasi",
          label: "Tanggal konsultasi",
          type: "date",
          required: true,
          options: [],
          helpText: "",
        },
      ],
      is_published: true,
    });

    await expect(
      callFn(
        submitCustomServiceRequest,
        {
          slug: "legal-clinic",
          answers: { semester: "bukan-angka", tanggal_konsultasi: "2026-12-10" },
        },
        studentId,
      ),
    ).rejects.toThrow("harus berupa angka");

    await expect(
      callFn(
        submitCustomServiceRequest,
        {
          slug: "legal-clinic",
          answers: { semester: "6", tanggal_konsultasi: "10-12-2026" },
        },
        studentId,
      ),
    ).rejects.toThrow("tanggal yang valid");

    const created = await callFn<
      { slug: string; answers: Record<string, string> },
      { id: string; code: string; status: string }
    >(
      submitCustomServiceRequest,
      {
        slug: "legal-clinic",
        answers: { semester: "6", tanggal_konsultasi: "2026-12-10" },
      },
      studentId,
    );

    // Mahasiswa/admin tidak boleh meninjau pengajuan miliknya sendiri
    state.roles.set(studentId, new Set(["student", "admin"]));
    await expect(
      callFn(
        reviewCustomServiceSubmission,
        { id: created.id, status: "in_review", note: "" },
        studentId,
      ),
    ).rejects.toThrow("ditinjau oleh petugas lain");

    // Admin meninjau menjadi diproses
    await callFn(
      reviewCustomServiceSubmission,
      { id: created.id, status: "in_review", note: "Sedang dijadwalkan." },
      adminId,
    );

    // Penolakan wajib disertai catatan
    await expect(
      callFn(
        reviewCustomServiceSubmission,
        { id: created.id, status: "rejected", note: "" },
        adminId,
      ),
    ).rejects.toThrow("Catatan penolakan wajib diisi");

    // Disetujui tanpa file hasil tetap mengubah status secara final
    await callFn(
      reviewCustomServiceSubmission,
      { id: created.id, status: "approved", note: "Jadwal dikonfirmasi." },
      adminId,
    );

    await expect(
      callFn(
        reviewCustomServiceSubmission,
        { id: created.id, status: "rejected", note: "Batal" },
        adminId,
      ),
    ).rejects.toThrow("tidak sesuai alur");
  });

  it("surat keterangan aktif kuliah: pengajuan manual -> tinjau & unggah hasil Word Admin -> unduh mahasiswa, serta mode otomatis", async () => {
    // 1. Mode manual (tanpa template)
    const manualReqId = "66666666-6666-4666-8666-666666666666";
    const manual = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean }
    >(
      issueStudentLetter,
      {
        request_id: manualReqId,
        answers: { semester: "VI", tahun_akademik: "2025/2026", keperluan: "Beasiswa" },
      },
      studentId,
    );
    expect(manual.automatic).toBe(false);

    const manualDocx = buildDocxBuffer("Surat Aktif Kuliah Disahkan Dekan");
    let binary = "";
    for (const byte of manualDocx) binary += String.fromCharCode(byte);
    await callFn(
      reviewStudentLetter,
      {
        id: manual.id,
        status: "approved",
        note: "Telah ditandatangani",
        document_base64: btoa(binary),
      },
      adminId,
    );

    const dlManual = await callFn<{ id: string }, { filename: string; base64: string }>(
      getStudentLetterDownload,
      { id: manual.id },
      studentId,
    );
    expect(dlManual.filename).toBe(`surat-aktif-kuliah-${manual.id}.docx`);

    // 2. Mode otomatis (dengan template aktif kuliah)
    const autoTemplate = buildDocxBuffer(
      "Keterangan Aktif: {{nama_mahasiswa}} NIM {{nim}} Prodi {{program_studi}} Semester {{semester}}",
    );
    state.storage.set("letter-templates/aktif.docx", autoTemplate);
    state.tables.letter_templates.push({
      id: templateId,
      name: "Template Suket Aktif",
      fields: [{ key: "semester", label: "Semester" }],
      file_path: "aktif.docx",
    });
    await expect(
      callFn(
        saveStudentLetterSettings,
        {
          enabled: true,
          template_id: templateId,
          number_prefix: "SKAK/FH",
          signer_name: "Dr. Dekan Uji",
          signer_title: "Dekan FH",
        },
        adminId,
      ),
    ).rejects.toThrow("Super Admin");

    await callFn(
      saveStudentLetterSettings,
      {
        enabled: true,
        issuance_mode: "automatic",
        template_id: templateId,
        number_prefix: "SKAK/FH",
        signer_name: "Dr. Dekan Uji",
        signer_title: "Dekan FH",
      },
      superAdminId,
    );

    const autoReqId = "77777777-7777-4777-8777-777777777777";
    const issued = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean }
    >(
      issueStudentLetter,
      {
        request_id: autoReqId,
        answers: { semester: "VII" },
      },
      studentId,
    );
    expect(issued.automatic).toBe(true);

    const dlAuto = await callFn<{ id: string }, { filename: string; base64: string }>(
      getStudentLetterDownload,
      { id: issued.id },
      studentId,
    );
    const outBytes = Uint8Array.from(atob(dlAuto.base64), (c) => c.charCodeAt(0));
    const xml = new PizZip(outBytes).file("word/document.xml")?.asText() ?? "";
    expect(xml).toContain("Andi Pratama");
    expect(xml).toContain("VII");

    const dlPdf = await callFn<
      { id: string; format: "pdf" },
      { filename: string; base64: string; mime: string }
    >(getStudentLetterDownload, { id: issued.id, format: "pdf" }, studentId);
    expect(dlPdf.filename).toBe(`surat-aktif-kuliah-${issued.id}.pdf`);
    expect(dlPdf.mime).toBe("application/pdf");
    expect(atob(dlPdf.base64).slice(0, 5)).toBe("%PDF-");

    const adminLetterNotifs = state.tables.notifications.filter(
      (n) => n["recipient_id"] === adminId && n["notification_type"] === "student_letter",
    );
    const studentLetterNotifs = state.tables.notifications.filter(
      (n) => n["recipient_id"] === studentId && n["notification_type"] === "student_letter",
    );
    expect(
      adminLetterNotifs.some((n) => String(n["title"]).includes("Pengajuan Surat Aktif Kuliah")),
    ).toBe(true);
    expect(
      studentLetterNotifs.some((n) => String(n["title"]).includes("Surat Aktif Kuliah disetujui")),
    ).toBe(true);
    expect(studentLetterNotifs.some((n) => String(n["title"]).includes("diterbitkan"))).toBe(true);
  });

  it("suket aktif terpadu: upload DOCX Super Admin -> pratinjau Kop/Footer -> verifikasi admin & revisi -> terbit Word+PDF", async () => {
    state.tables.portal_settings.push({
      key: "letterhead",
      value: {
        line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
        line2: "FAKULTAS HUKUM",
        address: "Jl. KH. Ahmad Dahlan No. 10 Kendari",
        template_html: "<p><strong>KOP RESMI KAMPUS</strong></p>",
        footer_html: "<p>Footer Resmi Kampus</p>",
      },
    });

    const suketDocx = buildDocxBuffer(
      "Nomor {{nomor_surat}} menerangkan {{nama}} ({{nim}}) Prodi {{program_studi}} Semester {{semester}} Keperluan {{keperluan}} Pejabat {{nama_pejabat}}",
    );
    let bin = "";
    for (const byte of suketDocx) bin += String.fromCharCode(byte);
    const b64 = btoa(bin);

    // Admin biasa dilarang unggah template Suket Aktif
    await expect(
      callFn(
        uploadSuketTemplate,
        {
          name: "Template Suket Resmi",
          filename: "suket-resmi.docx",
          file_base64: b64,
          activate: true,
        },
        adminId,
      ),
    ).rejects.toThrow("Super Admin");

    const uploaded = await callFn<
      {
        name: string;
        filename: string;
        file_base64: string;
        activate: boolean;
      },
      { templateId: string; versionId: string; version: number; activated: boolean }
    >(
      uploadSuketTemplate,
      {
        name: "Template Suket Resmi",
        filename: "suket-resmi.docx",
        file_base64: b64,
        activate: true,
      },
      superAdminId,
    );
    expect(uploaded.version).toBe(1);
    expect(uploaded.activated).toBe(true);

    const preview = await callFn<
      { versionId: string; origin: string },
      { html: string; headerIncluded: boolean }
    >(
      previewSuketTemplate,
      { versionId: uploaded.versionId, origin: "https://fh.umkendari.ac.id" },
      superAdminId,
    );
    expect(preview.headerIncluded).toBe(true);
    expect(preview.html).toContain("KOP RESMI KAMPUS");
    expect(preview.html).toContain("Footer Resmi Kampus");

    // Tidak boleh menghapus versi aktif
    await expect(
      callFn(deleteSuketTemplateVersion, { versionId: uploaded.versionId }, superAdminId),
    ).rejects.toThrow("aktif");

    // Aktifkan mode verifikasi admin
    await callFn(
      saveStudentLetterSettings,
      {
        enabled: true,
        issuance_mode: "admin_verification",
        template_id: uploaded.templateId,
        template_version_id: uploaded.versionId,
        numbering_scheme_id: "surat-keterangan",
        number_prefix: "KET",
        signer_name: "Dr. Ahmad Hidayat, S.H., M.H.",
        signer_title: "Dekan Fakultas Hukum",
      },
      superAdminId,
    );

    const reqId = "88888888-8888-4888-8888-888888888888";
    const sub = await callFn<
      { request_id: string; answers: Record<string, string> },
      { id: string; automatic: boolean }
    >(
      issueStudentLetter,
      {
        request_id: reqId,
        answers: { semester: "VI", keperluan: "Beasiswa Daerah" },
      },
      studentId,
    );
    expect(sub.automatic).toBe(false);

    // Admin minta revisi
    await callFn(
      reviewStudentLetter,
      { id: sub.id, status: "revision", note: "Tuliskan nama beasiswa secara lengkap." },
      adminId,
    );

    // Mahasiswa revisi
    await callFn(
      reviseStudentLetter,
      { id: sub.id, answers: { semester: "VI", keperluan: "Beasiswa Unggulan Daerah 2026" } },
      studentId,
    );

    // Admin setujui tanpa upload manual (auto-generate DOCX & PDF dari template aktif)
    const reviewed = await callFn<
      { id: string; status: "approved"; note: string },
      { saved: boolean; letter_number: string }
    >(reviewStudentLetter, { id: sub.id, status: "approved", note: "Disetujui" }, adminId);
    expect(reviewed.saved).toBe(true);
    expect(reviewed.letter_number).toContain("/KET/");

    const printRes = await callFn<{ id: string; origin: string }, { html?: string }>(
      getStudentLetterPrintPreview,
      { id: sub.id, origin: "https://fh.umkendari.ac.id" },
      studentId,
    );
    expect(printRes.html).toContain("KOP RESMI KAMPUS");
    expect(printRes.html).toContain("Footer Resmi Kampus");
    expect(printRes.html).toContain("Beasiswa Unggulan Daerah 2026");

    const pdfDl = await callFn<{ id: string; format: "pdf" }, { base64: string; mime: string }>(
      getStudentLetterDownload,
      { id: sub.id, format: "pdf" },
      studentId,
    );
    expect(pdfDl.mime).toBe("application/pdf");
    expect(atob(pdfDl.base64).slice(0, 5)).toBe("%PDF-");
  });
});
