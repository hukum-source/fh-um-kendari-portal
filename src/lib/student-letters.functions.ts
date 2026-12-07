import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "./auth-mfa-middleware";
import { getSupabaseAdmin } from "./supabase-admin.server";
import {
  activeLetterInputSchema,
  activeLetterSettingsSchema,
  analyzeSuketPlaceholders,
  buildStudentLetterData,
  emptyActiveLetterSettings,
  parseActiveLetterSettings,
  resolveStudentSubmissionFields,
  reviseLetterInputSchema,
  studentLetterFields,
  validateStudentLetterAnswers,
  type ActiveLetterSettings,
  type SuketPlaceholderDiagnostics,
} from "./student-letter-schema";
import { extractFields } from "./letter-template";
import { renderStudentLetter } from "./student-letter-document.server";
import { buildDocxPreviewHtml, convertDocxBytesToPdf } from "./suket-pdf-generator.server";
import {
  ensureSuketKopAndFooterInDocx,
  readPortalLetterheadForDocx,
} from "./suket-kop-footer.server";
import { manualActiveFields } from "./service-result-schema";
import {
  allocateUniqueFallbackNumber,
  allocateUniqueOutgoingNumber,
  assertUniqueLetterNumber,
  readNumberingSchemes,
  readTemplateMetaMap,
  writeNumberingSchemes,
} from "./letter-numbering.server";
import type { OutgoingNumberingScheme } from "./outgoing-letter-config";
import { notifyRecipients, notifyStaffRoles } from "./notifications.server";
import { statusLabels, type ServiceStatus } from "./service-config";
import {
  suketClient,
  type SuketLetterTemplateRow,
  type SuketStudentLetterEventRow,
  type SuketStudentLetterRow,
} from "./suket-database";
import { normalizeStudentSemester } from "./student-profile-rules";

const settingsKey = "active_student_letter";
const templateMetaSettingsKey = "suket_template_versions_meta";
const bucket = "student-letter-results";
const templateBucket = "letter-templates";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const STUDENT_EXTRAS_KEY = "student_profile_extras";

export type SuketTemplateVersionItem = {
  id: string;
  name: string;
  letter_type: string;
  file_name: string;
  file_path: string;
  version_number: number;
  is_active: boolean;
  uploaded_by_name: string;
  created_at: string;
  archived_at: string | null;
  fields: Array<{ key: string; label: string }>;
  placeholder_diagnostics: SuketPlaceholderDiagnostics | null;
};

export type SuketLetterRowItem = {
  id: string;
  user_id?: string;
  letter_number: string;
  request_code: string;
  template_id: string | null;
  template_name: string;
  template_version: number | null;
  issuance_mode: "automatic" | "admin_verification";
  answers: Json;
  file_path: string;
  pdf_file_path: string;
  purpose: string;
  semester: string;
  academic_year: string;
  student_snapshot: Json;
  signer_snapshot: Json;
  attachment_path: string | null;
  verification_code: string;
  status: string;
  admin_note: string;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
  events?: Array<{
    id: string;
    actor_name: string;
    status: string;
    note: string;
    created_at: string;
  }>;
};

async function permissions(db: SupabaseClient<Database>, userId: string) {
  const [admin, superAdmin, student] = await Promise.all([
    db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "student" }),
  ]);
  if (admin.error || superAdmin.error || student.error)
    throw new Error("Izin akun belum dapat diverifikasi.");
  const isSuperAdmin = Boolean(superAdmin.data);
  const isAdmin = Boolean(admin.data);
  const staff = isAdmin || isSuperAdmin;
  if (!staff && !student.data) throw new Error("Akses ditolak.");
  return { staff, isAdmin, isSuperAdmin, student: Boolean(student.data) };
}

async function readSettingsState(
  db: SupabaseClient<Database>,
): Promise<{ settings: ActiveLetterSettings; exists: boolean }> {
  const r = await db.from("portal_settings").select("value").eq("key", settingsKey).maybeSingle();
  if (r.error) throw new Error("Pengaturan surat belum dapat dimuat.");
  if (!r.data) {
    return { settings: emptyActiveLetterSettings, exists: false };
  }
  const parsed = activeLetterSettingsSchema.safeParse(r.data.value);
  return {
    settings: parsed.success ? parsed.data : emptyActiveLetterSettings,
    exists: true,
  };
}

type StudentProfileExtras = {
  semester: number | null;
  birthPlace: string;
  birthDate: string;
};

async function readStudentProfileExtras(
  db: SupabaseClient<Database>,
  userId: string,
  claims?: Record<string, unknown>,
): Promise<StudentProfileExtras> {
  let semester: number | null = null;
  let birthPlace = "";
  let birthDate = "";
  try {
    const r = await db
      .from("portal_settings")
      .select("value")
      .eq("key", STUDENT_EXTRAS_KEY)
      .maybeSingle();
    const val = r.data?.value;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const entry = (val as Record<string, Record<string, unknown>>)[userId];
      if (entry) {
        semester = normalizeStudentSemester(entry["semester"]);
        birthPlace = String(entry["tempat_lahir"] ?? entry["birth_place"] ?? "").trim();
        birthDate = String(entry["tanggal_lahir"] ?? entry["birth_date"] ?? "").trim();
      }
    }
  } catch {
    /* ignore extras read error */
  }
  const meta = claims?.["user_metadata"];
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    const m = meta as Record<string, unknown>;
    if (semester === null) semester = normalizeStudentSemester(m["semester"]);
    if (!birthPlace) birthPlace = String(m["tempat_lahir"] ?? m["birth_place"] ?? "").trim();
    if (!birthDate) birthDate = String(m["tanggal_lahir"] ?? m["birth_date"] ?? "").trim();
  }
  return { semester, birthPlace, birthDate };
}

type FallbackTemplateVersionMeta = {
  file_name: string;
  version_number: number;
  is_active: boolean;
  archived_at: string | null;
  uploaded_by_name: string;
  placeholder_diagnostics: SuketPlaceholderDiagnostics | null;
};

type FallbackTemplateVersionMetaMap = Record<string, FallbackTemplateVersionMeta>;

function isMissingSuketSchemaError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("could not find the")
  );
}

function isBucketMissingError(error: { message?: string | null } | null | undefined): boolean {
  const msg = String(error?.message ?? "").toLowerCase();
  return msg.includes("bucket not found") || msg.includes("does not exist");
}

async function ensurePrivateBucket(
  adminClient: SupabaseClient<Database> | null,
  bucketName: string,
  fileSizeLimit: number,
  allowedMimeTypes?: string[],
): Promise<void> {
  if (!adminClient) return;
  const storage = adminClient.storage as unknown as {
    getBucket?: (id: string) => Promise<{ data: unknown; error: unknown }>;
    createBucket?: (
      id: string,
      options: { public: boolean; fileSizeLimit?: number; allowedMimeTypes?: string[] },
    ) => Promise<{ error: unknown }>;
  };
  if (typeof storage.createBucket !== "function") return;
  try {
    if (typeof storage.getBucket === "function") {
      const existing = await storage.getBucket(bucketName);
      if (!existing.error && existing.data) return;
    }
    await storage.createBucket(bucketName, {
      public: false,
      fileSizeLimit,
      ...(allowedMimeTypes ? { allowedMimeTypes } : {}),
    });
  } catch {
    /* ignore if bucket already exists or storage mock omits bucket API */
  }
}

