import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { readBuiltinSettings } from "./builtin-services.functions";
import { configuredService, deriveBuiltinTitle } from "./builtin-service-settings";
import { validateChoice } from "./custom-service-answers";
import { editServiceRequestSchema, validateAdminRequest } from "./service-admin-schema";
import { normalizeLink } from "@/lib/link-normalize";
import { generateServiceResult, resultBucket } from "./service-result.server";
import { resultRoute } from "./service-result-schema";
import { getUserDisplayLabel, notifyRecipients, notifyStaffRoles } from "./notifications.server";
import {
  isPlagiarismAttempt,
  reviewTransitions,
  serviceKeys,
  serviceStatuses,
  statusLabels,
  type ServiceKey,
  type ServiceStatus,
} from "@/lib/service-config";

async function hasRole(
  supabase: SupabaseClient<Database>,
  userId: string,
  role: Database["public"]["Enums"]["app_role"],
) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
  if (error) throw new Error("Izin akun belum dapat diverifikasi.");
  return Boolean(data);
}
async function isServiceAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [a, s] = await Promise.all([
    hasRole(supabase, userId, "admin"),
    hasRole(supabase, userId, "super_admin"),
  ]);
  return a || s;
}

const requestColumns =
  "id,code,service,student_id,title,details,file_path,status,admin_note,result_value,result_file_path,result_template_id,reviewed_at,archived_at,archived_by,created_at,updated_at";

// Fallback for installations where the archive migration has not been applied yet.
const legacyRequestColumns =
  "id,code,service,student_id,title,details,file_path,status,admin_note,result_value,reviewed_at,created_at,updated_at";

export type ServiceRequestRow = {
  id: string;
  code: string;
  service: ServiceKey;
  student_id: string;
  title: string;
  details: Record<string, string>;
  file_path: string | null;
  status: ServiceStatus;
  admin_note: string;
  result_value: string;
  reviewed_at: string | null;
  archived_at: string | null;
  archived_by: string | null;
  result_file_path?: string | null;
  result_template_id?: string | null;
  created_at: string;
  updated_at: string;
  student_name?: string;
  student_nim?: string | null;
  events: Array<{ id: string; status: string; note: string; created_at: string }>;
};

async function withEvents(
  supabase: SupabaseClient<Database>,
  rows: Array<Record<string, unknown>>,
) {
  const ids = rows.map((r) => r["id"] as string);
  const events = ids.length
    ? ((
        await supabase
          .from("service_request_events")
          .select("id,request_id,status,note,created_at")
          .in("request_id", ids)
          .order("created_at")
      ).data ?? [])
    : [];
  return rows.map((r) => ({
    ...r,
    events: events.filter((e) => e.request_id === r["id"]).map(({ request_id: _r, ...e }) => e),
  })) as unknown as ServiceRequestRow[];
}

export const listMyServiceRequests = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    let result = await context.supabase
      .from("service_requests")
      .select(requestColumns)
      .eq("student_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (
      result.error &&
      /archived_at|archived_by|column .* does not exist/i.test(result.error.message)
    ) {
      const legacy = await context.supabase
        .from("service_requests")
        .select(legacyRequestColumns)
        .eq("student_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(500);
      result = {
        ...legacy,
        data: legacy.data?.map((row) => ({ ...row, archived_at: null, archived_by: null })) ?? null,
      } as typeof result;
    }
    if (result.error)
      throw new Error(
        "Pengajuan belum dapat dimuat. Periksa koneksi database dan migrasi layanan mahasiswa.",
      );
    return { requests: await withEvents(context.supabase, result.data ?? []) };
  });

