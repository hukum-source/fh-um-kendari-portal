import { normalizeLink } from "@/lib/link-normalize";
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePortalRole, roleCanManageContent } from "./access-rules";
import { getLecturerCategory, isLecturerCategory, sortLecturersAlphabetically } from "./lecturer";
import { getSupabaseAdmin } from "./supabase-admin.server";
import type { ScholarSyncInfo } from "./google-scholar.server";
import { notifyRecipients } from "./notifications.server";

export type { ScholarSyncInfo };

function parseSyncMetric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function parseScholarSyncInfo(raw: unknown): ScholarSyncInfo | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const lastSynced =
    typeof record["last_synced_at"] === "string" && record["last_synced_at"].trim()
      ? record["last_synced_at"].trim()
      : null;
  const citations = parseSyncMetric(record["citations"]);
  const hIndex = parseSyncMetric(record["h_index"]);
  const i10Index = parseSyncMetric(record["i10_index"]);
  if (!lastSynced && citations === null && hIndex === null && i10Index === null) return null;
  return {
    last_synced_at: lastSynced,
    citations,
    h_index: hIndex,
    i10_index: i10Index,
  };
}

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
    const entries = entriesResult.data ?? [];
    const scholarSyncByLecturerId: Record<string, ScholarSyncInfo> = {};

    if (profileIds.length > 0) {
      const adminClient = await getSupabaseAdmin();
      const settingsReader = adminClient ?? (reviewer ? context.supabase : null);
      if (settingsReader) {
        const keys = profileIds.map((id) => `google_scholar_sync:${id}`);
        const settingsResult = await settingsReader
          .from("portal_settings")
          .select("key,value")
          .in("key", keys);
        if (!settingsResult.error && settingsResult.data) {
          for (const row of settingsResult.data) {
            const lecturerId = row.key.replace(/^google_scholar_sync:/, "");
            const parsed = parseScholarSyncInfo(row.value);
            if (lecturerId && parsed) {
              scholarSyncByLecturerId[lecturerId] = parsed;
            }
          }
        }
      }

      for (const entry of entries) {
        if (entry.category !== "journals") continue;
        if (!entry.details || typeof entry.details !== "object" || Array.isArray(entry.details)) {
          continue;
        }
        const syncedAt = (entry.details as Record<string, unknown>)["scholar_synced_at"];
        if (typeof syncedAt !== "string" || !syncedAt.trim()) continue;
        const existing = scholarSyncByLecturerId[entry.lecturer_id];
        if (!existing) {
          scholarSyncByLecturerId[entry.lecturer_id] = {
            last_synced_at: syncedAt,
            citations: null,
            h_index: null,
            i10_index: null,
          };
        } else if (!existing.last_synced_at || syncedAt > existing.last_synced_at) {
          scholarSyncByLecturerId[entry.lecturer_id] = {
            ...existing,
            last_synced_at: syncedAt,
          };
        }
      }
    }

    return {
      mode: reviewer ? ("reviewer" as const) : ("owner" as const),
      currentUserId: context.userId,
      profiles,
      entries,
      programs: programsResult.data ?? [],
      accounts,
      scholarSyncByLecturerId,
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
    const { invalidatePublicMediaCache } = await import("./public-media-response.server");
    invalidatePublicMediaCache(`lecturer-photo:${result.data.id}`);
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
    if (result.data.user_id) {
      await notifyRecipients(context.supabase, {
        recipientIds: [result.data.user_id],
        title:
          data.action === "publish"
            ? "Profil dosen disetujui & terbit"
            : "Profil dosen perlu revisi",
        body:
          data.action === "publish"
            ? `Profil "${result.data.full_name}" telah ditinjau dan dipublikasikan.`
            : `Profil "${result.data.full_name}" memerlukan revisi.${data.note ? ` Catatan: ${data.note}` : ""}`,
        href: "/dashboard?menu=lecturers",
        notificationType: "lecturer_review",
      });
    }
    const { invalidatePublicMediaCache } = await import("./public-media-response.server");
    invalidatePublicMediaCache(`lecturer-photo:${result.data.id}`);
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
    const { invalidatePublicMediaCache } = await import("./public-media-response.server");
    invalidatePublicMediaCache(`lecturer-photo:${data.id}`);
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
    const ownerProfile = await context.supabase
      .from("lecturer_profiles")
      .select("user_id")
      .eq("id", result.data.lecturer_id)
      .maybeSingle();
    if (ownerProfile.data?.user_id) {
      await notifyRecipients(context.supabase, {
        recipientIds: [ownerProfile.data.user_id],
        title:
          data.action === "publish"
            ? "Entri akademik disetujui & terbit"
            : "Entri akademik perlu revisi",
        body:
          data.action === "publish"
            ? `"${result.data.title}" telah ditinjau dan dipublikasikan.`
            : `"${result.data.title}" memerlukan revisi.${data.note ? ` Catatan: ${data.note}` : ""}`,
        href: "/dashboard?menu=lecturers",
        notificationType: "lecturer_review",
      });
    }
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

const syncGoogleScholarInput = z.object({
  lecturer_id: z.string().uuid(),
  google_scholar_url: z.string().trim().max(2048).optional(),
});

export const syncGoogleScholar = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => syncGoogleScholarInput.parse(input))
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

    const profileResult = await context.supabase
      .from("lecturer_profiles")
      .select("id,user_id,google_scholar_url,status")
      .eq("id", data.lecturer_id)
      .single();
    if (profileResult.error || (!reviewer && profileResult.data.user_id !== context.userId)) {
      throw new Error("Profil dosen tidak ditemukan atau akses ditolak.");
    }

    const existingUrl = profileResult.data.google_scholar_url?.trim() || "";
    const effectiveRawUrl = existingUrl || data.google_scholar_url?.trim() || "";

    const {
      extractGoogleScholarAuthorId,
      fetchGoogleScholarAuthor,
      reconcileScholarJournalEntries,
    } = await import("./google-scholar.server");

    const { normalizedUrl, authorId } = extractGoogleScholarAuthorId(effectiveRawUrl);
    console.info("[GoogleScholar] Starting sync", {
      lecturerId: data.lecturer_id,
      authorId,
      hasExistingUrl: Boolean(existingUrl),
    });

    const fetched = await fetchGoogleScholarAuthor(authorId);
    const now = new Date().toISOString();

    const adminClient = await getSupabaseAdmin();
    const writer = adminClient ?? context.supabase;

    if (!existingUrl) {
      const urlUpdate = await writer
        .from("lecturer_profiles")
        .update({ google_scholar_url: normalizedUrl, updated_at: now })
        .eq("id", data.lecturer_id)
        .select("id")
        .single();
      if (urlUpdate.error) {
        console.error("[GoogleScholar] Failed saving google_scholar_url to lecturer_profiles", {
          lecturerId: data.lecturer_id,
          authorId,
          code: urlUpdate.error.code,
          message: urlUpdate.error.message,
        });
        if (
          urlUpdate.error.code === "42501" ||
          urlUpdate.error.message.toLowerCase().includes("row-level security")
        ) {
          throw new Error(
            "Kebijakan database belum mengizinkan penyimpanan URL langsung. Jalankan /sql/lecturer-direct-publish.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
          );
        }
        throw new Error(`URL Google Scholar belum dapat disimpan: ${urlUpdate.error.message}`);
      }
    }

    const existingEntriesResult = await writer
      .from("lecturer_academic_entries")
      .select("id,title,year,details,public_url,status")
      .eq("lecturer_id", data.lecturer_id)
      .eq("category", "journals");
    if (existingEntriesResult.error) {
      console.error("[GoogleScholar] Failed loading existing journal entries", {
        lecturerId: data.lecturer_id,
        authorId,
        code: existingEntriesResult.error.code,
        message: existingEntriesResult.error.message,
      });
      throw new Error(
        `Daftar publikasi jurnal belum dapat dimuat: ${existingEntriesResult.error.message}`,
      );
    }

    const plan = reconcileScholarJournalEntries(
      existingEntriesResult.data ?? [],
      fetched.articles,
      now,
    );

    let insertedRows: Array<Database["public"]["Tables"]["lecturer_academic_entries"]["Row"]> = [];
    if (plan.toInsert.length > 0) {
      const insertPayload = plan.toInsert.map((item) => ({
        lecturer_id: data.lecturer_id,
        category: "journals",
        title: item.title,
        year: item.year,
        details: item.details,
        public_url: item.public_url,
        evidence_path: null,
        status: "published",
        review_note: "",
        submitted_at: now,
        reviewed_by: null,
        reviewed_at: null,
        published_at: now,
        updated_at: now,
      }));
      const insertResult = await writer
        .from("lecturer_academic_entries")
        .insert(insertPayload)
        .select("*");
      if (insertResult.error) {
        console.error("[GoogleScholar] Failed inserting journal entries to database", {
          lecturerId: data.lecturer_id,
          authorId,
          attemptedCount: insertPayload.length,
          code: insertResult.error.code,
          message: insertResult.error.message,
        });
        if (
          insertResult.error.code === "42501" ||
          insertResult.error.message.toLowerCase().includes("row-level security")
        ) {
          throw new Error(
            "Kebijakan database belum mengizinkan terbit langsung. Jalankan /sql/lecturer-direct-publish.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
          );
        }
        throw new Error(
          `Publikasi baru dari Google Scholar belum dapat disimpan: ${insertResult.error.message}`,
        );
      }
      insertedRows = insertResult.data ?? [];
    }

    const updatedRows: Array<Database["public"]["Tables"]["lecturer_academic_entries"]["Row"]> = [];
    for (let i = 0; i < plan.toUpdate.length; i += 10) {
      const chunk = plan.toUpdate.slice(i, i + 10);
      const results = await Promise.all(
        chunk.map((item) =>
          writer
            .from("lecturer_academic_entries")
            .update({
              title: item.title,
              year: item.year,
              details: item.details,
              public_url: item.public_url,
              updated_at: now,
            })
            .eq("id", item.id)
            .eq("lecturer_id", data.lecturer_id)
            .select("*")
            .single(),
        ),
      );
      for (const res of results) {
        if (res.error) {
          console.error("[GoogleScholar] Failed updating journal entry in database", {
            lecturerId: data.lecturer_id,
            authorId,
            code: res.error.code,
            message: res.error.message,
          });
          throw new Error(
            `Pembaruan publikasi Google Scholar belum dapat disimpan: ${res.error.message}`,
          );
        }
        if (res.data) updatedRows.push(res.data);
      }
    }

    const syncInfo: ScholarSyncInfo = {
      last_synced_at: now,
      citations: fetched.metrics.citations,
      h_index: fetched.metrics.h_index,
      i10_index: fetched.metrics.i10_index,
    };

    const settingsWriter = adminClient ?? (reviewer ? context.supabase : null);
    if (settingsWriter) {
      const settingsRes = await settingsWriter.from("portal_settings").upsert({
        key: `google_scholar_sync:${data.lecturer_id}`,
        value: syncInfo,
        is_public: false,
        updated_by: context.userId,
        updated_at: now,
      });
      if (settingsRes.error) {
        console.warn("[GoogleScholar] Failed saving citation sync metadata to portal_settings", {
          lecturerId: data.lecturer_id,
          authorId,
          code: settingsRes.error.code,
          message: settingsRes.error.message,
        });
      }
    }

    console.info("[GoogleScholar] Sync completed", {
      lecturerId: data.lecturer_id,
      authorId,
      authorName: fetched.authorName,
      articlesReceived: fetched.articles.length,
      insertedCount: insertedRows.length,
      updatedCount: updatedRows.length,
      skippedManualCount: plan.skippedManualCount,
      skippedDuplicateCount: plan.skippedDuplicateCount,
    });

    return {
      google_scholar_url: existingUrl || normalizedUrl,
      author_id: authorId,
      author_name: fetched.authorName,
      articlesReadCount: fetched.articles.length,
      syncInfo,
      inserted: insertedRows,
      updated: updatedRows,
      insertedCount: insertedRows.length,
      updatedCount: updatedRows.length,
      skippedManualCount: plan.skippedManualCount,
    };
  });