function decodeBase64Bytes(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(base64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function readFallbackTemplateVersionsMeta(
  db: SupabaseClient<Database>,
): Promise<FallbackTemplateVersionMetaMap> {
  try {
    const res = await db
      .from("portal_settings")
      .select("value")
      .eq("key", templateMetaSettingsKey)
      .maybeSingle();
    const val = res.data?.value;
    if (!val || typeof val !== "object" || Array.isArray(val)) return {};
    const out: FallbackTemplateVersionMetaMap = {};
    for (const [id, raw] of Object.entries(val as Record<string, unknown>)) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      const entry = raw as Record<string, unknown>;
      out[id] = {
        file_name: typeof entry["file_name"] === "string" ? entry["file_name"] : "",
        version_number:
          typeof entry["version_number"] === "number" && Number.isFinite(entry["version_number"])
            ? entry["version_number"]
            : 1,
        is_active: Boolean(entry["is_active"]),
        archived_at: typeof entry["archived_at"] === "string" ? entry["archived_at"] : null,
        uploaded_by_name:
          typeof entry["uploaded_by_name"] === "string" ? entry["uploaded_by_name"] : "Super Admin",
        placeholder_diagnostics:
          entry["placeholder_diagnostics"] &&
          typeof entry["placeholder_diagnostics"] === "object" &&
          !Array.isArray(entry["placeholder_diagnostics"]) &&
          "allKeys" in entry["placeholder_diagnostics"]
            ? (entry["placeholder_diagnostics"] as unknown as SuketPlaceholderDiagnostics)
            : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function writeFallbackTemplateVersionsMeta(
  db: SupabaseClient<Database>,
  metaMap: FallbackTemplateVersionMetaMap,
  userId: string,
) {
  const res = await db.from("portal_settings").upsert({
    key: templateMetaSettingsKey,
    value: metaMap as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (res.error) {
    throw new Error("Metadata versi template belum dapat disimpan.");
  }
}

async function readTemplateRow(
  db: SupabaseClient<Database>,
  templateId: string,
): Promise<SuketLetterTemplateRow | null> {
  const sdb = suketClient(db);
  const full = await sdb
    .from("letter_templates")
    .select(
      "id,name,file_path,fields,created_by,created_at,updated_at,letter_category,version_number,file_name,is_active,archived_at,uploaded_by_name,placeholder_diagnostics",
    )
    .eq("id", templateId)
    .maybeSingle();
  if (!full.error) return full.data;

  // Fallback for schemas or mocks before migration 0058
  const legacy = await db
    .from("letter_templates")
    .select("id,name,file_path,fields,created_by,created_at,updated_at")
    .eq("id", templateId)
    .maybeSingle();
  if (legacy.error) throw new Error("Template surat belum dapat diperiksa.");
  if (!legacy.data) return null;
  const fallbackMeta = (await readFallbackTemplateVersionsMeta(db))[legacy.data.id];
  return {
    ...legacy.data,
    letter_category:
      fallbackMeta || legacy.data.file_path.startsWith("suket-aktif/") ? "suket_aktif" : "general",
    version_number: fallbackMeta?.version_number ?? 1,
    file_name:
      fallbackMeta?.file_name ||
      legacy.data.file_path.split("/").pop() ||
      `${legacy.data.name}.docx`,
    is_active: fallbackMeta?.is_active ?? true,
    archived_at: fallbackMeta?.archived_at ?? null,
    uploaded_by_name: fallbackMeta?.uploaded_by_name ?? "",
    placeholder_diagnostics: (fallbackMeta?.placeholder_diagnostics ?? {}) as unknown as Json,
  };
}

async function readSuketTemplateVersions(
  db: SupabaseClient<Database>,
  activeTemplateId: string | null,
): Promise<SuketTemplateVersionItem[]> {
  const sdb = suketClient(db);
  const res = await sdb
    .from("letter_templates")
    .select(
      "id,name,file_path,fields,created_at,letter_category,version_number,file_name,is_active,archived_at,uploaded_by_name,placeholder_diagnostics",
    )
    .eq("letter_category", "suket_aktif")
    .order("version_number", { ascending: false })
    .limit(100);

  if (!res.error) {
    return (res.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      letter_type: "Surat Keterangan Aktif Kuliah",
      file_name: row.file_name || row.file_path.split("/").pop() || `${row.name}.docx`,
      file_path: row.file_path,
      version_number: row.version_number ?? 1,
      is_active: Boolean(row.is_active || row.id === activeTemplateId),
      uploaded_by_name: row.uploaded_by_name || "Super Admin",
      created_at: row.created_at,
      archived_at: row.archived_at ?? null,
      fields: z
        .array(z.object({ key: z.string(), label: z.string() }))
        .catch([])
        .parse(row.fields),
      placeholder_diagnostics:
        row.placeholder_diagnostics &&
        typeof row.placeholder_diagnostics === "object" &&
        !Array.isArray(row.placeholder_diagnostics) &&
        "allKeys" in row.placeholder_diagnostics
          ? (row.placeholder_diagnostics as unknown as SuketPlaceholderDiagnostics)
          : null,
    }));
  }

  // Fallback for schemas before migration 0058
  const [legacy, fallbackMeta] = await Promise.all([
    db
      .from("letter_templates")
      .select("id,name,file_path,fields,created_at")
      .order("created_at", { ascending: true })
      .limit(200),
    readFallbackTemplateVersionsMeta(db),
  ]);
  if (legacy.error) return [];

  const suketRows = (legacy.data ?? []).filter(
    (row) =>
      Boolean(fallbackMeta[row.id]) ||
      row.file_path.startsWith("suket-aktif/") ||
      row.id === activeTemplateId,
  );

  return suketRows
    .map((row, idx) => {
      const meta = fallbackMeta[row.id];
      return {
        id: row.id,
        name: row.name,
        letter_type: "Surat Keterangan Aktif Kuliah",
        file_name: meta?.file_name || row.file_path.split("/").pop() || `${row.name}.docx`,
        file_path: row.file_path,
        version_number: meta?.version_number ?? idx + 1,
        is_active: Boolean(row.id === activeTemplateId || (!activeTemplateId && meta?.is_active)),
        uploaded_by_name: meta?.uploaded_by_name || "Super Admin",
        created_at: row.created_at,
        archived_at: meta?.archived_at ?? null,
        fields: z
          .array(z.object({ key: z.string(), label: z.string() }))
          .catch([])
          .parse(row.fields),
        placeholder_diagnostics: meta?.placeholder_diagnostics ?? null,
      };
    })
    .sort((a, b) => b.version_number - a.version_number);
}

async function readStudentLettersList(
  db: SupabaseClient<Database>,
  userId: string,
  isStaff: boolean,
): Promise<SuketLetterRowItem[]> {
  const sdb = suketClient(db);
  let query = sdb
    .from("student_letters")
    .select(
      "id,user_id,letter_number,request_code,template_id,template_name,template_version,issuance_mode,answers,file_path,pdf_file_path,purpose,semester,academic_year,student_snapshot,signer_snapshot,attachment_path,verification_code,status,admin_note,issued_at,created_at,updated_at",
    )
    .order("created_at", { ascending: false })
    .limit(isStaff ? 300 : 100);

  if (!isStaff) {
    query = query.eq("user_id", userId);
  }

  const res = await query;
  let rows: SuketLetterRowItem[] = [];
  if (!res.error) {
    rows = (res.data ?? []).map((r) => ({
      id: r.id,
      user_id: r.user_id,
      letter_number: r.letter_number,
      request_code: r.request_code || r.letter_number,
      template_id: r.template_id ?? null,
      template_name: r.template_name,
      template_version: r.template_version ?? null,
      issuance_mode: r.issuance_mode ?? "automatic",
      answers: r.answers,
      file_path: r.file_path ?? "",
      pdf_file_path: r.pdf_file_path ?? "",
      purpose: r.purpose ?? "",
      semester: r.semester ?? "",
      academic_year: r.academic_year ?? "",
      student_snapshot: r.student_snapshot ?? {},
      signer_snapshot: r.signer_snapshot ?? {},
      attachment_path: r.attachment_path ?? null,
      verification_code: r.verification_code ?? "",
      status: r.status,
      admin_note: r.admin_note ?? "",
      issued_at: r.issued_at ?? null,
      created_at: r.created_at,
      updated_at: r.updated_at ?? r.created_at,
    }));
  } else {
    // Fallback for mocks/schemas before migration 0058
    let legacyQuery = db
      .from("student_letters")
      .select(
        "id,user_id,letter_number,template_id,template_name,answers,status,admin_note,file_path,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(isStaff ? 300 : 100);
    if (!isStaff) {
      legacyQuery = legacyQuery.eq("user_id", userId);
    }
    const legacy = await legacyQuery;
    if (legacy.error) throw new Error("Data surat belum dapat dimuat.");
    rows = (legacy.data ?? []).map((r) => ({
      id: r.id,
      user_id: r.user_id,
      letter_number: r.letter_number,
      request_code: r.letter_number,
      template_id: r.template_id ?? null,
      template_name: r.template_name,
      template_version: null,
      issuance_mode: "automatic",
      answers: r.answers,
      file_path: r.file_path ?? "",
      pdf_file_path: "",
      purpose: "",
      semester: "",
      academic_year: "",
      student_snapshot: {},
      signer_snapshot: {},
      attachment_path: null,
      verification_code: "",
      status: r.status,
      admin_note: r.admin_note ?? "",
      issued_at: r.status === "approved" ? r.created_at : null,
      created_at: r.created_at,
      updated_at: r.created_at,
    }));
  }

  // Attach events if student_letter_events table exists
  if (rows.length > 0) {
    try {
      const ids = rows.map((r) => r.id);
      const eventsRes = await sdb
        .from("student_letter_events")
        .select("id,letter_id,actor_name,status,note,created_at")
        .in("letter_id", ids)
        .order("created_at", { ascending: true })
        .limit(1000);
      if (!eventsRes.error && eventsRes.data) {
        const grouped = new Map<string, SuketLetterRowItem["events"]>();
        for (const ev of eventsRes.data) {
          const list = grouped.get(ev.letter_id) ?? [];
          list.push({
            id: ev.id,
            actor_name: ev.actor_name,
            status: ev.status,
            note: ev.note,
            created_at: ev.created_at,
          });
          grouped.set(ev.letter_id, list);
        }
        rows = rows.map((r) => ({ ...r, events: grouped.get(r.id) ?? [] }));
      }
    } catch {
      /* ignore if table absent in mocks */
    }
  }

  return rows;
}

async function recordLetterEvent(
  db: SupabaseClient<Database>,
  input: {
    letterId: string;
    actorId: string | null;
    actorName: string;
    status: string;
    note?: string;
    metadata?: Record<string, unknown>;
  },
) {
  try {
    const sdb = suketClient(db);
    await sdb.from("student_letter_events").insert({
      letter_id: input.letterId,
      actor_id: input.actorId,
      actor_name: input.actorName,
      status: input.status,
      note: input.note ?? "",
      metadata: (input.metadata ?? {}) as unknown as NonNullable<Json>,
    });
  } catch {
    /* ignore gracefully if events table absent in legacy tests */
  }
}

async function resolveActorName(db: SupabaseClient<Database>, userId: string): Promise<string> {
  const res = await db.from("profiles").select("display_name").eq("user_id", userId).maybeSingle();
  return res.data?.display_name?.trim() || "Petugas";
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export const getStudentLetterWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const role = await permissions(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    if (role.isSuperAdmin && adminClient) {
      await ensurePrivateBucket(adminClient, templateBucket, 10 * 1024 * 1024, [DOCX_MIME]);
    }
    const [{ settings, exists: settingsExists }, profile, letters] = await Promise.all([
      readSettingsState(db),
      context.supabase
        .from("profiles")
        .select("display_name,nim,study_program_id,nim_verified")
        .eq("user_id", context.userId)
        .maybeSingle(),
      readStudentLettersList(role.staff ? db : context.supabase, context.userId, role.staff),
    ]);
    if (profile.error) throw new Error("Data surat belum dapat dimuat.");

    const [template, studentExtras, program] = await Promise.all([
      settings.template_id ? readTemplateRow(db, settings.template_id) : Promise.resolve(null),
      readStudentProfileExtras(db, context.userId, context.claims),
      profile.data?.study_program_id
        ? context.supabase
            .from("study_programs")
            .select("name,degree")
            .eq("id", profile.data.study_program_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (program.error) throw new Error("Program studi belum dapat dimuat.");

    const templateFields = z
      .array(z.object({ key: z.string(), label: z.string() }))
      .catch([])
      .parse(template?.fields ?? []);

    const identity = {
      name: profile.data?.display_name ?? "",
      nim: profile.data?.nim ?? "",
      program: program.data?.name ?? "",
      faculty: settings.default_faculty || "Fakultas Hukum",
      semester: studentExtras.semester ? String(studentExtras.semester) : "",
      academicYear: settings.default_academic_year || "",
      academicStatus: settings.default_academic_status || "Aktif Kuliah",
      birthPlace: studentExtras.birthPlace,
      birthDate: studentExtras.birthDate,
      nimVerified: Boolean(profile.data?.nim_verified),
    };

    const resolvedFields = template
      ? resolveStudentSubmissionFields({ templateFields, settings, identity })
      : settingsExists
        ? resolveStudentSubmissionFields({ templateFields: [], settings, identity })
        : manualActiveFields.map((f) => ({
            key: f.key,
            label: f.label,
            type: "text" as const,
            required: true,
            options: [],
            helpText: "",
          }));

    let templateVersions: SuketTemplateVersionItem[] = [];
    let schemes: OutgoingNumberingScheme[] = [];
    let activeDiagnostics: SuketPlaceholderDiagnostics | null = null;
    let auditActivities: SuketStudentLetterEventRow[] = [];

    if (role.isSuperAdmin) {
      const [versions, allSchemes] = await Promise.all([
        readSuketTemplateVersions(db, settings.template_id),
        readNumberingSchemes(db),
      ]);
      templateVersions = versions;
      schemes = allSchemes;

      if (template) {
        try {
          const tplFile = await db.storage.from(templateBucket).download(template.file_path);
          if (tplFile.data) {
            activeDiagnostics = analyzeSuketPlaceholders(
              await tplFile.data.arrayBuffer(),
              settings,
              settings.extra_fields,
            );
          }
        } catch {
          /* ignore */
        }
      }
      try {
        const sdb = suketClient(db);
        const ev = await sdb
          .from("student_letter_events")
          .select("id,letter_id,actor_id,actor_name,status,note,metadata,created_at")
          .order("created_at", { ascending: false })
          .limit(30);
        if (!ev.error && ev.data) auditActivities = ev.data;
      } catch {
        /* ignore */
      }
    }

    const stats = {
      total: letters.length,
      submitted: letters.filter((l) => l.status === "submitted").length,
      in_review: letters.filter((l) => l.status === "in_review").length,
      revision: letters.filter((l) => l.status === "revision").length,
      approved: letters.filter((l) => l.status === "approved").length,
      rejected: letters.filter((l) => l.status === "rejected").length,
    };

    const serviceEnabled = settingsExists ? settings.enabled : true;

    return {
      staff: role.staff,
      isAdmin: role.isAdmin,
      isSuperAdmin: role.isSuperAdmin,
      enabled: serviceEnabled,
      issuanceMode: settings.issuance_mode,
      requirementsText: settings.requirements_text,
      attachmentRequired: settings.attachment_required,
      attachmentLabel: settings.attachment_label,
      settings: role.isSuperAdmin ? settings : null,
      available: Boolean(template),
      fields: resolvedFields,
      templateName: template?.name ?? "",
      templateVersion: template?.version_number ?? null,
      templateVersions,
      schemes,
      activeDiagnostics,
      stats,
      auditActivities,
      letters,
      identity,
    };
  });

export const saveStudentLetterSettings = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => parseActiveLetterSettings(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.isSuperAdmin) {
      throw new Error(
        "Hanya Super Admin yang dapat mengelola pengaturan layanan dan template Suket Aktif.",
      );
    }
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;

    let diagnostics: SuketPlaceholderDiagnostics | null = null;
    if (data.template_id) {
      const row = await readTemplateRow(db, data.template_id);
      if (!row) throw new Error("Template tidak ditemukan.");
      const file = await db.storage.from(templateBucket).download(row.file_path);
      if (file.error || !file.data) {
        if (data.enabled) {
          throw new Error("Berkas template tidak tersedia.");
        }
      } else {
        const buf = await file.data.arrayBuffer();
        try {
          renderStudentLetter(buf, {}, { preserveLayout: true });
        } catch {
          throw new Error("Isian template Word tidak valid. Periksa penulisan {{...}}.");
        }
        diagnostics = analyzeSuketPlaceholders(buf, data, data.extra_fields);
      }
    }
    if (data.numbering_scheme_id) {
      const schemes = await readNumberingSchemes(db);
      const scheme = schemes.find((s) => s.id === data.numbering_scheme_id);
      if (!scheme) throw new Error("Skema penomoran surat yang dipilih tidak ditemukan.");
      if (!data.number_prefix.trim()) {
        data.number_prefix = scheme.code;
      }
    }
    const result = await db.from("portal_settings").upsert({
      key: settingsKey,
      value: data as unknown as NonNullable<Json>,
      is_public: false,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (result.error) throw new Error("Pengaturan belum dapat disimpan.");

    return { saved: true, diagnostics };
  });

const uploadSuketTemplateInputSchema = z.object({
  name: z.string().trim().min(2, "Nama template minimal 2 karakter.").max(160),
  file_name: z.string().trim().min(1, "Nama berkas template wajib ada.").max(200),
  file_base64: z.string().min(1, "Berkas template tidak boleh kosong.").max(14_000_000),
  activate_immediately: z.boolean().optional().default(false),
});

export const uploadSuketTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => {
    const parsed = uploadSuketTemplateInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message || "Data unggahan template tidak valid.");
    }
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengunggah template Suket Aktif.");
    }
    if (!data.file_name.toLowerCase().endsWith(".docx")) {
      throw new Error("Gunakan file Word berformat .docx.");
    }

    let bytes: Uint8Array;
    try {
      bytes = decodeBase64Bytes(data.file_base64);
    } catch {
      throw new Error("Berkas Word tidak valid.");
    }
    if (bytes.length === 0) {
      throw new Error("Berkas Word kosong atau tidak dapat dibaca.");
    }
    if (bytes.length > 10 * 1024 * 1024) {
      throw new Error("Ukuran file template maksimal 10 MB.");
    }

    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    let extractedFields: Array<{ key: string; label: string }> = [];
    try {
      extractedFields = extractFields(buffer);
      // Validate Docxtemplater syntax with split-run repair
      renderStudentLetter(buffer, {}, { preserveLayout: true });
    } catch {
      throw new Error(
        "File Word (.docx) tidak dapat diproses. Pastikan tidak rusak dan penulisan placeholder {{...}} benar.",
      );
    }

    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    const sdb = suketClient(db);
    await ensurePrivateBucket(adminClient, templateBucket, 10 * 1024 * 1024, [DOCX_MIME]);

    const [{ settings }, uploaderName, existingVersions] = await Promise.all([
      readSettingsState(db),
      resolveActorName(db, context.userId),
      readSuketTemplateVersions(db, null),
    ]);

    const diagnostics = analyzeSuketPlaceholders(buffer, settings, settings.extra_fields);
    const nextVersion =
      existingVersions.reduce((max, item) => Math.max(max, item.version_number), 0) + 1;

    const storagePath = `suket-aktif/${crypto.randomUUID()}.docx`;
    let up = await db.storage.from(templateBucket).upload(storagePath, bytes, {
      contentType: DOCX_MIME,
    });
    if (up.error && isBucketMissingError(up.error)) {
      if (adminClient) {
        await ensurePrivateBucket(adminClient, templateBucket, 10 * 1024 * 1024, [DOCX_MIME]);
        up = await db.storage.from(templateBucket).upload(storagePath, bytes, {
          contentType: DOCX_MIME,
        });
      }
      if (up.error && isBucketMissingError(up.error)) {
        throw new Error(
          "Bucket penyimpanan template 'letter-templates' belum tersedia. Hubungi administrator atau periksa konfigurasi penyimpanan.",
        );
      }
    }
    if (up.error) throw new Error("Gagal mengunggah berkas template ke penyimpanan.");

    const nowIso = new Date().toISOString();
    let supports0058 = true;
    if (data.activate_immediately) {
      const deactivateRes = await sdb
        .from("letter_templates")
        .update({ is_active: false, archived_at: nowIso })
        .eq("letter_category", "suket_aktif")
        .eq("is_active", true);
      if (deactivateRes.error) {
        if (isMissingSuketSchemaError(deactivateRes.error)) {
          supports0058 = false;
        } else {
          await db.storage.from(templateBucket).remove([storagePath]);
          throw new Error("Template aktif sebelumnya belum dapat diarsipkan.");
        }
      }
    }

    let templateId = "";
    let versionNumber = nextVersion;

    if (supports0058) {
      const inserted = await sdb
        .from("letter_templates")
        .insert({
          name: data.name,
          file_path: storagePath,
          file_name: data.file_name,
          fields: extractedFields as unknown as NonNullable<Json>,
          letter_category: "suket_aktif",
          version_number: nextVersion,
          is_active: data.activate_immediately,
          uploaded_by_name: uploaderName,
          placeholder_diagnostics: diagnostics as unknown as NonNullable<Json>,
          created_by: context.userId,
        })
        .select("id,version_number")
        .single();

      if (!inserted.error && inserted.data) {
        templateId = inserted.data.id;
        versionNumber = inserted.data.version_number ?? nextVersion;
      } else if (isMissingSuketSchemaError(inserted.error)) {
        supports0058 = false;
      } else {
        await db.storage.from(templateBucket).remove([storagePath]);
        throw new Error("Template belum dapat disimpan ke database.");
      }
    }

    if (!supports0058) {
      const legacyInserted = await db
        .from("letter_templates")
        .insert({
          name: data.name,
          file_path: storagePath,
          fields: extractedFields as unknown as NonNullable<Json>,
          created_by: context.userId,
          updated_at: nowIso,
        })
        .select("id")
        .single();

      if (legacyInserted.error || !legacyInserted.data) {
        await db.storage.from(templateBucket).remove([storagePath]);
        throw new Error("Template belum dapat disimpan ke database.");
      }
      templateId = legacyInserted.data.id;

      const metaMap = await readFallbackTemplateVersionsMeta(db);
      if (data.activate_immediately) {
        for (const [k, v] of Object.entries(metaMap)) {
          if (v.is_active) {
            metaMap[k] = { ...v, is_active: false, archived_at: nowIso };
          }
        }
      }
      metaMap[templateId] = {
        file_name: data.file_name,
        version_number: nextVersion,
        is_active: data.activate_immediately,
        archived_at: null,
        uploaded_by_name: uploaderName,
        placeholder_diagnostics: diagnostics,
      };
      await writeFallbackTemplateVersionsMeta(db, metaMap, context.userId);
    }

    if (data.activate_immediately) {
      const nextSettings: ActiveLetterSettings = {
        ...settings,
        template_id: templateId,
      };
      const settingsUpsert = await db.from("portal_settings").upsert({
        key: settingsKey,
        value: nextSettings as unknown as NonNullable<Json>,
        is_public: false,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      });
      if (settingsUpsert.error) {
        throw new Error(
          "Template tersimpan, tetapi belum dapat ditetapkan sebagai template aktif.",
        );
      }
    }

    return {
      id: templateId,
      version_number: versionNumber,
      diagnostics,
      fields: extractedFields,
    };
  });

export const previewSuketTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ template_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat melihat pratinjau template.");
    }
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    const tpl = await readTemplateRow(db, data.template_id);
    if (!tpl) throw new Error("Template tidak ditemukan.");

    const file = await db.storage.from(templateBucket).download(tpl.file_path);
    if (file.error || !file.data)
      throw new Error("Berkas template tidak ditemukan di penyimpanan.");

    const rawBuf = await file.data.arrayBuffer();
    const { settings } = await readSettingsState(db);
    const diagnostics = analyzeSuketPlaceholders(rawBuf, settings, settings.extra_fields);

    const sampleData = buildStudentLetterData(
      {
        keperluan: "Persyaratan Pengajuan Beasiswa Prestasi Akademik",
        semester: "VI (Enam)",
        tahun_akademik: settings.default_academic_year || "2026/2027",
        tempat_lahir: "Kendari",
        tanggal_lahir: "2004-08-15",
      },
      {
        name: "Andi Pratama, S.H. (Contoh)",
        nim: "22101001",
        program: "Ilmu Hukum",
        faculty: settings.default_faculty || "Fakultas Hukum",
        semester: "6",
        academicYear: settings.default_academic_year || "2026/2027",
        academicStatus: settings.default_academic_status || "Aktif Kuliah",
        birthPlace: "Kendari",
        birthDate: "2004-08-15",
      },
      {
        ...settings,
        signer_name: settings.signer_name || "Dr. Nama Pejabat, S.H., M.H.",
        signer_title: settings.signer_title || "Dekan Fakultas Hukum",
        signer_nip: settings.signer_nip || "197801012005011001",
        signer_rank: settings.signer_rank || "Pembina Utama Muda (IV/c)",
      },
      "001/KET/II.3.AU-1/FH/B/2026",
      new Date(),
      "Surat Keterangan Aktif Kuliah",
      {
        verificationCode: "0123456789abcdef0123456789abcdef",
        verificationUrl:
          "https://fh.umkendari.ac.id/verifikasi-surat/0123456789abcdef0123456789abcdef",
      },
    );

    const renderedRawDocx = renderStudentLetter(rawBuf, sampleData, { preserveLayout: true });
    const { letterhead, templateDocxBytes, logoImage } = await readPortalLetterheadForDocx(db);
    const renderedDocx = ensureSuketKopAndFooterInDocx(renderedRawDocx, {
      letterhead,
      templateDocxBytes,
      logoImage,
      verificationCode: "0123456789abcdef0123456789abcdef",
    });
    const renderedBuf = renderedDocx.buffer.slice(
      renderedDocx.byteOffset,
      renderedDocx.byteOffset + renderedDocx.byteLength,
    ) as ArrayBuffer;

    const [htmlPreview, pdfBytes] = await Promise.all([
      buildDocxPreviewHtml(renderedBuf),
      convertDocxBytesToPdf(renderedDocx).catch(() => null),
    ]);

    return {
      templateName: tpl.name,
      versionNumber: tpl.version_number,
      fileName: tpl.file_name,
      diagnostics,
      htmlPreview,
      pdfBase64: pdfBytes ? uint8ToBase64(pdfBytes) : "",
    };
  });

export const activateSuketTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ template_id: z.string().uuid(), active: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengaktifkan atau menonaktifkan template.");
    }
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    const sdb = suketClient(db);
    const tpl = await readTemplateRow(db, data.template_id);
    if (!tpl) throw new Error("Template tidak ditemukan.");

    const { settings } = await readSettingsState(db);
    const nowIso = new Date().toISOString();
    let supports0058 = true;

    if (data.active) {
      const deactivateRes = await sdb
        .from("letter_templates")
        .update({ is_active: false, archived_at: nowIso })
        .eq("letter_category", "suket_aktif")
        .eq("is_active", true);
      if (deactivateRes.error && isMissingSuketSchemaError(deactivateRes.error)) {
        supports0058 = false;
      } else if (deactivateRes.error) {
        throw new Error("Status template aktif sebelumnya belum dapat diperbarui.");
      }

      if (supports0058) {
        const activateRes = await sdb
          .from("letter_templates")
          .update({ is_active: true, archived_at: null })
          .eq("id", data.template_id);
        if (activateRes.error && isMissingSuketSchemaError(activateRes.error)) {
          supports0058 = false;
        } else if (activateRes.error) {
          throw new Error("Template belum dapat diaktifkan.");
        }
      }

      if (!supports0058) {
        const metaMap = await readFallbackTemplateVersionsMeta(db);
        for (const [k, v] of Object.entries(metaMap)) {
          metaMap[k] = {
            ...v,
            is_active: k === data.template_id,
            archived_at: k === data.template_id ? null : (v.archived_at ?? nowIso),
          };
        }
        await writeFallbackTemplateVersionsMeta(db, metaMap, context.userId);
      }

      const nextSettings: ActiveLetterSettings = { ...settings, template_id: data.template_id };
      const upsertRes = await db.from("portal_settings").upsert({
        key: settingsKey,
        value: nextSettings as unknown as NonNullable<Json>,
        is_public: false,
        updated_by: context.userId,
        updated_at: nowIso,
      });
      if (upsertRes.error) {
        throw new Error("Pengaturan template aktif belum dapat disimpan.");
      }
    } else {
      const deactivateRes = await sdb
        .from("letter_templates")
        .update({ is_active: false, archived_at: nowIso })
        .eq("id", data.template_id);
      if (deactivateRes.error && isMissingSuketSchemaError(deactivateRes.error)) {
        const metaMap = await readFallbackTemplateVersionsMeta(db);
        if (metaMap[data.template_id]) {
          metaMap[data.template_id] = {
            ...metaMap[data.template_id]!,
            is_active: false,
            archived_at: nowIso,
          };
          await writeFallbackTemplateVersionsMeta(db, metaMap, context.userId);
        }
      } else if (deactivateRes.error) {
        throw new Error("Template belum dapat dinonaktifkan.");
      }

      if (settings.template_id === data.template_id) {
        const nextSettings: ActiveLetterSettings = { ...settings, template_id: null };
        const upsertRes = await db.from("portal_settings").upsert({
          key: settingsKey,
          value: nextSettings as unknown as NonNullable<Json>,
          is_public: false,
          updated_by: context.userId,
          updated_at: nowIso,
        });
        if (upsertRes.error) {
          throw new Error("Pengaturan template aktif belum dapat disimpan.");
        }
      }
    }

    return { saved: true, active: data.active };
  });

