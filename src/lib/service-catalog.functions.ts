import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import {
  documentBucket,
  readDocument,
  validateDocument,
  validateChoice,
} from "./custom-service-answers";
import { catalogClient } from "./service-catalog-database";
import { generateServiceResult, resultBucket } from "./service-result.server";
import { resultRoute } from "./service-result-schema";
import { isActiveLetterService } from "./service-tab-groups";
import { filePayload } from "./file-payload";
import { createPublicPortalClient } from "./portal-data.server";
import { getSupabaseAdmin } from "./supabase-admin.server";
import { getUserDisplayLabel, notifyRecipients, notifyStaffRoles } from "./notifications.server";
import { statusLabels, type ServiceStatus } from "./service-config";

const fieldSchema = z
  .object({
    id: z.string().min(1).max(80),
    label: z.string().trim().min(1).max(160),
    type: z.enum([
      "short_text",
      "paragraph",
      "multiple_choice",
      "checkboxes",
      "dropdown",
      "date",
      "number",
      "file",
    ]),
    required: z.boolean().default(false),
    options: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
    helpText: z.string().max(300).default(""),
  })
  .superRefine((field, ctx) => {
    if (
      ["multiple_choice", "checkboxes", "dropdown"].includes(field.type) &&
      field.options.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Tambahkan minimal satu opsi jawaban.",
        path: ["options"],
      });
    }
    if (new Set(field.options).size !== field.options.length) {
      ctx.addIssue({
        code: "custom",
        message: "Opsi jawaban tidak boleh duplikat.",
        path: ["options"],
      });
    }
  });
const serviceSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(80),
  title: z.string().trim().min(3).max(160),
  description: z.string().max(2000).default(""),
  icon: z.enum(["file-text", "book-open", "clipboard-list"]).default("file-text"),
  fields: z.array(fieldSchema).min(1).max(60),
  is_published: z.boolean().default(false),
});

async function assertAdmin(supabase: Pick<SupabaseClient<Database>, "rpc">, userId: string) {
  const [admin, superAdmin] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (admin.error || superAdmin.error || (!admin.data && !superAdmin.data))
    throw new Error("Akses ditolak.");
}

export const listServiceCatalog = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await catalogClient(context.supabase)
      .from("service_catalog")
      .select("*")
      .order("created_at", { ascending: false });
    if (error)
      throw new Error("Daftar layanan belum dapat dimuat. Periksa migrasi service catalog.");
    return { services: (data ?? []).map((row) => ({ ...row, ...serviceSchema.parse(row) })) };
  });

export const saveServiceCatalog = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => serviceSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const payload = {
      slug: data.slug,
      title: data.title,
      description: data.description,
      icon: data.icon,
      fields: data.fields,
      is_published: data.is_published,
      updated_by: context.userId,
    };
    const query = data.id
      ? catalogClient(context.supabase)
          .from("service_catalog")
          .update(payload)
          .eq("id", data.id)
          .select("id")
          .maybeSingle()
      : catalogClient(context.supabase)
          .from("service_catalog")
          .insert({ ...payload, created_by: context.userId })
          .select("id")
          .single();
    const { data: row, error } = await query;
    if (error || !row)
      throw new Error(
        error?.code === "23505"
          ? "Alamat layanan sudah digunakan."
          : "Layanan belum dapat disimpan.",
      );
    return { id: row.id };
  });

export const deleteServiceCatalog = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: service, error: readError } = await catalogClient(context.supabase)
      .from("service_catalog")
      .select("slug")
      .eq("id", data.id)
      .maybeSingle();
    if (readError || !service) throw new Error("Layanan tidak ditemukan.");
    const { count, error: countError } = await catalogClient(context.supabase)
      .from("service_catalog_submissions")
      .select("id", { count: "exact", head: true })
      .eq("service_id", data.id);
    if (countError)
      throw new Error(
        "Riwayat pengajuan belum dapat diperiksa. Pastikan migrasi database 0032 telah diterapkan.",
      );
    if ((count ?? 0) > 0)
      throw new Error(
        "Layanan memiliki riwayat pengajuan. Nonaktifkan publikasi agar riwayat mahasiswa tetap aman.",
      );
    const { error } = await catalogClient(context.supabase)
      .from("service_catalog")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error("Layanan belum dapat dihapus.");
    return { deleted: true };
  });

