import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePortalRole, type PortalRole } from "./access-rules";
import { guidanceClient } from "./ebimbingan-database";
import {
  canAccessEbimbinganModule,
  isPermissionCurrentlyValid,
  isSchemaMissingError,
} from "./ebimbingan-rules";
import { isPrivateProfilePhoto } from "./profile-photo";

export type { PortalRole } from "./access-rules";

export const getDashboardState = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const gdb = guidanceClient(context.supabase);
    const [profileResult, rolesResult, studyProgramsResult, deanPermResult, supAssignResult] =
      await Promise.all([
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
    const canAccessEbimbingan = canAccessEbimbinganModule({
      roles,
      isDean,
      hasSupervisorAssignment,
    });

    return {
      userId: context.userId,
      email: typeof email === "string" ? email : "",
      role,
      canAccessEbimbingan,
      profile: profileResult.data,
      studyPrograms: studyPrograms ?? [],
    };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        display_name: z.string().trim().min(1).max(120),
        username: z
          .string()
          .trim()
          .max(40)
          .regex(/^[a-zA-Z0-9._-]*$/)
          .nullable(),
        bio: z.string().max(500),
        study_program_id: z.string().uuid().nullable(),
        photo_url: z
          .string()
          .max(1000)
          .nullable()
          .refine(
            (value) =>
              !value ||
              value.startsWith("https://") ||
              /^\/(?:api\/public\/)?media\/(?:home|news|pages|banners|inline)\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif)$/i.test(
                value,
              ) ||
              isPrivateProfilePhoto(value),
            "Foto tidak valid.",
          ),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (isPrivateProfilePhoto(data.photo_url) && !data.photo_url.startsWith(`${context.userId}/`))
      throw new Error("Foto tidak sesuai dengan pemilik akun.");
    const { error } = await context.supabase
      .from("profiles")
      .update({
        display_name: data.display_name,
        username: data.username ? data.username.toLowerCase() : null,
        bio: data.bio,
        study_program_id: data.study_program_id,
        photo_url: data.photo_url,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", context.userId);

    if (error) throw new Error("Profil belum dapat disimpan. Periksa kembali username Anda.");
    return { saved: true };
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
