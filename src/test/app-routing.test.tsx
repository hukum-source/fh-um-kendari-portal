import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("opens the news detail route instead of the archive parent", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/berita/berita-uji");
    expect(matches.at(-1)?.routeId).toBe("/berita_/$slug");
  });

  it("opens the agenda detail route instead of the archive parent", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/agenda/agenda-uji");
    expect(matches.at(-1)?.routeId).toBe("/agenda_/$slug");
  });

  it("opens a student service information page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/layanan/cek-plagiasi");
    expect(matches.at(-1)?.routeId).toBe("/layanan/$slug");
  });

  it("opens the lecturer detail route instead of the directory parent", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/dosen/dosen-uji");
    expect(matches.at(-1)?.routeId).toBe("/dosen_/$slug");
  });

  it("opens the public inventory index route and token detail route independently", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const indexMatches = router.matchRoutes("/inventaris");
    expect(indexMatches.at(-1)?.routeId).toBe("/inventaris/");

    const detailMatches = router.matchRoutes("/inventaris/0123456789abcdef0123456789abcdef");
    expect(detailMatches.at(-1)?.routeId).toBe("/inventaris/$token");
  });
});