const customField = fieldSchema;
export type PublishedCustomService = {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: "file-text" | "book-open" | "clipboard-list";
  fields: z.infer<typeof fieldSchema>[];
  is_published: boolean;
};

export const listPublishedCustomServices = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ services: PublishedCustomService[] }> => {
    const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
    if (!client) return { services: [] };
    const { data, error } = await catalogClient(client)
      .from("service_catalog")
      .select("id,slug,title,description,icon,fields,is_published")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Daftar layanan belum dapat dimuat.");
    return {
      services: (data ?? []).map((row) => ({
        ...row,
        icon: row.icon === "book-open" || row.icon === "clipboard-list" ? row.icon : "file-text",
        fields: z.array(customField).parse(row.fields),
      })),
    };
  },
);

export const getPublishedServiceBySlug = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) => {
    const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
    if (!client) return { service: null };
    const { data: service, error } = await catalogClient(client)
      .from("service_catalog")
      .select("id,slug,title,description,icon,fields,is_published")
      .eq("slug", data.slug)
      .eq("is_published", true)
      .maybeSingle();
    if (error) throw new Error("Layanan belum dapat dimuat.");
    return {
      service: service ? { ...service, fields: z.array(customField).parse(service.fields) } : null,
    };
  });

export const submitCustomServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        slug: z
          .string()
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
          .max(80),
        answers: z.record(
          z.string(),
          z.union([z.string().max(5000), z.array(z.string().max(300))]),
        ),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isStudent, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "student",
    });
    if (roleError || !isStudent) throw new Error("Pengajuan hanya tersedia untuk akun mahasiswa.");
    const { data: service, error } = await catalogClient(context.supabase)
      .from("service_catalog")
      .select("id,slug,title,fields")
      .eq("slug", data.slug)
      .eq("is_published", true)
      .maybeSingle();
    if (error || !service) throw new Error("Layanan tidak ditemukan atau belum dipublikasikan.");
    const fields = z.array(customField).parse(service.fields);
    const details: Record<string, string> = {};
    for (const field of fields) {
      const raw = data.answers[field.id] ?? "";
      let value = Array.isArray(raw) ? raw.join(", ") : raw.trim();
      if (["multiple_choice", "checkboxes", "dropdown"].includes(field.type))
        value = validateChoice(field.type, field.options, raw, field.required);
      else if (field.required && !value) throw new Error(field.label + " wajib diisi.");
      if (field.type === "number" && value && !Number.isFinite(Number(value)))
        throw new Error(`${field.label} harus berupa angka.`);
      if (
        field.type === "date" &&
        value &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))
      )
        throw new Error(`${field.label} harus berupa tanggal yang valid.`);
      if (field.type === "file" && value) {
        const document = readDocument(value);
        if (
          !document ||
          !document.path.startsWith(`${context.userId}/`) ||
          !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z]+$/.test(document.path)
        )
          throw new Error("Dokumen tidak valid.");
        validateDocument(document);
        const { data: info, error: fileError } = await context.supabase.storage
          .from(documentBucket)
          .info(document.path);
        if (fileError || !info || typeof info.size !== "number")
          throw new Error("Dokumen belum berhasil diunggah.");
        validateDocument({ name: document.name, size: info.size });
        value = JSON.stringify({ ...document, size: info.size });
      }
      details[field.id] = value;
    }
    const id = crypto.randomUUID();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const output = await generateServiceResult(supabaseAdmin, {
      service: `custom_${service.id}`,
      userId: context.userId,
      id,
      answers: details,
      title: service.title,
      label: service.title,
      serviceSlug: service.slug,
    });
    if (!output && isActiveLetterService({ slug: service.slug, title: service.title })) {
      throw new Error(
        "Surat Aktif Kuliah belum dapat diterbitkan otomatis. Admin harus memasang dan menyimpan template hasil surat terlebih dahulu.",
      );
    }
    const status = resultRoute(output);
    const { data: created, error: insertError } = await catalogClient(
      output ? supabaseAdmin : context.supabase,
    )
      .from("service_catalog_submissions")
      .insert({
        id,
        service_id: service.id,
        service_slug: service.slug,
        service_title: service.title,
        student_id: context.userId,
        answers: details,
        fields_snapshot: fields,
        status,
        ...(output
          ? {
              result_file_path: output.path,
              result_template_id: output.templateId,
              admin_note: "Hasil diterbitkan otomatis dari template layanan.",
            }
          : {}),
      })
      .select("id,code")
      .single();
    if (insertError || !created) {
      if (output) await supabaseAdmin.storage.from(resultBucket).remove([output.path]);
      throw new Error("Pengajuan belum dapat dikirim.");
    }

    const studentLabel = await getUserDisplayLabel(context.supabase, context.userId);
    if (output) {
      await Promise.all([
        notifyRecipients(context.supabase, {
          recipientIds: [context.userId],
          title: `Hasil ${service.title} tersedia`,
          body: `Pengajuan ${service.title} (${created.code}) disetujui otomatis dan siap diunduh.`,
          href: "/dashboard?menu=services",
          notificationType: "service_request",
        }),
        notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
          excludeUserId: context.userId,
          title: `Pengajuan ${service.title} (terbit otomatis)`,
          body: `${studentLabel} mengajukan ${service.title} (${created.code}). Hasil diterbitkan otomatis.`,
          href: "/dashboard?menu=services",
          notificationType: "service_request",
        }),
      ]);
    } else {
      await notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: `Pengajuan baru: ${service.title}`,
        body: `${studentLabel} mengirim pengajuan ${service.title} (${created.code}). Menunggu peninjauan.`,
        href: "/dashboard?menu=services",
        notificationType: "service_request",
      });
    }

    return { id: created.id, code: created.code, status, automatic: Boolean(output) };
  });

