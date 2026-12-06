import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { createPublicPortalClient } from "./portal-data.server";

async function assertCorrespondenceStaff(supabase: any, userId: string) {
  const checks = await Promise.all(
    (["admin", "super_admin", "tendik"] as const).map((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    ),
  );
  if (checks.some((item) => item.error)) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!checks.some((item) => item.data)) throw new Error("Akses ditolak.");
}

export const listLetters = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    await assertCorrespondenceStaff(db, context.userId);
    const [letters, events] = await Promise.all([
      db.from("letters").select("*").order("created_at", { ascending: false }).range(0, 1999),
      db.from("letter_events").select("*").order("created_at", { ascending: false }).range(0, 4999),
    ]);
    if (letters.error || events.error)
      throw new Error(
        "Data persuratan belum dapat dimuat. Pastikan migration internal correspondence sudah diterapkan.",
      );
    return { letters: letters.data ?? [], events: events.data ?? [] };
  });

const letterSchema = z.object({
  id: z.string().uuid().optional(),
  letter_number: z.string().trim().min(1, "Nomor surat wajib diisi.").max(120),
  letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
  subject: z.string().trim().min(1, "Perihal wajib diisi.").max(300),
  direction: z.enum(["incoming", "outgoing"]),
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
});

const templateSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama template minimal 2 karakter.").max(160),
  file_path: z.string().regex(/^[0-9a-f-]{36}\.docx$/),
  fields: z
    .array(
      z.object({
        key: z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/),
        label: z.string().trim().min(1).max(120),
      }),
    )
    .max(80),
});

export const listLetterTemplates = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertCorrespondenceStaff(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("letter_templates")
      .select("id,name,file_path,fields,created_at")
      .order("name");
    if (error) throw new Error("Template surat belum dapat dimuat.");
    return {
      templates: (data ?? []).map((t) => ({
        ...t,
        fields: (Array.isArray(t.fields) ? t.fields : []) as Array<{ key: string; label: string }>,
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
      fields: data.fields,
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
    return { id: result.data.id };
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
    return { deleted: true };
  });

export const saveLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => letterSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertCorrespondenceStaff(db, context.userId);
    const { id, ...fields } = data;
    if (fields.status === "issued" || fields.status === "revoked") {
      const [admin, superAdmin] = await Promise.all([
        db.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
        db.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
      ]);
      if (!admin.data && !superAdmin.data)
        throw new Error(
          "Hanya Admin atau Super Admin yang dapat menerbitkan atau membatalkan surat.",
        );
      const { data: me } = await db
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
    let current: {
      status?: string;
      issued_at?: string | null;
      received_at?: string | null;
    } | null = null;
    if (id) {
      const result = await db
        .from("letters")
        .select("status,issued_at,received_at")
        .eq("id", id)
        .maybeSingle();
      if (result.error || !result.data) throw new Error("Surat yang akan diubah tidak ditemukan.");
      current = result.data;
    }
    const issuedAt =
      fields.status === "issued" || fields.status === "revoked"
        ? (current?.issued_at ?? new Date().toISOString())
        : null;
    const row = {
      ...fields,
      issued_at: issuedAt,
      received_at:
        fields.direction === "incoming" && fields.status !== "draft"
          ? (current?.received_at ?? new Date().toISOString())
          : null,
      updated_by: context.userId,
    };
    const result = id
      ? await db.from("letters").update(row).eq("id", id).select("*").single()
      : await db
          .from("letters")
          .insert({ ...row, created_by: context.userId })
          .select("*")
          .single();
    if (result.error || !result.data) throw new Error("Surat belum dapat disimpan.");

    const eventType = !id ? "created" : current?.status !== fields.status ? "status" : "updated";
    const eventNote =
      eventType === "status"
        ? `Status diubah menjadi ${fields.status}.${fields.disposition_note ? ` Disposisi: ${fields.disposition_note}` : ""}`
        : fields.disposition_note ||
          (eventType === "created" ? "Surat dicatat dalam sistem." : "Data surat diperbarui.");
    const eventResult = await db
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
    return { letter: result.data, event: eventResult.data };
  });

export const deleteLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertCorrespondenceStaff(db, context.userId);
    const { error } = await db.from("letters").delete().eq("id", data.id);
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
