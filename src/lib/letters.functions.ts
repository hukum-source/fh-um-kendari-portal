import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { getSupabaseAdmin } from "@/lib/supabase-admin.server";
import {
  configuredTemplateFieldSchema,
  normalizeConfiguredFields,
  outgoingNumberingSchemesListSchema,
  templateMetaSchema,
  validateTemplateAnswers,
  type OutgoingNumberingScheme,
  type TemplateMeta,
} from "./outgoing-letter-config";
import {
  allocateUniqueOutgoingNumber,
  assertUniqueLetterNumber,
  readNumberingSchemes,
  readTemplateMetaMap,
  updateSchemeStartNumber,
  writeNumberingSchemes,
  writeTemplateMetaMap,
} from "./letter-numbering.server";
import { renderStudentLetter } from "./student-letter-document.server";
import { createPublicPortalClient } from "./portal-data.server";
import { notifyRecipients } from "./notifications.server";
import { statusLabels, type ServiceStatus } from "./service-config";

type DbClient = SupabaseClient<Database>;

export type RegisteredLetterNumberRow = {
  id: string;
  source: "admin" | "student";
  letter_number: string;
  letter_type: string;
  subject: string;
  applicant_name: string;
  applicant_identifier: string;
  creator_name: string;
  recipient_name: string;
  recipient_identifier: string;
  signer_name: string;
  signer_title: string;
  status: string;
  letter_date: string;
  created_at: string;
  code: string;
  body: string;
  disposition_note: string;
  document_url: string;
  template_id: string | null;
  template_name: string;
  template_data: Record<string, string>;
  file_path: string;
  admin_note: string;
};

async function assertCorrespondenceStaff(supabase: DbClient, userId: string) {
  const checks = await Promise.all(
    (["admin", "super_admin", "tendik"] as const).map((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    ),
  );
  if (checks.some((item) => item.error)) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!checks.some((item) => item.data)) throw new Error("Akses ditolak.");
}

async function assertAdmin(supabase: DbClient, userId: string) {
  const [admin, superAdmin] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (admin.error || superAdmin.error) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!admin.data && !superAdmin.data) {
    throw new Error("Hanya Admin atau Super Admin yang dapat mengelola pengaturan ini.");
  }
}

export const listLetters = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const [letters, events] = await Promise.all([
      context.supabase
        .from("letters")
        .select("*")
        .order("created_at", { ascending: false })
        .range(0, 1999),
      context.supabase
        .from("letter_events")
        .select("*")
        .order("created_at", { ascending: false })
        .range(0, 4999),
    ]);
    if (letters.error || events.error)
      throw new Error(
        "Data persuratan belum dapat dimuat. Pastikan migration internal correspondence sudah diterapkan.",
      );
    return { letters: letters.data ?? [], events: events.data ?? [] };
  });