export const listAllServiceRequests = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    if (!(await isServiceAdmin(context.supabase, context.userId)))
      throw new Error("Akses ditolak.");
    let result = await context.supabase
      .from("service_requests")
      .select(requestColumns)
      .order("created_at", { ascending: false })
      .range(0, 4999);
    if (
      result.error &&
      /archived_at|archived_by|column .* does not exist/i.test(result.error.message)
    ) {
      const legacy = await context.supabase
        .from("service_requests")
        .select(legacyRequestColumns)
        .order("created_at", { ascending: false })
        .range(0, 4999);
      result = {
        ...legacy,
        data: legacy.data?.map((row) => ({ ...row, archived_at: null, archived_by: null })) ?? null,
      } as typeof result;
    }
    if (result.error)
      throw new Error(
        "Pengajuan belum dapat dimuat. Periksa koneksi database dan migrasi layanan mahasiswa.",
      );
    const data = result.data;
    const studentIds = [...new Set((data ?? []).map((r) => r.student_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = studentIds.length
      ? ((
          await supabaseAdmin
            .from("profiles")
            .select("user_id,display_name,nim")
            .in("user_id", studentIds.slice(0, 300))
        ).data ?? [])
      : [];
    const byId = new Map(profiles.map((p) => [p.user_id, p]));
    const rows = (data ?? []).map((r) => ({
      ...r,
      student_name: byId.get(r.student_id)?.display_name || "Mahasiswa",
      student_nim: byId.get(r.student_id)?.nim ?? null,
    }));
    return { requests: await withEvents(context.supabase, rows) };
  });

const submitSchema = z.object({
  id: z.string().uuid().optional(),
  service: z.enum(serviceKeys),
  title: z.string().trim().max(500),
  details: z.record(z.string(), z.string().max(5000)),
  file_path: z.string().max(500).nullable(),
});

export const submitServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => submitSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await hasRole(context.supabase, context.userId, "student")))
      throw new Error("Layanan ini khusus akun mahasiswa.");
    const settings = await readBuiltinSettings(context.supabase, data.service);
    if (!data.id && !settings.enabled) throw new Error("Layanan ini sudah dinonaktifkan.");
    const config = configuredService(settings);
    const details: Record<string, string> = {};
    const supplied = { ...data.details };
    const hasNamaField = config.fields.some((f) => f.key === "nama_lengkap");
    const hasNimField = config.fields.some((f) => f.key === "nim");
    if (hasNamaField || hasNimField) {
      const { data: profile, error } = await context.supabase
        .from("profiles")
        .select("display_name,nim")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (error) throw new Error("Profil mahasiswa belum dapat dimuat.");
      if (hasNamaField)
        supplied["nama_lengkap"] = profile?.display_name?.trim() || supplied["nama_lengkap"] || "";
      if (hasNimField) supplied["nim"] = profile?.nim?.trim() || supplied["nim"] || "";
    }
    const hasPlagiasiKe = config.fields.some((f) => f.key === "plagiasi_ke" && f.type === "number");
    if (
      data.service === "cek_plagiasi" &&
      hasPlagiasiKe &&
      !isPlagiarismAttempt((supplied["plagiasi_ke"] ?? "").trim())
    ) {
      throw new Error("Plagiasi ke berapa harus berupa bilangan bulat positif.");
    }
    for (const field of config.fields) {
      const maxLen =
        field.max ?? (field.type === "url" ? 2048 : field.type === "textarea" ? 2000 : 500);
      let value = (supplied[field.key] ?? "").trim().slice(0, maxLen);
      if (field.type === "checkboxes") {
        value = validateChoice(
          "checkboxes",
          field.options ?? [],
          value || "[]",
          Boolean(field.required),
        );
        details[field.key] = value;
        continue;
      }
      if (field.type === "url") value = normalizeLink(value) ?? "";
      if (field.type === "select" && value && !field.options?.includes(value))
        throw new Error(`Pilihan ${field.label} tidak valid.`);
      if (field.type === "date" && value && !/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new Error(`Format tanggal ${field.label} tidak valid.`);
      if (field.type === "number" && value) {
        if (field.key === "plagiasi_ke" && !isPlagiarismAttempt(value))
          throw new Error("Plagiasi ke berapa harus berupa bilangan bulat positif.");
        if (field.key !== "plagiasi_ke" && !/^-?\d+(\.\d+)?$/.test(value))
          throw new Error(`${field.label} harus berupa angka.`);
      }
      if (field.required && !value) throw new Error(`${field.label} wajib diisi.`);
      details[field.key] = value;
    }
    const title = deriveBuiltinTitle(data.service, config, details, data.title);
    if (title.length < 3) throw new Error("Judul minimal 3 karakter.");
    if (
      data.file_path &&
      (!data.file_path.startsWith(`${context.userId}/`) || data.file_path.includes(".."))
    )
      throw new Error("Berkas tidak valid.");
    if (config.fileRequired && !data.file_path)
      throw new Error(`${config.fileLabel} wajib diunggah.`);

    if (data.id) {
      const current = await context.supabase
        .from("service_requests")
        .select("id")
        .eq("id", data.id)
        .eq("student_id", context.userId)
        .eq("service", data.service)
        .eq("status", "revision")
        .maybeSingle();
      if (current.error || !current.data)
        throw new Error("Pengajuan hanya bisa diubah saat berstatus Perlu Revisi.");
    }
    const id = data.id ?? crypto.randomUUID();
    // Privileged generation is limited to this authenticated student's validated submission.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const output = await generateServiceResult(supabaseAdmin, {
      service: data.service,
      userId: context.userId,
      id,
      answers: details,
      title,
      label: config.label,
    });
    const status = resultRoute(output);
    const payload = {
      title,
      details,
      file_path: data.file_path,
      status,
      ...(output
        ? {
            result_file_path: output.path,
            result_template_id: output.templateId,
            result_value: output.number,
            reviewed_at: new Date().toISOString(),
            admin_note: "Hasil diterbitkan otomatis dari template layanan.",
          }
        : {}),
    };
    const writer = output ? supabaseAdmin : context.supabase;
    const saved = data.id
      ? await writer
          .from("service_requests")
          .update(payload)
          .eq("id", id)
          .eq("student_id", context.userId)
          .eq("status", "revision")
          .select("id")
          .maybeSingle()
      : await writer
          .from("service_requests")
          .insert({ ...payload, id, service: data.service, student_id: context.userId })
          .select("id")
          .single();
    if (saved.error || !saved.data) {
      if (output) await supabaseAdmin.storage.from(resultBucket).remove([output.path]);
      throw new Error("Pengajuan belum dapat dikirim.");
    }
    await (output ? supabaseAdmin : context.supabase).from("service_request_events").insert({
      request_id: id,
      actor_id: context.userId,
      status,
      note: output
        ? "Hasil diterbitkan otomatis dari template layanan."
        : data.id
          ? "Revisi dikirim mahasiswa."
          : "Pengajuan dibuat.",
    });

    const studentLabel = await getUserDisplayLabel(context.supabase, context.userId);
    if (output) {
      await Promise.all([
        notifyRecipients(context.supabase, {
          recipientIds: [context.userId],
          title: `Hasil ${config.label} tersedia`,
          body: `Pengajuan "${title}" disetujui otomatis dan dokumen hasil siap diunduh.`,
          href: "/dashboard?menu=services",
          notificationType: "service_request",
        }),
        notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
          excludeUserId: context.userId,
          title: `Pengajuan ${config.label} (terbit otomatis)`,
          body: `${studentLabel} mengajukan "${title}". Dokumen hasil diterbitkan otomatis.`,
          href: "/dashboard?menu=services",
          notificationType: "service_request",
        }),
      ]);
    } else {
      await notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: data.id ? `Revisi ${config.label}` : `Pengajuan baru: ${config.label}`,
        body: data.id
          ? `${studentLabel} mengirim ulang revisi untuk "${title}".`
          : `${studentLabel} mengajukan "${title}". Menunggu peninjauan petugas.`,
        href: "/dashboard?menu=services",
        notificationType: "service_request",
      });
    }

    return { id, status, automatic: Boolean(output) };
  });

