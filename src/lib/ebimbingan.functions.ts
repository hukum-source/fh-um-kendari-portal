import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { PortalRole } from "./access-rules";
import {
  aggregateUnreadByProjectAndStage,
  canAccessEbimbinganModule,
  canArchiveGuidanceProject,
  canCancelDeanDecision,
  canFinalizeCompletionCertificate,
  canRequestCompletionCertificate,
  DEFAULT_GUIDANCE_TEMPLATES,
  extractReadByIds,
  formatSequentialGuidanceNumber,
  GUIDANCE_BUCKET,
  isAssignmentActiveAt,
  isDeanDecisionDue,
  isPermissionCurrentlyValid,
  isSchemaMissingError,
  isTimestampAtOrBeforeCutoff,
  normalizeHighlightColor,
  normalizeTemplatesConfig,
  resolveStageAccess,
  resolveStageReadCutoff,
  validateAnnotationMutation,
  validateCertificateChecklist,
  validateCertificateTransition,
  validateDocumentStageOwnership,
  validateGuidanceUpload,
  validateSupervisorPair,
  type GuidanceStageRecord,
  type GuidanceTemplatesConfig,
} from "./ebimbingan-rules";
import {
  guidanceClient,
  type GuidanceDatabase,
  type GuidanceReportRow,
  type GuidanceReportSignatureRow,
  type GuidanceSettingsRow,
  type SupervisorAssignmentRow,
} from "./ebimbingan-database";
import { filePayload } from "./file-payload";
import { createPublicPortalClient } from "./portal-data.server";
import { getSupabaseAdmin } from "./supabase-admin.server";
import type { SupabaseClient } from "@supabase/supabase-js";

type ProfileBrief = {
  user_id: string;
  display_name: string | null;
  nim: string | null;
  nidn: string | null;
  study_program_id: string | null;
};

async function readUserContext(db: SupabaseClient<Database>, userId: string) {
  const gdb = guidanceClient(db);
  const [rolesRes, permRes, assignRes, actRes] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", userId),
    gdb
      .from("guidance_permissions")
      .select("id,user_id,permission_type,is_active,valid_from,valid_until,note")
      .eq("user_id", userId)
      .eq("permission_type", "dekan"),
    gdb
      .from("supervisor_assignments")
      .select("id,project_id,stage_number,lecturer_id,is_active,effective_from,effective_to")
      .eq("lecturer_id", userId),
    db.from("portal_settings").select("value").eq("key", "ebimbingan_activation").maybeSingle(),
  ]);

  const roles = (rolesRes.data ?? []).map((r) => r.role) as PortalRole[];
  const isSuperAdmin = roles.includes("super_admin");
  const rawActivation = (actRes.data?.value as { enabled?: boolean } | null | undefined)?.enabled;
  const moduleEnabled = rawActivation !== false;

  if (permRes.error && isSchemaMissingError(permRes.error)) {
    return { schemaReady: false as const, isSuperAdmin, moduleEnabled };
  }
  if (assignRes.error && isSchemaMissingError(assignRes.error)) {
    return { schemaReady: false as const, isSuperAdmin, moduleEnabled };
  }

  const isLecturer = roles.includes("lecturer");
  const isStudent = roles.includes("student");
  const now = new Date();
  const isDean = (permRes.data ?? []).some((p) => isPermissionCurrentlyValid(p, now));
  const assignments = assignRes.data ?? [];
  const hasSupervisorAssignment = assignments.length > 0;

  return {
    schemaReady: true as const,
    roles,
    isSuperAdmin,
    isDean,
    isLecturer,
    isStudent,
    hasSupervisorAssignment,
    assignments,
    moduleEnabled,
    canAccess: canAccessEbimbinganModule({
      roles,
      isDean,
      hasSupervisorAssignment,
      schemaReady: true,
      moduleEnabled,
    }),
  };
}

async function readProfilesMap(
  db: SupabaseClient<Database>,
  userIds: string[],
): Promise<Map<string, ProfileBrief>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const admin = await getSupabaseAdmin();
  const reader = admin ?? db;
  const { data } = await reader
    .from("profiles")
    .select("user_id,display_name,nim,nidn,study_program_id")
    .in("user_id", unique.slice(0, 300));
  return new Map((data ?? []).map((p) => [p.user_id, p]));
}

async function writeAudit(
  db: SupabaseClient<Database>,
  actorId: string,
  action: string,
  entityTable: string,
  entityId: string,
  details: Record<string, unknown>,
) {
  const admin = await getSupabaseAdmin();
  const writer = admin ?? db;
  await writer.from("audit_logs").insert({
    actor_id: actorId,
    action,
    entity: entityTable,
    entity_id: entityId,
    summary: JSON.stringify(details).slice(0, 500),
  });
}

function ebimbinganHref(projectId?: string, stage?: 1 | 2): string {
  if (!projectId) return "/dashboard?menu=ebimbingan";
  return stage
    ? `/dashboard?menu=ebimbingan&projectId=${projectId}&stage=${stage}`
    : `/dashboard?menu=ebimbingan&projectId=${projectId}`;
}

async function notifyUsers(
  db: SupabaseClient<Database>,
  recipientIds: string[],
  title: string,
  body: string,
  notificationType = "ebimbingan",
  href = "/dashboard?menu=ebimbingan",
) {
  const unique = [...new Set(recipientIds.filter(Boolean))];
  if (unique.length === 0) return;
  const admin = await getSupabaseAdmin();
  if (admin) {
    await admin.from("notifications").insert(
      unique.map((recipient_id) => ({
        recipient_id,
        title: title.slice(0, 180),
        body: body.slice(0, 1000),
        href,
        notification_type: notificationType,
      })),
    );
    return;
  }
  await db
    .rpc(
      "notify_guidance_users" as never,
      {
        _recipient_ids: unique,
        _title: title.slice(0, 180),
        _body: body.slice(0, 1000),
        _href: href,
        _notification_type: notificationType,
      } as never,
    )
    .then(
      () => undefined,
      () => undefined,
    );
}

async function recordGuidanceAttachment(
  db: SupabaseClient<Database>,
  input: {
    parent_type: "message" | "decision" | "document";
    parent_id: string;
    file_path: string;
    file_name: string;
    file_size: number;
    mime_type: string;
    uploaded_by: string;
  },
) {
  const admin = await getSupabaseAdmin();
  const writer = guidanceClient(admin ?? db);
  await writer
    .from("guidance_attachments")
    .insert(input)
    .then(
      () => undefined,
      () => undefined,
    );
}

const TEMPLATES_SETTING_KEY = "ebimbingan_templates";
const ACTIVATION_SETTING_KEY = "ebimbingan_activation";

async function readTemplatesConfig(db: SupabaseClient<Database>): Promise<GuidanceTemplatesConfig> {
  const admin = await getSupabaseAdmin();
  const reader = admin ?? db;
  const { data } = await reader
    .from("portal_settings")
    .select("value")
    .eq("key", TEMPLATES_SETTING_KEY)
    .maybeSingle();
  return normalizeTemplatesConfig(data?.value ?? DEFAULT_GUIDANCE_TEMPLATES);
}

async function allocateSequentialNumber(
  db: SupabaseClient<Database>,
  kind: "stage_1" | "stage_2" | "certificate",
  prefix: string,
  fallbackHint: string,
): Promise<string> {
  const { data: rpcNum, error: rpcErr } = await db.rpc(
    "allocate_guidance_sequence_number" as never,
    { _kind: kind, _prefix: prefix } as never,
  );
  if (!rpcErr && typeof rpcNum === "string" && rpcNum.trim()) {
    return rpcNum.trim();
  }

  const templates = await readTemplatesConfig(db);
  const seqField =
    kind === "stage_1"
      ? "next_stage1_seq"
      : kind === "stage_2"
        ? "next_stage2_seq"
        : "next_certificate_seq";
  const baseSeq = templates[seqField];
  const gdb = guidanceClient(db);

  let chosenCandidate: string | null = null;
  let usedSeq = baseSeq;
  for (let offset = 0; offset < 6; offset++) {
    const trySeq = baseSeq + offset;
    const candidate = formatSequentialGuidanceNumber(
      prefix,
      trySeq,
      new Date(),
      templates.number_padding,
    );
    const { data: conflict } = await gdb
      .from("guidance_reports")
      .select("id")
      .eq("document_number", candidate)
      .maybeSingle();
    if (!conflict) {
      chosenCandidate = candidate;
      usedSeq = trySeq;
      break;
    }
  }

  const nextTemplates: GuidanceTemplatesConfig = {
    ...templates,
    [seqField]: usedSeq + 1,
  };
  const admin = await getSupabaseAdmin();
  const writer = admin ?? db;
  await writer
    .from("portal_settings")
    .upsert({
      key: TEMPLATES_SETTING_KEY,
      value: nextTemplates as unknown as NonNullable<Json>,
      is_public: false,
    })
    .then(
      () => undefined,
      () => undefined,
    );

  if (chosenCandidate) return chosenCandidate;
  const fallbackBase = formatSequentialGuidanceNumber(
    prefix,
    baseSeq,
    new Date(),
    templates.number_padding,
  );
  return `${fallbackBase}-${fallbackHint.slice(0, 4).toUpperCase()}`;
}

