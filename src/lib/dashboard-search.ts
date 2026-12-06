export type DashboardSearch = {
  menu?: string;
  projectId?: string;
  stage?: 1 | 2;
};

export function parseDashboardSearch(search: Record<string, unknown>): DashboardSearch {
  const menu = search["menu"];
  const rawProjectId = search["projectId"];
  const rawStage = search["stage"];
  const result: DashboardSearch = {};
  if (typeof menu === "string" && menu) result.menu = menu;
  if (typeof rawProjectId === "string" && rawProjectId.trim()) {
    result.projectId = rawProjectId.trim();
  }
  if (rawStage === 1 || rawStage === "1") result.stage = 1;
  else if (rawStage === 2 || rawStage === "2") result.stage = 2;
  return result;
}

export function dashboardSearchFor(previous: DashboardSearch, key: string) {
  const next: DashboardSearch = { ...previous };
  if (key === "overview") delete next.menu;
  else next.menu = key;
  if (key !== "ebimbingan") {
    delete next.projectId;
    delete next.stage;
  }
  return next;
}
