import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { BriefcaseBusiness, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PersonProfileCard } from "@/components/person-profile-card";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicTendik } from "@/lib/tendik-public.functions";
import { PublicPageShell } from "@/components/public-page-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

export const Route = createFileRoute("/tendik")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublicTendik()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Direktori Tenaga Kependidikan | FH UM Kendari" },
      {
        name: "description",
        content: "Direktori tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:title", content: "Direktori Tenaga Kependidikan | FH UM Kendari" },
      { property: "og:type", content: "website" },
      {
        property: "og:description",
        content: "Profil tenaga kependidikan Fakultas Hukum UM Kendari.",
      },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TendikDirectoryPage,
});

function TendikDirectoryPage() {
  const { portal, tendik, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["tendik_profiles", "profiles"], pollIntervalMs: 15_000 },
  );
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const units = Array.from(
    new Set(tendik.map((item) => item.unit?.trim()).filter((u): u is string => Boolean(u))),
  );
  const query = search.trim().toLowerCase();
  const filtered = tendik.filter((item) => {
    const matchesQuery =
      !query || `${item.full_name} ${item.position} ${item.unit}`.toLowerCase().includes(query);
    return matchesQuery && (!unitFilter || item.unit?.trim() === unitFilter);
  });
  const pager = usePagination(filtered, 9);

  return (
    <PublicPageShell
      portal={portal}
      title="Direktori Tenaga Kependidikan"
      summary="Profil staf administrasi dan tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari."
      icon={BriefcaseBusiness}
      heroVisual="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1280&q=75"
      currentPath="/tendik"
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
        {tendik.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/90 p-3.5 shadow-xs">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                />
                <Input
                  aria-label="Cari tenaga kependidikan"
                  className="h-9 pl-9 text-sm"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    pager.setPage(1);
                  }}
                  placeholder="Cari nama, jabatan, atau unit kerja…"
                />
              </div>
              {units.length > 0 && (
                <select
                  aria-label="Filter unit kerja"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:w-56"
                  value={unitFilter}
                  onChange={(event) => {
                    setUnitFilter(event.target.value);
                    pager.setPage(1);
                  }}
                >
                  <option value="">Semua unit kerja</option>
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Menampilkan {pager.pageItems.length} dari {filtered.length} tenaga kependidikan
            </p>
          </div>
        )}
        {!error && tendik.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-10 text-center text-muted-foreground shadow-sm">
            Belum ada profil tenaga kependidikan yang diterbitkan.
          </div>
        )}
        {!error && tendik.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card px-6 py-8 text-center text-muted-foreground shadow-sm">
            Tidak ada tenaga kependidikan yang sesuai dengan pencarian atau filter.
          </p>
        )}
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {pager.pageItems.map((person) => (
            <PersonProfileCard
              key={person.id}
              kind="tendik"
              slug={person.slug}
              name={person.full_name}
              photo={person.photo_url}
              subtitle={person.position || ""}
              unit={person.unit || ""}
              description={person.bio || ""}
            />
          ))}
        </div>
        <PaginationBar
          {...pager}
          onPage={(page) => {
            pager.setPage(page);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          label="tenaga kependidikan"
        />
      </div>
    </PublicPageShell>
  );
}