export const deleteSuketTemplateVersion = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ template_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat menghapus arsip template.");
    }
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    const tpl = await readTemplateRow(db, data.template_id);
    if (!tpl) throw new Error("Template tidak ditemukan.");
    const { settings } = await readSettingsState(db);
    if (tpl.is_active || settings.template_id === data.template_id) {
      throw new Error("Nonaktifkan template ini terlebih dahulu sebelum menghapusnya.");
    }

    const usedByLetters = await db
      .from("student_letters")
      .select("id")
      .eq("template_id", data.template_id)
      .limit(1);
    if (usedByLetters.error) throw new Error("Riwayat penggunaan template belum dapat diperiksa.");
    if ((usedByLetters.data ?? []).length > 0) {
      throw new Error(
        "Template ini telah digunakan pada surat yang diterbitkan sehingga tetap disimpan sebagai arsip versi.",
      );
    }

    const del = await db.from("letter_templates").delete().eq("id", data.template_id);
    if (del.error) throw new Error("Template belum dapat dihapus.");
    if (tpl.file_path) {
      await db.storage.from(templateBucket).remove([tpl.file_path]);
    }
    const metaMap = await readFallbackTemplateVersionsMeta(db);
    if (Object.hasOwn(metaMap, data.template_id)) {
      delete metaMap[data.template_id];
      await writeFallbackTemplateVersionsMeta(db, metaMap, context.userId).catch(() => undefined);
    }
    return { deleted: true };
  });

