import { normalizeLink } from "@/lib/link-normalize";
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePortalRole, roleCanManageContent } from "./access-rules";
import { getLecturerCategory, isLecturerCategory, sortLecturersAlphabetically } from "./lecturer";
import { getSupabaseAdmin } from "./supabase-admin.server";

async function isReviewer(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase.rpc("can_review_lecturers");
  if (error) throw new Error("Izin peninjau belum dapat diverifikasi.");
  return Boolean(data);
}

async function assertReviewer(supabase: SupabaseClient<Database>) {
  if (!(await isReviewer(supabase))) throw new Error("Akses ditolak.");
}

const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .nullable()
  .transform((v) => normalizeLink(v))
  .refine((value) => {
    if (!value) return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Gunakan alamat HTTPS yang valid.");
const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const detailsSchema = z
  .record(z.string(), z.string().max(2000))
  .refine((value) => Object.keys(value).length <= 20);

export const getLecturerWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const [rolesResult, programsResult] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase
        .from("study_programs")
        .select("id,name,degree,is_active")
        .eq("is_active", true)
        .order("sort_order"),
    ]);
    if (rolesResult.error || programsResult.error)
      throw new Error("Ruang dosen belum dapat dimuat.");
    const role = resolvePortalRole((rolesResult.data ?? []).map((row) => row.role));
    const reviewer = roleCanManageContent(role);
    if (!reviewer && role !== "lecturer") throw new Error("Akses ditolak.");

    let profilesQuery = context.supabase.from("lecturer_profiles").select("*").order("full_name");
    if (!reviewer) profilesQuery = profilesQuery.eq("user_id", context.userId);
    const profilesResult = await profilesQuery;
    if (profilesResult.error) throw new Error("Direktori dosen belum dapat dimuat.");
    const profiles = sortLecturersAlphabetically(profilesResult.data ?? []);
    const profileIds = profiles.map((profile) => profile.id);
    const entriesResult = profileIds.length
      ? await context.supabase
          .from("lecturer_academic_entries")
          .select("*")
          .in("lecturer_id", profileIds)
          .order("updated_at", { ascending: false })
      : { data: [], error: null };

    let accounts: Array<{ user_id: string; display_name: string; nidn: string | null }> = [];
    if (reviewer) {
      const lecturerRoles = await context.supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "lecturer");
      if (lecturerRoles.error) throw new Error("Akun dosen belum dapat dimuat.");
      const userIds = (lecturerRoles.data ?? []).map((row) => row.user_id);
      if (userIds.length) {
        const accountProfiles = await context.supabase
          .from("profiles")
          .select("user_id,display_name,nidn")
          .in("user_id", userIds)
          .order("display_name");
        if (accountProfiles.error) throw new Error("Akun dosen belum dapat dimuat.");
        accounts = accountProfiles.data ?? [];
      }
    } else {
      const ownProfile = await context.supabase
        .from("profiles")
        .select("user_id,display_name,nidn")
        .eq("user_id", context.userId)
        .single();
      if (ownProfile.error) throw new Error("Profil akun belum dapat dimuat.");
      accounts = [ownProfile.data];
    }
    if (entriesResult.error) throw new Error("Entri akademik belum dapat dimuat.");
    return {
      mode: reviewer ? ("reviewer" as const) : ("owner" as const),
      currentUserId: context.userId,
      profiles,
      entries: entriesResult.data ?? [],
      programs: programsResult.data ?? [],
      accounts,
    };
  });

const profileInput = z.object({
  id: z.string().uuid().optional(),
  user_id: z.string().uuid(),
  study_program_id: z.string().uuid().nullable(),
  slug: slugSchema,
  full_name: z.string().trim().min(1).max(160),
  academic_rank: z.string().trim().max(160),
  expertise: z.string().trim().max(500),
  nidn: z.string().trim().max(40).nullable(),
  biography: z.string().max(10000),
  photo_url: z.string().trim().max(1000).nullable(),
  scopus_url: optionalUrl,
  google_scholar_url: optionalUrl,
  sinta_url: optionalUrl,
  orcid_url: optionalUrl,
  is_active: z.boolean(),
  action: z.enum(["draft", "publish", "submit"]).default("publish"),
});

