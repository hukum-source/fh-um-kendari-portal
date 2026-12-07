import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePortalRole, type PortalRole } from "./access-rules";
import { guidanceClient } from "./ebimbingan-database";
import {
  canAccessEbimbinganModule,
  isPermissionCurrentlyValid,
  isSchemaMissingError,
} from "./ebimbingan-rules";
import { isPrivateProfilePhoto } from "./profile-photo";
import {
  buildSelfProfileUpdate,
  bulkVerifyStudentNimSchema,
  canManageStudentIdentity,
  normalizeStudentSemester,
  studentIdentitySchema,
  updateMyProfileSchema,
} from "./student-profile-rules";
import { ensureStudyProgramsList, resolveStudyProgramIdForSave } from "./study-programs.server";
import { getSupabaseAdmin } from "./supabase-admin.server";
import { inventoryClient } from "./inventory-database";
import { isInventorySchemaMissingError, resolveInventoryAccess } from "./inventory-rules";

export type { PortalRole } from "./access-rules";

const STUDENT_EXTRAS_KEY = "student_profile_extras";
type StudentExtrasMap = Record<string, { semester?: number | null }>;

async function readStudentExtrasMap(db: SupabaseClient<Database>): Promise<StudentExtrasMap> {
  const { data, error } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", STUDENT_EXTRAS_KEY)
    .maybeSingle();
  if (error || !data?.value || typeof data.value !== "object" || Array.isArray(data.value)) {
    return {};
  }
  return data.value as StudentExtrasMap;
}

async function writeStudentSemesterExtra(
  db: SupabaseClient<Database>,
  userId: string,
  semester: number | null,
  actorId: string,
) {
  const map = await readStudentExtrasMap(db);
  map[userId] = { ...(map[userId] ?? {}), semester };
  await db.from("portal_settings").upsert({
    key: STUDENT_EXTRAS_KEY,
    value: map as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: actorId,
    updated_at: new Date().toISOString(),
  });
}