export const uploadSuketAttachment = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        file_name: z.string().trim().min(1).max(200),
        content_type: z.string().trim().max(120),
        base64: z.string().min(1).max(14_000_000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.student) throw new Error("Hanya mahasiswa yang dapat mengunggah lampiran pengajuan.");

    const lower = data.file_name.toLowerCase();
    const ext = lower.endsWith(".pdf")
      ? "pdf"
      : lower.endsWith(".png")
        ? "png"
        : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
          ? "jpg"
          : null;
    if (!ext) throw new Error("Lampiran harus berupa berkas PDF, JPG, atau PNG.");

    const bytes = decodeBase64Bytes(data.base64);
    if (bytes.length > 5 * 1024 * 1024) {
      throw new Error("Ukuran lampiran maksimal 5 MB.");
    }
    if (ext === "pdf" && new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
      throw new Error("Berkas PDF lampiran tidak valid.");
    }

    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;
    await ensurePrivateBucket(adminClient, bucket, 20 * 1024 * 1024);
    const path = `${context.userId}/attachments/${crypto.randomUUID()}.${ext}`;
    const up = await db.storage.from(bucket).upload(path, bytes, {
      contentType: ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : "image/jpeg",
    });
    if (up.error) throw new Error("Lampiran belum dapat diunggah.");
    return { path, fileName: data.file_name };
  });

