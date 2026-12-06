import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedAgendas } from "@/lib/public-content.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import { PaginationBar, usePagination } from "@/components/paged-list";

export const Route = createFileRoute("/agenda")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublishedAgendas()]);
    return { portal, ...result, now: new Date().toISOString() };
  },
  head: () => ({
    meta: [
      { title: "Daftar Agenda | FH UM Kendari" },
      {
        name: "description",
        content:
          "Agenda kegiatan Fakultas Hukum Universitas Muhammadiyah Kendari dalam zona waktu WITA.",
      },
      { property: "og:title", content: "Daftar Agenda | FH UM Kendari" },
      { property: "og:description", content: "Jadwal kegiatan resmi Fakultas Hukum UM Kendari." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgendaArchivePage,
});

function AgendaArchivePage() {
  const { portal, agendas, error, now } = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = agendas.filter((item) =>
    `${item.title} ${item.location ?? ""}`.toLocaleLowerCase("id-ID").includes(query),
  );
  const upcoming = filtered.filter((item) => item.starts_at >= now);
  const past = filtered.filter((item) => item.starts_at < now).reverse();
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" /> Beranda
          </Link>
        </Button>
        <p className="text-xs font-bold uppercase text-primary">Jadwal fakultas</p>
        <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">Daftar Agenda</h1>
        <p className="mt-3 text-muted-foreground">Seluruh waktu ditampilkan dalam WITA.</p>
        {agendas.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-y py-4">
            <div className="relative w-full sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-3 size-4 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Cari agenda"
                placeholder="Cari agenda"
                className="h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <p role="status" className="text-sm text-muted-foreground">
              {filtered.length} agenda
            </p>
          </div>
        )}
        {agendas.length > 0 && filtered.length === 0 && (
          <p className="py-8 text-sm text-muted-foreground">
            Tidak ada agenda yang sesuai dengan pencarian.
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="mt-8 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground"
          >
            {error}
          </div>
        )}
        {!error && agendas.length === 0 && (
          <div className="mt-8 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">
            Belum ada agenda yang dipublikasikan.
          </div>
        )}
        {upcoming.length > 0 && <AgendaSection title="Agenda mendatang" items={upcoming} />}
        {past.length > 0 && <AgendaSection title="Agenda selesai" items={past} />}
      </main>
    </PortalShell>
  );
}

type AgendaItems = Awaited<ReturnType<typeof listPublishedAgendas>>["agendas"];

function AgendaSection({ title, items }: { title: string; items: AgendaItems }) {
  const pager = usePagination(items, 10);
  return (
    <section
      className="mt-10"
      aria-labelledby={title === "Agenda mendatang" ? "agenda-mendatang" : "agenda-selesai"}
    >
      <h2
        id={title === "Agenda mendatang" ? "agenda-mendatang" : "agenda-selesai"}
        className="text-xl font-semibold text-foreground"
      >
        {title}
      </h2>
      <div className="mt-4 divide-y border-y">
        {pager.pageItems.map((item) => (
          <article key={item.id} className="grid gap-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)]">
            <CalendarDays aria-hidden="true" className="mt-1 size-5 text-primary" />
            <div>
              <h3 className="text-lg font-semibold text-foreground">
                <Link to="/agenda/$slug" params={{ slug: item.slug }}>
                  {item.title}
                </Link>
              </h3>
              <time dateTime={item.starts_at} className="mt-2 block text-sm text-muted-foreground">
                {formatWitaDateTime(item.starts_at)}
              </time>
              {item.location && (
                <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                  <MapPin aria-hidden="true" className="size-4" />
                  {item.location}
                </p>
              )}
              <Button asChild variant="link" className="mt-2 px-0">
                <Link to="/agenda/$slug" params={{ slug: item.slug }}>
                  Detail agenda
                </Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="agenda" />
    </section>
  );
}
