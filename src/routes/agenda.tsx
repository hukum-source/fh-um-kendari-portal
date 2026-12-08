import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, MapPin, Search } from "lucide-react";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedAgendas } from "@/lib/public-content.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PublicPageShell } from "@/components/public-page-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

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
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["agendas"], pollIntervalMs: 15_000 },
  );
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
      heroVisual="https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1280&q=75"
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
  const pager = usePagination(items, 10);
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
      <div className="overflow-hidden rounded-xl border bg-background">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] table-auto border-collapse text-sm">
            <thead className="portal-gradient text-primary-foreground">
              <tr>
                <th className="w-12 whitespace-nowrap px-3 py-3 text-center font-semibold">No</th>
                <th className="min-w-[240px] px-4 py-3 text-left font-semibold">Kegiatan</th>
                <th className="min-w-[210px] whitespace-nowrap px-4 py-3 text-left font-semibold">
                  Waktu (WITA)
                </th>
                <th className="min-w-[160px] px-4 py-3 text-left font-semibold">Lokasi</th>
                <th className="w-28 whitespace-nowrap px-4 py-3 text-center font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pager.pageItems.map((item, index) => (
                <tr
                  key={item.id}
                  className="transition-colors odd:bg-background even:bg-muted/20 hover:bg-muted/40"
                >
                  <td className="px-3 py-3.5 text-center align-middle text-muted-foreground">
                    {(pager.page - 1) * pager.pageSize + index + 1}
                  </td>
                  <td className="px-4 py-3.5 align-middle">
                    <Link
                      to="/agenda/$slug"
                      params={{ slug: item.slug }}
                      className="font-semibold text-foreground transition-colors hover:text-primary"
                    >
                      {item.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 align-middle text-muted-foreground">
                    <span className="inline-flex items-start gap-2">
                      <CalendarDays
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-primary"
                      />
                      <span>
                        <time dateTime={item.starts_at}>{formatWitaDateTime(item.starts_at)}</time>
                        {item.ends_at && (
                          <span className="block text-xs">
                            s.d.{" "}
                            <time dateTime={item.ends_at}>{formatWitaDateTime(item.ends_at)}</time>
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-middle text-muted-foreground">
                    {item.location ? (
                      <span className="inline-flex items-start gap-2">
                        <MapPin
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-primary"
                        />
                        <span>{item.location}</span>
                      </span>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-center align-middle">
                    <Link
                      to="/agenda/$slug"
                      params={{ slug: item.slug }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/30 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                    >
                      Detail <ArrowRight aria-hidden="true" className="size-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="agenda" />
    </section>
  );
}