async function generateAndStoreFinalDocuments(options: {
  db: SupabaseClient<Database>;
  userId: string;
  requestId: string;
  templateBuffer: ArrayBuffer;
  mergedData: Record<string, string>;
  verificationCode?: string;
}): Promise<{ docxPath: string; pdfPath: string }> {
  const renderedRawDocx = renderStudentLetter(options.templateBuffer, options.mergedData, {
    preserveLayout: true,
  });
  const { letterhead, templateDocxBytes, logoImage } = await readPortalLetterheadForDocx(
    options.db,
  );
  const resolvedCode = options.verificationCode ?? options.mergedData["kode_verifikasi"];
  const docxBytes = ensureSuketKopAndFooterInDocx(renderedRawDocx, {
    letterhead,
    templateDocxBytes,
    logoImage,
    ...(resolvedCode ? { verificationCode: resolvedCode } : {}),
  });
  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await convertDocxBytesToPdf(docxBytes);
  } catch {
    throw new Error(
      "Dokumen PDF surat gagal dibuat dari template Word. Periksa format template atau hubungi Super Admin.",
    );
  }

  const docxPath = `${options.userId}/${options.requestId}.docx`;
  const pdfPath = `${options.userId}/${options.requestId}.pdf`;

  const [docxUp, pdfUp] = await Promise.all([
    options.db.storage.from(bucket).upload(docxPath, docxBytes, {
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      upsert: true,
    }),
    options.db.storage.from(bucket).upload(pdfPath, pdfBytes, {
      contentType: "application/pdf",
      upsert: true,
    }),
  ]);

  if (docxUp.error || pdfUp.error) {
    await options.db.storage
      .from(bucket)
      .remove([docxPath, pdfPath])
      .catch(() => undefined);
    throw new Error("Hasil surat PDF/Word belum dapat disimpan ke penyimpanan.");
  }

  return { docxPath, pdfPath };
}

export const issueStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => activeLetterInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.student) throw new Error("Layanan ini hanya untuk mahasiswa.");

    const existing = await context.supabase
      .from("student_letters")
      .select("id,status")
      .eq("id", data.request_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing.error) throw new Error("Riwayat surat belum dapat diperiksa.");
    if (existing.data) {
      return { id: existing.data.id, automatic: existing.data.status === "approved" };
    }

    const adminClient = await getSupabaseAdmin();
    const supabaseAdmin = adminClient ?? context.supabase;
    const sdb = suketClient(supabaseAdmin);

    const [{ settings, exists: settingsExists }, metaMap, profile, studentExtras] =
      await Promise.all([
        readSettingsState(supabaseAdmin),
        readTemplateMetaMap(supabaseAdmin),
        context.supabase
          .from("profiles")
          .select("display_name,nim,study_program_id")
          .eq("user_id", context.userId)
          .maybeSingle(),
        readStudentProfileExtras(supabaseAdmin, context.userId, context.claims),
      ]);

    if (settingsExists && !settings.enabled) {
      throw new Error("Layanan pengajuan Surat Keterangan Aktif Kuliah sedang dinonaktifkan.");
    }

    if (
      profile.error ||
      !profile.data?.display_name?.trim() ||
      !profile.data?.nim?.trim() ||
      !profile.data?.study_program_id
    ) {
      throw new Error("Lengkapi nama lengkap, NIM, dan program studi pada profil terlebih dahulu.");
    }

    const [template, program] = await Promise.all([
      settings.template_id
        ? readTemplateRow(supabaseAdmin, settings.template_id)
        : Promise.resolve(null),
      context.supabase
        .from("study_programs")
        .select("name")
        .eq("id", profile.data.study_program_id)
        .maybeSingle(),
    ]);
    if (program.error || !program.data) throw new Error("Program studi tidak tersedia.");

    if (
      settings.attachment_required &&
      (!data.attachment_path || !data.attachment_path.startsWith(`${context.userId}/`))
    ) {
      throw new Error("Dokumen pendukung wajib diunggah sebelum mengirim pengajuan.");
    }
    if (data.attachment_path && !data.attachment_path.startsWith(`${context.userId}/`)) {
      throw new Error("Lampiran tidak sesuai dengan pemilik akun.");
    }

    const identity = {
      name: profile.data.display_name,
      nim: profile.data.nim,
      program: program.data.name,
      faculty: settings.default_faculty || "Fakultas Hukum",
      semester: studentExtras.semester ? String(studentExtras.semester) : "",
      academicYear: settings.default_academic_year || "",
      academicStatus: settings.default_academic_status || "Aktif Kuliah",
      birthPlace: studentExtras.birthPlace,
      birthDate: studentExtras.birthDate,
    };

    const now = new Date();
    const shouldIssueAutomatically = Boolean(template) && settings.issuance_mode === "automatic";

    const studentSnapshot = {
      nama: identity.name,
      nim: identity.nim,
      program_studi: identity.program,
      fakultas: identity.faculty,
      semester: identity.semester || data.answers["semester"] || "",
      tahun_akademik: identity.academicYear || data.answers["tahun_akademik"] || "",
      status_akademik: identity.academicStatus,
    };

    if (!shouldIssueAutomatically) {
      let formFields = resolveStudentSubmissionFields({
        templateFields: [],
        settings,
        identity,
      });
      if (template) {
        const tplFile = await supabaseAdmin.storage
          .from(templateBucket)
          .download(template.file_path);
        if (tplFile.data) {
          formFields = resolveStudentSubmissionFields({
            templateFields: extractFields(await tplFile.data.arrayBuffer()),
            settings,
            identity,
          });
        }
      } else if (!settingsExists) {
        formFields = manualActiveFields.map((f) => ({
          key: f.key,
          label: f.label,
          type: "text",
          required: true,
          options: [],
          helpText: "",
        }));
      }

      const answers = validateStudentLetterAnswers(formFields, data.answers);
      const requestCode = await allocateUniqueFallbackNumber(supabaseAdmin, "PENGAJUAN", now);
      const merged = buildStudentLetterData(answers, identity, settings, requestCode, now);

      const insertPayload = {
        id: data.request_id,
        user_id: context.userId,
        letter_number: requestCode,
        request_code: requestCode,
        template_id: template?.id ?? null,
        template_name: template?.name ?? "",
        template_version: template?.version_number ?? null,
        template_file_path: template?.file_path ?? "",
        issuance_mode: "admin_verification" as const,
        answers: merged as unknown as NonNullable<Json>,
        file_path: "",
        pdf_file_path: "",
        purpose: answers["keperluan"] ?? merged["keperluan"] ?? "",
        semester: merged["semester"] ?? "",
        academic_year: merged["tahun_akademik"] ?? "",
        student_snapshot: studentSnapshot as unknown as NonNullable<Json>,
        attachment_path: data.attachment_path ?? null,
        status: "submitted" as const,
      };

      const saved = await sdb.from("student_letters").insert(insertPayload).select("id").single();
      if (saved.error) {
        // Fallback insert if DB schema is pre-0058
        const legacySaved = await supabaseAdmin
          .from("student_letters")
          .insert({
            id: data.request_id,
            user_id: context.userId,
            letter_number: requestCode,
            template_id: template?.id ?? null,
            template_name: template?.name ?? "",
            file_path: "",
            answers: merged,
            status: "submitted",
          })
          .select("id")
          .single();
        if (legacySaved.error) throw new Error("Pengajuan surat belum dapat dikirim.");
      }

      await recordLetterEvent(supabaseAdmin, {
        letterId: data.request_id,
        actorId: context.userId,
        actorName: identity.name,
        status: "submitted",
        note: "Pengajuan Suket Aktif dikirim dan menunggu verifikasi petugas.",
      });

      const studentTag = `${identity.name} (NIM ${identity.nim.trim()})`;
      await Promise.all([
        notifyRecipients(context.supabase, {
          recipientIds: [context.userId],
          title: "Pengajuan Surat Aktif Kuliah terkirim",
          body: `Pengajuan ${requestCode} telah diterima dan menunggu verifikasi Admin.`,
          href: "/dashboard?menu=student-letters",
          notificationType: "student_letter",
        }),
        notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
          excludeUserId: context.userId,
          title: "Pengajuan Surat Aktif Kuliah baru",
          body: `${studentTag} mengajukan Surat Keterangan Aktif Kuliah (${requestCode}). Menunggu peninjauan petugas.`,
          href: "/dashboard?menu=services",
          notificationType: "student_letter",
        }),
      ]);
      return { id: data.request_id, automatic: false, requestCode };
    }

    // Automatic issuance mode with active template
    if (!template) throw new Error("Template surat aktif belum dikonfigurasi oleh Super Admin.");
    const file = await supabaseAdmin.storage.from(templateBucket).download(template.file_path);
    if (file.error || !file.data) throw new Error("Template surat belum dapat dibaca.");
    const buffer = await file.data.arrayBuffer();

    const diagnostics = analyzeSuketPlaceholders(buffer, settings, settings.extra_fields);
    if (diagnostics.unknownKeys.length > 0) {
      // Also validate if extracted custom fields match form fields
      const formFields = resolveStudentSubmissionFields({
        templateFields: extractFields(buffer),
        settings,
        identity,
      });
      // Allow any extracted template field handled by student input
      const answers = validateStudentLetterAnswers(formFields, data.answers);
      return await finishAutomaticIssuance({
        context,
        supabaseAdmin,
        sdb,
        data,
        template,
        buffer,
        settings,
        metaMap,
        identity,
        answers,
        now,
      });
    }

    const formFields = resolveStudentSubmissionFields({
      templateFields: extractFields(buffer),
      settings,
      identity,
    });
    const answers = validateStudentLetterAnswers(formFields, data.answers);

    return await finishAutomaticIssuance({
      context,
      supabaseAdmin,
      sdb,
      data,
      template,
      buffer,
      settings,
      metaMap,
      identity,
      answers,
      now,
    });
  });