export const getDashboardState = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const gdb = guidanceClient(context.supabase);
    const idb = inventoryClient(context.supabase);
    const [
      profileResult,
      rolesResult,
      studyProgramsResult,
      deanPermResult,
      supAssignResult,
      activationResult,
      inventoryPermResult,
    ] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("display_name,username,nim,nidn,study_program_id,bio,nim_verified,photo_url")
        .eq("user_id", context.userId)
        .maybeSingle(),
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase
        .from("study_programs")
        .select("id,name,degree")
        .eq("is_active", true)
        .order("sort_order"),
      gdb
        .from("guidance_permissions")
        .select("is_active,valid_from,valid_until")
        .eq("user_id", context.userId)
        .eq("permission_type", "dekan"),
      gdb.from("supervisor_assignments").select("id").eq("lecturer_id", context.userId).limit(1),
      context.supabase
        .from("portal_settings")
        .select("value")
        .eq("key", "ebimbingan_activation")
        .maybeSingle(),
      idb
        .from("inventory_permissions")
        .select("role,unit_id,is_active")
        .eq("user_id", context.userId)
        .eq("is_active", true),
    ]);

    const studyPrograms = studyProgramsResult.data;
    const programsError = studyProgramsResult.error;
    if (profileResult.error || rolesResult.error || programsError)
      throw new Error("Data akun belum dapat dimuat.");

    const roles = (rolesResult.data ?? []).map((row) => row.role) as PortalRole[];
    const role = resolvePortalRole(roles);
    const email = context.claims["email"];

    const schemaMissing =
      isSchemaMissingError(deanPermResult.error) || isSchemaMissingError(supAssignResult.error);
    const isDean = schemaMissing
      ? false
      : (deanPermResult.data ?? []).some((p) => isPermissionCurrentlyValid(p));
    const hasSupervisorAssignment = schemaMissing ? false : (supAssignResult.data ?? []).length > 0;
    const rawActivation = (activationResult.data?.value as { enabled?: boolean } | null | undefined)
      ?.enabled;
    const moduleEnabled = rawActivation === true;
    const canAccessEbimbingan = canAccessEbimbinganModule({
      roles,
      isDean,
      hasSupervisorAssignment,
      schemaReady: !schemaMissing,
      moduleEnabled,
    });

    const adminClient = await getSupabaseAdmin();
    let semester: number | null = null;
    if (adminClient) {
      const extrasMap = await readStudentExtrasMap(adminClient);
      semester = normalizeStudentSemester(extrasMap[context.userId]?.semester);
    }
    if (semester === null) {
      const claimMeta = context.claims["user_metadata"];
      if (claimMeta && typeof claimMeta === "object" && !Array.isArray(claimMeta)) {
        semester = normalizeStudentSemester((claimMeta as Record<string, unknown>)["semester"]);
      }
    }

    const inventorySchemaMissing = isInventorySchemaMissingError(inventoryPermResult.error);
    const canAccessInventory = inventorySchemaMissing
      ? roles.includes("super_admin")
      : inventoryPermResult.error
        ? false
        : resolveInventoryAccess({
            roles,
            permissions: (inventoryPermResult.data ?? []).map((p) => ({
              role: p.role,
              unit_id: p.unit_id,
              is_active: p.is_active,
            })),
          }).canAccess;

    return {
      userId: context.userId,
      email: typeof email === "string" ? email : "",
      role,
      hasLecturerRole: roles.includes("lecturer"),
      canAccessEbimbingan,
      ebimbinganEnabled: moduleEnabled,
      canAccessInventory,
      profile: profileResult.data ? { ...profileResult.data, semester } : null,
      studyPrograms: await ensureStudyProgramsList(studyPrograms ?? []),
    };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => updateMyProfileSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (isPrivateProfilePhoto(data.photo_url) && !data.photo_url.startsWith(`${context.userId}/`))
      throw new Error("Foto tidak sesuai dengan pemilik akun.");
    const [rolesResult, currentProfile] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", context.userId)
        .single(),
    ]);
    if (rolesResult.error || currentProfile.error)
      throw new Error("Data profil belum dapat diverifikasi.");
    const resolvedStudyProgramId = await resolveStudyProgramIdForSave(
      context.supabase,
      data.study_program_id,
    );
    const roles = (rolesResult.data ?? []).map((row) => row.role) as PortalRole[];
    const updatePayload = buildSelfProfileUpdate(
      roles,
      { ...data, study_program_id: resolvedStudyProgramId },
      currentProfile.data.display_name,
    );
    const { error } = await context.supabase
      .from("profiles")
      .update({
        ...updatePayload,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", context.userId);

    if (error) throw new Error("Profil belum dapat disimpan. Periksa kembali username Anda.");

    if (data.semester !== undefined) {
      const normalizedSemester = normalizeStudentSemester(data.semester);
      const adminClient = await getSupabaseAdmin();
      if (adminClient) {
        await writeStudentSemesterExtra(
          adminClient,
          context.userId,
          normalizedSemester,
          context.userId,
        );
      } else {
        await context.supabase.auth
          .updateUser({ data: { semester: normalizedSemester } })
          .catch(() => undefined);
      }
    }

    return { saved: true };
  });

export type ManagedStudentRow = {
  user_id: string;
  display_name: string;
  username: string | null;
  nim: string | null;
  nim_verified: boolean;
  study_program_id: string | null;
  study_program_name: string | null;
  semester: number | null;
  updated_at: string;
};