function makeDocNumber(prefix: string, seqHint: string) {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${prefix}/${ym}/${seqHint.slice(0, 6).toUpperCase()}`;
}

async function activateDecisionAssignments(
  gdb: SupabaseClient<GuidanceDatabase>,
  decision: {
    id: string;
    project_id: string;
    decision_kind: "assign_both" | "replace_p1" | "replace_p2" | "replace_both";
    pembimbing_1_id: string | null;
    pembimbing_2_id: string | null;
    effective_at: string;
    repeat_stage: number | null;
  },
  executorId: string,
): Promise<boolean> {
  // Atomic claim so concurrent sync/execute calls never activate the same decision twice
  const { data: claimed } = await gdb
    .from("dean_decisions")
    .update({
      approval_status: "executed",
      executed_by: executorId,
      executed_at: new Date().toISOString(),
    })
    .eq("id", decision.id)
    .eq("approval_status", "approved")
    .select("id")
    .maybeSingle();

  if (!claimed) return false;

  try {
    const stagesToUpdate: Array<{ stage: 1 | 2; lecturerId: string }> = [];
    if (
      (decision.decision_kind === "assign_both" ||
        decision.decision_kind === "replace_p1" ||
        decision.decision_kind === "replace_both") &&
      decision.pembimbing_1_id
    ) {
      stagesToUpdate.push({ stage: 1, lecturerId: decision.pembimbing_1_id });
    }
    if (
      (decision.decision_kind === "assign_both" ||
        decision.decision_kind === "replace_p2" ||
        decision.decision_kind === "replace_both") &&
      decision.pembimbing_2_id
    ) {
      stagesToUpdate.push({ stage: 2, lecturerId: decision.pembimbing_2_id });
    }

    for (const item of stagesToUpdate) {
      await gdb
        .from("supervisor_assignments")
        .update({ is_active: false, effective_to: decision.effective_at })
        .eq("project_id", decision.project_id)
        .eq("stage_number", item.stage)
        .eq("is_active", true);

      const { error: insertErr } = await gdb.from("supervisor_assignments").insert({
        project_id: decision.project_id,
        stage_number: item.stage,
        lecturer_id: item.lecturerId,
        decision_id: decision.id,
        effective_from: decision.effective_at,
        is_active: true,
      });
      if (insertErr) throw new Error("Penugasan pembimbing belum dapat diaktifkan.");
    }

    // Ensure chat rooms exist for stage 1 and stage 2
    for (const stage of [1, 2] as const) {
      const { data: room } = await gdb
        .from("guidance_chat_rooms")
        .select("id")
        .eq("project_id", decision.project_id)
        .eq("stage_number", stage)
        .maybeSingle();
      if (!room) {
        await gdb
          .from("guidance_chat_rooms")
          .insert({ project_id: decision.project_id, stage_number: stage });
      }
    }

    // Ensure stages exist; never reset unless repeat_stage is explicitly specified
    const { data: existingStages } = await gdb
      .from("guidance_stages")
      .select("*")
      .eq("project_id", decision.project_id)
      .order("cycle", { ascending: false });

    if (!existingStages || existingStages.length === 0) {
      await gdb.from("guidance_stages").insert([
        {
          project_id: decision.project_id,
          stage_number: 1,
          cycle: 1,
          status: "in_progress",
          started_at: decision.effective_at,
        },
        {
          project_id: decision.project_id,
          stage_number: 2,
          cycle: 1,
          status: "locked",
        },
      ]);
      await gdb
        .from("guidance_projects")
        .update({ status: "stage_1", updated_at: new Date().toISOString() })
        .eq("id", decision.project_id);
    } else if (decision.repeat_stage === 1 || decision.repeat_stage === 2) {
      const targetStage = decision.repeat_stage;
      const latestCycle = Math.max(
        1,
        ...existingStages.filter((s) => s.stage_number === targetStage).map((s) => s.cycle),
      );
      await gdb.from("guidance_stages").insert({
        project_id: decision.project_id,
        stage_number: targetStage,
        cycle: latestCycle + 1,
        status: "in_progress",
        started_at: decision.effective_at,
      });
      if (targetStage === 1) {
        const s2Latest = existingStages
          .filter((s) => s.stage_number === 2)
          .sort((a, b) => b.cycle - a.cycle)[0];
        if (s2Latest && s2Latest.status !== "locked") {
          await gdb.from("guidance_stages").insert({
            project_id: decision.project_id,
            stage_number: 2,
            cycle: s2Latest.cycle + 1,
            status: "locked",
          });
        }
        await gdb
          .from("guidance_projects")
          .update({ status: "stage_1", updated_at: new Date().toISOString() })
          .eq("id", decision.project_id);
      } else {
        await gdb
          .from("guidance_projects")
          .update({ status: "stage_2", updated_at: new Date().toISOString() })
          .eq("id", decision.project_id);
      }
    }
    return true;
  } catch (err) {
    await gdb
      .from("dean_decisions")
      .update({ approval_status: "approved", executed_by: null, executed_at: null })
      .eq("id", decision.id)
      .eq("approval_status", "executed");
    throw err;
  }
}

export const getEbimbinganOverview = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) {
      return {
        schemaReady: false as const,
        moduleEnabled: ctx.moduleEnabled,
        capabilities: {
          isSuperAdmin: ctx.isSuperAdmin,
          isDean: false,
          isLecturer: false,
          isStudent: false,
          canAccess: ctx.isSuperAdmin,
        },
        settings: null,
        templates: DEFAULT_GUIDANCE_TEMPLATES,
        projects: [],
        lecturers: [],
        lecturerWorkloads: [],
        students: [],
        documentStats: [],
        accounts: [],
        deanPermissions: [],
        studyPrograms: [],
        decisions: [],
        reports: [],
        pendingSignatures: [],
        notifications: [] as Array<{
          id: string;
          title: string;
          body: string;
          href: string;
          read_at: string | null;
          created_at: string;
          notification_type: string;
        }>,
      };
    }

    if (!ctx.canAccess) {
      return {
        schemaReady: true as const,
        moduleEnabled: ctx.moduleEnabled,
        capabilities: {
          isSuperAdmin: ctx.isSuperAdmin,
          isDean: ctx.isDean,
          isLecturer: ctx.isLecturer,
          isStudent: ctx.isStudent,
          canAccess: false,
        },
        settings: null,
        templates: DEFAULT_GUIDANCE_TEMPLATES,
        projects: [],
        lecturers: [],
        lecturerWorkloads: [],
        students: [],
        documentStats: [],
        accounts: [],
        deanPermissions: [],
        studyPrograms: [],
        decisions: [],
        reports: [],
        pendingSignatures: [],
        notifications: [] as Array<{
          id: string;
          title: string;
          body: string;
          href: string;
          read_at: string | null;
          created_at: string;
          notification_type: string;
        }>,
      };
    }

    const gdb = guidanceClient(context.supabase);
    const [
      settingsRes,
      templatesConfig,
      projectsRes,
      stagesRes,
      assignmentsRes,
      decisionsRes,
      reportsRes,
      pendingSigsRes,
      programsRes,
      lecturerRolesRes,
      studentRolesRes,
      docsOverviewRes,
      versionsOverviewRes,
      annOverviewRes,
      ebimNotifRes,
      roomsOverviewRes,
      msgsOverviewRes,
    ] = await Promise.all([
      gdb.from("guidance_settings").select("*").limit(1).maybeSingle(),
      readTemplatesConfig(context.supabase),
      gdb
        .from("guidance_projects")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300),
      gdb.from("guidance_stages").select("*").order("cycle", { ascending: false }).limit(1000),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000),
      gdb.from("dean_decisions").select("*").order("created_at", { ascending: false }).limit(500),
      gdb.from("guidance_reports").select("*").order("created_at", { ascending: false }).limit(500),
      gdb
        .from("guidance_report_signatures")
        .select("*")
        .eq("signer_user_id", context.userId)
        .eq("confirmed", false),
      context.supabase
        .from("study_programs")
        .select("id,name,degree")
        .eq("is_active", true)
        .order("sort_order"),
      context.supabase
        .from("user_roles")
        .select("user_id,role")
        .in("role", ["lecturer", "admin", "super_admin"]),
      ctx.isSuperAdmin
        ? context.supabase.from("user_roles").select("user_id").eq("role", "student").limit(400)
        : Promise.resolve({ data: [] as Array<{ user_id: string }> }),
      gdb
        .from("guidance_documents")
        .select("id,project_id,stage_number,title,category,created_at")
        .order("created_at", { ascending: false })
        .limit(800),
      gdb
        .from("guidance_document_versions")
        .select("id,document_id,version_number,file_name,file_size,created_at")
        .order("created_at", { ascending: false })
        .limit(1200),
      gdb.from("document_annotations").select("id,version_id,status").limit(2000),
      context.supabase
        .from("notifications")
        .select("id,title,body,href,read_at,created_at,notification_type")
        .eq("recipient_id", context.userId)
        .like("notification_type", "ebimbingan%")
        .order("created_at", { ascending: false })
        .limit(15),
      gdb.from("guidance_chat_rooms").select("id,project_id,stage_number").limit(1000),
      gdb
        .from("guidance_messages")
        .select("id,room_id,sender_id,read_by")
        .neq("sender_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(1500),
    ]);

    const projects = projectsRes.data ?? [];
    const stages = stagesRes.data ?? [];
    const assignments = assignmentsRes.data ?? [];
    const decisions = decisionsRes.data ?? [];
    const reports = reportsRes.data ?? [];
    const unreadByProject = aggregateUnreadByProjectAndStage(
      roomsOverviewRes.data ?? [],
      msgsOverviewRes.data ?? [],
      context.userId,
    );

    const userIds = [
      ...projects.map((p) => p.student_id),
      ...assignments.map((a) => a.lecturer_id),
      ...decisions.flatMap((d) => [d.decided_by, d.pembimbing_1_id ?? "", d.pembimbing_2_id ?? ""]),
      ...(lecturerRolesRes.data ?? []).map((r) => r.user_id),
      ...(studentRolesRes.data ?? []).map((r) => r.user_id),
    ];
    const profiles = await readProfilesMap(context.supabase, userIds);
    const programMap = new Map((programsRes.data ?? []).map((p) => [p.id, p]));

    let deanPermissions: Array<{
      id: string;
      user_id: string;
      display_name: string;
      is_active: boolean;
      valid_from: string;
      valid_until: string | null;
      note: string;
    }> = [];
    if (ctx.isSuperAdmin || ctx.isDean) {
      const permRows = await gdb
        .from("guidance_permissions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      const extraProfiles = await readProfilesMap(
        context.supabase,
        (permRows.data ?? []).map((p) => p.user_id),
      );
      deanPermissions = (permRows.data ?? []).map((p) => ({
        id: p.id,
        user_id: p.user_id,
        display_name: extraProfiles.get(p.user_id)?.display_name || "Pengguna",
        is_active: p.is_active,
        valid_from: p.valid_from,
        valid_until: p.valid_until,
        note: p.note,
      }));
    }

    const lecturerIds = [
      ...new Set(
        (lecturerRolesRes.data ?? []).filter((r) => r.role === "lecturer").map((r) => r.user_id),
      ),
    ];
    const lecturers = lecturerIds
      .map((id) => ({
        user_id: id,
        display_name: profiles.get(id)?.display_name || "Dosen",
        nidn: profiles.get(id)?.nidn ?? null,
      }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "id-ID"));

    const accountCandidateIds = [...new Set((lecturerRolesRes.data ?? []).map((r) => r.user_id))];
    const accounts = accountCandidateIds
      .map((id) => ({
        user_id: id,
        display_name: profiles.get(id)?.display_name || "Akun Portal",
        nidn: profiles.get(id)?.nidn ?? null,
      }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "id-ID"));

    const now = new Date();
    const enrichedProjects = projects.map((project) => {
      const projStages = stages.filter((s) => s.project_id === project.id);
      const projAssignments = assignments.filter((a) => a.project_id === project.id);
      const p1 = projAssignments.find(
        (a) => a.stage_number === 1 && isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
      );
      const p2 = projAssignments.find(
        (a) => a.stage_number === 2 && isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
      );
      const myRoles: string[] = [];
      if (project.student_id === context.userId) myRoles.push("student");
      if (
        projAssignments.some(
          (a) =>
            a.stage_number === 1 &&
            a.lecturer_id === context.userId &&
            isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
        )
      )
        myRoles.push("pembimbing_1");
      if (
        projAssignments.some(
          (a) =>
            a.stage_number === 2 &&
            a.lecturer_id === context.userId &&
            isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
        )
      )
        myRoles.push("pembimbing_2");
      const studentProfile = profiles.get(project.student_id);
      const prog = project.study_program_id ? programMap.get(project.study_program_id) : null;
      const unread = unreadByProject.get(project.id) ?? { stage1: 0, stage2: 0, total: 0 };
      return {
        ...project,
        student_name: studentProfile?.display_name || "Mahasiswa",
        student_nim: studentProfile?.nim ?? null,
        study_program_name: prog ? `${prog.degree} ${prog.name}` : "-",
        pembimbing_1: p1
          ? {
              user_id: p1.lecturer_id,
              name: profiles.get(p1.lecturer_id)?.display_name || "Dosen",
              nidn: profiles.get(p1.lecturer_id)?.nidn ?? null,
            }
          : null,
        pembimbing_2: p2
          ? {
              user_id: p2.lecturer_id,
              name: profiles.get(p2.lecturer_id)?.display_name || "Dosen",
              nidn: profiles.get(p2.lecturer_id)?.nidn ?? null,
            }
          : null,
        stages: projStages,
        myRoles,
        unread_chat_count: unread.total,
        unread_stage1_count: unread.stage1,
        unread_stage2_count: unread.stage2,
      };
    });

    const lecturerWorkloads = lecturers.map((lec) => {
      const activeForLec = assignments.filter(
        (a) =>
          a.lecturer_id === lec.user_id && isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
      );
      const p1Count = activeForLec.filter((a) => a.stage_number === 1).length;
      const p2Count = activeForLec.filter((a) => a.stage_number === 2).length;
      return {
        user_id: lec.user_id,
        display_name: lec.display_name,
        nidn: lec.nidn,
        p1_count: p1Count,
        p2_count: p2Count,
        total_active: p1Count + p2Count,
      };
    });

    const projectById = new Map(enrichedProjects.map((p) => [p.id, p]));
    const reportById = new Map(reports.map((r) => [r.id, r]));

    const enrichedReports = reports.map((r) => {
      const proj = projectById.get(r.project_id);
      return {
        ...r,
        project_title: proj?.title ?? "-",
        student_name: proj?.student_name ?? "Mahasiswa",
      };
    });

    const pendingSignatures = (pendingSigsRes.data ?? [])
      .map((sig) => {
        const rep = reportById.get(sig.report_id);
        if (!rep || rep.report_type !== "completion_certificate" || rep.status === "revoked") {
          return null;
        }
        const proj = projectById.get(rep.project_id);
        return {
          id: sig.id,
          report_id: sig.report_id,
          project_id: rep.project_id,
          party_role: sig.party_role,
          document_number: rep.document_number,
          project_title: proj?.title ?? "Proyek Bimbingan",
          student_name: proj?.student_name ?? "Mahasiswa",
          report_status: rep.status,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const enrichedDecisions = decisions.map((d) => ({
      ...d,
      p1_name: d.pembimbing_1_id ? profiles.get(d.pembimbing_1_id)?.display_name || "Dosen" : null,
      p2_name: d.pembimbing_2_id ? profiles.get(d.pembimbing_2_id)?.display_name || "Dosen" : null,
      decider_name: profiles.get(d.decided_by)?.display_name || "Dekan",
    }));

    const studentDirectory = ctx.isSuperAdmin
      ? [...new Set((studentRolesRes.data ?? []).map((r) => r.user_id))]
          .map((uid) => {
            const prof = profiles.get(uid);
            const prog = prof?.study_program_id ? programMap.get(prof.study_program_id) : null;
            const userProjects = enrichedProjects.filter((p) => p.student_id === uid);
            return {
              user_id: uid,
              display_name: prof?.display_name || "Mahasiswa",
              nim: prof?.nim ?? null,
              study_program_name: prog ? `${prog.degree} ${prog.name}` : "-",
              project_count: userProjects.length,
              latest_status: userProjects[0]?.status ?? null,
              latest_project_id: userProjects[0]?.id ?? null,
            };
          })
          .sort((a, b) => a.display_name.localeCompare(b.display_name, "id-ID"))
      : [];

    const docProjectStats = (() => {
      const docs = docsOverviewRes.data ?? [];
      const vers = versionsOverviewRes.data ?? [];
      const anns = annOverviewRes.data ?? [];
      const docToProj = new Map(docs.map((d) => [d.id, d.project_id]));
      const verToProj = new Map<string, string>();
      for (const v of vers) {
        const pid = docToProj.get(v.document_id);
        if (pid) verToProj.set(v.id, pid);
      }
      return enrichedProjects.map((p) => {
        const pDocs = docs.filter((d) => d.project_id === p.id);
        const pDocIds = new Set(pDocs.map((d) => d.id));
        const pVers = vers.filter((v) => pDocIds.has(v.document_id));
        const pAnns = anns.filter((a) => verToProj.get(a.version_id) === p.id);
        return {
          project_id: p.id,
          student_name: p.student_name,
          student_nim: p.student_nim,
          project_title: p.title,
          project_status: p.status,
          doc_count: pDocs.length,
          version_count: pVers.length,
          open_annotations: pAnns.filter((a) => a.status === "open").length,
          resolved_annotations: pAnns.filter((a) => a.status === "resolved").length,
          last_uploaded_at: pVers[0]?.created_at ?? null,
          latest_file_name: pVers[0]?.file_name ?? null,
        };
      });
    })();

    return {
      schemaReady: true as const,
      moduleEnabled: ctx.moduleEnabled,
      capabilities: {
        isSuperAdmin: ctx.isSuperAdmin,
        isDean: ctx.isDean,
        isLecturer: ctx.isLecturer,
        isStudent: ctx.isStudent,
        canAccess: true,
      },
      settings: (settingsRes.data as GuidanceSettingsRow | null) ?? null,
      templates: templatesConfig,
      projects: enrichedProjects,
      lecturers,
      lecturerWorkloads,
      students: studentDirectory,
      documentStats: docProjectStats,
      accounts,
      deanPermissions,
      studyPrograms: programsRes.data ?? [],
      decisions: enrichedDecisions,
      reports: enrichedReports,
      pendingSignatures,
      notifications: ebimNotifRes.data ?? [],
    };
  });

export const getGuidanceProjectDetail = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) throw new Error("Akses E-Bimbingan ditolak.");
    const gdb = guidanceClient(context.supabase);

    const [
      projectRes,
      decisionsRes,
      assignmentsRes,
      stagesRes,
      docsRes,
      sessionsRes,
      validationsRes,
      roomsRes,
      reportsRes,
    ] = await Promise.all([
      gdb.from("guidance_projects").select("*").eq("id", data.projectId).maybeSingle(),
      gdb
        .from("dean_decisions")
        .select("*")
        .eq("project_id", data.projectId)
        .order("created_at", { ascending: false }),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", data.projectId)
        .order("created_at", { ascending: false }),
      gdb
        .from("guidance_stages")
        .select("*")
        .eq("project_id", data.projectId)
        .order("cycle", { ascending: false }),
      gdb
        .from("guidance_documents")
        .select("*")
        .eq("project_id", data.projectId)
        .order("created_at", { ascending: false }),
      gdb
        .from("guidance_sessions")
        .select("*")
        .eq("project_id", data.projectId)
        .order("session_date", { ascending: false }),
      gdb
        .from("guidance_validations")
        .select("*")
        .eq("project_id", data.projectId)
        .order("validated_at", { ascending: false }),
      gdb.from("guidance_chat_rooms").select("*").eq("project_id", data.projectId),
      gdb
        .from("guidance_reports")
        .select("*")
        .eq("project_id", data.projectId)
        .order("created_at", { ascending: false }),
    ]);

    const project = projectRes.data;
    if (!project) throw new Error("Proyek bimbingan tidak ditemukan.");

    const assignments = assignmentsRes.data ?? [];
    const now = new Date();
    const myAssignments = assignments.filter((a) => a.lecturer_id === context.userId);
    const isPrivilegedOrStudent =
      ctx.isSuperAdmin || ctx.isDean || project.student_id === context.userId;
    const s1Cutoff = resolveStageReadCutoff({
      isPrivilegedOrStudent,
      assignments: myAssignments as SupervisorAssignmentRow[],
      projectId: data.projectId,
      stageNumber: 1,
      now,
    });
    const s2Cutoff = resolveStageReadCutoff({
      isPrivilegedOrStudent,
      assignments: myAssignments as SupervisorAssignmentRow[],
      projectId: data.projectId,
      stageNumber: 2,
      now,
    });
    const isParticipant = isPrivilegedOrStudent || s1Cutoff.allowed || s2Cutoff.allowed;
    if (!isParticipant) throw new Error("Anda tidak memiliki akses ke proyek bimbingan ini.");

    const stageCutoffFor = (stageNum: number) => (stageNum === 2 ? s2Cutoff : s1Cutoff);

    const visibleDocuments = (docsRes.data ?? []).filter((d) => {
      const c = stageCutoffFor(d.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(d.created_at, c.cutoffIso);
    });
    const visibleDocMap = new Map(visibleDocuments.map((d) => [d.id, d]));

    const docIds = visibleDocuments.map((d) => d.id);
    const versionsRes = docIds.length
      ? await gdb
          .from("guidance_document_versions")
          .select("*")
          .in("document_id", docIds)
          .order("version_number", { ascending: false })
      : { data: [], error: null };

    const visibleVersions = (versionsRes.data ?? []).filter((v) => {
      const doc = visibleDocMap.get(v.document_id);
      if (!doc) return false;
      const c = stageCutoffFor(doc.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(v.created_at, c.cutoffIso);
    });
    const visibleVersionDocMap = new Map(
      visibleVersions.map((v) => [v.id, visibleDocMap.get(v.document_id)!]),
    );

    const versionIds = visibleVersions.map((v) => v.id);
    const annotationsRes = versionIds.length
      ? await gdb
          .from("document_annotations")
          .select("*")
          .in("version_id", versionIds)
          .order("page_number", { ascending: true })
          .order("created_at", { ascending: true })
      : { data: [], error: null };

    const visibleAnnotations = (annotationsRes.data ?? []).filter((a) => {
      const doc = visibleVersionDocMap.get(a.version_id);
      if (!doc) return false;
      const c = stageCutoffFor(doc.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(a.created_at, c.cutoffIso);
    });
    const visibleAnnDocMap = new Map(
      visibleAnnotations.map((a) => [a.id, visibleVersionDocMap.get(a.version_id)!]),
    );

    const annotationIds = visibleAnnotations.map((a) => a.id);
    const repliesRes = annotationIds.length
      ? await gdb
          .from("annotation_replies")
          .select("*")
          .in("annotation_id", annotationIds)
          .order("created_at", { ascending: true })
      : { data: [], error: null };

    const visibleReplies = (repliesRes.data ?? []).filter((r) => {
      const doc = visibleAnnDocMap.get(r.annotation_id);
      if (!doc) return false;
      const c = stageCutoffFor(doc.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(r.created_at, c.cutoffIso);
    });

    const visibleRooms = (roomsRes.data ?? []).filter(
      (r) => stageCutoffFor(r.stage_number).allowed,
    );
    const visibleRoomMap = new Map(visibleRooms.map((r) => [r.id, r]));
    const roomIds = visibleRooms.map((r) => r.id);
    const messagesRes = roomIds.length
      ? await gdb
          .from("guidance_messages")
          .select("*")
          .in("room_id", roomIds)
          .order("created_at", { ascending: true })
          .limit(500)
      : { data: [], error: null };

    const visibleMessages = (messagesRes.data ?? []).filter((m) => {
      const room = visibleRoomMap.get(m.room_id);
      if (!room) return false;
      const c = stageCutoffFor(room.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(m.created_at, c.cutoffIso);
    });

    const visibleSessions = (sessionsRes.data ?? []).filter((s) => {
      const c = stageCutoffFor(s.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(s.created_at, c.cutoffIso);
    });
    const visibleValidations = (validationsRes.data ?? []).filter((v) => {
      const c = stageCutoffFor(v.stage_number);
      return c.allowed && isTimestampAtOrBeforeCutoff(v.validated_at, c.cutoffIso);
    });

    const reportIds = (reportsRes.data ?? []).map((r) => r.id);
    const sigsRes = reportIds.length
      ? await gdb.from("guidance_report_signatures").select("*").in("report_id", reportIds)
      : { data: [], error: null };
    const allSignatures = sigsRes.data ?? [];

    const hasActiveAssignOnProject = myAssignments.some((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow, now),
    );
    const visibleReports = (reportsRes.data ?? []).filter((r) => {
      if (r.report_type === "stage_1") {
        return s1Cutoff.allowed && isTimestampAtOrBeforeCutoff(r.created_at, s1Cutoff.cutoffIso);
      }
      if (r.report_type === "stage_2") {
        return s2Cutoff.allowed && isTimestampAtOrBeforeCutoff(r.created_at, s2Cutoff.cutoffIso);
      }
      return (
        isPrivilegedOrStudent ||
        hasActiveAssignOnProject ||
        allSignatures.some((s) => s.report_id === r.id && s.signer_user_id === context.userId)
      );
    });
    const visibleReportIds = new Set(visibleReports.map((r) => r.id));
    const visibleSignatures = allSignatures.filter((s) => visibleReportIds.has(s.report_id));

    const visibleDecisions = (decisionsRes.data ?? []).filter(
      (d) =>
        isPrivilegedOrStudent ||
        d.approval_status === "executed" ||
        new Date(d.effective_at).getTime() <= now.getTime(),
    );

    const profileIds = [
      project.student_id,
      ...assignments.map((a) => a.lecturer_id),
      ...visibleDecisions.flatMap((d) => [
        d.decided_by,
        d.pembimbing_1_id ?? "",
        d.pembimbing_2_id ?? "",
      ]),
      ...visibleSessions.map((s) => s.recorded_by),
      ...visibleValidations.map((v) => v.lecturer_id),
    ];
    const profiles = await readProfilesMap(context.supabase, profileIds);

    return {
      project: {
        ...project,
        student_name: profiles.get(project.student_id)?.display_name || "Mahasiswa",
        student_nim: profiles.get(project.student_id)?.nim ?? null,
      },
      decisions: visibleDecisions.map((d) => ({
        ...d,
        p1_name: d.pembimbing_1_id
          ? profiles.get(d.pembimbing_1_id)?.display_name || "Dosen"
          : null,
        p2_name: d.pembimbing_2_id
          ? profiles.get(d.pembimbing_2_id)?.display_name || "Dosen"
          : null,
        decider_name: profiles.get(d.decided_by)?.display_name || "Dekan",
      })),
      assignments: assignments.map((a) => ({
        ...a,
        lecturer_name: profiles.get(a.lecturer_id)?.display_name || "Dosen",
        lecturer_nidn: profiles.get(a.lecturer_id)?.nidn ?? null,
      })),
      stages: stagesRes.data ?? [],
      documents: visibleDocuments,
      versions: visibleVersions,
      annotations: visibleAnnotations,
      replies: visibleReplies,
      sessions: visibleSessions.map((s) => ({
        ...s,
        recorder_name: profiles.get(s.recorded_by)?.display_name || "Dosen",
      })),
      validations: visibleValidations.map((v) => ({
        ...v,
        lecturer_name: profiles.get(v.lecturer_id)?.display_name || "Dosen",
      })),
      rooms: visibleRooms,
      messages: visibleMessages,
      reports: visibleReports,
      signatures: visibleSignatures,
    };
  });

export const createGuidanceProject = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        title: z.string().trim().min(5, "Judul tugas akhir minimal 5 karakter.").max(500),
        document_type: z.string().trim().min(2).max(80),
        academic_year: z.string().trim().max(30).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) throw new Error("Tabel E-Bimbingan belum dipasang di database.");
    if (!ctx.canAccess)
      throw new Error("Menu modul E-Bimbingan Tugas Akhir belum diaktifkan untuk pengguna umum.");
    if (!ctx.isStudent)
      throw new Error("Hanya akun mahasiswa yang dapat mengajukan proyek bimbingan.");

    const { data: profile } = await context.supabase
      .from("profiles")
      .select("study_program_id,display_name")
      .eq("user_id", context.userId)
      .maybeSingle();

    const gdb = guidanceClient(context.supabase);
    const { data: created, error } = await gdb
      .from("guidance_projects")
      .insert({
        student_id: context.userId,
        study_program_id: profile?.study_program_id ?? null,
        title: data.title,
        document_type: data.document_type,
        academic_year: data.academic_year,
        status: "awaiting_assignment",
      })
      .select("id")
      .single();

    if (error || !created) throw new Error("Proyek bimbingan belum dapat dibuat.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_project_created",
      "guidance_projects",
      created.id,
      {
        title: data.title,
        document_type: data.document_type,
      },
    );

    const admin = await getSupabaseAdmin();
    const permReader = guidanceClient(admin ?? context.supabase);
    const { data: deanRows } = await permReader
      .from("guidance_permissions")
      .select("user_id,permission_type,is_active,valid_from,valid_until")
      .eq("permission_type", "dekan")
      .eq("is_active", true);
    const now = new Date();
    const activeDeanIds = (deanRows ?? [])
      .filter((d) => isPermissionCurrentlyValid(d, now))
      .map((d) => d.user_id);
    if (activeDeanIds.length > 0) {
      await notifyUsers(
        context.supabase,
        activeDeanIds,
        "Pengajuan Proyek Bimbingan Baru",
        `${profile?.display_name || "Mahasiswa"} mengajukan "${data.title}" dan menunggu penetapan Pembimbing 1 & Pembimbing 2.`,
        "ebimbingan_project_created",
        ebimbinganHref(created.id),
      );
    }
    return { id: created.id };
  });

export const setDeanPermission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        user_id: z.string().uuid(),
        is_active: z.boolean(),
        valid_until: z.string().nullable().optional(),
        note: z.string().trim().max(300).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) throw new Error("Tabel E-Bimbingan belum dipasang di database.");
    if (!ctx.isSuperAdmin)
      throw new Error("Hanya Super Admin yang dapat menetapkan kewenangan Dekan.");

    const gdb = guidanceClient(context.supabase);
    const { data: existing } = await gdb
      .from("guidance_permissions")
      .select("id")
      .eq("user_id", data.user_id)
      .eq("permission_type", "dekan")
      .maybeSingle();

    const payload = {
      is_active: data.is_active,
      valid_until: data.valid_until ?? null,
      note: data.note,
      granted_by: context.userId,
      updated_at: new Date().toISOString(),
    };

    const res = existing
      ? await gdb
          .from("guidance_permissions")
          .update(payload)
          .eq("id", existing.id)
          .select("id")
          .single()
      : await gdb
          .from("guidance_permissions")
          .insert({ ...payload, user_id: data.user_id, permission_type: "dekan" })
          .select("id")
          .single();

    if (res.error || !res.data) throw new Error("Kewenangan Dekan belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_dean_permission",
      "guidance_permissions",
      res.data.id,
      {
        target_user_id: data.user_id,
        is_active: data.is_active,
      },
    );
    await notifyUsers(
      context.supabase,
      [data.user_id],
      "Pembaruan Kewenangan Dekan E-Bimbingan",
      data.is_active
        ? "Akun Anda ditetapkan sebagai Dekan pada modul E-Bimbingan Tugas Akhir."
        : "Kewenangan Dekan pada modul E-Bimbingan dinonaktifkan.",
    );
    return { saved: true };
  });

export const updateGuidanceSettings = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        document_types: z.array(z.string().trim().min(2).max(60)).min(1).max(20),
        stage1_report_prefix: z.string().trim().min(2).max(60),
        stage2_report_prefix: z.string().trim().min(2).max(60),
        certificate_prefix: z.string().trim().min(2).max(60),
        hide_nim_on_qr: z.boolean(),
        max_file_mb: z.number().int().min(1).max(50),
        require_admin_check: z.boolean().default(true),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin)
      throw new Error("Hanya Super Admin yang dapat mengubah pengaturan.");
    const gdb = guidanceClient(context.supabase);
    const { data: row } = await gdb.from("guidance_settings").select("id").limit(1).maybeSingle();
    const id = row?.id ?? "00000000-0000-4000-8000-00000000eb01";
    const { error } = await gdb.from("guidance_settings").upsert({
      id,
      document_types: data.document_types as unknown as Json,
      stage1_report_prefix: data.stage1_report_prefix,
      stage2_report_prefix: data.stage2_report_prefix,
      certificate_prefix: data.certificate_prefix,
      hide_nim_on_qr: data.hide_nim_on_qr,
      max_file_mb: data.max_file_mb,
      require_admin_check: data.require_admin_check,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Pengaturan E-Bimbingan belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_settings_updated",
      "guidance_settings",
      id,
      { max_file_mb: data.max_file_mb, hide_nim_on_qr: data.hide_nim_on_qr },
    );
    return { saved: true };
  });

export const saveGuidanceTemplates = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        stage_report_title: z.string().trim().min(3).max(200),
        stage_report_city: z.string().trim().min(2).max(80),
        stage_report_footer_note: z.string().trim().max(500).default(""),
        certificate_title: z.string().trim().min(3).max(220),
        certificate_opening: z.string().trim().min(10).max(1000),
        certificate_closing: z.string().trim().min(10).max(2000),
        certificate_dean_title: z.string().trim().min(2).max(120),
        certificate_dean_name_override: z.string().trim().max(150).default(""),
        certificate_city: z.string().trim().min(2).max(80),
        next_stage1_seq: z.number().int().min(1).max(999999),
        next_stage2_seq: z.number().int().min(1).max(999999),
        next_certificate_seq: z.number().int().min(1).max(999999),
        number_padding: z.number().int().min(2).max(6),
        admin_checklist_items: z.array(z.string().trim().min(3).max(200)).min(1).max(12),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengelola template laporan dan nomor surat.");
    }
    const admin = await getSupabaseAdmin();
    const writer = admin ?? context.supabase;
    const { error } = await writer.from("portal_settings").upsert({
      key: TEMPLATES_SETTING_KEY,
      value: data as unknown as NonNullable<Json>,
      is_public: false,
      updated_by: context.userId,
    });
    if (error) throw new Error("Template laporan dan nomor surat belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_templates_updated",
      "portal_settings",
      TEMPLATES_SETTING_KEY,
      {
        next_stage1_seq: data.next_stage1_seq,
        next_stage2_seq: data.next_stage2_seq,
        next_certificate_seq: data.next_certificate_seq,
      },
    );
    return { saved: true };
  });

export const setEbimbinganActivation = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengaktifkan atau menonaktifkan menu modul.");
    }
    const admin = await getSupabaseAdmin();
    const writer = admin ?? context.supabase;
    const { error } = await writer.from("portal_settings").upsert({
      key: ACTIVATION_SETTING_KEY,
      value: { enabled: data.enabled } as unknown as NonNullable<Json>,
      is_public: true,
      updated_by: context.userId,
    });
    if (error) throw new Error("Status aktivasi E-Bimbingan belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_activation_updated",
      "portal_settings",
      ACTIVATION_SETTING_KEY,
      { enabled: data.enabled },
    );
    return { enabled: data.enabled };
  });

export const issueDeanDecision = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        decision_number: z.string().trim().max(120).default(""),
        decision_kind: z.enum(["assign_both", "replace_p1", "replace_p2", "replace_both"]),
        pembimbing_1_id: z.string().uuid().nullable(),
        pembimbing_2_id: z.string().uuid().nullable(),
        reason: z.string().trim().min(3, "Alasan keputusan minimal 3 karakter.").max(1000),
        effective_at: z.string().min(10),
        repeat_stage: z
          .union([z.literal(1), z.literal(2)])
          .nullable()
          .default(null),
        decision_file: z
          .object({
            file_name: z.string().trim().min(1).max(200),
            mime_type: z.string().trim().min(1).max(120),
            file_base64: z.string().min(4),
          })
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) throw new Error("Tabel E-Bimbingan belum dipasang di database.");
    if (!ctx.isDean) {
      throw new Error("Hanya Dekan yang berwenang menetapkan atau mengganti dosen pembimbing.");
    }

    const gdb = guidanceClient(context.supabase);
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("id,student_id,title,status")
      .eq("id", data.project_id)
      .maybeSingle();
    if (!project) throw new Error("Proyek bimbingan tidak ditemukan.");
    if (project.status === "archived") {
      throw new Error(
        "Proyek yang sudah diarsipkan harus dipulihkan terlebih dahulu sebelum mengubah pembimbing.",
      );
    }

    const { data: activeAssignments } = await gdb
      .from("supervisor_assignments")
      .select("stage_number,lecturer_id")
      .eq("project_id", data.project_id)
      .eq("is_active", true);

    const currentP1 = activeAssignments?.find((a) => a.stage_number === 1)?.lecturer_id ?? null;
    const currentP2 = activeAssignments?.find((a) => a.stage_number === 2)?.lecturer_id ?? null;

    const effectiveP1 = data.decision_kind === "replace_p2" ? currentP1 : data.pembimbing_1_id;
    const effectiveP2 = data.decision_kind === "replace_p1" ? currentP2 : data.pembimbing_2_id;

    if (
      (data.decision_kind === "assign_both" || data.decision_kind === "replace_both") &&
      (!effectiveP1 || !effectiveP2)
    ) {
      throw new Error("Pembimbing 1 dan Pembimbing 2 wajib dipilih.");
    }
    if (data.decision_kind === "replace_p1" && !data.pembimbing_1_id) {
      throw new Error("Pilih dosen Pembimbing 1 pengganti.");
    }
    if (data.decision_kind === "replace_p2" && !data.pembimbing_2_id) {
      throw new Error("Pilih dosen Pembimbing 2 pengganti.");
    }

    const pairError = validateSupervisorPair({
      studentId: project.student_id,
      pembimbing1Id: effectiveP1,
      pembimbing2Id: effectiveP2,
    });
    if (pairError) throw new Error(pairError);

    const effectiveDate = new Date(data.effective_at);
    if (Number.isNaN(effectiveDate.getTime())) throw new Error("Tanggal efektif tidak valid.");

    let decisionFilePath: string | null = null;
    let decisionFileMeta: { file_name: string; mime_type: string; file_size: number } | null = null;
    if (data.decision_file) {
      const bytes = Buffer.from(data.decision_file.file_base64, "base64");
      const fileErr = validateGuidanceUpload({
        fileName: data.decision_file.file_name,
        mimeType: data.decision_file.mime_type,
        sizeBytes: bytes.byteLength,
        pdfOnly: true,
      });
      if (fileErr) throw new Error(fileErr);
      if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
        throw new Error("Lampiran SK Dekan harus berupa berkas PDF yang valid.");
      }
      decisionFilePath = `${data.project_id}/decisions/${crypto.randomUUID()}.pdf`;
      decisionFileMeta = {
        file_name: data.decision_file.file_name,
        mime_type: data.decision_file.mime_type,
        file_size: bytes.byteLength,
      };
      const admin = await getSupabaseAdmin();
      const storageClient = admin ?? context.supabase;
      const up = await storageClient.storage
        .from(GUIDANCE_BUCKET)
        .upload(decisionFilePath, bytes, { contentType: "application/pdf" });
      if (up.error) throw new Error("Berkas SK Dekan belum dapat diunggah.");
    }

    const { data: decision, error } = await gdb
      .from("dean_decisions")
      .insert({
        project_id: data.project_id,
        decision_number: data.decision_number || makeDocNumber("KEP-DEK/FH-UMK", data.project_id),
        decision_kind: data.decision_kind,
        pembimbing_1_id: data.pembimbing_1_id,
        pembimbing_2_id: data.pembimbing_2_id,
        reason: data.reason,
        effective_at: effectiveDate.toISOString(),
        repeat_stage: data.repeat_stage,
        decided_by: context.userId,
        approval_status: "approved",
        decision_file_path: decisionFilePath,
      })
      .select("*")
      .single();

    if (error || !decision) throw new Error("Keputusan Dekan belum dapat disimpan.");

    if (decisionFilePath && decisionFileMeta) {
      await recordGuidanceAttachment(context.supabase, {
        parent_type: "decision",
        parent_id: decision.id,
        file_path: decisionFilePath,
        file_name: decisionFileMeta.file_name,
        file_size: decisionFileMeta.file_size,
        mime_type: decisionFileMeta.mime_type,
        uploaded_by: context.userId,
      });
    }

    const isImmediate = effectiveDate.getTime() <= Date.now();
    if (isImmediate) {
      await activateDecisionAssignments(gdb, decision, context.userId);
    }

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_dean_decision",
      "dean_decisions",
      decision.id,
      {
        project_id: data.project_id,
        decision_kind: data.decision_kind,
        effective_at: decision.effective_at,
        repeat_stage: data.repeat_stage,
      },
    );

    const outgoingSupervisors: string[] = [];
    if (
      (data.decision_kind === "replace_p1" || data.decision_kind === "replace_both") &&
      currentP1 &&
      currentP1 !== data.pembimbing_1_id
    ) {
      outgoingSupervisors.push(currentP1);
    }
    if (
      (data.decision_kind === "replace_p2" || data.decision_kind === "replace_both") &&
      currentP2 &&
      currentP2 !== data.pembimbing_2_id
    ) {
      outgoingSupervisors.push(currentP2);
    }

    await notifyUsers(
      context.supabase,
      [
        project.student_id,
        data.pembimbing_1_id ?? "",
        data.pembimbing_2_id ?? "",
        ...outgoingSupervisors,
      ],
      "Keputusan Penetapan/Pergantian Pembimbing",
      `Keputusan ${decision.decision_number} untuk "${project.title}" telah dicatat oleh Dekan.`,
      "ebimbingan_dean_decision",
      ebimbinganHref(data.project_id),
    );

    return { decisionId: decision.id, executed: isImmediate };
  });

export const executeDeanDecision = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ decision_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) throw new Error("Tabel E-Bimbingan belum dipasang di database.");
    if (!ctx.isSuperAdmin && !ctx.isDean) {
      throw new Error("Hanya Super Admin atau Dekan yang dapat menjalankan keputusan sah.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: decision } = await gdb
      .from("dean_decisions")
      .select("*")
      .eq("id", data.decision_id)
      .maybeSingle();
    if (!decision) throw new Error("Keputusan Dekan tidak ditemukan.");
    if (decision.approval_status === "executed") return { executed: true };
    if (decision.approval_status !== "approved")
      throw new Error("Keputusan tidak berstatus disetujui.");
    if (new Date(decision.effective_at).getTime() > Date.now()) {
      throw new Error("Keputusan belum mencapai tanggal efektif berlakunya.");
    }

    const didActivate = await activateDecisionAssignments(gdb, decision, context.userId);
    if (didActivate) {
      await writeAudit(
        context.supabase,
        context.userId,
        "ebimbingan_decision_executed",
        "dean_decisions",
        decision.id,
        {
          project_id: decision.project_id,
        },
      );
      const { data: project } = await gdb
        .from("guidance_projects")
        .select("student_id,title")
        .eq("id", decision.project_id)
        .maybeSingle();
      await notifyUsers(
        context.supabase,
        [
          project?.student_id ?? "",
          decision.pembimbing_1_id ?? "",
          decision.pembimbing_2_id ?? "",
          decision.decided_by,
        ],
        "Keputusan Pembimbing Mulai Berlaku Efektif",
        `Keputusan ${decision.decision_number} untuk "${project?.title ?? "Proyek Tugas Akhir"}" telah diaktifkan.`,
        "ebimbingan_decision_executed",
        ebimbinganHref(decision.project_id),
      );
    }
    return { executed: true };
  });

export const syncDueDeanDecisions = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady) throw new Error("Tabel E-Bimbingan belum dipasang di database.");
    if (!ctx.isSuperAdmin && !ctx.isDean) {
      throw new Error("Hanya Dekan atau Super Admin yang dapat mengaktifkan keputusan terjadwal.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: pendingRows } = await gdb
      .from("dean_decisions")
      .select("*")
      .eq("approval_status", "approved")
      .order("effective_at", { ascending: true })
      .limit(100);

    const now = new Date();
    const dueRows = (pendingRows ?? []).filter((d) => isDeanDecisionDue(d, now));
    let activated = 0;
    for (const d of dueRows) {
      const didActivate = await activateDecisionAssignments(gdb, d, context.userId);
      if (didActivate) {
        await writeAudit(
          context.supabase,
          context.userId,
          "ebimbingan_decision_executed",
          "dean_decisions",
          d.id,
          { project_id: d.project_id, synced: true },
        );
        const { data: project } = await gdb
          .from("guidance_projects")
          .select("student_id,title")
          .eq("id", d.project_id)
          .maybeSingle();
        await notifyUsers(
          context.supabase,
          [
            project?.student_id ?? "",
            d.pembimbing_1_id ?? "",
            d.pembimbing_2_id ?? "",
            d.decided_by,
          ],
          "Keputusan Pembimbing Terjadwal Diaktifkan",
          `Keputusan ${d.decision_number} untuk "${project?.title ?? "Proyek Tugas Akhir"}" telah memasuki tanggal efektif dan diaktifkan.`,
          "ebimbingan_decision_executed",
          ebimbinganHref(d.project_id),
        );
        activated++;
      }
    }
    return { activated };
  });

export const cancelDeanDecision = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        decision_id: z.string().uuid(),
        reason: z.string().trim().min(3, "Alasan pembatalan minimal 3 karakter.").max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isDean) {
      throw new Error("Hanya Dekan yang dapat membatalkan keputusan terjadwal.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: decision } = await gdb
      .from("dean_decisions")
      .select("*")
      .eq("id", data.decision_id)
      .maybeSingle();
    if (!decision) throw new Error("Keputusan Dekan tidak ditemukan.");

    const check = canCancelDeanDecision(decision);
    if (!check.allowed) {
      throw new Error(check.reason ?? "Keputusan ini tidak dapat dibatalkan.");
    }

    const { error } = await gdb
      .from("dean_decisions")
      .update({
        approval_status: "cancelled",
        reason: `${decision.reason} [Dibatalkan: ${data.reason}]`.slice(0, 1000),
      })
      .eq("id", decision.id)
      .eq("approval_status", "approved");
    if (error) throw new Error("Keputusan belum dapat dibatalkan.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_decision_cancelled",
      "dean_decisions",
      decision.id,
      {
        project_id: decision.project_id,
        decision_number: decision.decision_number,
        reason: data.reason,
      },
    );
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("student_id")
      .eq("id", decision.project_id)
      .maybeSingle();
    if (project?.student_id) {
      await notifyUsers(
        context.supabase,
        [project.student_id, decision.pembimbing_1_id ?? "", decision.pembimbing_2_id ?? ""],
        "Keputusan Terjadwal Dibatalkan Dekan",
        `Keputusan ${decision.decision_number} dibatalkan sebelum berlaku efektif. Alasan: ${data.reason}`,
        "ebimbingan_decision_cancelled",
        ebimbinganHref(decision.project_id),
      );
    }
    return { cancelled: true };
  });

export const uploadGuidanceDocument = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        stage_number: z.union([z.literal(1), z.literal(2)]),
        document_id: z.string().uuid().optional(),
        category: z.string().trim().min(2).max(60).default("naskah"),
        title: z.string().trim().min(2).max(300),
        note: z.string().trim().max(500).default(""),
        file_name: z.string().trim().min(1).max(200),
        mime_type: z.string().trim().min(1).max(120),
        file_base64: z.string().min(4),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess)
      throw new Error("Modul E-Bimbingan belum aktif atau tidak dapat diakses.");
    const gdb = guidanceClient(context.supabase);

    const [projectRes, stagesRes, settingsRes, assignmentsRes] = await Promise.all([
      gdb
        .from("guidance_projects")
        .select("id,student_id,title")
        .eq("id", data.project_id)
        .maybeSingle(),
      gdb.from("guidance_stages").select("*").eq("project_id", data.project_id),
      gdb.from("guidance_settings").select("max_file_mb").limit(1).maybeSingle(),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", data.project_id)
        .eq("stage_number", data.stage_number)
        .eq("is_active", true),
    ]);

    const project = projectRes.data;
    if (!project || project.student_id !== context.userId) {
      throw new Error("Hanya mahasiswa pemilik proyek yang dapat mengunggah dokumen bimbingan.");
    }

    const stageAccess = resolveStageAccess(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
      data.stage_number,
    );
    if (!stageAccess.allowed)
      throw new Error(stageAccess.reason ?? "Tahap bimbingan belum terbuka.");

    const currentStageRow = [...(stagesRes.data ?? [])]
      .filter((s) => s.stage_number === data.stage_number)
      .sort((a, b) => b.cycle - a.cycle)[0];
    if (currentStageRow?.status === "validated") {
      throw new Error(
        `Tahap ${data.stage_number} sudah divalidasi. Unggahan dokumen baru tidak diizinkan.`,
      );
    }

    let documentId = data.document_id;
    if (documentId) {
      const { data: targetDoc } = await gdb
        .from("guidance_documents")
        .select("id,project_id,stage_number")
        .eq("id", documentId)
        .maybeSingle();
      const ownershipErr = validateDocumentStageOwnership(
        targetDoc,
        data.project_id,
        data.stage_number,
      );
      if (ownershipErr) throw new Error(ownershipErr);
    }

    const bytes = Buffer.from(data.file_base64, "base64");
    const uploadErr = validateGuidanceUpload({
      fileName: data.file_name,
      mimeType: data.mime_type,
      sizeBytes: bytes.byteLength,
      maxMb: settingsRes.data?.max_file_mb ?? 20,
    });
    if (uploadErr) throw new Error(uploadErr);

    const ext = data.file_name.toLowerCase().endsWith(".pdf")
      ? "pdf"
      : data.file_name.toLowerCase().endsWith(".docx")
        ? "docx"
        : "doc";
    if (ext === "pdf" && !bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new Error("Isi berkas bukan PDF yang valid.");
    }

    const storagePath = `${data.project_id}/${data.stage_number}/${crypto.randomUUID()}.${ext}`;
    const admin = await getSupabaseAdmin();
    const storageClient = admin ?? context.supabase;
    const uploaded = await storageClient.storage
      .from(GUIDANCE_BUCKET)
      .upload(storagePath, bytes, { contentType: data.mime_type });
    if (uploaded.error) throw new Error("Berkas belum dapat diunggah ke penyimpanan privat.");

    if (!documentId) {
      const { data: doc, error: docErr } = await gdb
        .from("guidance_documents")
        .insert({
          project_id: data.project_id,
          stage_number: data.stage_number,
          cycle: stageAccess.currentCycle,
          category: data.category,
          title: data.title,
          created_by: context.userId,
        })
        .select("id")
        .single();
      if (docErr || !doc) throw new Error("Dokumen bimbingan belum dapat dicatat.");
      documentId = doc.id;
    }

    const { data: existingVersions } = await gdb
      .from("guidance_document_versions")
      .select("version_number")
      .eq("document_id", documentId)
      .order("version_number", { ascending: false })
      .limit(1);

    const nextVersion = (existingVersions?.[0]?.version_number ?? 0) + 1;
    const { data: version, error: verErr } = await gdb
      .from("guidance_document_versions")
      .insert({
        document_id: documentId,
        version_number: nextVersion,
        file_path: storagePath,
        file_name: data.file_name,
        file_size: bytes.byteLength,
        mime_type: data.mime_type,
        note: data.note,
        uploaded_by: context.userId,
      })
      .select("*")
      .single();

    if (verErr || !version) throw new Error("Versi dokumen belum dapat disimpan.");

    await recordGuidanceAttachment(context.supabase, {
      parent_type: "document",
      parent_id: version.id,
      file_path: storagePath,
      file_name: data.file_name,
      file_size: bytes.byteLength,
      mime_type: data.mime_type,
      uploaded_by: context.userId,
    });

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_document_uploaded",
      "guidance_document_versions",
      version.id,
      {
        project_id: data.project_id,
        stage_number: data.stage_number,
        version_number: nextVersion,
      },
    );

    const activeSupervisor = (assignmentsRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (activeSupervisor) {
      await notifyUsers(
        context.supabase,
        [activeSupervisor.lecturer_id],
        "Dokumen Bimbingan Baru Diunggah",
        `Mahasiswa mengunggah "${data.title}" (Versi ${nextVersion}) pada Tahap ${data.stage_number}.`,
        "ebimbingan_document_uploaded",
        ebimbinganHref(data.project_id, data.stage_number),
      );
    }

    return { documentId, version };
  });

export const getGuidanceSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ project_id: z.string().uuid(), file_path: z.string().min(5).max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) throw new Error("Akses ditolak.");
    if (!data.file_path.startsWith(`${data.project_id}/`) || data.file_path.includes("..")) {
      throw new Error("Jalur berkas tidak valid.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("id,student_id")
      .eq("id", data.project_id)
      .maybeSingle();
    if (!project) throw new Error("Proyek tidak ditemukan.");

    const rel = data.file_path.slice(`${data.project_id}/`.length);
    const now = new Date();
    const isPrivileged = ctx.isSuperAdmin || ctx.isDean;
    const isOwnerStudent = project.student_id === context.userId;

    if (!isPrivileged) {
      const myAssigns = ctx.assignments.filter((a) => a.project_id === data.project_id);
      const s1Cutoff = resolveStageReadCutoff({
        isPrivilegedOrStudent: isOwnerStudent,
        assignments: myAssigns as SupervisorAssignmentRow[],
        projectId: data.project_id,
        stageNumber: 1,
        now,
      });
      const s2Cutoff = resolveStageReadCutoff({
        isPrivilegedOrStudent: isOwnerStudent,
        assignments: myAssigns as SupervisorAssignmentRow[],
        projectId: data.project_id,
        stageNumber: 2,
        now,
      });
      if (!isOwnerStudent && !s1Cutoff.allowed && !s2Cutoff.allowed) {
        throw new Error("Anda tidak berwenang mengakses berkas ini.");
      }

      if (rel.startsWith("certificates/")) {
        const { data: validCert } = await gdb
          .from("guidance_reports")
          .select("id,status")
          .eq("project_id", data.project_id)
          .eq("signed_file_path", data.file_path)
          .eq("status", "valid")
          .maybeSingle();
        if (!validCert) {
          throw new Error(
            "Berkas pindai surat keterangan hanya tersedia untuk unduhan setelah status dinyatakan sah.",
          );
        }
        if (
          !isOwnerStudent &&
          !myAssigns.some((a) => isAssignmentActiveAt(a as SupervisorAssignmentRow, now))
        ) {
          throw new Error("Anda tidak berwenang mengakses berkas surat keterangan ini.");
        }
      } else if (rel.startsWith("decisions/")) {
        if (!isOwnerStudent) {
          const { data: decRow } = await gdb
            .from("dean_decisions")
            .select("approval_status,effective_at")
            .eq("project_id", data.project_id)
            .eq("decision_file_path", data.file_path)
            .maybeSingle();
          const decActive =
            decRow &&
            (decRow.approval_status === "executed" ||
              new Date(decRow.effective_at).getTime() <= now.getTime());
          if (!decActive) {
            throw new Error("Lampiran keputusan yang belum berlaku tidak dapat diakses.");
          }
        }
      } else if (rel.startsWith("1/") || rel.startsWith("2/")) {
        if (!isOwnerStudent) {
          const targetStage = rel.startsWith("2/") ? 2 : 1;
          const cutoff = targetStage === 2 ? s2Cutoff : s1Cutoff;
          if (!cutoff.allowed) {
            throw new Error("Anda tidak berwenang mengakses berkas tahap ini.");
          }
          const { data: verRow } = await gdb
            .from("guidance_document_versions")
            .select("created_at")
            .eq("file_path", data.file_path)
            .maybeSingle();
          if (!verRow || !isTimestampAtOrBeforeCutoff(verRow.created_at, cutoff.cutoffIso)) {
            throw new Error(
              "Berkas diunggah setelah masa penugasan pembimbing pada tahap ini berakhir.",
            );
          }
        }
      } else if (rel.startsWith("chat-1/") || rel.startsWith("chat-2/")) {
        if (!isOwnerStudent) {
          const targetStage = rel.startsWith("chat-2/") ? 2 : 1;
          const cutoff = targetStage === 2 ? s2Cutoff : s1Cutoff;
          if (!cutoff.allowed) {
            throw new Error("Anda tidak berwenang mengakses lampiran chat tahap ini.");
          }
          const { data: msgRow } = await gdb
            .from("guidance_messages")
            .select("created_at")
            .eq("attachment_path", data.file_path)
            .maybeSingle();
          if (!msgRow || !isTimestampAtOrBeforeCutoff(msgRow.created_at, cutoff.cutoffIso)) {
            throw new Error(
              "Lampiran chat dikirim setelah masa penugasan pembimbing pada tahap ini berakhir.",
            );
          }
        }
      } else {
        throw new Error("Jalur berkas tidak dikenali.");
      }
    }

    const admin = await getSupabaseAdmin();
    const storageClient = admin ?? context.supabase;
    const signed = await storageClient.storage
      .from(GUIDANCE_BUCKET)
      .createSignedUrl(data.file_path, 300);
    if (signed.error || !signed.data?.signedUrl) {
      throw new Error("Tautan unduh berkas belum dapat dibuat.");
    }
    return { url: signed.data.signedUrl };
  });

export const createDocumentAnnotation = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        version_id: z.string().uuid(),
        page_number: z.number().int().min(1).max(2000),
        selected_text: z.string().trim().min(1).max(2000),
        rects: z
          .array(
            z.object({
              x: z.number().min(0).max(1),
              y: z.number().min(0).max(1),
              width: z.number().min(0).max(1),
              height: z.number().min(0).max(1),
            }),
          )
          .max(50),
        comment: z.string().trim().min(1, "Komentar revisi wajib diisi.").max(3000),
        highlight_color: z.string().trim().max(20).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const { data: version } = await gdb
      .from("guidance_document_versions")
      .select("id,document_id")
      .eq("id", data.version_id)
      .maybeSingle();
    if (!version) throw new Error("Versi dokumen tidak ditemukan.");

    const { data: doc } = await gdb
      .from("guidance_documents")
      .select("id,project_id,stage_number,title")
      .eq("id", version.document_id)
      .maybeSingle();
    if (!doc) throw new Error("Dokumen tidak ditemukan.");

    const [projectRes, stagesRes, assignRes, profileRes] = await Promise.all([
      gdb.from("guidance_projects").select("student_id").eq("id", doc.project_id).maybeSingle(),
      gdb.from("guidance_stages").select("*").eq("project_id", doc.project_id),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", doc.project_id)
        .eq("stage_number", doc.stage_number)
        .eq("lecturer_id", context.userId)
        .eq("is_active", true),
      context.supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", context.userId)
        .maybeSingle(),
    ]);

    const activeAssign = (assignRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!activeAssign)
      throw new Error("Hanya pembimbing aktif pada tahap ini yang dapat menambahkan anotasi.");
    if (projectRes.data?.student_id === context.userId) {
      throw new Error("Tidak dapat meninjau dokumen milik sendiri.");
    }

    const stageAccess = resolveStageAccess(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
      doc.stage_number as 1 | 2,
    );
    if (!stageAccess.allowed) throw new Error(stageAccess.reason ?? "Tahap belum terbuka.");

    const { data: annotation, error } = await gdb
      .from("document_annotations")
      .insert({
        version_id: data.version_id,
        page_number: data.page_number,
        selected_text: data.selected_text,
        rects: data.rects as unknown as Json,
        highlight_color: normalizeHighlightColor(data.highlight_color),
        comment: data.comment,
        author_id: context.userId,
        author_name: profileRes.data?.display_name || "Dosen Pembimbing",
      })
      .select("*")
      .single();

    if (error || !annotation) throw new Error("Anotasi belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_annotation_added",
      "document_annotations",
      annotation.id,
      {
        project_id: doc.project_id,
        version_id: data.version_id,
        page_number: data.page_number,
      },
    );
    if (projectRes.data?.student_id) {
      await notifyUsers(
        context.supabase,
        [projectRes.data.student_id],
        "Catatan Revisi Baru pada Dokumen",
        `Pembimbing ${doc.stage_number} menambahkan highlight & catatan revisi di "${doc.title}" (hal. ${data.page_number}).`,
        "ebimbingan_annotation_added",
        ebimbinganHref(doc.project_id, doc.stage_number as 1 | 2),
      );
    }
    return { annotation };
  });

async function loadAnnotationContext(
  gdb: SupabaseClient<GuidanceDatabase>,
  annotationId: string,
  userId: string,
) {
  const { data: ann } = await gdb
    .from("document_annotations")
    .select("id,version_id,page_number,status")
    .eq("id", annotationId)
    .maybeSingle();
  if (!ann) throw new Error("Catatan anotasi tidak ditemukan.");

  const { data: version } = await gdb
    .from("guidance_document_versions")
    .select("id,document_id")
    .eq("id", ann.version_id)
    .maybeSingle();
  if (!version) throw new Error("Versi dokumen tidak ditemukan.");

  const { data: doc } = await gdb
    .from("guidance_documents")
    .select("id,project_id,stage_number,cycle,title")
    .eq("id", version.document_id)
    .maybeSingle();
  if (!doc) throw new Error("Dokumen tidak ditemukan.");

  const [projectRes, stagesRes, assignRes] = await Promise.all([
    gdb
      .from("guidance_projects")
      .select("id,student_id,title")
      .eq("id", doc.project_id)
      .maybeSingle(),
    gdb.from("guidance_stages").select("*").eq("project_id", doc.project_id),
    gdb
      .from("supervisor_assignments")
      .select("*")
      .eq("project_id", doc.project_id)
      .eq("stage_number", doc.stage_number)
      .eq("is_active", true),
  ]);

  const project = projectRes.data;
  if (!project) throw new Error("Proyek tidak ditemukan.");

  const stageAccess = resolveStageAccess(
    (stagesRes.data ?? []) as GuidanceStageRecord[],
    doc.stage_number as 1 | 2,
  );
  const currentStage = [...(stagesRes.data ?? [])]
    .filter((s) => s.stage_number === doc.stage_number)
    .sort((a, b) => b.cycle - a.cycle)[0];
  const activeAssign = (assignRes.data ?? []).find((a) =>
    isAssignmentActiveAt(a as SupervisorAssignmentRow),
  );

  return {
    ann,
    doc,
    project,
    stageAccess,
    stageStatus: currentStage?.status ?? "locked",
    isOwnerStudent: project.student_id === userId,
    activeSupervisorId: activeAssign?.lecturer_id ?? null,
    isActiveSupervisor: activeAssign?.lecturer_id === userId,
  };
}

export const replyDocumentAnnotation = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        annotation_id: z.string().uuid(),
        body: z.string().trim().min(1, "Tanggapan wajib diisi.").max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const annCtx = await loadAnnotationContext(gdb, data.annotation_id, context.userId);
    const errMsg = validateAnnotationMutation({
      stageAllowed: annCtx.stageAccess.allowed,
      stageStatus: annCtx.stageStatus,
      isOwnerStudent: annCtx.isOwnerStudent,
      isActiveSupervisor: annCtx.isActiveSupervisor,
      action: "reply",
    });
    if (errMsg) throw new Error(errMsg);

    const { data: profile } = await context.supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", context.userId)
      .maybeSingle();

    const { data: reply, error } = await gdb
      .from("annotation_replies")
      .insert({
        annotation_id: data.annotation_id,
        author_id: context.userId,
        author_name:
          profile?.display_name || (annCtx.isOwnerStudent ? "Mahasiswa" : "Dosen Pembimbing"),
        body: data.body,
      })
      .select("*")
      .single();
    if (error || !reply) throw new Error("Tanggapan belum dapat dikirim.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_annotation_replied",
      "annotation_replies",
      reply.id,
      {
        project_id: annCtx.project.id,
        annotation_id: data.annotation_id,
      },
    );

    const recipient = annCtx.isOwnerStudent ? annCtx.activeSupervisorId : annCtx.project.student_id;
    if (recipient) {
      await notifyUsers(
        context.supabase,
        [recipient],
        `Tanggapan Revisi Tahap ${annCtx.doc.stage_number}`,
        `${reply.author_name} menanggapi catatan revisi pada "${annCtx.doc.title}" (hal. ${annCtx.ann.page_number}).`,
        "ebimbingan_annotation_replied",
        ebimbinganHref(annCtx.project.id, annCtx.doc.stage_number as 1 | 2),
      );
    }

    return { reply };
  });

export const resolveDocumentAnnotation = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({ annotation_id: z.string().uuid(), status: z.enum(["open", "resolved"]) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const annCtx = await loadAnnotationContext(gdb, data.annotation_id, context.userId);
    const errMsg = validateAnnotationMutation({
      stageAllowed: annCtx.stageAccess.allowed,
      stageStatus: annCtx.stageStatus,
      isOwnerStudent: annCtx.isOwnerStudent,
      isActiveSupervisor: annCtx.isActiveSupervisor,
      action: "resolve",
    });
    if (errMsg) throw new Error(errMsg);

    const { error } = await gdb
      .from("document_annotations")
      .update({ status: data.status })
      .eq("id", data.annotation_id);
    if (error) throw new Error("Status anotasi belum dapat diubah.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_annotation_status",
      "document_annotations",
      data.annotation_id,
      { project_id: annCtx.project.id, status: data.status },
    );
    return { saved: true };
  });

export const recordGuidanceSession = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        stage_number: z.union([z.literal(1), z.literal(2)]),
        session_date: z.string().min(10),
        topic: z.string().trim().min(2).max(400),
        notes: z.string().trim().max(2000).default(""),
        document_version_id: z.string().uuid().nullable().default(null),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const [stagesRes, assignRes] = await Promise.all([
      gdb.from("guidance_stages").select("*").eq("project_id", data.project_id),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", data.project_id)
        .eq("stage_number", data.stage_number)
        .eq("lecturer_id", context.userId)
        .eq("is_active", true),
    ]);

    const activeAssign = (assignRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!activeAssign)
      throw new Error("Hanya pembimbing aktif tahap ini yang dapat mencatat konsultasi.");
    const stageAccess = resolveStageAccess(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
      data.stage_number,
    );
    if (!stageAccess.allowed) throw new Error(stageAccess.reason ?? "Tahap belum terbuka.");

    const { data: session, error } = await gdb
      .from("guidance_sessions")
      .insert({
        project_id: data.project_id,
        stage_number: data.stage_number,
        cycle: stageAccess.currentCycle,
        session_date: new Date(data.session_date).toISOString(),
        topic: data.topic,
        notes: data.notes,
        document_version_id: data.document_version_id,
        recorded_by: context.userId,
      })
      .select("*")
      .single();
    if (error || !session) throw new Error("Riwayat konsultasi belum dapat dicatat.");
    return { session };
  });

export const deleteGuidanceSession = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ session_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const { data: session } = await gdb
      .from("guidance_sessions")
      .select("id,project_id,stage_number,cycle,recorded_by,topic")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Catatan sesi tidak ditemukan.");
    if (session.recorded_by !== context.userId) {
      throw new Error("Hanya pembimbing pencatat yang dapat menghapus sesi ini.");
    }

    const [stagesRes, assignRes] = await Promise.all([
      gdb
        .from("guidance_stages")
        .select("stage_number,cycle,status")
        .eq("project_id", session.project_id),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", session.project_id)
        .eq("stage_number", session.stage_number)
        .eq("lecturer_id", context.userId)
        .eq("is_active", true),
    ]);
    const activeAssign = (assignRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!activeAssign) throw new Error("Anda bukan pembimbing aktif pada tahap ini.");
    const stageRow = [...(stagesRes.data ?? [])]
      .filter((s) => s.stage_number === session.stage_number)
      .sort((a, b) => b.cycle - a.cycle)[0];
    if (stageRow?.status === "validated") {
      throw new Error("Sesi pada tahap yang sudah divalidasi tidak dapat dihapus.");
    }

    const admin = await getSupabaseAdmin();
    const writer = guidanceClient(admin ?? context.supabase);
    const { error } = await writer.from("guidance_sessions").delete().eq("id", session.id);
    if (error) throw new Error("Catatan sesi konsultasi belum dapat dihapus.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_session_deleted",
      "guidance_sessions",
      session.id,
      { project_id: session.project_id, topic: session.topic },
    );
    return { deleted: true };
  });

export const validateGuidanceStage = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        stage_number: z.union([z.literal(1), z.literal(2)]),
        summary: z.string().trim().min(3, "Ringkasan validasi minimal 3 karakter.").max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const [projectRes, stagesRes, assignRes, allAssignRes, sessionsRes, docsRes, settingsRes] =
      await Promise.all([
        gdb.from("guidance_projects").select("*").eq("id", data.project_id).maybeSingle(),
        gdb.from("guidance_stages").select("*").eq("project_id", data.project_id),
        gdb
          .from("supervisor_assignments")
          .select("*")
          .eq("project_id", data.project_id)
          .eq("stage_number", data.stage_number)
          .eq("lecturer_id", context.userId)
          .eq("is_active", true),
        gdb
          .from("supervisor_assignments")
          .select("*")
          .eq("project_id", data.project_id)
          .eq("is_active", true),
        gdb
          .from("guidance_sessions")
          .select("*")
          .eq("project_id", data.project_id)
          .eq("stage_number", data.stage_number)
          .order("session_date", { ascending: true }),
        gdb
          .from("guidance_documents")
          .select("id,title,category,created_at")
          .eq("project_id", data.project_id)
          .eq("stage_number", data.stage_number),
        gdb.from("guidance_settings").select("*").limit(1).maybeSingle(),
      ]);

    const project = projectRes.data;
    if (!project) throw new Error("Proyek tidak ditemukan.");
    if (project.student_id === context.userId)
      throw new Error("Tidak dapat memvalidasi proyek sendiri.");

    const activeAssign = (assignRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!activeAssign) throw new Error("Anda bukan pembimbing aktif untuk tahap ini.");

    const stageAccess = resolveStageAccess(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
      data.stage_number,
    );
    if (!stageAccess.allowed)
      throw new Error(stageAccess.reason ?? "Tahap belum dapat divalidasi.");

    const currentStage = (stagesRes.data ?? []).find(
      (s) => s.stage_number === data.stage_number && s.cycle === stageAccess.currentCycle,
    );
    if (!currentStage) throw new Error("Data tahap tidak ditemukan.");
    if (currentStage.status === "validated") throw new Error("Tahap ini sudah divalidasi.");
    if (currentStage.status !== "in_progress") {
      throw new Error("Tahap tidak sedang dalam status aktif untuk divalidasi.");
    }

    const nowIso = new Date().toISOString();
    const { data: insertedVal, error: valErr } = await gdb
      .from("guidance_validations")
      .insert({
        project_id: data.project_id,
        stage_number: data.stage_number,
        cycle: stageAccess.currentCycle,
        lecturer_id: context.userId,
        assignment_id: activeAssign.id,
        result: "approved",
        summary: data.summary,
        validated_at: nowIso,
      })
      .select("id")
      .single();
    if (valErr || !insertedVal) {
      throw new Error("Validasi tahap gagal disimpan atau sudah pernah diproses.");
    }

    const { data: stageUpdated, error: stageUpErr } = await gdb
      .from("guidance_stages")
      .update({ status: "validated", validated_at: nowIso, validated_by: context.userId })
      .eq("id", currentStage.id)
      .eq("status", "in_progress")
      .select("id")
      .maybeSingle();
    if (stageUpErr || !stageUpdated) {
      const admin = await getSupabaseAdmin();
      if (admin) {
        await guidanceClient(admin).from("guidance_validations").delete().eq("id", insertedVal.id);
      }
      throw new Error("Status tahap sudah diperbarui sebelumnya.");
    }

    if (data.stage_number === 1) {
      const stage2 = (stagesRes.data ?? [])
        .filter((s) => s.stage_number === 2)
        .sort((a, b) => b.cycle - a.cycle)[0];
      if (stage2 && stage2.status === "locked") {
        await gdb
          .from("guidance_stages")
          .update({ status: "in_progress", started_at: nowIso })
          .eq("id", stage2.id);
      }
      await gdb
        .from("guidance_projects")
        .update({ status: "stage_2", updated_at: nowIso })
        .eq("id", data.project_id);
    } else {
      await gdb
        .from("guidance_projects")
        .update({ status: "completed", updated_at: nowIso })
        .eq("id", data.project_id);
    }

    // Generate immutable Stage Report snapshot immediately upon validation
    const docList = docsRes.data ?? [];
    const docIds = docList.map((d) => d.id);
    const docTitleMap = new Map(docList.map((d) => [d.id, d.title]));
    const versionsRes = docIds.length
      ? await gdb
          .from("guidance_document_versions")
          .select("id,document_id,version_number,file_name,note,created_at")
          .in("document_id", docIds)
          .order("version_number", { ascending: true })
      : { data: [] };
    const versionList = versionsRes.data ?? [];
    const versionMap = new Map(versionList.map((v) => [v.id, v]));
    const versionIds = versionList.map((v) => v.id);

    const annotationsRes = versionIds.length
      ? await gdb
          .from("document_annotations")
          .select("id,version_id,page_number,selected_text,comment,status,author_name,created_at")
          .in("version_id", versionIds)
          .order("page_number", { ascending: true })
          .order("created_at", { ascending: true })
      : { data: [] };
    const annotationList = annotationsRes.data ?? [];
    const annotationIds = annotationList.map((a) => a.id);

    const repliesRes = annotationIds.length
      ? await gdb
          .from("annotation_replies")
          .select("annotation_id,author_name,body,created_at")
          .in("annotation_id", annotationIds)
          .order("created_at", { ascending: true })
      : { data: [] };
    const replyMap = new Map<
      string,
      Array<{ author_name: string; body: string; created_at: string }>
    >();
    for (const r of repliesRes.data ?? []) {
      const list = replyMap.get(r.annotation_id) ?? [];
      list.push({ author_name: r.author_name, body: r.body, created_at: r.created_at });
      replyMap.set(r.annotation_id, list);
    }

    const progRes = project.study_program_id
      ? await context.supabase
          .from("study_programs")
          .select("name,degree")
          .eq("id", project.study_program_id)
          .maybeSingle()
      : { data: null };

    const profiles = await readProfilesMap(context.supabase, [
      project.student_id,
      context.userId,
      ...(allAssignRes.data ?? []).map((a) => a.lecturer_id),
    ]);
    const studentProfile = profiles.get(project.student_id);
    const supervisorProfile = profiles.get(context.userId);
    const prefix =
      data.stage_number === 1
        ? settingsRes.data?.stage1_report_prefix || "LAP-B1/FH-UMK"
        : settingsRes.data?.stage2_report_prefix || "LAP-B2/FH-UMK";
    const docNum = await allocateSequentialNumber(
      context.supabase,
      data.stage_number === 1 ? "stage_1" : "stage_2",
      prefix,
      `${data.project_id.slice(0, 4)}S${data.stage_number}`,
    );
    const reportType = data.stage_number === 1 ? "stage_1" : "stage_2";
    const p1Assign = (allAssignRes.data ?? []).find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const p2Assign = (allAssignRes.data ?? []).find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );

    const { data: report } = await gdb
      .from("guidance_reports")
      .insert({
        project_id: data.project_id,
        report_type: reportType,
        stage_number: data.stage_number,
        cycle: stageAccess.currentCycle,
        document_number: docNum,
        status: "valid",
        issued_by: context.userId,
        issued_at: nowIso,
        verified_at: nowIso,
        snapshot: {
          title: project.title,
          document_type: project.document_type,
          student_name: studentProfile?.display_name || "Mahasiswa",
          student_nim: studentProfile?.nim ?? null,
          study_program: progRes.data
            ? `${progRes.data.degree} ${progRes.data.name}`
            : "Ilmu Hukum",
          supervisor_name: supervisorProfile?.display_name || "Dosen Pembimbing",
          supervisor_nidn: supervisorProfile?.nidn ?? null,
          pembimbing_1_name: p1Assign
            ? profiles.get(p1Assign.lecturer_id)?.display_name || "-"
            : "-",
          pembimbing_2_name: p2Assign
            ? profiles.get(p2Assign.lecturer_id)?.display_name || "-"
            : "-",
          validation_summary: data.summary,
          validated_at: nowIso,
          sessions_count: (sessionsRes.data ?? []).length,
          sessions: sessionsRes.data ?? [],
          documents: docList,
          versions: versionList.map((v) => ({
            document_title: docTitleMap.get(v.document_id) ?? "Dokumen",
            version_number: v.version_number,
            file_name: v.file_name,
            note: v.note,
            created_at: v.created_at,
          })),
          annotations: annotationList.map((a) => {
            const ver = versionMap.get(a.version_id);
            return {
              document_title: ver ? (docTitleMap.get(ver.document_id) ?? "Dokumen") : "Dokumen",
              version_number: ver?.version_number ?? 1,
              page_number: a.page_number,
              selected_text: a.selected_text.slice(0, 300),
              comment: a.comment,
              status: a.status,
              author_name: a.author_name,
              created_at: a.created_at,
              replies: replyMap.get(a.id) ?? [],
            };
          }),
        } as unknown as Json,
      })
      .select("*")
      .single();

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_stage_validated",
      "guidance_stages",
      currentStage.id,
      {
        project_id: data.project_id,
        stage_number: data.stage_number,
        report_id: report?.id ?? null,
      },
    );

    const p2Id = p2Assign?.lecturer_id;
    await notifyUsers(
      context.supabase,
      [project.student_id, ...(data.stage_number === 1 && p2Id ? [p2Id] : [])],
      `Tahap ${data.stage_number} Bimbingan Divalidasi`,
      data.stage_number === 1
        ? `Pembimbing 1 telah memvalidasi Tahap 1 untuk "${project.title}". Laporan Tahap 1 tersedia dan Tahap 2 telah dibuka.`
        : `Pembimbing 2 telah memvalidasi Tahap 2 untuk "${project.title}". Laporan Tahap 2 tersedia dan pengajuan Surat Keterangan Bimbingan terbuka.`,
      "ebimbingan_stage_validated",
      ebimbinganHref(data.project_id, data.stage_number === 1 ? 2 : undefined),
    );

    return { validated: true, report };
  });

export const sendGuidanceMessage = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        stage_number: z.union([z.literal(1), z.literal(2)]),
        body: z.string().trim().max(4000).default(""),
        attachment: z
          .object({
            file_name: z.string().trim().min(1).max(200),
            mime_type: z.string().trim().min(1).max(120),
            file_base64: z.string().min(4),
          })
          .optional(),
      })
      .refine(
        (v) => v.body.length > 0 || Boolean(v.attachment),
        "Pesan atau lampiran tidak boleh kosong.",
      )
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) {
      throw new Error("Modul E-Bimbingan belum aktif atau tidak dapat diakses.");
    }
    const gdb = guidanceClient(context.supabase);
    const [projectRes, stagesRes, assignRes, roomRes, profileRes] = await Promise.all([
      gdb
        .from("guidance_projects")
        .select("id,student_id,title")
        .eq("id", data.project_id)
        .maybeSingle(),
      gdb.from("guidance_stages").select("*").eq("project_id", data.project_id),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", data.project_id)
        .eq("stage_number", data.stage_number)
        .eq("is_active", true),
      gdb
        .from("guidance_chat_rooms")
        .select("id")
        .eq("project_id", data.project_id)
        .eq("stage_number", data.stage_number)
        .maybeSingle(),
      context.supabase
        .from("profiles")
        .select("display_name")
        .eq("user_id", context.userId)
        .maybeSingle(),
    ]);

    const project = projectRes.data;
    if (!project) throw new Error("Proyek tidak ditemukan.");

    const stageAccess = resolveStageAccess(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
      data.stage_number,
    );
    if (!stageAccess.allowed)
      throw new Error(stageAccess.reason ?? "Ruang chat tahap ini masih terkunci.");

    const activeAssign = (assignRes.data ?? []).find((a) =>
      isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const isStudent = project.student_id === context.userId;
    const isActiveSup = activeAssign?.lecturer_id === context.userId;
    if (!isStudent && !isActiveSup) {
      throw new Error(
        "Hanya mahasiswa pemilik atau pembimbing aktif tahap ini yang dapat mengirim pesan.",
      );
    }

    let roomId = roomRes.data?.id;
    if (!roomId) {
      const { data: createdRoom } = await gdb
        .from("guidance_chat_rooms")
        .insert({ project_id: data.project_id, stage_number: data.stage_number })
        .select("id")
        .single();
      roomId = createdRoom?.id;
    }
    if (!roomId) throw new Error("Ruang chat belum tersedia.");

    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    let attachmentMeta: { file_size: number; mime_type: string } | null = null;
    if (data.attachment) {
      const bytes = Buffer.from(data.attachment.file_base64, "base64");
      const err = validateGuidanceUpload({
        fileName: data.attachment.file_name,
        mimeType: data.attachment.mime_type,
        sizeBytes: bytes.byteLength,
      });
      if (err) throw new Error(err);
      const ext = data.attachment.file_name.toLowerCase().endsWith(".pdf") ? "pdf" : "docx";
      attachmentPath = `${data.project_id}/chat-${data.stage_number}/${crypto.randomUUID()}.${ext}`;
      attachmentName = data.attachment.file_name;
      attachmentMeta = { file_size: bytes.byteLength, mime_type: data.attachment.mime_type };
      const admin = await getSupabaseAdmin();
      const storageClient = admin ?? context.supabase;
      const up = await storageClient.storage
        .from(GUIDANCE_BUCKET)
        .upload(attachmentPath, bytes, { contentType: data.attachment.mime_type });
      if (up.error) throw new Error("Lampiran chat belum dapat diunggah.");
    }

    const { data: message, error } = await gdb
      .from("guidance_messages")
      .insert({
        room_id: roomId,
        sender_id: context.userId,
        sender_name: profileRes.data?.display_name || (isStudent ? "Mahasiswa" : "Pembimbing"),
        sender_role_label: isStudent ? "Mahasiswa" : `Pembimbing ${data.stage_number}`,
        assignment_id: isActiveSup ? activeAssign.id : null,
        body: data.body,
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
      })
      .select("*")
      .single();

    if (error || !message) throw new Error("Pesan belum dapat dikirim.");

    if (attachmentPath && attachmentName && attachmentMeta) {
      await recordGuidanceAttachment(context.supabase, {
        parent_type: "message",
        parent_id: message.id,
        file_path: attachmentPath,
        file_name: attachmentName,
        file_size: attachmentMeta.file_size,
        mime_type: attachmentMeta.mime_type,
        uploaded_by: context.userId,
      });
    }

    const recipient = isStudent ? activeAssign?.lecturer_id : project.student_id;
    if (recipient) {
      await notifyUsers(
        context.supabase,
        [recipient],
        `Pesan Baru E-Bimbingan Tahap ${data.stage_number}`,
        data.body || `Mengirim lampiran ${attachmentName}`,
        "ebimbingan_message",
        ebimbinganHref(data.project_id, data.stage_number),
      );
    }
    return { message };
  });

export const markGuidanceMessagesRead = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        room_id: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) return { updated: 0 };
    const gdb = guidanceClient(context.supabase);

    const [projectRes, roomRes] = await Promise.all([
      gdb.from("guidance_projects").select("id,student_id").eq("id", data.project_id).maybeSingle(),
      gdb
        .from("guidance_chat_rooms")
        .select("id,project_id,stage_number")
        .eq("id", data.room_id)
        .eq("project_id", data.project_id)
        .maybeSingle(),
    ]);
    if (!projectRes.data || !roomRes.data) return { updated: 0 };

    const isStudent = projectRes.data.student_id === context.userId;
    const isSupervisor = ctx.assignments.some(
      (a) =>
        a.project_id === data.project_id &&
        a.stage_number === roomRes.data?.stage_number &&
        isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!isStudent && !isSupervisor) return { updated: 0 };

    const admin = await getSupabaseAdmin();
    const msgDb = guidanceClient(admin ?? context.supabase);
    const { data: unreadCandidates } = await msgDb
      .from("guidance_messages")
      .select("id,sender_id,read_by")
      .eq("room_id", data.room_id)
      .neq("sender_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);

    let updated = 0;
    for (const msg of unreadCandidates ?? []) {
      const readers = extractReadByIds(msg.read_by);
      if (readers.includes(context.userId)) continue;
      const nextReaders = [...readers, context.userId];
      const { error } = await msgDb
        .from("guidance_messages")
        .update({ read_by: nextReaders as unknown as Json })
        .eq("id", msg.id);
      if (!error) updated++;
    }
    return { updated };
  });

export const requestCompletionCertificate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) {
      throw new Error("Modul E-Bimbingan belum aktif atau tidak dapat diakses.");
    }
    const gdb = guidanceClient(context.supabase);
    const [projectRes, stagesRes, assignRes, settingsRes, existingRes] = await Promise.all([
      gdb.from("guidance_projects").select("*").eq("id", data.project_id).maybeSingle(),
      gdb.from("guidance_stages").select("*").eq("project_id", data.project_id),
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", data.project_id)
        .eq("is_active", true),
      gdb.from("guidance_settings").select("certificate_prefix").limit(1).maybeSingle(),
      gdb
        .from("guidance_reports")
        .select("id,status")
        .eq("project_id", data.project_id)
        .eq("report_type", "completion_certificate")
        .neq("status", "revoked")
        .maybeSingle(),
    ]);

    const project = projectRes.data;
    if (!project || project.student_id !== context.userId) {
      throw new Error("Hanya mahasiswa pemilik proyek yang dapat mengajukan surat keterangan.");
    }
    if (existingRes.data) {
      throw new Error("Pengajuan Surat Keterangan Bimbingan sudah tercatat untuk proyek ini.");
    }

    const eligibility = canRequestCompletionCertificate(
      (stagesRes.data ?? []) as GuidanceStageRecord[],
    );
    if (!eligibility.eligible)
      throw new Error(eligibility.reason ?? "Syarat pengajuan belum terpenuhi.");

    const p1 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const p2 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    if (!p1 || !p2) throw new Error("Data Pembimbing 1 dan Pembimbing 2 aktif belum lengkap.");

    const profiles = await readProfilesMap(context.supabase, [
      project.student_id,
      p1.lecturer_id,
      p2.lecturer_id,
    ]);
    const progRes = project.study_program_id
      ? await context.supabase
          .from("study_programs")
          .select("name,degree")
          .eq("id", project.study_program_id)
          .maybeSingle()
      : { data: null };

    const docNumber = await allocateSequentialNumber(
      context.supabase,
      "certificate",
      settingsRes.data?.certificate_prefix || "SK-BIMB/FH-UMK",
      project.id,
    );

    const { data: report, error } = await gdb
      .from("guidance_reports")
      .insert({
        project_id: data.project_id,
        report_type: "completion_certificate",
        document_number: docNumber,
        status: "draft",
        snapshot: {
          title: project.title,
          document_type: project.document_type,
          student_name: profiles.get(project.student_id)?.display_name || "Mahasiswa",
          student_nim: profiles.get(project.student_id)?.nim ?? null,
          study_program: progRes.data
            ? `${progRes.data.degree} ${progRes.data.name}`
            : "Ilmu Hukum",
          pembimbing_1_id: p1.lecturer_id,
          pembimbing_1_name: profiles.get(p1.lecturer_id)?.display_name || "Pembimbing 1",
          pembimbing_2_id: p2.lecturer_id,
          pembimbing_2_name: profiles.get(p2.lecturer_id)?.display_name || "Pembimbing 2",
          period_start: project.created_at,
          period_end: new Date().toISOString(),
        } as unknown as Json,
      })
      .select("*")
      .single();

    if (error || !report) throw new Error("Pengajuan surat keterangan belum dapat disimpan.");
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_certificate_requested",
      "guidance_reports",
      report.id,
      {
        project_id: data.project_id,
      },
    );

    const admin = await getSupabaseAdmin();
    const reader = admin ?? context.supabase;
    const { data: superAdminRoles } = await reader
      .from("user_roles")
      .select("user_id")
      .eq("role", "super_admin");
    const superAdminIds = (superAdminRoles ?? []).map((r) => r.user_id);
    if (superAdminIds.length > 0) {
      await notifyUsers(
        context.supabase,
        superAdminIds,
        "Pengajuan Surat Keterangan Bimbingan",
        `${profiles.get(project.student_id)?.display_name || "Mahasiswa"} mengajukan Surat Keterangan Bimbingan (${docNumber}) untuk diverifikasi.`,
        "ebimbingan_certificate_requested",
        ebimbinganHref(data.project_id),
      );
    }
    return { report };
  });

export const prepareCompletionCertificate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        report_id: z.string().uuid(),
        document_number: z.string().trim().min(3).max(120).optional(),
        checked_items: z.array(z.string().trim().min(1).max(200)).max(15).optional(),
        verification_note: z.string().trim().max(500).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat memproses kelengkapan surat keterangan.");
    }
    const gdb = guidanceClient(context.supabase);
    const [reportRes, settingsRes, templates] = await Promise.all([
      gdb
        .from("guidance_reports")
        .select("*")
        .eq("id", data.report_id)
        .eq("report_type", "completion_certificate")
        .maybeSingle(),
      gdb.from("guidance_settings").select("require_admin_check").limit(1).maybeSingle(),
      readTemplatesConfig(context.supabase),
    ]);
    const report = reportRes.data;
    if (!report) throw new Error("Pengajuan surat tidak ditemukan.");
    const transitionErr = validateCertificateTransition(report.status, "prepare");
    if (transitionErr) throw new Error(transitionErr);

    const checklistResult = validateCertificateChecklist({
      requireAdminCheck: settingsRes.data?.require_admin_check ?? true,
      requiredItems: templates.admin_checklist_items,
      checkedItems: data.checked_items ?? [],
    });
    if (!checklistResult.complete) {
      throw new Error(
        `Verifikasi kelengkapan administrasi belum lengkap: ${checklistResult.missing[0]}`,
      );
    }

    const [assignRes, deanRes] = await Promise.all([
      gdb
        .from("supervisor_assignments")
        .select("*")
        .eq("project_id", report.project_id)
        .eq("is_active", true),
      gdb
        .from("guidance_permissions")
        .select("*")
        .eq("permission_type", "dekan")
        .eq("is_active", true)
        .limit(10),
    ]);
    const p1 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const p2 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const dean = (deanRes.data ?? []).find((d) => isPermissionCurrentlyValid(d));
    if (!p1 || !p2 || !dean) {
      throw new Error("Pastikan Pembimbing 1, Pembimbing 2, dan Dekan aktif sudah ditetapkan.");
    }

    const profiles = await readProfilesMap(context.supabase, [
      p1.lecturer_id,
      p2.lecturer_id,
      dean.user_id,
    ]);

    const sigRows: Array<{
      report_id: string;
      party_role: GuidanceReportSignatureRow["party_role"];
      signer_user_id: string;
      signer_name: string;
    }> = [
      {
        report_id: report.id,
        party_role: "pembimbing_1",
        signer_user_id: p1.lecturer_id,
        signer_name: profiles.get(p1.lecturer_id)?.display_name || "Pembimbing 1",
      },
      {
        report_id: report.id,
        party_role: "pembimbing_2",
        signer_user_id: p2.lecturer_id,
        signer_name: profiles.get(p2.lecturer_id)?.display_name || "Pembimbing 2",
      },
      {
        report_id: report.id,
        party_role: "dekan",
        signer_user_id: dean.user_id,
        signer_name: profiles.get(dean.user_id)?.display_name || "Dekan",
      },
    ];

    for (const s of sigRows) {
      const { data: existingSig } = await gdb
        .from("guidance_report_signatures")
        .select("id")
        .eq("report_id", report.id)
        .eq("party_role", s.party_role)
        .maybeSingle();
      if (!existingSig) {
        await gdb.from("guidance_report_signatures").insert(s);
      }
    }

    const currentSnapshot =
      report.snapshot && typeof report.snapshot === "object"
        ? (report.snapshot as Record<string, unknown>)
        : {};
    const updatedSnapshot = {
      ...currentSnapshot,
      admin_verification: {
        checked_items: data.checked_items ?? [],
        note: data.verification_note,
        verified_by: context.userId,
        verified_at: new Date().toISOString(),
      },
    };

    const { data: updatedCert, error } = await gdb
      .from("guidance_reports")
      .update({
        document_number: data.document_number ?? report.document_number,
        status: "pending_signatures",
        snapshot: updatedSnapshot as unknown as Json,
        issued_by: context.userId,
        issued_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", report.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (error || !updatedCert)
      throw new Error("Status surat sudah diperbarui atau belum dapat disimpan.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_certificate_prepared",
      "guidance_reports",
      report.id,
      {
        project_id: report.project_id,
        document_number: data.document_number ?? report.document_number,
      },
    );

    await notifyUsers(
      context.supabase,
      [p1.lecturer_id, p2.lecturer_id, dean.user_id],
      "Pengesahan Manual Surat Keterangan Bimbingan",
      `Surat ${data.document_number ?? report.document_number} menunggu tanda tangan manual dan konfirmasi Anda.`,
      "ebimbingan_certificate_prepared",
      ebimbinganHref(report.project_id),
    );
    return { prepared: true };
  });

export const confirmCertificateSignature = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        report_id: z.string().uuid(),
        party_role: z.enum(["pembimbing_1", "pembimbing_2", "dekan"]),
        note: z.string().trim().max(300).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const gdb = guidanceClient(context.supabase);
    const [reportRes, sigRes] = await Promise.all([
      gdb
        .from("guidance_reports")
        .select("id,project_id,status,document_number")
        .eq("id", data.report_id)
        .maybeSingle(),
      gdb
        .from("guidance_report_signatures")
        .select("*")
        .eq("report_id", data.report_id)
        .eq("party_role", data.party_role)
        .maybeSingle(),
    ]);
    const report = reportRes.data;
    if (!report) throw new Error("Surat keterangan tidak ditemukan.");
    const transitionErr = validateCertificateTransition(report.status, "confirm_signature");
    if (transitionErr) throw new Error(transitionErr);

    const sig = sigRes.data;
    if (!sig) throw new Error("Data tanda tangan pihak terkait tidak ditemukan.");
    if (sig.signer_user_id !== context.userId) {
      throw new Error("Anda hanya dapat mengonfirmasi tanda tangan untuk kewenangan Anda sendiri.");
    }
    if (sig.confirmed) {
      throw new Error("Anda sudah mengonfirmasi tanda tangan untuk surat ini.");
    }

    const { error } = await gdb
      .from("guidance_report_signatures")
      .update({
        confirmed: true,
        confirmed_at: new Date().toISOString(),
        note: data.note,
      })
      .eq("id", sig.id);
    if (error) throw new Error("Konfirmasi pengesahan belum dapat disimpan.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_signature_confirmed",
      "guidance_report_signatures",
      sig.id,
      {
        report_id: data.report_id,
        party_role: data.party_role,
      },
    );

    const { data: allSigs } = await gdb
      .from("guidance_report_signatures")
      .select("party_role,confirmed")
      .eq("report_id", data.report_id);
    const allConfirmed =
      allSigs?.some((s) => s.party_role === "pembimbing_1" && s.confirmed) &&
      allSigs?.some((s) => s.party_role === "pembimbing_2" && s.confirmed) &&
      allSigs?.some((s) => s.party_role === "dekan" && s.confirmed);
    if (allConfirmed) {
      const admin = await getSupabaseAdmin();
      const reader = admin ?? context.supabase;
      const { data: superAdminRoles } = await reader
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin");
      await notifyUsers(
        context.supabase,
        (superAdminRoles ?? []).map((r) => r.user_id),
        "Seluruh Tanda Tangan Surat Keterangan Lengkap",
        `Pembimbing 1, Pembimbing 2, dan Dekan telah mengonfirmasi tanda tangan untuk surat ${report.document_number}. Siap untuk unggah pindai & pengesahan final.`,
        "ebimbingan_signature_confirmed",
        ebimbinganHref(report.project_id),
      );
    }

    return { confirmed: true };
  });

export const uploadScannedCertificate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        report_id: z.string().uuid(),
        file_name: z.string().trim().min(1).max(200),
        mime_type: z.string().trim().min(1).max(120),
        file_base64: z.string().min(4),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengunggah PDF hasil pindai final.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: report } = await gdb
      .from("guidance_reports")
      .select("id,project_id,status,document_number")
      .eq("id", data.report_id)
      .eq("report_type", "completion_certificate")
      .maybeSingle();
    if (!report) throw new Error("Surat tidak ditemukan.");
    const transitionErr = validateCertificateTransition(report.status, "upload_scan");
    if (transitionErr) throw new Error(transitionErr);

    const bytes = Buffer.from(data.file_base64, "base64");
    const err = validateGuidanceUpload({
      fileName: data.file_name,
      mimeType: data.mime_type,
      sizeBytes: bytes.byteLength,
      pdfOnly: true,
    });
    if (err) throw new Error(err);
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new Error("Hasil pindai harus berupa berkas PDF yang valid.");
    }

    const path = `${report.project_id}/certificates/${crypto.randomUUID()}.pdf`;
    const admin = await getSupabaseAdmin();
    const storageClient = admin ?? context.supabase;
    const up = await storageClient.storage
      .from(GUIDANCE_BUCKET)
      .upload(path, bytes, { contentType: "application/pdf" });
    if (up.error) throw new Error("PDF pindai belum dapat diunggah.");

    const { error } = await gdb
      .from("guidance_reports")
      .update({
        signed_file_path: path,
        status: "scanned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", report.id);
    if (error) throw new Error("Path hasil pindai belum dapat disimpan.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_certificate_scanned",
      "guidance_reports",
      report.id,
      { project_id: report.project_id, document_number: report.document_number },
    );
    return { path };
  });

export const finalizeCompletionCertificate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({ report_id: z.string().uuid(), admin_note: z.string().trim().max(500).default("") })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengarsipkan dan mengesahkan surat final.");
    }
    const gdb = guidanceClient(context.supabase);
    const [reportRes, sigsRes] = await Promise.all([
      gdb.from("guidance_reports").select("*").eq("id", data.report_id).maybeSingle(),
      gdb.from("guidance_report_signatures").select("*").eq("report_id", data.report_id),
    ]);
    const report = reportRes.data as GuidanceReportRow | null;
    if (!report) throw new Error("Surat tidak ditemukan.");
    const transitionErr = validateCertificateTransition(report.status, "finalize");
    if (transitionErr) throw new Error(transitionErr);

    const check = canFinalizeCompletionCertificate({
      signatures: sigsRes.data ?? [],
      signedFilePath: report.signed_file_path,
    });
    if (!check.canFinalize) {
      throw new Error(`Surat belum memenuhi syarat sah: ${check.missing.join(", ")}.`);
    }

    const nowIso = new Date().toISOString();
    const { data: updatedCert, error } = await gdb
      .from("guidance_reports")
      .update({
        status: "valid",
        verified_by: context.userId,
        verified_at: nowIso,
        admin_note: data.admin_note,
        updated_at: nowIso,
      })
      .eq("id", report.id)
      .in("status", ["pending_signatures", "scanned"])
      .select("id")
      .maybeSingle();
    if (error || !updatedCert) throw new Error("Surat sudah disahkan atau dibatalkan sebelumnya.");

    await gdb
      .from("guidance_projects")
      .update({ status: "certified", updated_at: nowIso })
      .eq("id", report.project_id);

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_certificate_finalized",
      "guidance_reports",
      report.id,
      {
        project_id: report.project_id,
        document_number: report.document_number,
      },
    );

    const { data: project } = await gdb
      .from("guidance_projects")
      .select("student_id")
      .eq("id", report.project_id)
      .maybeSingle();
    const signerIds = (sigsRes.data ?? []).map((s) => s.signer_user_id);
    await notifyUsers(
      context.supabase,
      [project?.student_id ?? "", ...signerIds],
      "Surat Keterangan Bimbingan Resmi Tersedia",
      `Surat ${report.document_number} telah sah, terarsip, dan siap diunduh.`,
      "ebimbingan_certificate_finalized",
      ebimbinganHref(report.project_id),
    );
    return { finalized: true };
  });

export const archiveGuidanceProject = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        archive: z.boolean().default(true),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengarsipkan proyek bimbingan.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("id,status,title")
      .eq("id", data.project_id)
      .maybeSingle();
    if (!project) throw new Error("Proyek bimbingan tidak ditemukan.");

    let nextStatus = "archived";
    if (data.archive) {
      if (!canArchiveGuidanceProject(project.status)) {
        throw new Error(
          "Hanya proyek yang telah selesai bimbingan atau bersurat keterangan sah yang dapat diarsipkan.",
        );
      }
    } else {
      if (project.status !== "archived") {
        throw new Error("Proyek tidak sedang berada di arsip.");
      }
      const { data: validCert } = await gdb
        .from("guidance_reports")
        .select("id")
        .eq("project_id", project.id)
        .eq("report_type", "completion_certificate")
        .eq("status", "valid")
        .maybeSingle();
      nextStatus = validCert ? "certified" : "completed";
    }

    const nowIso = new Date().toISOString();
    const { error } = await gdb
      .from("guidance_projects")
      .update({ status: nextStatus, updated_at: nowIso })
      .eq("id", project.id);
    if (error) throw new Error("Status arsip proyek belum dapat diperbarui.");

    await writeAudit(
      context.supabase,
      context.userId,
      data.archive ? "ebimbingan_project_archived" : "ebimbingan_project_unarchived",
      "guidance_projects",
      project.id,
      { title: project.title, next_status: nextStatus },
    );
    return { status: nextStatus };
  });

export const updateGuidanceProjectTitle = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        title: z.string().trim().min(5, "Judul tugas akhir minimal 5 karakter.").max(500),
        document_type: z.string().trim().min(2).max(80),
        academic_year: z.string().trim().max(30).default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) {
      throw new Error("Modul E-Bimbingan belum aktif atau tidak dapat diakses.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("id,student_id,status")
      .eq("id", data.project_id)
      .maybeSingle();
    if (!project || project.student_id !== context.userId) {
      throw new Error("Hanya mahasiswa pemilik proyek yang dapat mengubah pengajuan awal.");
    }
    if (project.status !== "awaiting_assignment") {
      throw new Error(
        "Judul dan jenis tugas akhir hanya dapat diubah sebelum pembimbing ditetapkan oleh Dekan.",
      );
    }

    const { error } = await gdb
      .from("guidance_projects")
      .update({
        title: data.title,
        document_type: data.document_type,
        academic_year: data.academic_year,
        updated_at: new Date().toISOString(),
      })
      .eq("id", project.id);
    if (error) throw new Error("Perubahan proyek bimbingan belum dapat disimpan.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_project_updated",
      "guidance_projects",
      project.id,
      { title: data.title, document_type: data.document_type },
    );
    return { updated: true };
  });

export const withdrawGuidanceProject = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.canAccess) {
      throw new Error("Modul E-Bimbingan belum aktif atau tidak dapat diakses.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: project } = await gdb
      .from("guidance_projects")
      .select("id,student_id,status,title")
      .eq("id", data.project_id)
      .maybeSingle();
    if (!project || project.student_id !== context.userId) {
      throw new Error("Hanya mahasiswa pemilik proyek yang dapat menarik pengajuan awal.");
    }
    if (project.status !== "awaiting_assignment") {
      throw new Error("Proyek yang sudah ditetapkan pembimbingnya tidak dapat ditarik.");
    }
    const { data: activeDecs } = await gdb
      .from("dean_decisions")
      .select("id")
      .eq("project_id", project.id)
      .neq("approval_status", "cancelled")
      .limit(1);
    if ((activeDecs ?? []).length > 0) {
      throw new Error("Proyek sudah memiliki keputusan Dekan dan tidak dapat dihapus.");
    }

    const admin = await getSupabaseAdmin();
    const writer = guidanceClient(admin ?? context.supabase);
    const { error } = await writer.from("guidance_projects").delete().eq("id", project.id);
    if (error) throw new Error("Pengajuan proyek belum dapat ditarik.");

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_project_withdrawn",
      "guidance_projects",
      project.id,
      { title: project.title },
    );
    return { withdrawn: true };
  });

export const revokeGuidanceReport = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        report_id: z.string().uuid(),
        reason: z.string().trim().min(5, "Alasan pembatalan minimal 5 karakter.").max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat membatalkan laporan atau surat keterangan.");
    }
    const gdb = guidanceClient(context.supabase);
    const { data: report } = await gdb
      .from("guidance_reports")
      .select("*")
      .eq("id", data.report_id)
      .maybeSingle();
    if (!report) throw new Error("Dokumen laporan atau surat tidak ditemukan.");
    if (report.status === "revoked") throw new Error("Dokumen ini sudah berstatus dibatalkan.");

    const nowIso = new Date().toISOString();
    const { error } = await gdb
      .from("guidance_reports")
      .update({
        status: "revoked",
        admin_note: data.reason,
        updated_at: nowIso,
      })
      .eq("id", report.id);
    if (error) throw new Error("Pembatalan dokumen belum dapat disimpan.");

    if (report.report_type === "completion_certificate") {
      await gdb
        .from("guidance_projects")
        .update({ status: "completed", updated_at: nowIso })
        .eq("id", report.project_id)
        .eq("status", "certified");
    }

    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_report_revoked",
      "guidance_reports",
      report.id,
      {
        project_id: report.project_id,
        document_number: report.document_number,
        reason: data.reason,
      },
    );

    const [projRes, assignRes] = await Promise.all([
      gdb.from("guidance_projects").select("student_id").eq("id", report.project_id).maybeSingle(),
      gdb
        .from("supervisor_assignments")
        .select("lecturer_id")
        .eq("project_id", report.project_id)
        .eq("is_active", true),
    ]);
    await notifyUsers(
      context.supabase,
      [projRes.data?.student_id ?? "", ...(assignRes.data ?? []).map((a) => a.lecturer_id)],
      "Pembatalan Dokumen E-Bimbingan",
      `Dokumen ${report.document_number} dibatalkan oleh Super Admin. Alasan: ${data.reason}`,
      "ebimbingan_report_revoked",
      ebimbinganHref(report.project_id),
    );

    return { revoked: true };
  });

export const getEbimbinganAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || !ctx.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat melihat log aktivitas E-Bimbingan.");
    }
    const admin = await getSupabaseAdmin();
    const reader = admin ?? context.supabase;
    const { data, error } = await reader
      .from("audit_logs")
      .select("id,actor_id,action,entity,entity_id,summary,created_at")
      .like("action", "ebimbingan_%")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return { logs: [] };
    const logs = data ?? [];
    const profiles = await readProfilesMap(
      context.supabase,
      logs.map((l) => l.actor_id ?? "").filter(Boolean),
    );
    return {
      logs: logs.map((l) => ({
        ...l,
        actor_name: l.actor_id
          ? profiles.get(l.actor_id)?.display_name || "Pengguna Portal"
          : "Sistem",
      })),
    };
  });

export const sendGuidanceReminder = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: z.string().uuid(),
        target: z.enum(["student", "pembimbing_1", "pembimbing_2", "dekan", "all_participants"]),
        title: z.string().trim().min(3).max(160),
        message: z.string().trim().min(5).max(800),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const ctx = await readUserContext(context.supabase, context.userId);
    if (!ctx.schemaReady || (!ctx.isSuperAdmin && !ctx.isDean)) {
      throw new Error("Hanya Super Admin atau Dekan yang dapat mengirim pengingat bimbingan.");
    }
    const gdb = guidanceClient(context.supabase);
    const [projRes, assignRes, deanRes] = await Promise.all([
      gdb
        .from("guidance_projects")
        .select("id,student_id,title")
        .eq("id", data.project_id)
        .maybeSingle(),
      gdb
        .from("supervisor_assignments")
        .select("stage_number,lecturer_id,is_active,effective_from,effective_to")
        .eq("project_id", data.project_id)
        .eq("is_active", true),
      gdb
        .from("guidance_permissions")
        .select("user_id,permission_type,is_active,valid_from,valid_until")
        .eq("permission_type", "dekan")
        .eq("is_active", true),
    ]);
    const proj = projRes.data;
    if (!proj) throw new Error("Proyek bimbingan tidak ditemukan.");

    const p1 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const p2 = (assignRes.data ?? []).find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a as SupervisorAssignmentRow),
    );
    const activeDeans = (deanRes.data ?? []).filter((d) => isPermissionCurrentlyValid(d));

    const recipients: string[] = [];
    if (data.target === "student" || data.target === "all_participants") {
      recipients.push(proj.student_id);
    }
    if ((data.target === "pembimbing_1" || data.target === "all_participants") && p1) {
      recipients.push(p1.lecturer_id);
    }
    if ((data.target === "pembimbing_2" || data.target === "all_participants") && p2) {
      recipients.push(p2.lecturer_id);
    }
    if (data.target === "dekan" || data.target === "all_participants") {
      recipients.push(...activeDeans.map((d) => d.user_id));
    }

    const uniqueRecipients = [...new Set(recipients.filter(Boolean))];
    if (uniqueRecipients.length === 0) {
      throw new Error("Penerima pengingat belum tersedia pada proyek ini.");
    }

    await notifyUsers(
      context.supabase,
      uniqueRecipients,
      data.title,
      `${data.message} (Proyek: ${proj.title})`,
      "ebimbingan_reminder",
      ebimbinganHref(proj.id),
    );
    await writeAudit(
      context.supabase,
      context.userId,
      "ebimbingan_reminder_sent",
      "guidance_projects",
      proj.id,
      { target: data.target, recipient_count: uniqueRecipients.length, title: data.title },
    );
    return { sentCount: uniqueRecipients.length };
  });

export const verifyGuidanceDocument = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ code: z.string().regex(/^[a-f0-9]{32}$/i) }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { document: null, error: "Verifikasi belum dapat dilakukan." };
    const gdb = guidanceClient(client);
    const { data: rows, error } = await gdb.rpc("verify_guidance_report", {
      _code: data.code.toLowerCase(),
    });
    if (error) return { document: null, error: "Verifikasi belum dapat dilakukan." };
    return { document: rows?.[0] ?? null, error: null };
  });

export const readFileAsBase64 = filePayload;