async function finishAutomaticIssuance(params: {
  context: { userId: string; supabase: SupabaseClient<Database> };
  supabaseAdmin: SupabaseClient<Database>;
  sdb: ReturnType<typeof suketClient>;
  data: z.infer<typeof activeLetterInputSchema>;
  template: SuketLetterTemplateRow;
  buffer: ArrayBuffer;
  settings: ActiveLetterSettings;
  metaMap: Awaited<ReturnType<typeof readTemplateMetaMap>>;
  identity: {
    name: string;
    nim: string;
    program: string;
    faculty: string;
    semester: string;
    academicYear: string;
    academicStatus: string;
  };
  answers: Record<string, string>;
  now: Date;
}) {
  const {
    context,
    supabaseAdmin,
    sdb,
    data,
    template,
    buffer,
    settings,
    metaMap,
    identity,
    answers,
    now,
  } = params;

  const templateMeta = metaMap[template.id];
  const schemeId = settings.numbering_scheme_id || templateMeta?.numbering_scheme_id || null;
  let number = "";
  let letterType = templateMeta?.letter_type?.trim() || "Surat Keterangan Aktif Kuliah";
  let updatedSchemes: OutgoingNumberingScheme[] | null = null;
  let persistedAtomically = false;

  if (schemeId) {
    try {
      const allocated = await allocateUniqueOutgoingNumber(
        supabaseAdmin,
        schemeId,
        now,
        undefined,
        context.userId,
      );
      number = allocated.letterNumber;
      letterType = allocated.scheme.letter_type || letterType;
      updatedSchemes = allocated.updatedSchemes;
      persistedAtomically = Boolean(allocated.persistedAtomically);
    } catch {
      number = await allocateUniqueFallbackNumber(
        supabaseAdmin,
        settings.number_prefix || "SK",
        now,
      );
    }
  } else {
    number = await allocateUniqueFallbackNumber(supabaseAdmin, settings.number_prefix || "SK", now);
  }

  const verificationCode = crypto.randomUUID().replace(/-/g, "");
  const verificationUrl = `/verifikasi-surat/${verificationCode}`;
  const merged = buildStudentLetterData(answers, identity, settings, number, now, letterType, {
    verificationCode,
    verificationUrl,
  });

  const { docxPath, pdfPath } = await generateAndStoreFinalDocuments({
    db: supabaseAdmin,
    userId: context.userId,
    requestId: data.request_id,
    templateBuffer: buffer,
    mergedData: merged,
    verificationCode,
  });

  const studentSnapshot = {
    nama: identity.name,
    nim: identity.nim,
    program_studi: identity.program,
    fakultas: identity.faculty,
    semester: merged["semester"] ?? "",
    tahun_akademik: merged["tahun_akademik"] ?? "",
    status_akademik: identity.academicStatus,
  };
  const signerSnapshot = {
    name: settings.signer_name,
    title: settings.signer_title,
    nip: settings.signer_nip,
    rank: settings.signer_rank,
    city: settings.issue_city,
  };

  const row = await sdb
    .from("student_letters")
    .insert({
      id: data.request_id,
      user_id: context.userId,
      template_id: template.id,
      template_name: template.name,
      template_version: template.version_number,
      template_file_path: template.file_path,
      issuance_mode: "automatic",
      letter_number: number,
      request_code: number,
      answers: merged as unknown as NonNullable<Json>,
      file_path: docxPath,
      pdf_file_path: pdfPath,
      purpose: answers["keperluan"] ?? merged["keperluan"] ?? "",
      semester: merged["semester"] ?? "",
      academic_year: merged["tahun_akademik"] ?? "",
      student_snapshot: studentSnapshot as unknown as NonNullable<Json>,
      signer_snapshot: signerSnapshot as unknown as NonNullable<Json>,
      attachment_path: data.attachment_path ?? null,
      verification_code: verificationCode,
      status: "approved",
      issued_at: now.toISOString(),
      issued_by: context.userId,
    })
    .select("id")
    .single();

  if (row.error) {
    // Fallback for legacy schemas/mocks before 0058
    const legacyRow = await supabaseAdmin
      .from("student_letters")
      .insert({
        id: data.request_id,
        user_id: context.userId,
        template_id: template.id,
        template_name: template.name,
        letter_number: number,
        answers: merged,
        file_path: docxPath,
        status: "approved",
      })
      .select("id")
      .single();
    if (legacyRow.error) {
      await supabaseAdmin.storage
        .from(bucket)
        .remove([docxPath, pdfPath])
        .catch(() => undefined);
      throw new Error("Surat belum dapat dicatat. Coba kembali.");
    }
  }

  if (updatedSchemes && !persistedAtomically) {
    await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
  }

  await recordLetterEvent(supabaseAdmin, {
    letterId: data.request_id,
    actorId: context.userId,
    actorName: identity.name,
    status: "approved",
    note: `Surat diterbitkan otomatis dengan nomor ${number} (Template v${template.version_number}).`,
  });

  const studentTag = `${identity.name} (NIM ${identity.nim.trim()})`;
  await Promise.all([
    notifyRecipients(context.supabase, {
      recipientIds: [context.userId],
      title: `${letterType} diterbitkan`,
      body: `Surat nomor ${number} berhasil diterbitkan otomatis dan siap diunduh dalam format PDF.`,
      href: "/dashboard?menu=student-letters",
      notificationType: "student_letter",
    }),
    notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
      excludeUserId: context.userId,
      title: `${letterType} terbit otomatis`,
      body: `${studentTag} menerbitkan ${letterType} (${number}).`,
      href: "/dashboard?menu=services",
      notificationType: "student_letter",
    }),
  ]);

  return { id: data.request_id, automatic: true, letterNumber: number };
}

export const resubmitStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => reviseLetterInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.student) throw new Error("Akses ditolak.");

    const adminClient = await getSupabaseAdmin();
    const supabaseAdmin = adminClient ?? context.supabase;
    const sdb = suketClient(supabaseAdmin);

    const existing = await sdb
      .from("student_letters")
      .select("id,user_id,status,answers,request_code,letter_number,attachment_path")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (existing.error || !existing.data) {
      throw new Error("Pengajuan surat tidak ditemukan.");
    }
    if (existing.data.status !== "revision") {
      throw new Error("Hanya pengajuan berstatus Perlu Perbaikan yang dapat dikirim ulang.");
    }
    if (data.attachment_path && !data.attachment_path.startsWith(`${context.userId}/`)) {
      throw new Error("Lampiran tidak sesuai pemilik akun.");
    }

    const [{ settings }, profile, studentExtras] = await Promise.all([
      readSettingsState(supabaseAdmin),
      context.supabase
        .from("profiles")
        .select("display_name,nim,study_program_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
      readStudentProfileExtras(supabaseAdmin, context.userId, context.claims),
    ]);
    if (!profile.data?.study_program_id) {
      throw new Error("Lengkapi profil dan program studi terlebih dahulu.");
    }
    const program = await context.supabase
      .from("study_programs")
      .select("name")
      .eq("id", profile.data.study_program_id)
      .maybeSingle();

    const identity = {
      name: profile.data.display_name,
      nim: profile.data.nim ?? "",
      program: program.data?.name ?? "",
      faculty: settings.default_faculty || "Fakultas Hukum",
      semester: studentExtras.semester ? String(studentExtras.semester) : "",
      academicYear: settings.default_academic_year || "",
      academicStatus: settings.default_academic_status || "Aktif Kuliah",
      birthPlace: studentExtras.birthPlace,
      birthDate: studentExtras.birthDate,
    };

    const formFields = resolveStudentSubmissionFields({
      templateFields: [],
      settings,
      identity,
    });
    const validatedAnswers = validateStudentLetterAnswers(formFields, data.answers);
    const merged = buildStudentLetterData(
      validatedAnswers,
      identity,
      settings,
      existing.data.request_code || existing.data.letter_number,
      new Date(),
    );

    const updated = await sdb
      .from("student_letters")
      .update({
        status: "submitted",
        answers: merged as unknown as NonNullable<Json>,
        purpose: validatedAnswers["keperluan"] ?? merged["keperluan"] ?? "",
        semester: merged["semester"] ?? "",
        academic_year: merged["tahun_akademik"] ?? "",
        attachment_path:
          data.attachment_path !== undefined ? data.attachment_path : existing.data.attachment_path,
        admin_note: "",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .eq("status", "revision")
      .select("id")
      .maybeSingle();

    if (updated.error || !updated.data) {
      throw new Error("Perbaikan pengajuan belum dapat dikirim ulang.");
    }

    await recordLetterEvent(supabaseAdmin, {
      letterId: data.id,
      actorId: context.userId,
      actorName: identity.name,
      status: "submitted",
      note: "Mahasiswa mengirim ulang pengajuan setelah melakukan perbaikan.",
    });

    await notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
      excludeUserId: context.userId,
      title: "Perbaikan pengajuan Suket Aktif dikirim ulang",
      body: `${identity.name} mengirim ulang perbaikan pengajuan (${existing.data.request_code || existing.data.letter_number}).`,
      href: "/dashboard?menu=services",
      notificationType: "student_letter",
    });

    return { saved: true };
  });