export const saveLecturerProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => profileInput.parse(input))
  .handler(async ({ data, context }) => {
    const reviewer = await isReviewer(context.supabase);
    const userId = reviewer ? data.user_id : context.userId;
    if (!reviewer) {
      const roleResult = await context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "lecturer")
        .maybeSingle();
      if (roleResult.error || !roleResult.data) throw new Error("Akses ditolak.");
    }
    let existingUserId: string | null = null;
    if (data.id) {
      const current = await context.supabase
        .from("lecturer_profiles")
        .select("user_id")
        .eq("id", data.id)
        .single();
      if (current.error || (!reviewer && current.data.user_id !== context.userId))
        throw new Error("Profil dosen tidak ditemukan atau akses ditolak.");
      existingUserId = current.data.user_id;
    }
    if (reviewer && (!data.id || existingUserId !== userId)) {
      const targetRole = await context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "lecturer")
        .maybeSingle();
      if (targetRole.error || !targetRole.data)
        throw new Error("Akun yang dipilih bukan akun dosen.");
    }
    if (
      data.photo_url &&
      (!data.photo_url.startsWith(`${userId}/`) || data.photo_url.includes(".."))
    ) {
      const accountPhoto = await context.supabase
        .from("profiles")
        .select("photo_url")
        .eq("user_id", userId)
        .single();
      if (accountPhoto.error || accountPhoto.data.photo_url !== data.photo_url)
        throw new Error("Foto profil tidak sesuai dengan akun dosen.");
    }
    const now = new Date().toISOString();
    const shouldPublish = data.action !== "draft";
    const normalizedNidn = data.nidn ? data.nidn.trim().toUpperCase() : null;
    const values = {
      user_id: userId,
      study_program_id: data.study_program_id,
      slug: data.slug,
      full_name: data.full_name,
      academic_rank: data.academic_rank,
      expertise: data.expertise,
      nidn: normalizedNidn,
      biography: data.biography,
      photo_url: data.photo_url || null,
      scopus_url: data.scopus_url || null,
      google_scholar_url: data.google_scholar_url || null,
      sinta_url: data.sinta_url || null,
      orcid_url: data.orcid_url || null,
      is_active: data.is_active,
      status: shouldPublish ? "published" : "draft",
      review_note: "",
      reviewed_by: null,
      reviewed_at: null,
      published_at: shouldPublish ? now : null,
      updated_at: now,
    };
    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;
    const result = data.id
      ? await writer.from("lecturer_profiles").update(values).eq("id", data.id).select("*").single()
      : await writer.from("lecturer_profiles").insert(values).select("*").single();
    if (result.error) {
      if (
        result.error.code === "42501" ||
        result.error.message.toLowerCase().includes("row-level security")
      ) {
        throw new Error(
          "Kebijakan database belum mengizinkan terbit langsung. Jalankan /sql/lecturer-direct-publish.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
        );
      }
      throw new Error("Profil belum dapat disimpan. Pastikan alamat profil belum digunakan.");
    }
    if (adminClient && normalizedNidn) {
      await adminClient
        .from("profiles")
        .update({ nidn: normalizedNidn, updated_at: now })
        .eq("user_id", userId)
        .is("nidn", null)
        .then(
          () => undefined,
          () => undefined,
        );
    }
    return result.data;
  });

export const reviewLecturerProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["publish", "revise"]),
        note: z.string().trim().max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertReviewer(context.supabase);
    if (data.action === "revise" && !data.note) throw new Error("Catatan revisi wajib diisi.");
    const now = new Date().toISOString();
    const result = await context.supabase
      .from("lecturer_profiles")
      .update({
        status: data.action === "publish" ? "published" : "needs_revision",
        review_note: data.note,
        reviewed_by: context.userId,
        reviewed_at: now,
        published_at: data.action === "publish" ? now : null,
        updated_at: now,
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (result.error) throw new Error("Hasil peninjauan belum dapat disimpan.");
    return result.data;
  });

export const deleteLecturerProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertReviewer(context.supabase);
    const result = await context.supabase
      .from("lecturer_profiles")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (result.error || !result.data) throw new Error("Profil dosen belum dapat dihapus.");
    return { deleted: true };
  });

const entryInput = z.object({
  id: z.string().uuid().optional(),
  lecturer_id: z.string().uuid(),
  category: z.string().refine(isLecturerCategory),
  title: z.string().trim().min(1).max(500),
  year: z.number().int().min(1000).max(9999).nullable(),
  details: detailsSchema,
  public_url: optionalUrl,
  evidence_path: z.string().max(1000).nullable(),
  action: z.enum(["draft", "publish", "submit"]).default("publish"),
});