export const reviewServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(serviceStatuses),
        note: z.string().trim().max(3000),
        result_value: z.string().trim().max(300),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await isServiceAdmin(context.supabase, context.userId)))
      throw new Error("Akses ditolak.");
    const { data: current, error: readError } = await context.supabase
      .from("service_requests")
      .select("status,student_id,service,title")
      .eq("id", data.id)
      .maybeSingle();
    if (readError || !current) throw new Error("Pengajuan tidak ditemukan.");
    if (current.student_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    const from = current.status as ServiceStatus;
    if (from !== data.status && !reviewTransitions[from].includes(data.status))
      throw new Error("Perubahan status ini tidak diizinkan.");
    if ((data.status === "revision" || data.status === "rejected") && !data.note)
      throw new Error("Tuliskan catatan untuk mahasiswa.");
    const { error } = await context.supabase
      .from("service_requests")
      .update({
        status: data.status,
        admin_note: data.note,
        result_value: data.result_value,
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw new Error("Status belum dapat disimpan.");
    await context.supabase.from("service_request_events").insert({
      request_id: data.id,
      actor_id: context.userId,
      status: data.status,
      note: data.note,
    });

    const serviceKey = current.service as ServiceKey;
    const settings = await readBuiltinSettings(context.supabase, serviceKey).catch(() => null);
    const serviceLabel = settings?.label ?? serviceKey;
    const titlePrefix =
      data.status === "in_review"
        ? "Pengajuan sedang ditinjau"
        : data.status === "revision"
          ? "Pengajuan perlu revisi"
          : data.status === "approved"
            ? "Pengajuan disetujui"
            : data.status === "rejected"
              ? "Pengajuan ditolak"
              : "Pembaruan proses pengajuan";
    const bodyParts = [
      `"${current.title}" berstatus ${statusLabels[data.status] ?? data.status}.`,
      data.result_value ? `Hasil: ${data.result_value}.` : "",
      data.note ? `Catatan: ${data.note}` : "",
    ].filter(Boolean);
    await notifyRecipients(context.supabase, {
      recipientIds: [current.student_id],
      title: `${titlePrefix}: ${serviceLabel}`,
      body: bodyParts.join(" "),
      href: "/dashboard?menu=services",
      notificationType: "service_request",
    });

    return { saved: true };
  });

export const setServiceRequestArchived = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), archived: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await isServiceAdmin(context.supabase, context.userId)))
      throw new Error("Akses ditolak.");
    const { data: row, error } = await context.supabase
      .from("service_requests")
      .update({
        archived_at: data.archived ? new Date().toISOString() : null,
        archived_by: data.archived ? context.userId : null,
      })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !row) throw new Error("Status arsip belum dapat diperbarui.");
    return { archived: data.archived };
  });

