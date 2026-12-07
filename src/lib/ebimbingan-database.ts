import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

export type GuidancePermissionRow = {
  id: string;
  user_id: string;
  permission_type: "dekan";
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
  granted_by: string | null;
  note: string;
  created_at: string;
  updated_at: string;
};

export type GuidanceSettingsRow = {
  id: string;
  document_types: Json;
  stage1_report_prefix: string;
  stage2_report_prefix: string;
  certificate_prefix: string;
  hide_nim_on_qr: boolean;
  max_file_mb: number;
  require_admin_check: boolean;
  updated_by: string | null;
  updated_at: string;
};

export type GuidanceProjectRow = {
  id: string;
  student_id: string;
  study_program_id: string | null;
  title: string;
  document_type: string;
  academic_year: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type DeanDecisionRow = {
  id: string;
  project_id: string;
  decision_number: string;
  decision_kind: "assign_both" | "replace_p1" | "replace_p2" | "replace_both";
  pembimbing_1_id: string | null;
  pembimbing_2_id: string | null;
  reason: string;
  effective_at: string;
  repeat_stage: number | null;
  decided_by: string;
  executed_by: string | null;
  executed_at: string | null;
  approval_status: "approved" | "executed" | "cancelled";
  decision_file_path: string | null;
  created_at: string;
};

export type SupervisorAssignmentRow = {
  id: string;
  project_id: string;
  stage_number: 1 | 2;
  lecturer_id: string;
  decision_id: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
};

export type GuidanceStageRow = {
  id: string;
  project_id: string;
  stage_number: number;
  cycle: number;
  status: "locked" | "in_progress" | "validated";
  started_at: string | null;
  validated_at: string | null;
  validated_by: string | null;
  created_at: string;
};

export type GuidanceDocumentRow = {
  id: string;
  project_id: string;
  stage_number: number;
  cycle: number;
  category: string;
  title: string;
  created_by: string;
  created_at: string;
};

export type GuidanceDocumentVersionRow = {
  id: string;
  document_id: string;
  version_number: number;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  note: string;
  uploaded_by: string;
  created_at: string;
};

export type DocumentAnnotationRow = {
  id: string;
  version_id: string;
  page_number: number;
  selected_text: string;
  rects: Json;
  highlight_color: string;
  comment: string;
  status: "open" | "resolved";
  author_id: string;
  author_name: string;
  created_at: string;
};

export type AnnotationReplyRow = {
  id: string;
  annotation_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
};

export type GuidanceSessionRow = {
  id: string;
  project_id: string;
  stage_number: number;
  cycle: number;
  session_date: string;
  topic: string;
  notes: string;
  document_version_id: string | null;
  recorded_by: string;
  created_at: string;
};

export type GuidanceValidationRow = {
  id: string;
  project_id: string;
  stage_number: number;
  cycle: number;
  lecturer_id: string;
  assignment_id: string | null;
  result: "approved";
  summary: string;
  validated_at: string;
};

export type GuidanceChatRoomRow = {
  id: string;
  project_id: string;
  stage_number: number;
  created_at: string;
};

export type GuidanceMessageRow = {
  id: string;
  room_id: string;
  sender_id: string;
  sender_name: string;
  sender_role_label: string;
  assignment_id: string | null;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  read_by: Json;
  created_at: string;
};

export type GuidanceReportRow = {
  id: string;
  project_id: string;
  report_type: "stage_1" | "stage_2" | "completion_certificate";
  stage_number: number | null;
  cycle: number | null;
  document_number: string;
  verification_code: string;
  snapshot: Json;
  status: "draft" | "pending_signatures" | "scanned" | "valid" | "revoked";
  draft_file_path: string | null;
  signed_file_path: string | null;
  admin_note: string;
  issued_by: string | null;
  verified_by: string | null;
  issued_at: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
};

export type GuidanceReportSignatureRow = {
  id: string;
  report_id: string;
  party_role: "pembimbing_1" | "pembimbing_2" | "dekan";
  signer_user_id: string;
  signer_name: string;
  confirmed: boolean;
  confirmed_at: string | null;
  note: string;
};

export type GuidanceAttachmentRow = {
  id: string;
  parent_type: "message" | "decision" | "document";
  parent_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  created_at: string;
};

type TableDef<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type GuidanceDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      guidance_permissions: TableDef<GuidancePermissionRow, "user_id" | "permission_type">;
      guidance_settings: TableDef<GuidanceSettingsRow, "id">;
      guidance_projects: TableDef<GuidanceProjectRow, "student_id" | "title" | "document_type">;
      dean_decisions: TableDef<
        DeanDecisionRow,
        "project_id" | "decision_kind" | "reason" | "decided_by"
      >;
      supervisor_assignments: TableDef<
        SupervisorAssignmentRow,
        "project_id" | "stage_number" | "lecturer_id" | "decision_id"
      >;
      guidance_stages: TableDef<GuidanceStageRow, "project_id" | "stage_number">;
      guidance_documents: TableDef<
        GuidanceDocumentRow,
        "project_id" | "stage_number" | "title" | "created_by"
      >;
      guidance_document_versions: TableDef<
        GuidanceDocumentVersionRow,
        | "document_id"
        | "version_number"
        | "file_path"
        | "file_name"
        | "file_size"
        | "mime_type"
        | "uploaded_by"
      >;
      document_annotations: TableDef<
        DocumentAnnotationRow,
        "version_id" | "page_number" | "selected_text" | "comment" | "author_id"
      >;
      annotation_replies: TableDef<AnnotationReplyRow, "annotation_id" | "author_id" | "body">;
      guidance_sessions: TableDef<
        GuidanceSessionRow,
        "project_id" | "stage_number" | "topic" | "recorded_by"
      >;
      guidance_validations: TableDef<
        GuidanceValidationRow,
        "project_id" | "stage_number" | "lecturer_id"
      >;
      guidance_chat_rooms: TableDef<GuidanceChatRoomRow, "project_id" | "stage_number">;
      guidance_messages: TableDef<GuidanceMessageRow, "room_id" | "sender_id">;
      guidance_reports: TableDef<
        GuidanceReportRow,
        "project_id" | "report_type" | "document_number"
      >;
      guidance_report_signatures: TableDef<
        GuidanceReportSignatureRow,
        "report_id" | "party_role" | "signer_user_id"
      >;
      guidance_attachments: TableDef<
        GuidanceAttachmentRow,
        | "parent_type"
        | "parent_id"
        | "file_path"
        | "file_name"
        | "file_size"
        | "mime_type"
        | "uploaded_by"
      >;
    };
    Functions: Database["public"]["Functions"] & {
      allocate_guidance_sequence_number: {
        Args: { _kind: "stage_1" | "stage_2" | "certificate"; _prefix: string };
        Returns: string;
      };
      verify_guidance_report: {
        Args: { _code: string };
        Returns: Array<{
          document_number: string;
          report_type: string;
          student_name: string;
          student_nim: string | null;
          study_program: string;
          thesis_title: string;
          pembimbing_1_name: string;
          pembimbing_2_name: string;
          status: string;
          issued_at: string | null;
          verified_at: string | null;
          signatures: Json;
        }>;
      };
    };
  };
};

export function guidanceClient(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<GuidanceDatabase>;
}
