import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Search, UsersRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicLecturers } from "@/lib/lecturer-public.functions";
import { sortLecturersDirectory } from "@/lib/lecturer";
import { PersonProfileCard } from "@/components/person-profile-card";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PublicPageShell } from "@/components/public-page-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

export const Route = createFileRoute("/dosen")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublicLecturers()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Direktori Dosen | FH UM Kendari" },
      {
        name: "description",
        content:
          "Direktori resmi dosen Fakultas Hukum Universitas Muhammadiyah Kendari beserta profil dan rekam jejak akademik.",
      },
      { property: "og:title", content: "Direktori Dosen | FH UM Kendari" },
      {
        property: "og:description",
        content: "Profil dan rekam jejak akademik dosen Fakultas Hukum UM Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LecturerDirectoryPage,
});

function LecturerDirectoryPage() {
  const { portal, lecturers, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["lecturer_profiles", "profiles"], pollIntervalMs: 15_000 },
  );
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState("");
  const programs = Array.from(
    new Map(
      lecturers.filter((item) => item.program).map((item) => [item.program?.id, item.program]),
    ).values(),
  ).sort((a, b) =>
    `${a?.degree ?? ""} ${a?.name ?? ""}`.localeCompare(
      `${b?.degree ?? ""} ${b?.name ?? ""}`,
      "id-ID",
      { sensitivity: "base" },
    ),
  );
  const query = search.trim().toLowerCase();
  const filtered = sortLecturersDirectory(
    lecturers.filter((item) => {
      const matchesQuery =
        !query ||
        `${item.full_name} ${item.expertise} ${item.nidn ?? ""}`.toLowerCase().includes(query);
      return matchesQuery && (!program || item.program?.id === program);
    }),
  );
  const pager = usePagination(filtered, 9);

  return (
    <PublicPageShell
      portal={portal}
      title="Direktori Dosen"
      summary="Profil dosen aktif dan rekam jejak akademik yang telah ditinjau serta diterbitkan oleh Fakultas Hukum."
      icon={UsersRound}
      heroVisual="https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1280&q=75"
      currentPath="/dosen"
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/25 bg-card px-5 py-4 text-sm text-muted-foreground"
          >
            {error}
          </div>
        )}
        {lecturers.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/90 p-3.5 shadow-xs">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                />
                <Input
                  aria-label="Cari dosen"
                  className="h-9 pl-9 text-sm"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    pager.setPage(1);
                  }}
                  placeholder="Cari nama, NIDN, atau keahlian…"
                />
              </div>
              <select
                aria-label="Filter program studi"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:w-56"
                value={program}
                onChange={(event) => {
                  setProgram(event.target.value);
                  pager.setPage(1);
                }}
              >
                <option value="">Semua program studi</option>
                {programs.map(
                  (item) =>
                    item && (
                      <option key={item.id} value={item.id}>
                        {item.degree} {item.name}
                      </option>
                    ),
                )}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              Menampilkan {pager.pageItems.length} dari {filtered.length} dosen
            </p>
          </div>
        )}
        {!error && lecturers.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-10 text-center text-muted-foreground shadow-sm">
            Belum ada profil dosen yang dipublikasikan.
          </div>
        )}
        {!error && lecturers.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card px-6 py-8 text-center text-muted-foreground shadow-sm">
            Tidak ada dosen yang sesuai dengan pencarian atau filter.
          </p>
        )}
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {pager.pageItems.map((lecturer) => (
            <PersonProfileCard
              key={lecturer.id}
              kind="dosen"
              slug={lecturer.slug}
              name={lecturer.full_name}
              photo={lecturer.photo_url}
              subtitle={lecturer.academic_rank || ""}
              unit={lecturer.program ? `${lecturer.program.degree} ${lecturer.program.name}` : ""}
              description={lecturer.expertise || ""}
            />
          ))}
        </div>
        <PaginationBar
          {...pager}
          onPage={(p) => {
            pager.setPage(p);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          label="dosen"
        />
      </div>
    </PublicPageShell>
  );
}
