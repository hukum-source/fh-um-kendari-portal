import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, Search } from "lucide-react";
import { AgendaCard } from "@/components/agenda-card";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedAgendas } from "@/lib/public-content.functions";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PublicPageShell } from "@/components/public-page-shell";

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
    <PublicPageShell
      portal={portal}
      title="Daftar Agenda"
      summary="Jadwal kegiatan, seminar, yudisium, dan acara akademik Fakultas Hukum. Seluruh waktu ditampilkan dalam WITA."
      icon={CalendarDays}
      heroVisual="https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1920&q=95"
      currentPath="/agenda"
    >
      <div className="space-y-6">
        {agendas.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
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
            <p role="status" className="text-sm font-semibold text-muted-foreground">
              {filtered.length} agenda
            </p>
          </div>
        )}
        {agendas.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
            Tidak ada agenda yang sesuai dengan pencarian.
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/25 bg-card px-5 py-4 text-sm text-muted-foreground shadow-sm"
          >
            {error}
          </div>
        )}
        {!error && agendas.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-12 text-center text-muted-foreground shadow-sm">
            Belum ada agenda yang dipublikasikan.
          </div>
        )}
        {upcoming.length > 0 && (
          <AgendaSection key={`upcoming-${query}`} title="Agenda mendatang" items={upcoming} />
        )}
        {past.length > 0 && (
          <AgendaSection key={`past-${query}`} title="Agenda selesai" items={past} />
        )}
      </div>
    </PublicPageShell>
  );
}

type AgendaItems = Awaited<ReturnType<typeof listPublishedAgendas>>["agendas"];

function AgendaSection({ title, items }: { title: string; items: AgendaItems }) {
  const pager = usePagination(items, 9);
  return (
    <section
      className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm"
      aria-labelledby={title === "Agenda mendatang" ? "agenda-mendatang" : "agenda-selesai"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={title === "Agenda mendatang" ? "agenda-mendatang" : "agenda-selesai"}
          className="text-xl font-bold text-foreground"
        >
          {title}
        </h2>
        <span className="text-xs font-medium text-muted-foreground">{items.length} kegiatan</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {pager.pageItems.map((item) => (
          <AgendaCard key={item.id} item={item} />
        ))}
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="agenda" />
    </section>
  );
}