export const getStudentLetterDownload = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        format: z.enum(["pdf", "docx"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const supabaseAdmin = adminClient ?? context.supabase;
    const sdb = suketClient(supabaseAdmin);

    const extended = await sdb
      .from("student_letters")
      .select("user_id,file_path,pdf_file_path,status,letter_number")
      .eq("id", data.id)
      .maybeSingle();

    let letterRow: {
      user_id: string;
      file_path: string;
      pdf_file_path: string;
      status: string;
      letter_number: string;
    } | null = null;

    if (!extended.error && extended.data) {
      letterRow = {
        user_id: extended.data.user_id,
        file_path: extended.data.file_path ?? "",
        pdf_file_path: extended.data.pdf_file_path ?? "",
        status: extended.data.status,
        letter_number: extended.data.letter_number ?? "",
      };
    } else {
      const legacy = await context.supabase
        .from("student_letters")
        .select("user_id,file_path,status,letter_number")
        .eq("id", data.id)
        .maybeSingle();
      if (legacy.error || !legacy.data) {
        throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
      }
      letterRow = {
        user_id: legacy.data.user_id,
        file_path: legacy.data.file_path ?? "",
        pdf_file_path: "",
        status: legacy.data.status,
        letter_number: legacy.data.letter_number ?? "",
      };
    }

    if (!letterRow) throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    if (!role.staff && letterRow.user_id !== context.userId) {
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    }
    if (letterRow.status !== "approved") {
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    }

    const wantsPdf =
      data.format === "pdf" ||
      (!data.format && !letterRow.file_path && Boolean(letterRow.pdf_file_path));

    if (wantsPdf) {
      if (letterRow.file_path && letterRow.file_path.toLowerCase().endsWith(".docx")) {
        const docxFile = await supabaseAdmin.storage.from(bucket).download(letterRow.file_path);
        if (!docxFile.error && docxFile.data) {
          const rawDocxBytes = new Uint8Array(await docxFile.data.arrayBuffer());
          const { letterhead, templateDocxBytes, logoImage } =
            await readPortalLetterheadForDocx(supabaseAdmin);
          const docxBytes = ensureSuketKopAndFooterInDocx(rawDocxBytes, {
            letterhead,
            templateDocxBytes,
            logoImage,
          });
          try {
            const pdfBytes = await convertDocxBytesToPdf(docxBytes);
            return {
              base64: uint8ToBase64(pdfBytes),
              filename: `surat-aktif-kuliah-${data.id}.pdf`,
              mime: "application/pdf",
            };
          } catch {
            /* Fall back to stored PDF if live conversion fails */
          }
        }
      }
      if (letterRow.pdf_file_path) {
        const pdfFile = await supabaseAdmin.storage.from(bucket).download(letterRow.pdf_file_path);
        if (!pdfFile.error && pdfFile.data) {
          const bytes = new Uint8Array(await pdfFile.data.arrayBuffer());
          return {
            base64: uint8ToBase64(bytes),
            filename: `surat-aktif-kuliah-${data.id}.pdf`,
            mime: "application/pdf",
          };
        }
      }
      throw new Error("Dokumen PDF surat belum tersedia.");
    }

    if (!letterRow.file_path) {
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    }
    const file = await context.supabase.storage.from(bucket).download(letterRow.file_path);
    const resolvedFile =
      file.error || !file.data
        ? await supabaseAdmin.storage.from(bucket).download(letterRow.file_path)
        : file;
    if (resolvedFile.error || !resolvedFile.data) {
      throw new Error("Hasil surat belum dapat diunduh.");
    }
    const rawDocxBytes = new Uint8Array(await resolvedFile.data.arrayBuffer());
    const { letterhead, templateDocxBytes, logoImage } =
      await readPortalLetterheadForDocx(supabaseAdmin);
    const bytes = letterRow.file_path.toLowerCase().endsWith(".docx")
      ? ensureSuketKopAndFooterInDocx(rawDocxBytes, { letterhead, templateDocxBytes, logoImage })
      : rawDocxBytes;
    return {
      base64: uint8ToBase64(bytes),
      filename: `surat-aktif-kuliah-${data.id}.docx`,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  });

export const getStudentLetterPreview = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const supabaseAdmin = adminClient ?? context.supabase;
    const sdb = suketClient(supabaseAdmin);

    const extended = await sdb
      .from("student_letters")
      .select(
        "user_id,file_path,pdf_file_path,status,letter_number,template_name,verification_code",
      )
      .eq("id", data.id)
      .maybeSingle();

    let letterRow: {
      user_id: string;
      file_path: string;
      pdf_file_path: string;
      status: string;
      letter_number: string;
      template_name: string;
      verification_code: string;
    } | null = null;

    if (!extended.error && extended.data) {
      letterRow = {
        user_id: extended.data.user_id,
        file_path: extended.data.file_path ?? "",
        pdf_file_path: extended.data.pdf_file_path ?? "",
        status: extended.data.status,
        letter_number: extended.data.letter_number ?? "",
        template_name: extended.data.template_name ?? "Surat Keterangan Aktif Kuliah",
        verification_code: extended.data.verification_code ?? "",
      };
    } else {
      const legacy = await context.supabase
        .from("student_letters")
        .select("user_id,file_path,status,letter_number,template_name")
        .eq("id", data.id)
        .maybeSingle();
      if (!legacy.error && legacy.data) {
        letterRow = {
          user_id: legacy.data.user_id,
          file_path: legacy.data.file_path ?? "",
          pdf_file_path: "",
          status: legacy.data.status,
          letter_number: legacy.data.letter_number ?? "",
          template_name: legacy.data.template_name ?? "Surat Keterangan Aktif Kuliah",
          verification_code: "",
        };
      }
    }

    if (
      !letterRow ||
      (!role.staff && letterRow.user_id !== context.userId) ||
      letterRow.status !== "approved"
    ) {
      throw new Error("Pratinjau surat belum tersedia atau Anda tidak memiliki akses.");
    }

    let pdfBase64 = "";
    let htmlPreview = "";
    let docxBytes: Uint8Array | null = null;

    if (letterRow.file_path && letterRow.file_path.toLowerCase().endsWith(".docx")) {
      const docxRes = await supabaseAdmin.storage.from(bucket).download(letterRow.file_path);
      if (!docxRes.error && docxRes.data) {
        const rawBytes = new Uint8Array(await docxRes.data.arrayBuffer());
        const { letterhead, templateDocxBytes, logoImage } =
          await readPortalLetterheadForDocx(supabaseAdmin);
        docxBytes = ensureSuketKopAndFooterInDocx(rawBytes, {
          letterhead,
          templateDocxBytes,
          logoImage,
          verificationCode: letterRow.verification_code,
        });
        const ab = docxBytes.buffer.slice(
          docxBytes.byteOffset,
          docxBytes.byteOffset + docxBytes.byteLength,
        ) as ArrayBuffer;
        const [renderedHtml, generatedPdf] = await Promise.all([
          buildDocxPreviewHtml(ab),
          convertDocxBytesToPdf(docxBytes).catch(() => null),
        ]);
        htmlPreview = renderedHtml;
        if (generatedPdf) pdfBase64 = uint8ToBase64(generatedPdf);
      }
    }

    if (!pdfBase64 && letterRow.pdf_file_path) {
      const pdfRes = await supabaseAdmin.storage.from(bucket).download(letterRow.pdf_file_path);
      if (!pdfRes.error && pdfRes.data) {
        const bytes = new Uint8Array(await pdfRes.data.arrayBuffer());
        pdfBase64 = uint8ToBase64(bytes);
      }
    }

    if (!pdfBase64 && !htmlPreview) {
      throw new Error("Dokumen surat belum tersedia untuk dipratinjau.");
    }

    return {
      letterNumber: letterRow.letter_number,
      templateName: letterRow.template_name || "Surat Keterangan Aktif Kuliah",
      hasDocx: Boolean(letterRow.file_path),
      pdfBase64,
      htmlPreview,
    };
  });

