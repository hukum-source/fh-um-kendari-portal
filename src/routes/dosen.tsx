import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Search, UserRound, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicLecturers } from "@/lib/lecturer-public.functions";
import { PaginationBar, usePagination } from "@/components/paged-list";

export const Route = createFileRoute("/dosen")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublicLecturers()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Direktori Dosen | FH UM Kendari" },
      { name: "description", content: "Direktori resmi dosen Fakultas Hukum Universitas Muhammadiyah Kendari beserta profil dan rekam jejak akademik." },
      { property: "og:title", content: "Direktori Dosen | FH UM Kendari" },
      { property: "og:description", content: "Profil dan rekam jejak akademik dosen Fakultas Hukum UM Kendari." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LecturerDirectoryPage,
});

function LecturerDirectoryPage() {
  const { portal, lecturers, error } = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState("");
  const programs = Array.from(new Map(lecturers.filter((item) => item.program).map((item) => [item.program?.id, item.program])).values());
  const query = search.trim().toLowerCase();
  const filtered = lecturers.filter((item) => {
    const matchesQuery = !query || `${item.full_name} ${item.expertise} ${item.nidn ?? ""}`.toLowerCase().includes(query);
    return matchesQuery && (!program || item.program?.id === program);
  });
  const pager = usePagination(filtered, 12);

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0"><Link to="/"><ArrowLeft aria-hidden="true" /> Beranda</Link></Button>
        <p className="text-xs font-bold uppercase text-primary">Sumber daya manusia</p>
        <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">Direktori Dosen</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">Profil dosen aktif dan rekam jejak akademik yang telah ditinjau serta diterbitkan.</p>
        {error && <div role="alert" className="mt-8 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground">{error}</div>}
        {lecturers.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
            <div className="relative">
              <Search aria-hidden="true" className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input aria-label="Cari dosen" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, NIDN, atau keahlian" />
            </div>
            <select aria-label="Filter program studi" className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={program} onChange={(event) => setProgram(event.target.value)}>
              <option value="">Semua program studi</option>
              {programs.map((item) => item && <option key={item.id} value={item.id}>{item.degree} {item.name}</option>)}
            </select>
          </div>
        )}
        {!error && lecturers.length === 0 && (
          <div className="mt-8 flex items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground"><UsersRound aria-hidden="true" className="size-5 text-primary" /><p>Belum ada profil dosen yang dipublikasikan.</p></div>
        )}
        {!error && lecturers.length > 0 && filtered.length === 0 && <p className="mt-8 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">Tidak ada dosen yang sesuai dengan pencarian atau filter.</p>}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {pager.pageItems.map((lecturer) => (
            <article key={lecturer.id} className="portal-card portal-reveal flex flex-col bg-card p-5">
              <div className="flex items-start gap-4">
                {lecturer.photo_url ? <img src={lecturer.photo_url} alt={`Foto ${lecturer.full_name}`} className="size-20 shrink-0 rounded-sm object-cover" /> : <span className="flex size-20 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"><UserRound aria-hidden="true" className="size-8" /></span>}
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-6 text-foreground"><Link to="/dosen/$slug" params={{ slug: lecturer.slug }}>{lecturer.full_name}</Link></h2>
                  {lecturer.academic_rank && <p className="mt-1 text-sm text-muted-foreground">{lecturer.academic_rank}</p>}
                </div>
              </div>
              {lecturer.program && <p className="mt-4 text-sm font-medium text-foreground">{lecturer.program.degree} {lecturer.program.name}</p>}
              {lecturer.expertise && <p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{lecturer.expertise}</p>}
              <Button asChild variant="link" className="mt-4 justify-start self-start px-0"><Link to="/dosen/$slug" params={{ slug: lecturer.slug }}>Lihat profil <ArrowRight aria-hidden="true" /></Link></Button>
            </article>
          ))}
        </div>
        <PaginationBar {...pager} onPage={(p) => { pager.setPage(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} label="dosen" />
      </main>
    </PortalShell>
  );
}