export const listRegisteredLetterNumbers = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;

    const [outgoingRes, studentRes, metaMap] = await Promise.all([
      db
        .from("letters")
        .select("*")
        .eq("direction", "outgoing")
        .order("created_at", { ascending: false })
        .limit(2000),
      db.from("student_letters").select("*").order("created_at", { ascending: false }).limit(2000),
      readTemplateMetaMap(db),
    ]);

    if (outgoingRes.error) {
      throw new Error("Daftar surat keluar belum dapat dimuat.");
    }

    const outgoingRows = outgoingRes.data ?? [];
    const studentRows = studentRes.error ? [] : (studentRes.data ?? []);

    const userIds = [
      ...new Set([
        ...outgoingRows.map((r) => r.created_by).filter((v): v is string => Boolean(v)),
        ...studentRows.map((r) => r.user_id).filter(Boolean),
      ]),
    ];

    const profilesRes = userIds.length
      ? await db
          .from("profiles")
          .select("user_id,display_name,nim,nidn")
          .in("user_id", userIds.slice(0, 500))
      : { data: [], error: null };
    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.user_id, p]));

    const adminEntries: RegisteredLetterNumberRow[] = outgoingRows.map((row) => {
      const creator = row.created_by ? profileMap.get(row.created_by) : undefined;
      const creatorName = creator?.display_name?.trim() || "Admin Persuratan";
      const rawData =
        row.template_data &&
        typeof row.template_data === "object" &&
        !Array.isArray(row.template_data)
          ? Object.fromEntries(
              Object.entries(row.template_data as Record<string, unknown>).map(([k, v]) => [
                k,
                String(v ?? ""),
              ]),
            )
          : {};
      return {
        id: row.id,
        source: "admin",
        letter_number: row.letter_number,
        letter_type: row.letter_type || "Surat Keluar",
        subject: row.subject,
        applicant_name: row.recipient_name?.trim() || creatorName,
        applicant_identifier: row.recipient_identifier?.trim() || creator?.nidn || "",
        creator_name: creatorName,
        recipient_name: row.recipient_name ?? "",
        recipient_identifier: row.recipient_identifier ?? "",
        signer_name: row.signer_name ?? "",
        signer_title: row.signer_title ?? "",
        status: row.status,
        letter_date: row.issued_at ?? row.created_at,
        created_at: row.created_at,
        code: row.code ?? "",
        body: row.body ?? "",
        disposition_note: row.disposition_note ?? "",
        document_url: row.document_url ?? "",
        template_id: row.template_id ?? null,
        template_name: "",
        template_data: rawData,
        file_path: "",
        admin_note: "",
      };
    });

    const studentEntries: RegisteredLetterNumberRow[] = studentRows.map((row) => {
      const profile = profileMap.get(row.user_id);
      const ans =
        row.answers && typeof row.answers === "object" && !Array.isArray(row.answers)
          ? Object.fromEntries(
              Object.entries(row.answers as Record<string, unknown>).map(([k, v]) => [
                k,
                String(v ?? ""),
              ]),
            )
          : {};
      const meta = row.template_id ? metaMap[row.template_id] : undefined;
      const studentName =
        profile?.display_name?.trim() ||
        ans["nama_mahasiswa"] ||
        ans["nama_lengkap"] ||
        "Mahasiswa";
      const studentNim = profile?.nim?.trim() || ans["nim"] || "";
      const letterType =
        (ans["jenis_surat"] ?? "").trim() ||
        meta?.letter_type?.trim() ||
        "Surat Keterangan Aktif Kuliah";
      const subject =
        (ans["perihal"] ?? "").trim() ||
        (row.template_name
          ? `${row.template_name} — ${studentName}`
          : "Surat Keterangan Aktif Kuliah");
      return {
        id: row.id,
        source: "student",
        letter_number: row.letter_number,
        letter_type: letterType,
        subject,
        applicant_name: studentName,
        applicant_identifier: studentNim,
        creator_name: studentName,
        recipient_name: studentName,
        recipient_identifier: studentNim,
        signer_name: ans["penandatangan"] ?? "",
        signer_title: ans["jabatan_penandatangan"] ?? "",
        status: row.status,
        letter_date: row.created_at,
        created_at: row.created_at,
        code: "",
        body: "",
        disposition_note: row.admin_note ?? "",
        document_url: "",
        template_id: row.template_id ?? null,
        template_name: row.template_name ?? "",
        template_data: ans,
        file_path: row.file_path ?? "",
        admin_note: row.admin_note ?? "",
      };
    });

    const entries = [...adminEntries, ...studentEntries].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );

    return { entries };
  });

const updateRegisteredStudentLetterSchema = z.object({
  id: z.string().uuid(),
  letter_number: z.string().trim().min(1, "Nomor surat wajib diisi.").max(120),
  letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
  subject: z.string().trim().min(1, "Perihal surat wajib diisi.").max(300),
  signer_name: z.string().trim().max(200).default(""),
  signer_title: z.string().trim().max(200).default(""),
  status: z.enum(["submitted", "in_review", "approved", "rejected"]),
  admin_note: z.string().trim().max(3000).default(""),
  answers: z.record(z.string().max(60), z.string().max(5000)).optional(),
});

