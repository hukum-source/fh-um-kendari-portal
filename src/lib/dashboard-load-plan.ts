import { roleCanManageAccounts, roleCanManageContent, type PortalRole } from "./access-rules";
import { dashboardMenu } from "./dashboard-menu";

export function dashboardLoadPlan(role: PortalRole | null, menu?: string) {
  const admin = roleCanManageContent(role);
  const active = menu ?? "overview";
  return {
    cms: admin && ["home", "pages", "news", "agendas", "banners", "navigation", "identity"].includes(active),
    accounts: roleCanManageAccounts(role) && active === "accounts",
    lecturers: (admin || role === "lecturer") && active === "lecturers",
    services: (admin || role === "student") && active === "services",
    overview: admin && active === "overview",
    announcements: (admin || role === "tendik") && active === "announcements",
    letters: (admin || role === "tendik") && ["letters", "letter-numbering"].includes(active),
    traffic: role === "super_admin" && active === "traffic",
    tendik: admin && active === "tendik",
    studentLetters: (admin && ["services", "service-catalog", "student-letters"].includes(active)) || (role === "student" && active === "student-letters"),
    students: admin && active === "students",
    customServices: role === "student" && ["services", "student-letters"].includes(active),
  };
}

export function resolveDashboardLoadMenu(role: PortalRole | null, menu: string | undefined, available: { ebimbingan: boolean; inventory: boolean }) {
  const sections = dashboardMenu(role, {
    accounts: roleCanManageAccounts(role),
    lecturer: roleCanManageContent(role) || role === "lecturer",
    ...available,
  }).flatMap((group) => group.sections);
  return sections.find((section) => section.key === menu)?.key ?? "overview";
}