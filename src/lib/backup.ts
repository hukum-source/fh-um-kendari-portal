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

export type BackupFile = {
  app: "portal-fh-umk";
  version: 1;
  created_at: string;
  tables: Record<string, Array<Record<string, unknown>>>;
};