export const listCustomServiceSubmissions = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await catalogClient(context.supabase)
      .from("service_catalog_submissions")
      .select(
        "id,code,service_title,service_slug,student_id,answers,fields_snapshot,status,admin_note,result_file_path,created_at",
      )
      .order("created_at", { ascending: false })
      .limit(500);
    if (error)
      throw new Error(
        "Daftar pengajuan formulir kustom belum dapat dimuat. Periksa migrasi database 0032.",
      );
    const ids = [...new Set((data ?? []).map((row) => row.student_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = ids.length
      ? ((
          await supabaseAdmin.from("profiles").select("user_id,display_name,nim").in("user_id", ids)
        ).data ?? [])
      : [];
    const byId = new Map(profiles.map((profile) => [profile.user_id, profile]));
    return {
      submissions: (data ?? []).map((row) => ({
        ...row,
        student_name: byId.get(row.student_id)?.display_name ?? "Mahasiswa",
        student_nim: byId.get(row.student_id)?.nim ?? "",
      })),
    };
  });

export const editCustomServiceSubmission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({ id: z.string().uuid(), answers: z.record(z.string(), z.string().max(5000)) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const client = catalogClient(context.supabase);
    const { data: current, error: readError } = await client
      .from("service_catalog_submissions")
      .select("fields_snapshot,answers,student_id,service_title,code")
      .eq("id", data.id)
      .maybeSingle();
    if (readError || !current) throw new Error("Pengajuan tidak ditemukan.");
    const fields = z.array(fieldSchema).parse(current.fields_snapshot);
    const answers: Record<string, string> = {};
    for (const field of fields) {
      let value = (data.answers[field.id] ?? "").trim();
      if (field.type === "file") {
        const original = (current.answers as Record<string, unknown>)[field.id];
        answers[field.id] = typeof original === "string" ? original : "";
        continue;
      }
      if (["multiple_choice", "checkboxes", "dropdown"].includes(field.type))
        value = validateChoice(field.type, field.options, value, field.required);
      else if (field.required && !value) throw new Error(`${field.label} wajib diisi.`);
      if (field.type === "number" && value && !Number.isFinite(Number(value)))
        throw new Error(`${field.label} harus berupa angka.`);
      if (
        field.type === "date" &&
        value &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))
      )
        throw new Error(`${field.label} harus berupa tanggal yang valid.`);
      answers[field.id] = value;
    }
    const { data: row, error } = await client
      .from("service_catalog_submissions")
      .update({ answers, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !row) throw new Error("Pengajuan belum dapat disimpan.");
    await notifyRecipients(context.supabase, {
      recipientIds: [current.student_id],
      title: `Pembaruan data pengajuan: ${current.service_title}`,
      body: `Data pengajuan ${current.service_title} (${current.code}) telah diperbarui oleh Admin.`,
      href: "/dashboard?menu=services",
      notificationType: "service_request",
    });
    return { saved: true };
  });