export const updateRegisteredStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => updateRegisteredStudentLetterSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;

    const existingRes = await db
      .from("student_letters")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (existingRes.error || !existingRes.data) {
      throw new Error("Data surat mahasiswa tidak ditemukan.");
    }
    const existing = existingRes.data;

    await assertUniqueLetterNumber(db, data.letter_number, {
      direction: "outgoing",
      exclude: { table: "student_letters", id: data.id },
    });

    const prevAnswers =
      existing.answers && typeof existing.answers === "object" && !Array.isArray(existing.answers)
        ? Object.fromEntries(
            Object.entries(existing.answers as Record<string, unknown>).map(([k, v]) => [
              k,
              String(v ?? ""),
            ]),
          )
        : {};

    const mergedAnswers: Record<string, string> = {
      ...prevAnswers,
      ...(data.answers ?? {}),
      nomor_surat: data.letter_number,
      jenis_surat: data.letter_type,
      perihal: data.subject,
      penandatangan: data.signer_name,
      jabatan_penandatangan: data.signer_title,
    };

    const { error } = await db
      .from("student_letters")
      .update({
        letter_number: data.letter_number,
        status: data.status,
        admin_note: data.admin_note,
        answers: mergedAnswers as unknown as NonNullable<Json>,
      })
      .eq("id", data.id);
    if (error) throw new Error("Perubahan surat mahasiswa belum dapat disimpan.");

    if (existing.template_id && existing.file_path && data.status === "approved") {
      const tplRes = await db
        .from("letter_templates")
        .select("file_path")
        .eq("id", existing.template_id)
        .maybeSingle();
      if (tplRes.data?.file_path) {
        const tplFile = await db.storage.from("letter-templates").download(tplRes.data.file_path);
        if (tplFile.data) {
          try {
            const [
              { detectDocxOrientation },
              { readServerLetterheadBundle, resolveServerLetterheadForOrientation },
            ] = await Promise.all([import("./letterhead"), import("./letterhead.server")]);
            const tplBuf = await tplFile.data.arrayBuffer();
            const orientation = detectDocxOrientation(tplBuf);
            const kopBundle = await readServerLetterheadBundle(db);
            const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
            const rendered = renderStudentLetter(
              tplBuf,
              { ...resolvedKop.kopData, ...mergedAnswers },
              {
                orientation,
                letterheadDocxBuffer: resolvedKop.letterheadDocxBuffer,
                portalLetterhead: resolvedKop.portalLetterhead,
              },
            );
            await db.storage.from("student-letter-results").upload(existing.file_path, rendered, {
              upsert: true,
              contentType:
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            });
          } catch {
            /* Keep updated database record even if legacy file cannot be re-rendered. */
          }
        }
      }
    }

    if (
      existing.status !== data.status ||
      existing.admin_note !== data.admin_note ||
      existing.letter_number !== data.letter_number
    ) {
      const statusText = statusLabels[data.status as ServiceStatus] ?? data.status;
      await notifyRecipients(context.supabase, {
        recipientIds: [existing.user_id],
        title: `Pembaruan Surat Mahasiswa (${data.letter_number})`,
        body: `${data.letter_type} berstatus ${statusText}.${data.admin_note ? ` Catatan: ${data.admin_note}` : ""}`,
        href: "/dashboard?menu=student-letters",
        notificationType: "student_letter",
      });
    }

    return { saved: true };
  });

export const deleteRegisteredStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const db = adminClient ?? context.supabase;

    const existing = await db
      .from("student_letters")
      .select("file_path")
      .eq("id", data.id)
      .maybeSingle();
    if (existing.error) throw new Error("Data surat belum dapat diperiksa.");

    const { error } = await db.from("student_letters").delete().eq("id", data.id);
    if (error) throw new Error("Surat mahasiswa belum dapat dihapus.");

    if (existing.data?.file_path) {
      await db.storage.from("student-letter-results").remove([existing.data.file_path]);
    }
    return { deleted: true };
  });

const letterSchema = z
  .object({
    id: z.string().uuid().optional(),
    letter_number: z.string().trim().max(120).default(""),
    letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
    subject: z.string().trim().min(1, "Perihal wajib diisi.").max(300),
    direction: z.enum(["incoming", "outgoing"]),
    numbering_mode: z.enum(["manual", "automatic"]).default("manual"),
    letter_number_edited: z.boolean().optional().default(false),
    numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
    numbering_problem_code: z.string().trim().max(10).optional(),
    numbering_echelon_code: z.string().trim().max(4).optional(),
    recipient_name: z.string().trim().max(200),
    recipient_identifier: z.string().trim().max(60),
    body: z.string().max(20000),
    signer_name: z.string().trim().max(200),
    signer_title: z.string().trim().max(200),
    document_url: z
      .string()
      .trim()
      .max(1000)
      .refine(
        (value) => value === "" || /^https:\/\//i.test(value),
        "Tautan dokumen harus menggunakan HTTPS.",
      ),
    disposition_note: z.string().trim().max(5000),
    status: z.enum([
      "draft",
      "received",
      "processed",
      "dispositioned",
      "approved",
      "rejected",
      "completed",
      "issued",
      "revoked",
    ]),
    template_id: z.string().uuid().nullable().default(null),
    template_data: z.record(z.string().max(60), z.string().max(5000)).default({}),
  })
  .superRefine((val, ctx) => {
    const isAutoAllocated =
      val.direction === "outgoing" &&
      val.numbering_mode === "automatic" &&
      !val.letter_number_edited;
    const requiresNumberInput = !isAutoAllocated || Boolean(val.id && val.letter_number.trim());

    if (requiresNumberInput && !val.letter_number.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["letter_number"],
        message: "Nomor surat wajib diisi.",
      });
    }
    if (
      val.direction === "outgoing" &&
      val.numbering_mode === "automatic" &&
      !val.letter_number_edited &&
      !val.numbering_scheme_id &&
      !val.template_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["numbering_scheme_id"],
        message: "Pilih jenis penomoran surat keluar terlebih dahulu.",
      });
    }
  });

const templateSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama template minimal 2 karakter.").max(160),
  file_path: z.string().regex(/^[0-9a-f-]{36}\.docx$/),
  fields: z.array(configuredTemplateFieldSchema).max(80),
  meta: templateMetaSchema.optional(),
});

const templateConfigUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, "Nama template minimal 2 karakter.").max(160),
  fields: z.array(configuredTemplateFieldSchema).max(80),
  meta: templateMetaSchema,
});

export const listOutgoingNumberingSchemes = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const reader = adminClient ?? context.supabase;
    const schemes = await readNumberingSchemes(reader);
    return { schemes };
  });

export const saveOutgoingNumberingSchemes = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => outgoingNumberingSchemesListSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const seenIds = new Set<string>();
    for (const scheme of data) {
      if (seenIds.has(scheme.id)) {
        throw new Error(`ID penomoran "${scheme.id}" duplikat.`);
      }
      seenIds.add(scheme.id);
    }
    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    await writeNumberingSchemes(writer, data, context.userId);

    // Clean up template links pointing to deleted schemes
    const metaMap = await readTemplateMetaMap(writer);
    let metaChanged = false;
    for (const [tplId, meta] of Object.entries(metaMap)) {
      if (meta.numbering_scheme_id && !seenIds.has(meta.numbering_scheme_id)) {
        metaMap[tplId] = { ...meta, numbering_scheme_id: null };
        metaChanged = true;
      }
    }
    if (metaChanged) {
      await writeTemplateMetaMap(writer, metaMap, context.userId);
    }

    return { schemes: data };
  });

const startNumberSchema = z.object({
  scheme_id: z.string().trim().min(1, "Jenis penomoran wajib dipilih.").max(80),
  start_number: z
    .number()
    .int("Nomor awal harus berupa bilangan bulat.")
    .min(1, "Nomor awal minimal 1.")
    .max(999999, "Nomor awal maksimal 999999."),
});

export const setOutgoingSchemeStartNumber = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => startNumberSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    return updateSchemeStartNumber(writer, data.scheme_id, data.start_number, context.userId);
  });

const linkSchemeTemplatesSchema = z.object({
  scheme_id: z.string().trim().min(1).max(80),
  template_ids: z.array(z.string().uuid()).max(200),
});

export const linkNumberingSchemeTemplates = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => linkSchemeTemplatesSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    const [schemes, templatesRes, metaMap] = await Promise.all([
      readNumberingSchemes(writer),
      context.supabase.from("letter_templates").select("id"),
      readTemplateMetaMap(writer),
    ]);
    const scheme = schemes.find((s) => s.id === data.scheme_id);
    if (!scheme) {
      throw new Error("Jenis penomoran surat keluar tidak ditemukan.");
    }
    if (templatesRes.error) {
      throw new Error("Daftar template surat belum dapat diperiksa.");
    }

    const selectedIds = new Set(data.template_ids);
    const allTemplateIds = new Set([
      ...(templatesRes.data ?? []).map((t) => t.id),
      ...Object.keys(metaMap),
    ]);

    for (const tplId of allTemplateIds) {
      const prev = metaMap[tplId] ?? templateMetaSchema.parse({});
      if (selectedIds.has(tplId)) {
        metaMap[tplId] = {
          ...prev,
          numbering_scheme_id: scheme.id,
          letter_type: prev.letter_type || scheme.letter_type,
        };
      } else if (prev.numbering_scheme_id === scheme.id) {
        metaMap[tplId] = {
          ...prev,
          numbering_scheme_id: null,
        };
      }
    }

    await writeTemplateMetaMap(writer, metaMap, context.userId);
    return { metaMap };
  });