async function assertStudentIdentityManager(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<PortalRole> {
  const [adminRole, superAdminRole] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (adminRole.error || superAdminRole.error)
    throw new Error("Izin akun belum dapat diverifikasi.");
  const role: PortalRole | null = superAdminRole.data
    ? "super_admin"
    : adminRole.data
      ? "admin"
      : null;
  if (!canManageStudentIdentity(role)) throw new Error("Akses ditolak.");
  return role!;
}

export const listStudentProfiles = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }): Promise<{ students: ManagedStudentRow[] }> => {
    await assertStudentIdentityManager(context.supabase, context.userId);
    const reader = (await getSupabaseAdmin()) ?? context.supabase;
    const [rolesResult, programsResult] = await Promise.all([
      reader.from("user_roles").select("user_id").eq("role", "student").range(0, 9999),
      reader.from("study_programs").select("id,name,degree"),
    ]);
    if (rolesResult.error || programsResult.error)
      throw new Error("Daftar mahasiswa belum dapat dimuat.");
    const studentIds = [...new Set((rolesResult.data ?? []).map((row) => row.user_id))];
    if (studentIds.length === 0) return { students: [] };

    const extrasMap = await readStudentExtrasMap(reader);
    const programMap = new Map(
      (programsResult.data ?? []).map((p) => [p.id, `${p.name} (${p.degree})`]),
    );
    const students: ManagedStudentRow[] = [];
    for (let offset = 0; offset < studentIds.length; offset += 200) {
      const chunk = studentIds.slice(offset, offset + 200);
      const { data, error } = await reader
        .from("profiles")
        .select("user_id,display_name,username,nim,nim_verified,study_program_id,updated_at")
        .in("user_id", chunk)
        .order("display_name");
      if (error) throw new Error("Profil mahasiswa belum dapat dimuat.");
      for (const row of data ?? []) {
        students.push({
          ...row,
          study_program_name: row.study_program_id
            ? (programMap.get(row.study_program_id) ?? null)
            : null,
          semester: normalizeStudentSemester(extrasMap[row.user_id]?.semester),
        });
      }
    }
    students.sort((a, b) => a.display_name.localeCompare(b.display_name, "id"));
    return { students };
  });

export const updateStudentIdentity = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => studentIdentitySchema.parse(input))
  .handler(async ({ data, context }) => {
    const callerRole = await assertStudentIdentityManager(context.supabase, context.userId);
    const db = (await getSupabaseAdmin()) ?? context.supabase;
    const targetRoles = await db.from("user_roles").select("role").eq("user_id", data.userId);
    if (targetRoles.error) throw new Error("Peran mahasiswa belum dapat diperiksa.");
    const roles = (targetRoles.data ?? []).map((r) => r.role);
    if (!roles.includes("student")) {
      throw new Error("Akun yang dipilih bukan akun mahasiswa.");
    }
    if (callerRole !== "super_admin" && roles.includes("super_admin")) {
      throw new Error("Hanya Super Admin yang dapat mengubah data akun Super Admin.");
    }
    const { data: updated, error } = await db
      .from("profiles")
      .update({
        display_name: data.displayName,
        nim: data.nim,
        ...(typeof data.nimVerified === "boolean" ? { nim_verified: data.nimVerified } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", data.userId)
      .select("user_id,display_name,nim,nim_verified,updated_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new Error("NIM sudah digunakan oleh akun mahasiswa lain.");
      }
      if (
        error.code === "42501" ||
        error.message.toLowerCase().includes("permission denied") ||
        error.message.toLowerCase().includes("row-level security")
      ) {
        throw new Error(
          "Izin basis data untuk mengubah NIM belum aktif. Jalankan /sql/student-profile-controls.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
        );
      }
      throw new Error("Data mahasiswa belum dapat disimpan.");
    }
    let resolvedSemester: number | null | undefined;
    if (data.semester !== undefined) {
      resolvedSemester = normalizeStudentSemester(data.semester);
      await writeStudentSemesterExtra(db, data.userId, resolvedSemester, context.userId);
    }
    return {
      student: {
        ...updated,
        ...(resolvedSemester !== undefined ? { semester: resolvedSemester } : {}),
      },
    };
  });

export const bulkVerifyStudentNim = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input: z.input<typeof bulkVerifyStudentNimSchema>) =>
    bulkVerifyStudentNimSchema.parse(input),
  )
  .handler(async ({ data, context }) => {
    const callerRole = await assertStudentIdentityManager(context.supabase, context.userId);
    const db = (await getSupabaseAdmin()) ?? context.supabase;

    const rolesByUser = new Map<string, string[]>();
    for (let offset = 0; offset < data.userIds.length; offset += 200) {
      const chunk = data.userIds.slice(offset, offset + 200);
      const { data: roleRows, error: rolesError } = await db
        .from("user_roles")
        .select("user_id,role")
        .in("user_id", chunk);
      if (rolesError) throw new Error("Peran mahasiswa belum dapat diperiksa.");
      for (const row of roleRows ?? []) {
        const list = rolesByUser.get(row.user_id) ?? [];
        list.push(row.role);
        rolesByUser.set(row.user_id, list);
      }
    }

    const candidateIds: string[] = [];
    let skippedProtected = 0;
    for (const userId of data.userIds) {
      const roles = rolesByUser.get(userId) ?? [];
      if (!roles.includes("student")) {
        skippedProtected++;
        continue;
      }
      if (callerRole !== "super_admin" && roles.includes("super_admin")) {
        skippedProtected++;
        continue;
      }
      candidateIds.push(userId);
    }

    if (candidateIds.length === 0) {
      throw new Error("Tidak ada akun mahasiswa yang valid atau diizinkan untuk diperbarui.");
    }

    let eligibleIds = candidateIds;
    let skippedNoNim = 0;
    if (data.nimVerified) {
      eligibleIds = [];
      for (let offset = 0; offset < candidateIds.length; offset += 200) {
        const chunk = candidateIds.slice(offset, offset + 200);
        const { data: profiles, error: profileError } = await db
          .from("profiles")
          .select("user_id,nim")
          .in("user_id", chunk);
        if (profileError) throw new Error("Data NIM mahasiswa belum dapat diperiksa.");
        for (const profile of profiles ?? []) {
          if (profile.nim && profile.nim.trim() !== "") {
            eligibleIds.push(profile.user_id);
          } else {
            skippedNoNim++;
          }
        }
      }
      if (eligibleIds.length === 0) {
        throw new Error(
          "Mahasiswa yang dipilih belum memiliki NIM sehingga tidak dapat diverifikasi.",
        );
      }
    }

    const now = new Date().toISOString();
    const updated: Array<{ user_id: string; nim_verified: boolean; updated_at: string }> = [];
    for (let offset = 0; offset < eligibleIds.length; offset += 200) {
      const chunk = eligibleIds.slice(offset, offset + 200);
      const { data: rows, error } = await db
        .from("profiles")
        .update({
          nim_verified: data.nimVerified,
          updated_at: now,
        })
        .in("user_id", chunk)
        .select("user_id,nim_verified,updated_at");

      if (error) {
        if (
          error.code === "42501" ||
          error.message.toLowerCase().includes("permission denied") ||
          error.message.toLowerCase().includes("row-level security")
        ) {
          throw new Error(
            "Izin basis data untuk mengubah verifikasi NIM belum aktif. Jalankan /sql/student-profile-controls.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
          );
        }
        throw new Error("Verifikasi NIM massal belum dapat disimpan.");
      }
      updated.push(...(rows ?? []));
    }

    return {
      updated,
      skippedNoNim,
      skippedProtected,
    };
  });