const customReviewTransitions: Record<string, Array<"in_review" | "approved" | "rejected">> = {
  submitted: ["in_review", "approved", "rejected"],
  in_review: ["approved", "rejected"],
  approved: [],
  rejected: [],
};

export const reviewCustomServiceSubmission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["in_review", "approved", "rejected"]),
        note: z.string().trim().max(3000).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const client = catalogClient(context.supabase);
    const { data: current, error: readError } = await client
      .from("service_catalog_submissions")
      .select("id,student_id,status,service_title,code")
      .eq("id", data.id)
      .maybeSingle();
    if (readError || !current) throw new Error("Pengajuan tidak ditemukan.");
    if (current.student_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    const allowed = customReviewTransitions[String(current.status)] ?? [];
    if (!allowed.includes(data.status))
      throw new Error("Perubahan status pengajuan tidak sesuai alur.");
    if (data.status === "rejected" && !data.note.trim())
      throw new Error("Catatan penolakan wajib diisi.");
    const { data: updated, error } = await client
      .from("service_catalog_submissions")
      .update({
        status: data.status,
        admin_note: data.note,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !updated) throw new Error("Status pengajuan belum dapat diperbarui.");

    const titlePrefix =
      data.status === "in_review"
        ? "Pengajuan sedang ditinjau"
        : data.status === "approved"
          ? "Pengajuan disetujui"
          : "Pengajuan ditolak";
    const statusText = statusLabels[data.status as ServiceStatus] ?? data.status;
    await notifyRecipients(context.supabase, {
      recipientIds: [current.student_id],
      title: `${titlePrefix}: ${current.service_title}`,
      body: `Pengajuan ${current.service_title} (${current.code}) berstatus ${statusText}.${data.note ? ` Catatan: ${data.note}` : ""}`,
      href: "/dashboard?menu=services",
      notificationType: "service_request",
    });

    return { saved: true };
  });
export const deleteCustomServiceSubmission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: row, error } = await catalogClient(context.supabase)
      .from("service_catalog_submissions")
      .delete()
      .eq("id", data.id)
      .select("id,student_id,answers,fields_snapshot,result_file_path")
      .maybeSingle();
    if (error || !row) throw new Error("Pengajuan tidak ditemukan atau belum dapat dihapus.");
    const fields = z.array(fieldSchema).parse(row.fields_snapshot);
    const paths = fields
      .filter((field) => field.type === "file")
      .flatMap((field) => {
        const value = (row.answers as Record<string, unknown>)[field.id];
        const document = typeof value === "string" ? readDocument(value) : null;
        return document &&
          document.path.startsWith(`${row.student_id}/`) &&
          /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z]+$/.test(document.path)
          ? [document.path]
          : [];
      });
    if (paths.length) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from(documentBucket).remove(paths);
    }
    if (row.result_file_path) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from(resultBucket).remove([row.result_file_path]);
    }
    return { deleted: true };
  });

export const getCustomServiceDocument = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ path: z.string().regex(/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z]+$/) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!data.path.startsWith(`${context.userId}/`))
      await assertAdmin(context.supabase, context.userId);
    const account = await context.supabase.auth.getUser();
    if (account.error || account.data.user?.id !== context.userId)
      throw new Error("Akses ditolak.");
    const { data: file, error } = await context.supabase.storage
      .from(documentBucket)
      .download(data.path);
    if (error || !file) throw new Error("Dokumen belum dapat diunduh.");
    return filePayload(file, data.path.split("/").at(-1) || "dokumen");
  });
