import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { getSupabaseAdmin } from "@/lib/supabase-admin.server";
import {
  DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  configuredTemplateFieldSchema,
  effectiveNextNumber,
  formatOutgoingNumber,
  normalizeConfiguredFields,
  outgoingNumberingSchemesListSchema,
  resolvePeriodKey,
  templateMetaMapSchema,
  templateMetaSchema,
  validateTemplateAnswers,
  type OutgoingNumberingScheme,
  type TemplateMeta,
  type TemplateMetaMap,
} from "./outgoing-letter-config";
import { createPublicPortalClient } from "./portal-data.server";

const NUMBERING_SETTINGS_KEY = "outgoing_letter_numbering";
const TEMPLATE_META_SETTINGS_KEY = "letter_template_meta";

type DbClient = SupabaseClient<Database>;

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

async function readNumberingSchemes(db: DbClient): Promise<OutgoingNumberingScheme[]> {
  const { data, error } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", NUMBERING_SETTINGS_KEY)
    .maybeSingle();
  if (error || !data?.value) return DEFAULT_OUTGOING_NUMBERING_SCHEMES;
  const parsed = outgoingNumberingSchemesListSchema.safeParse(data.value);
  return parsed.success && parsed.data.length > 0
    ? parsed.data
    : DEFAULT_OUTGOING_NUMBERING_SCHEMES;
}

async function writeNumberingSchemes(
  db: DbClient,
  schemes: OutgoingNumberingScheme[],
  userId: string,
) {
  const { error } = await db.from("portal_settings").upsert({
    key: NUMBERING_SETTINGS_KEY,
    value: schemes as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error("Pengaturan penomoran surat keluar belum dapat disimpan.");
}

async function readTemplateMetaMap(db: DbClient): Promise<TemplateMetaMap> {
  const { data, error } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", TEMPLATE_META_SETTINGS_KEY)
    .maybeSingle();
  if (error || !data?.value) return {};
  const parsed = templateMetaMapSchema.safeParse(data.value);
  return parsed.success ? parsed.data : {};
}

async function writeTemplateMetaMap(db: DbClient, metaMap: TemplateMetaMap, userId: string) {
  const { error } = await db.from("portal_settings").upsert({
    key: TEMPLATE_META_SETTINGS_KEY,
    value: metaMap as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error("Pengaturan metadata template belum dapat disimpan.");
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

const letterSchema = z
  .object({
    id: z.string().uuid().optional(),
    letter_number: z.string().trim().max(120).default(""),
    letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
    subject: z.string().trim().min(1, "Perihal wajib diisi.").max(300),
    direction: z.enum(["incoming", "outgoing"]),
    numbering_mode: z.enum(["manual", "automatic"]).default("manual"),
    numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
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
    const isAutoOutgoing =
      val.direction === "outgoing" && val.numbering_mode === "automatic" && !val.id;
    const isAutoRegen =
      val.direction === "outgoing" &&
      val.numbering_mode === "automatic" &&
      Boolean(val.numbering_scheme_id);
    if (!isAutoOutgoing && !isAutoRegen && !val.letter_number.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["letter_number"],
        message: "Nomor surat wajib diisi.",
      });
    }
    if (
      val.direction === "outgoing" &&
      val.numbering_mode === "automatic" &&
      !val.numbering_scheme_id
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
    return { schemes: data };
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
    const { id, numbering_mode, numbering_scheme_id, ...fields } = data;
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

    let updatedSchemes: OutgoingNumberingScheme[] | null = null;
    if (fields.direction === "outgoing" && numbering_mode === "automatic" && numbering_scheme_id) {
      const adminClient = await getSupabaseAdmin();
      const settingsClient = adminClient ?? context.supabase;
      const schemes = await readNumberingSchemes(settingsClient);
      const schemeIdx = schemes.findIndex((s) => s.id === numbering_scheme_id);
      if (schemeIdx === -1) {
        throw new Error("Jenis penomoran surat keluar tidak ditemukan.");
      }
      const scheme = schemes[schemeIdx]!;
      if (!scheme.is_active) {
        throw new Error("Jenis penomoran yang dipilih sedang nonaktif.");
      }
      const now = new Date();
      const seq = effectiveNextNumber(scheme, now);
      const periodKey = resolvePeriodKey(scheme.reset_period, now);
      fields.letter_number = formatOutgoingNumber(scheme, seq, now);
      if (!fields.letter_type.trim()) {
        fields.letter_type = scheme.letter_type;
      }
      updatedSchemes = schemes.map((s, idx) =>
        idx === schemeIdx ? { ...s, next_number: seq + 1, last_period_key: periodKey } : s,
      );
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
      const adminClient = await getSupabaseAdmin();
      const writer = adminClient ?? context.supabase;
      await writeNumberingSchemes(writer, updatedSchemes, context.userId);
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
