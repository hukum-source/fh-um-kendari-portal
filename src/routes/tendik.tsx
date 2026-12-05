import { createFileRoute, Link } from "@tanstack/react-router";
import { BriefcaseBusiness, UserRound } from "lucide-react";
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
      { name: "description", content: "Direktori tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari." },
      { property: "og:title", content: "Direktori Tenaga Kependidikan | FH UM Kendari" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TendikDirectoryPage,
});

function TendikDirectoryPage() {
  const { portal, tendik, error } = Route.useLoaderData();
  const pager = usePagination(tendik, 12);
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-xs font-bold uppercase text-primary">Sumber daya manusia</p>
        <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">Direktori Tenaga Kependidikan</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">Profil tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari.</p>
        {error && <div role="alert" className="mt-8 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground">{error}</div>}
        {!error && tendik.length === 0 && (
          <div className="mt-8 flex items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">
            <BriefcaseBusiness aria-hidden="true" className="size-5 text-primary" />
            <p>Belum ada akun dengan peran tenaga kependidikan yang ditampilkan.</p>
          </div>
        )}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {pager.pageItems.map((person) => (
            <article key={person.user_id} className="portal-card flex items-start gap-4 bg-card p-5">
              {person.photo_url
                ? <img src={person.photo_url} alt={`Foto ${person.full_name}`} className="size-20 shrink-0 rounded-sm object-cover" />
                : <span className="flex size-20 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"><UserRound aria-hidden="true" className="size-8" /></span>}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold leading-6 text-foreground"><Link className="transition-colors hover:text-primary" to="/tendik/$userId" params={{ userId: person.user_id }}>{person.full_name}</Link></h2>
                {person.bio && <p className="mt-2 line-clamp-4 text-sm leading-6 text-muted-foreground">{person.bio}</p>}
                <Link className="mt-3 inline-flex text-sm font-semibold text-primary hover:underline" to="/tendik/$userId" params={{ userId: person.user_id }}>Lihat profil <span aria-hidden="true">→</span></Link>
                <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-primary">Tenaga Kependidikan</p>
              </div>
            </article>
          ))}
        </div>
        <PaginationBar {...pager} onPage={(page) => { pager.setPage(page); window.scrollTo({ top: 0, behavior: "smooth" }); }} label="tenaga kependidikan" />
      </main>
    </PortalShell>
  );
}
