/** Tables in restore order (parents before children) with their primary key. */
export const BACKUP_TABLES = [
  { name: "study_programs", key: "id" },
  { name: "profiles", key: "user_id" },
  { name: "user_roles", key: "id" },
  { name: "portal_settings", key: "key" },
  { name: "navigation_items", key: "id" },
  { name: "cms_pages", key: "id" },
  { name: "news_posts", key: "id" },
  { name: "agendas", key: "id" },
  { name: "banners", key: "id" },
  { name: "home_content_items", key: "id" },
  { name: "partners", key: "id" },
  { name: "announcements", key: "id" },
  { name: "notifications", key: "id" },
  { name: "lecturer_profiles", key: "id" },
  { name: "tendik_profiles", key: "id" },
  { name: "lecturer_academic_entries", key: "id" },
  { name: "service_requests", key: "id" },
  { name: "service_request_events", key: "id" },
  { name: "letter_templates", key: "id" },
  { name: "student_letters", key: "id" },
  { name: "letters", key: "id" },
  { name: "letter_events", key: "id" },
  { name: "opinion_posts", key: "id" },
  { name: "audit_logs", key: "id" },
  { name: "page_views", key: "id" },
] as const;

/** Optional E-Bimbingan tables in parent-first order (exported/restored only when schema exists). */
export const EBIMBINGAN_BACKUP_TABLES = [
  { name: "guidance_permissions", key: "id" },
  { name: "guidance_settings", key: "id" },
  { name: "guidance_projects", key: "id" },
  { name: "dean_decisions", key: "id" },
  { name: "supervisor_assignments", key: "id" },
  { name: "guidance_stages", key: "id" },
  { name: "guidance_documents", key: "id" },
  { name: "guidance_document_versions", key: "id" },
  { name: "document_annotations", key: "id" },
  { name: "annotation_replies", key: "id" },
  { name: "guidance_sessions", key: "id" },
  { name: "guidance_validations", key: "id" },
  { name: "guidance_chat_rooms", key: "id" },
  { name: "guidance_messages", key: "id" },
  { name: "guidance_attachments", key: "id" },
  { name: "guidance_reports", key: "id" },
  { name: "guidance_report_signatures", key: "id" },
] as const;

export const OPTIONAL_SUKET_BACKUP_TABLES = [{ name: "student_letter_events", key: "id" }] as const;

/** Immutable E-Bimbingan history tables that must not be overwritten during restore. */
export const FROZEN_EBIMBINGAN_TABLES = new Set<string>([
  "dean_decisions",
  "supervisor_assignments",
  "guidance_document_versions",
  "guidance_validations",
  "guidance_reports",
  "guidance_report_signatures",
]);

export type BackupFile = {
  app: "portal-fh-umk";
  version: 1;
  created_at: string;
  tables: Record<string, Array<Record<string, unknown>>>;
};