export const deleteServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isServiceAdmin(context.supabase, context.userId)))
      throw new Error("Akses ditolak.");
    const { data: row } = await context.supabase
      .from("service_requests")
      .select("file_path,student_id,result_file_path")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await context.supabase.from("service_requests").delete().eq("id", data.id);
    if (error) throw new Error("Pengajuan belum dapat dihapus.");
    if (
      row?.file_path &&
      row.file_path.startsWith(`${row.student_id}/`) &&
      !row.file_path.includes("..")
    ) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from("service-files").remove([row.file_path]);
    }
    if (row?.result_file_path) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.storage.from(resultBucket).remove([row.result_file_path]);
    }
    return { deleted: true };
  });

/** Read a fresh report in bounded pages, independent of dashboard pagination. */
export const serviceReportPage = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator(
    (input: {
      scope: "mine" | "admin";
      service: ServiceKey | "all";
      status: ServiceStatus | "all";
      offset: number;
    }) =>
      z
        .object({
          scope: z.enum(["mine", "admin"]),
          service: z.union([z.literal("all"), z.enum(serviceKeys)]),
          status: z.union([z.literal("all"), z.enum(serviceStatuses)]),
          offset: z.number().int().nonnegative(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.scope === "admin" && !(await isServiceAdmin(supabase, userId)))
      throw Error("Akses ditolak.");
    let query = supabase
      .from("service_requests")
      .select(
        "code,service,student_id,title,details,status,admin_note,result_value,created_at,updated_at",
        { count: "exact" },
      );
    if (data.scope === "mine") query = query.eq("student_id", userId);
    if (data.service !== "all") query = query.eq("service", data.service);
    if (data.status !== "all") query = query.eq("status", data.status);
    const {
      data: rows,
      error,
      count,
    } = await query
      .order("created_at", { ascending: false })
      .order("id")
      .range(data.offset, data.offset + 99);
    if (error || !rows || count === null) throw Error("Data laporan belum dapat dimuat.");
    const ids = [...new Set(rows.map((r) => r.student_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = ids.length
      ? await supabaseAdmin.from("profiles").select("user_id,display_name,nim").in("user_id", ids)
      : { data: [], error: null };
    if (profiles.error) throw Error("Identitas mahasiswa belum dapat dimuat.");
    const names = new Map((profiles.data ?? []).map((p) => [p.user_id, p]));
    return {
      count,
      rows: rows.map(({ student_id, ...row }) => ({
        ...row,
        service: row.service as ServiceKey,
        status: row.status as ServiceStatus,
        details: (row.details ?? {}) as Record<string, string>,
        student_name: names.get(student_id)?.display_name || "Mahasiswa",
        student_nim: names.get(student_id)?.nim ?? null,
      })),
    };
  });

export const editServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => editServiceRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await isServiceAdmin(context.supabase, context.userId)))
      throw new Error("Akses ditolak.");
    const { data: current, error: readError } = await context.supabase
      .from("service_requests")
      .select("service,status,student_id")
      .eq("id", data.id)
      .maybeSingle();
    if (readError || !current) throw new Error("Pengajuan tidak ditemukan.");
    const service = z.enum(serviceKeys).parse(current.service);
    const settings = await readBuiltinSettings(context.supabase, service);
    const config = configuredService(settings);
    const payload = validateAdminRequest(service, data, config.fields);
    const { data: row, error } = await context.supabase
      .from("service_requests")
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !row) throw new Error("Pengajuan belum dapat disimpan.");
    await context.supabase.from("service_request_events").insert({
      request_id: data.id,
      actor_id: context.userId,
      status: current.status,
      note: "Data pengajuan diperbarui Admin.",
    });
    await notifyRecipients(context.supabase, {
      recipientIds: [current.student_id],
      title: `Pembaruan data pengajuan: ${config.label}`,
      body: `Data pengajuan "${payload.title}" telah diperbarui oleh Admin.`,
      href: "/dashboard?menu=services",
      notificationType: "service_request",
    });
    return { saved: true, ...payload };
  });