export const listLetterTemplates = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const adminClient = await getSupabaseAdmin();
    const settingsReader = adminClient ?? context.supabase;
    const [templatesRes, metaMap] = await Promise.all([
      context.supabase
        .from("letter_templates")
        .select("id,name,file_path,fields,created_at")
        .order("name"),
      readTemplateMetaMap(settingsReader),
    ]);
    if (templatesRes.error) throw new Error("Template surat belum dapat dimuat.");
    return {
      templates: (templatesRes.data ?? []).map((t) => ({
        ...t,
        fields: normalizeConfiguredFields(t.fields),
        meta: metaMap[t.id] ?? templateMetaSchema.parse({}),
      })),
    };
  });

export const saveLetterTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => templateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const row = {
      name: data.name,
      file_path: data.file_path,
      fields: data.fields as unknown as NonNullable<Json>,
      updated_at: new Date().toISOString(),
    };
    const result = data.id
      ? await context.supabase
          .from("letter_templates")
          .update(row)
          .eq("id", data.id)
          .select("id")
          .single()
      : await context.supabase
          .from("letter_templates")
          .insert({ ...row, created_by: context.userId })
          .select("id")
          .single();
    if (result.error) throw new Error("Template belum dapat disimpan.");

    const resolvedMeta: TemplateMeta = templateMetaSchema.parse(data.meta ?? {});
    if (data.meta) {
      const adminClient = await getSupabaseAdmin();
      const writer = adminClient ?? context.supabase;
      const metaMap = await readTemplateMetaMap(writer);
      metaMap[result.data.id] = resolvedMeta;
      await writeTemplateMetaMap(writer, metaMap, context.userId);
    }

    return { id: result.data.id, meta: resolvedMeta };
  });

export const updateLetterTemplateConfig = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => templateConfigUpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const { error } = await context.supabase
      .from("letter_templates")
      .update({
        name: data.name,
        fields: data.fields as unknown as NonNullable<Json>,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw new Error("Konfigurasi template belum dapat diperbarui.");

    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    const metaMap = await readTemplateMetaMap(writer);
    metaMap[data.id] = data.meta;
    await writeTemplateMetaMap(writer, metaMap, context.userId);

    return { saved: true, id: data.id, meta: data.meta };
  });

export const deleteLetterTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const { data: row } = await context.supabase
      .from("letter_templates")
      .select("file_path")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await context.supabase.from("letter_templates").delete().eq("id", data.id);
    if (error) throw new Error("Template belum dapat dihapus.");
    if (row?.file_path)
      await context.supabase.storage.from("letter-templates").remove([row.file_path]);

    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    const metaMap = await readTemplateMetaMap(writer);
    if (Object.hasOwn(metaMap, data.id)) {
      delete metaMap[data.id];
      await writeTemplateMetaMap(writer, metaMap, context.userId).catch(() => undefined);
    }

    return { deleted: true };
  });

