import { createFileRoute, Link } from "@tanstack/react-router";
import { BriefcaseBusiness, UserRound, ArrowRight } from "lucide-react";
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
      { property: "og:description", content: "Profil tenaga kependidikan Fakultas Hukum UM Kendari." },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TendikDirectoryPage,
  errorComponent: () => <main className="mx-auto max-w-portal px-4 py-16"><h1 className="text-2xl font-bold">Direktori tendik belum dapat dimuat</h1><Link to="/" className="mt-4 inline-block text-primary">Kembali ke beranda</Link></main>,
  notFoundComponent: () => <main className="mx-auto max-w-portal px-4 py-16"><h1 className="text-2xl font-bold">Direktori tidak ditemukan</h1><Link to="/" className="mt-4 inline-block text-primary">Kembali ke beranda</Link></main>,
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
            <p>Belum ada profil tenaga kependidikan yang diterbitkan.</p>
          </div>
        )}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {pager.pageItems.map((person) => (
            <article key={person.id} className="portal-card flex items-start gap-4 bg-card p-5">
              {person.photo_url
                ? <img src={person.photo_url} alt={`Foto ${person.full_name}`} className="size-20 shrink-0 rounded-sm object-cover" />
                : <span className="flex size-20 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"><UserRound aria-hidden="true" className="size-8" /></span>}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold leading-6 text-foreground"><Link to="/tendik/$slug" params={{ slug: person.slug }} className="hover:text-primary">{person.full_name}</Link></h2>
                {person.position && <p className="mt-1 text-sm text-primary">{person.position}</p>}
                {person.unit && <p className="text-xs text-muted-foreground">{person.unit}</p>}
                {person.bio && <p className="mt-2 line-clamp-4 text-sm leading-6 text-muted-foreground">{person.bio}</p>}
                <Link to="/tendik/$slug" params={{ slug: person.slug }} className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-primary">Lihat profil<ArrowRight className="size-3.5" /></Link>
              </div>
            </article>
          ))}
        </div>
        <PaginationBar {...pager} onPage={(page) => { pager.setPage(page); window.scrollTo({ top: 0, behavior: "smooth" }); }} label="tenaga kependidikan" />
      </main>
    </PortalShell>
  );
}