export const saveAcademicEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => entryInput.parse(input))
  .handler(async ({ data, context }) => {
    const reviewer = await isReviewer(context.supabase);
    if (!reviewer) {
      const roleResult = await context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "lecturer")
        .maybeSingle();
      if (roleResult.error || !roleResult.data) throw new Error("Akses ditolak.");
    }
    const profile = await context.supabase
      .from("lecturer_profiles")
      .select("user_id")
      .eq("id", data.lecturer_id)
      .single();
    if (profile.error || (!reviewer && profile.data.user_id !== context.userId))
      throw new Error("Profil dosen tidak ditemukan atau akses ditolak.");
    if (
      data.evidence_path &&
      (!data.evidence_path.startsWith(`${profile.data.user_id}/`) ||
        data.evidence_path.includes(".."))
    ) {
      throw new Error("Berkas bukti tidak sesuai dengan pemilik profil.");
    }
    const now = new Date().toISOString();
    const shouldPublish = data.action !== "draft";
    const values = {
      lecturer_id: data.lecturer_id,
      category: data.category,
      title: data.title,
      year: data.year,
      details: data.details,
      public_url: data.public_url || null,
      evidence_path: data.evidence_path || null,
      status: shouldPublish ? "published" : "draft",
      review_note: "",
      submitted_at: shouldPublish ? now : null,
      reviewed_by: null,
      reviewed_at: null,
      published_at: shouldPublish ? now : null,
      updated_at: now,
    };
    const writer = (await getSupabaseAdmin()) ?? context.supabase;
    const result = data.id
      ? await writer
          .from("lecturer_academic_entries")
          .update(values)
          .eq("id", data.id)
          .eq("lecturer_id", data.lecturer_id)
          .select("*")
          .single()
      : await writer.from("lecturer_academic_entries").insert(values).select("*").single();
    if (result.error) {
      if (
        result.error.code === "42501" ||
        result.error.message.toLowerCase().includes("row-level security")
      ) {
        throw new Error(
          "Kebijakan database belum mengizinkan terbit langsung. Jalankan /sql/lecturer-direct-publish.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
        );
      }
      throw new Error("Entri akademik belum dapat disimpan.");
    }
    return result.data;
  });

const importEntriesInput = z.object({
  lecturer_id: z.string().uuid(),
  category: z.string().refine(isLecturerCategory),
  action: z.enum(["draft", "publish"]).default("publish"),
  entries: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(500),
        year: z.number().int().min(1000).max(9999).nullable(),
        details: detailsSchema,
        public_url: optionalUrl,
      }),
    )
    .min(1)
    .max(200),
});

export const importAcademicEntries = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => importEntriesInput.parse(input))
  .handler(async ({ data, context }) => {
    const reviewer = await isReviewer(context.supabase);
    if (!reviewer) {
      const roleResult = await context.supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "lecturer")
        .maybeSingle();
      if (roleResult.error || !roleResult.data) throw new Error("Akses ditolak.");
    }
    const profile = await context.supabase
      .from("lecturer_profiles")
      .select("user_id")
      .eq("id", data.lecturer_id)
      .single();
    if (profile.error || (!reviewer && profile.data.user_id !== context.userId))
      throw new Error("Profil dosen tidak ditemukan atau akses ditolak.");

    const definition = getLecturerCategory(data.category);
    const allowedKeys = new Set<string>(definition.fields.map((field) => field.key));
    const now = new Date().toISOString();
    const shouldPublish = data.action !== "draft";

    const rows = data.entries.map((entry) => {
      const safeDetails: Record<string, string> = {};
      for (const [key, value] of Object.entries(entry.details)) {
        if (allowedKeys.has(key) && value.trim()) {
          safeDetails[key] = value.trim();
        }
      }
      return {
        lecturer_id: data.lecturer_id,
        category: data.category,
        title: entry.title,
        year: entry.year,
        details: safeDetails,
        public_url: entry.public_url || null,
        evidence_path: null,
        status: shouldPublish ? "published" : "draft",
        review_note: "",
        submitted_at: shouldPublish ? now : null,
        reviewed_by: null,
        reviewed_at: null,
        published_at: shouldPublish ? now : null,
        updated_at: now,
      };
    });

    const writer = (await getSupabaseAdmin()) ?? context.supabase;
    const result = await writer.from("lecturer_academic_entries").insert(rows).select("*");
    if (result.error) {
      if (
        result.error.code === "42501" ||
        result.error.message.toLowerCase().includes("row-level security")
      ) {
        throw new Error(
          "Kebijakan database belum mengizinkan terbit langsung. Jalankan /sql/lecturer-direct-publish.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
        );
      }
      throw new Error("Impor entri akademik belum dapat disimpan.");
    }
    return {
      inserted: result.data ?? [],
      count: (result.data ?? []).length,
    };
  });

export const reviewAcademicEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["publish", "revise"]),
        note: z.string().trim().max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertReviewer(context.supabase);
    if (data.action === "revise" && !data.note) throw new Error("Catatan revisi wajib diisi.");
    const now = new Date().toISOString();
    const result = await context.supabase
      .from("lecturer_academic_entries")
      .update({
        status: data.action === "publish" ? "published" : "needs_revision",
        review_note: data.note,
        reviewed_by: context.userId,
        reviewed_at: now,
        published_at: data.action === "publish" ? now : null,
        updated_at: now,
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (result.error) throw new Error("Hasil peninjauan belum dapat disimpan.");
    return result.data;
  });

export const deleteAcademicEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const result = await context.supabase
      .from("lecturer_academic_entries")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (result.error || !result.data)
      throw new Error("Entri akademik belum dapat dihapus atau akses ditolak.");
    return { deleted: true };
  });