export const saveLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => letterSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const {
      id,
      numbering_mode,
      letter_number_edited,
      numbering_scheme_id,
      numbering_problem_code,
      numbering_echelon_code,
      ...fields
    } = data;
    if (fields.status === "issued" || fields.status === "revoked") {
      const [admin, superAdmin] = await Promise.all([
        context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
        context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
      ]);
      if (!admin.data && !superAdmin.data)
        throw new Error(
          "Hanya Admin atau Super Admin yang dapat menerbitkan atau membatalkan surat.",
        );
      const { data: me } = await context.supabase
        .from("profiles")
        .select("display_name,nim,nidn")
        .eq("user_id", context.userId)
        .maybeSingle();
      const norm = (v: unknown) =>
        String(v ?? "")
          .trim()
          .toLowerCase();
      const ids = [me?.nim, me?.nidn].map(norm).filter(Boolean);
      if (
        (me?.display_name && norm(fields.recipient_name) === norm(me.display_name)) ||
        (norm(fields.recipient_identifier) && ids.includes(norm(fields.recipient_identifier)))
      )
        throw new Error("Anda tidak dapat menerbitkan surat untuk diri sendiri.");
    }

    if (fields.template_id) {
      const templateRes = await context.supabase
        .from("letter_templates")
        .select("fields")
        .eq("id", fields.template_id)
        .maybeSingle();
      if (templateRes.error || !templateRes.data) {
        throw new Error("Template surat yang dipilih tidak ditemukan.");
      }
      const configuredFields = normalizeConfiguredFields(templateRes.data.fields);
      fields.template_data = validateTemplateAnswers(configuredFields, fields.template_data);
    }

    let current: {
      status?: string;
      issued_at?: string | null;
      received_at?: string | null;
    } | null = null;
    if (id) {
      const result = await context.supabase
        .from("letters")
        .select("status,issued_at,received_at")
        .eq("id", id)
        .maybeSingle();
      if (result.error || !result.data) throw new Error("Surat yang akan diubah tidak ditemukan.");
      current = result.data;
    }

    const adminClient = await getSupabaseAdmin();
    const settingsClient = adminClient ?? context.supabase;
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;

    let effectiveSchemeId = numbering_scheme_id;
    if (
      fields.direction === "outgoing" &&
      numbering_mode === "automatic" &&
      !effectiveSchemeId &&
      fields.template_id
    ) {
      const metaMap = await readTemplateMetaMap(settingsClient);
      effectiveSchemeId = metaMap[fields.template_id]?.numbering_scheme_id ?? null;
    }

    const shouldAllocateAuto =
      fields.direction === "outgoing" &&
      numbering_mode === "automatic" &&
      !letter_number_edited &&
      (!id || !fields.letter_number.trim());

    if (shouldAllocateAuto) {
      if (!effectiveSchemeId) {
        throw new Error(
          "Pilih jenis penomoran surat keluar atau gunakan template yang sudah terhubung dengan jenis penomoran.",
        );
      }
      const allocated = await allocateUniqueOutgoingNumber(
        settingsClient,
        effectiveSchemeId,
        new Date(),
        {
          problem_code: numbering_problem_code,
          echelon_code: numbering_echelon_code,
        },
      );
      fields.letter_number = allocated.letterNumber;
      if (!fields.letter_type.trim()) {
        fields.letter_type = allocated.scheme.letter_type;
      }
      updatedSchemes = allocated.updatedSchemes;
    } else {
      await assertUniqueLetterNumber(settingsClient, fields.letter_number, {
        direction: fields.direction,
        letterType: fields.letter_type,
        ...(id ? { exclude: { table: "letters", id } } : {}),
      });
    }

    const issuedAt =
      fields.status === "issued" || fields.status === "revoked"
        ? (current?.issued_at ?? new Date().toISOString())
        : null;
    const row = {
      ...fields,
      template_data: fields.template_data as unknown as NonNullable<Json>,
      issued_at: issuedAt,
      received_at:
        fields.direction === "incoming" && fields.status !== "draft"
          ? (current?.received_at ?? new Date().toISOString())
          : null,
      updated_by: context.userId,
    };
    const result = id
      ? await context.supabase.from("letters").update(row).eq("id", id).select("*").single()
      : await context.supabase
          .from("letters")
          .insert({ ...row, created_by: context.userId })
          .select("*")
          .single();
    if (result.error || !result.data) throw new Error("Surat belum dapat disimpan.");

    if (updatedSchemes) {
      await writeNumberingSchemes(settingsClient, updatedSchemes, context.userId);
    }

    const eventType = !id ? "created" : current?.status !== fields.status ? "status" : "updated";
    const eventNote =
      eventType === "status"
        ? `Status diubah menjadi ${fields.status}.${fields.disposition_note ? ` Disposisi: ${fields.disposition_note}` : ""}`
        : fields.disposition_note ||
          (eventType === "created" ? "Surat dicatat dalam sistem." : "Data surat diperbarui.");
    const eventResult = await context.supabase
      .from("letter_events")
      .insert({
        letter_id: result.data.id,
        actor_id: context.userId,
        event_type: eventType,
        note: eventNote,
      })
      .select("*")
      .single();
    if (eventResult.error || !eventResult.data)
      throw new Error(
        "Surat tersimpan, tetapi riwayat aktivitas belum dapat dicatat. Muat ulang dan periksa kembali.",
      );
    return {
      letter: result.data,
      event: eventResult.data,
      numberingSchemes: updatedSchemes,
    };
  });

export const deleteLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const { error } = await context.supabase.from("letters").delete().eq("id", data.id);
    if (error) throw new Error("Surat belum dapat dihapus.");
    return { deleted: true };
  });

export const verifyLetter = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ code: z.string().regex(/^[a-f0-9]{32}$/) }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { letter: null, error: "Verifikasi belum dapat dilakukan." };
    const { data: rows, error } = await client.rpc("verify_letter", { _code: data.code });
    if (error) return { letter: null, error: "Verifikasi belum dapat dilakukan." };
    return { letter: rows?.[0] ?? null, error: null };
  });
