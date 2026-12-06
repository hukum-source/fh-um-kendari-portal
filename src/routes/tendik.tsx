import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BriefcaseBusiness } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PersonProfileCard } from "@/components/person-profile-card";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicTendik } from "@/lib/tendik-public.functions";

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
  errorComponent: () => (
    <main className="mx-auto max-w-portal px-4 py-16">
      <h1 className="text-2xl font-bold">Direktori tendik belum dapat dimuat</h1>
      <Link to="/" className="mt-4 inline-block text-primary">
        Kembali ke beranda
      </Link>
    </main>
  ),
  notFoundComponent: () => (
    <main className="mx-auto max-w-portal px-4 py-16">
      <h1 className="text-2xl font-bold">Direktori tidak ditemukan</h1>
      <Link to="/" className="mt-4 inline-block text-primary">
        Kembali ke beranda
      </Link>
    </main>
  ),
});

function TendikDirectoryPage() {
  const { portal, tendik, error } = Route.useLoaderData();
  const pager = usePagination(tendik, 12);
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" /> Beranda
          </Link>
        </Button>
        <header className="person-directory-heading flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-xs font-bold uppercase text-primary">Sumber daya manusia</p>
            <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">
              Direktori Tenaga Kependidikan
            </h1>
            <p className="mt-3 max-w-2xl text-muted-foreground">
              Profil tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <BriefcaseBusiness aria-hidden="true" className="size-9 text-primary" />
            <div>
              <p className="text-2xl font-bold tabular-nums">{tendik.length}</p>
              <p className="text-xs text-muted-foreground">Profil tendik</p>
            </div>
          </div>
        </header>
        {error && (
          <div
            role="alert"
            className="mt-8 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground"
          >
            {error}
          </div>
        )}
        {!error && tendik.length === 0 && (
          <div className="mt-8 flex items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">
            <BriefcaseBusiness aria-hidden="true" className="size-5 text-primary" />
            <p>Belum ada profil tenaga kependidikan yang diterbitkan.</p>
          </div>
        )}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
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
      </main>
    </PortalShell>
  );
}