export const reviewStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["in_review", "revision", "rejected", "approved"]),
        note: z.string().trim().max(3000).default(""),
        document_base64: z.string().max(14_000_000).optional(),
        letter_number: z.string().trim().max(120).optional(),
        numbering_scheme_id: z.string().trim().max(80).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.staff) throw new Error("Akses ditolak.");
    const adminClient = await getSupabaseAdmin();
    const supabaseAdmin = adminClient ?? context.supabase;
    const sdb = suketClient(supabaseAdmin);

    const row = await context.supabase
      .from("student_letters")
      .select("user_id,status,letter_number,answers,template_id")
      .eq("id", data.id)
      .maybeSingle();

    if (row.error || !row.data || ["approved", "rejected"].includes(row.data.status))
      throw new Error("Pengajuan tidak ditemukan atau sudah selesai.");
    if (row.data.user_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    if (data.status === "rejected" && !data.note) throw new Error("Catatan penolakan wajib diisi.");
    if (data.status === "revision" && !data.note)
      throw new Error("Catatan perbaikan untuk mahasiswa wajib diisi.");

    const [{ settings }, metaMap, actorName] = await Promise.all([
      readSettingsState(supabaseAdmin),
      readTemplateMetaMap(supabaseAdmin),
      resolveActorName(supabaseAdmin, context.userId),
    ]);

    let nextNumber = row.data.letter_number;
    const nextAnswers =
      row.data.answers && typeof row.data.answers === "object" && !Array.isArray(row.data.answers)
        ? { ...(row.data.answers as Record<string, Json | undefined>) }
        : {};
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;
    let persistedAtomically = false;
    let letterType = "Surat Keterangan Aktif Kuliah";

    if (data.status === "approved") {
      if (data.letter_number && data.letter_number.trim()) {
        await assertUniqueLetterNumber(supabaseAdmin, data.letter_number, {
          direction: "outgoing",
          exclude: { table: "student_letters", id: data.id },
        });
        nextNumber = data.letter_number.trim();
        nextAnswers["nomor_surat"] = nextNumber;
      } else if (data.numbering_scheme_id || /^PENGAJUAN\//i.test(nextNumber)) {
        const chosenSchemeId = data.numbering_scheme_id || settings.numbering_scheme_id;
        if (chosenSchemeId) {
          const allocated = await allocateUniqueOutgoingNumber(
            supabaseAdmin,
            chosenSchemeId,
            new Date(),
            undefined,
            context.userId,
          );
          nextNumber = allocated.letterNumber;
          letterType = allocated.scheme.letter_type || letterType;
          updatedSchemes = allocated.updatedSchemes;
          persistedAtomically = Boolean(allocated.persistedAtomically);
          nextAnswers["nomor_surat"] = nextNumber;
          nextAnswers["jenis_surat"] = letterType;
        } else if (/^PENGAJUAN\//i.test(nextNumber)) {
          nextNumber = await allocateUniqueFallbackNumber(
            supabaseAdmin,
            settings.number_prefix || "SK",
            new Date(),
          );
          nextAnswers["nomor_surat"] = nextNumber;
        }
      }
    }

    let docxPath = "";
    let pdfPath = "";
    let usedTemplateId: string | null = row.data.template_id ?? settings.template_id ?? null;
    let usedTemplateName = "";
    let usedTemplateVersion: number | null = null;
    const now = new Date();
    const verificationCode = crypto.randomUUID().replace(/-/g, "");

    if (data.status === "approved") {
      const formattedDate = new Intl.DateTimeFormat("id-ID", {
        dateStyle: "long",
        timeZone: "Asia/Makassar",
      }).format(now);
      nextAnswers["tanggal"] = formattedDate;
      nextAnswers["tanggal_surat"] = formattedDate;
      nextAnswers["kode_verifikasi"] = verificationCode;
      nextAnswers["url_verifikasi"] = `/verifikasi-surat/${verificationCode}`;
      if (settings.signer_name) {
        nextAnswers["penandatangan"] = settings.signer_name;
        nextAnswers["nama_pejabat"] = settings.signer_name;
      }
      if (settings.signer_title) {
        nextAnswers["jabatan_penandatangan"] = settings.signer_title;
        nextAnswers["jabatan_pejabat"] = settings.signer_title;
      }
      if (settings.signer_nip) {
        nextAnswers["nip_pejabat"] = settings.signer_nip;
        nextAnswers["nidn_pejabat"] = settings.signer_nip;
      }
      if (settings.signer_rank) nextAnswers["pangkat_pejabat"] = settings.signer_rank;

      if (data.document_base64) {
        // Manual DOCX upload override by Admin
        let bytes: Uint8Array;
        try {
          bytes = Uint8Array.from(atob(data.document_base64), (c) => c.charCodeAt(0));
        } catch {
          throw new Error("Dokumen tidak valid.");
        }
        if (bytes.length > 10 * 1024 * 1024) throw new Error("Ukuran hasil surat maksimal 10 MB.");
        try {
          extractFields(bytes.buffer as ArrayBuffer);
        } catch {
          throw new Error("Gunakan dokumen Word .docx yang valid.");
        }
        const { letterhead, templateDocxBytes, logoImage } =
          await readPortalLetterheadForDocx(supabaseAdmin);
        const enrichedBytes = ensureSuketKopAndFooterInDocx(bytes, {
          letterhead,
          templateDocxBytes,
          logoImage,
          verificationCode,
        });
        docxPath = `${row.data.user_id}/${crypto.randomUUID()}.docx`;
        const up = await supabaseAdmin.storage.from(bucket).upload(docxPath, enrichedBytes, {
          contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        if (up.error) throw new Error("Hasil surat belum dapat disimpan.");

        try {
          const pdfBytes = await convertDocxBytesToPdf(enrichedBytes);
          pdfPath = `${row.data.user_id}/${crypto.randomUUID()}.pdf`;
          const pdfUp = await supabaseAdmin.storage.from(bucket).upload(pdfPath, pdfBytes, {
            contentType: "application/pdf",
          });
          if (pdfUp.error) pdfPath = "";
        } catch {
          pdfPath = "";
        }
      } else {
        // Generate automatically from active template upon Admin approval
        const tplId = settings.template_id ?? row.data.template_id;
        if (!tplId) {
          throw new Error(
            "Unggah hasil surat Word atau aktifkan template Suket Aktif terlebih dahulu.",
          );
        }
        const tpl = await readTemplateRow(supabaseAdmin, tplId);
        if (!tpl) throw new Error("Template surat tidak ditemukan.");
        const file = await supabaseAdmin.storage.from(templateBucket).download(tpl.file_path);
        if (file.error || !file.data) throw new Error("Berkas template surat tidak ditemukan.");

        usedTemplateId = tpl.id;
        usedTemplateName = tpl.name;
        usedTemplateVersion = tpl.version_number;
        const tplMeta = metaMap[tpl.id];
        if (tplMeta?.letter_type && !data.numbering_scheme_id) {
          nextAnswers["jenis_surat"] = tplMeta.letter_type;
        }

        const stringData: Record<string, string> = {};
        for (const [k, v] of Object.entries(nextAnswers)) {
          if (v !== null && v !== undefined) stringData[k] = String(v);
        }

        const stored = await generateAndStoreFinalDocuments({
          db: supabaseAdmin,
          userId: row.data.user_id,
          requestId: data.id,
          templateBuffer: await file.data.arrayBuffer(),
          mergedData: stringData,
          verificationCode,
        });
        docxPath = stored.docxPath;
        pdfPath = stored.pdfPath;
      }
    }

    const signerSnapshot =
      data.status === "approved"
        ? {
            name: settings.signer_name,
            title: settings.signer_title,
            nip: settings.signer_nip,
            rank: settings.signer_rank,
            city: settings.issue_city,
          }
        : undefined;

    const extendedUpdate = await sdb
      .from("student_letters")
      .update({
        status: data.status,
        admin_note: data.note,
        letter_number: nextNumber,
        answers: nextAnswers as unknown as NonNullable<Json>,
        reviewed_by: context.userId,
        reviewed_at: now.toISOString(),
        updated_at: now.toISOString(),
        ...(data.status === "approved"
          ? {
              issued_at: now.toISOString(),
              issued_by: context.userId,
              verification_code: verificationCode,
              ...(usedTemplateId ? { template_id: usedTemplateId } : {}),
              ...(usedTemplateName ? { template_name: usedTemplateName } : {}),
              ...(usedTemplateVersion !== null ? { template_version: usedTemplateVersion } : {}),
              ...(signerSnapshot
                ? { signer_snapshot: signerSnapshot as unknown as NonNullable<Json> }
                : {}),
            }
          : {}),
        ...(docxPath ? { file_path: docxPath } : {}),
        ...(pdfPath ? { pdf_file_path: pdfPath } : {}),
      })
      .eq("id", data.id)
      .eq("status", row.data.status as SuketStudentLetterRow["status"])
      .select("id")
      .maybeSingle();

    if (extendedUpdate.error) {
      // Fallback for pre-0058 schema/mocks
      if (data.status === "revision") {
        throw new Error("Status perbaikan memerlukan migrasi database 0058.");
      }
      const legacySaved = await supabaseAdmin
        .from("student_letters")
        .update({
          status: data.status,
          admin_note: data.note,
          letter_number: nextNumber,
          answers: nextAnswers as NonNullable<Json>,
          ...(docxPath ? { file_path: docxPath } : {}),
        })
        .eq("id", data.id)
        .eq("status", row.data.status)
        .select("id")
        .maybeSingle();
      if (legacySaved.error || !legacySaved.data) {
        if (docxPath || pdfPath) {
          await supabaseAdmin.storage
            .from(bucket)
            .remove([docxPath, pdfPath].filter(Boolean))
            .catch(() => undefined);
        }
        throw new Error("Status surat belum dapat disimpan.");
      }
    } else if (!extendedUpdate.data) {
      if (docxPath || pdfPath) {
        await supabaseAdmin.storage
          .from(bucket)
          .remove([docxPath, pdfPath].filter(Boolean))
          .catch(() => undefined);
      }
      throw new Error("Status surat belum dapat disimpan.");
    }

    if (updatedSchemes && !persistedAtomically) {
      await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
    }

    await recordLetterEvent(supabaseAdmin, {
      letterId: data.id,
      actorId: context.userId,
      actorName,
      status: data.status,
      note:
        data.note ||
        (data.status === "approved"
          ? `Pengajuan disetujui dan surat diterbitkan dengan nomor ${nextNumber}.`
          : data.status === "in_review"
            ? "Pengajuan mulai ditinjau petugas."
            : ""),
    });

    const statusText = statusLabels[data.status as ServiceStatus] ?? data.status;
    const reviewTitle =
      data.status === "in_review"
        ? "Surat Aktif Kuliah sedang ditinjau"
        : data.status === "revision"
          ? "Pengajuan Surat Aktif Kuliah perlu perbaikan"
          : data.status === "approved"
            ? "Surat Aktif Kuliah disetujui"
            : "Surat Aktif Kuliah ditolak";

    await notifyRecipients(context.supabase, {
      recipientIds: [row.data.user_id],
      title: reviewTitle,
      body: `Pengajuan surat (${nextNumber}) berstatus ${statusText}.${data.note ? ` Catatan: ${data.note}` : ""}`,
      href: "/dashboard?menu=student-letters",
      notificationType: "student_letter",
    });

    return { saved: true, letter_number: nextNumber };
  });
