import { createFileRoute } from "@tanstack/react-router";
import { BriefcaseBusiness } from "lucide-react";
import { PersonProfileCard } from "@/components/person-profile-card";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicTendik } from "@/lib/tendik-public.functions";
import { PublicPageShell } from "@/components/public-page-shell";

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
  const pager = usePagination(tendik, 12);

  return (
    <PublicPageShell
      portal={portal}
      title="Direktori Tenaga Kependidikan"
      summary="Profil staf administrasi dan tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari."
      icon={BriefcaseBusiness}
      heroVisual="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1800&q=85"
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
        {!error && tendik.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-10 text-center text-muted-foreground shadow-sm">
            Belum ada profil tenaga kependidikan yang diterbitkan.
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
