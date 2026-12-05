export function parseDashboardSearch(search: Record<string, unknown>): { menu?: string } {
  const menu = search["menu"];
  return typeof menu === "string" && menu ? { menu } : {};
}

export function dashboardSearchFor(previous: { menu?: string }, key: string) {
  const next = { ...previous };
  if (key === "overview") delete next.menu;
  else next.menu = key;
  return next;
}