export const getPortalOverviewStats = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const [adminRole, superAdminRole] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (adminRole.error || superAdminRole.error)
      throw new Error("Izin statistik belum dapat diverifikasi.");
    if (!adminRole.data && !superAdminRole.data) throw new Error("Akses ditolak.");

    const serviceKeys = ["judul_skripsi", "cek_plagiasi", "validasi_jurnal"] as const;
    const serviceStatuses = ["submitted", "in_review", "revision", "approved", "rejected"] as const;
    const [lecturers, students, serviceTotals, statusTotals] = await Promise.all([
      context.supabase
        .from("user_roles")
        .select("user_id", { count: "exact", head: true })
        .eq("role", "lecturer"),
      context.supabase
        .from("user_roles")
        .select("user_id", { count: "exact", head: true })
        .eq("role", "student"),
      Promise.all(
        serviceKeys.map(async (service) => {
          const result = await context.supabase
            .from("service_requests")
            .select("id", { count: "exact", head: true })
            .eq("service", service);
          return { service, total: result.count ?? 0, error: result.error };
        }),
      ),
      Promise.all(
        serviceStatuses.map(async (status) => {
          const result = await context.supabase
            .from("service_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", status);
          return { status, total: result.count ?? 0, error: result.error };
        }),
      ),
    ]);

    if (
      lecturers.error ||
      students.error ||
      serviceTotals.some((item) => item.error) ||
      statusTotals.some((item) => item.error)
    ) {
      throw new Error("Statistik portal belum dapat dimuat.");
    }
    return {
      lecturers: lecturers.count ?? 0,
      students: students.count ?? 0,
      serviceTotals: serviceTotals.map(({ service, total }) => ({ service, total })),
      statusTotals: statusTotals.map(({ status, total }) => ({ status, total })),
      totalRequests: serviceTotals.reduce((sum, item) => sum + item.total, 0),
    };
  });
