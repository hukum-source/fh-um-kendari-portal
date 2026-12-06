import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search, ArrowLeft, ArrowRight, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedNews } from "@/lib/public-content.functions";
import { formatWitaDate } from "@/lib/portal-dates";
import { PaginationBar, usePagination } from "@/components/paged-list";

export const Route = createFileRoute("/berita")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublishedNews()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Arsip Berita | FH UM Kendari" },
      {
        name: "description",
        content: "Arsip berita resmi Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:title", content: "Arsip Berita | FH UM Kendari" },
      {
        property: "og:description",
        content: "Berita dan informasi terbaru Fakultas Hukum UM Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewsArchivePage,
});

function NewsArchivePage() {
  const { portal, news, error } = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = news.filter((item) =>
    `${item.title} ${item.summary ?? ""}`.toLocaleLowerCase("id-ID").includes(query),
  );
  const pager = usePagination(filtered, 9);
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" /> Beranda
          </Link>
        </Button>
        <p className="text-xs font-bold uppercase text-primary">Informasi fakultas</p>
        <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">Arsip Berita</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Berita yang telah diterbitkan oleh pengelola Fakultas Hukum UM Kendari.
        </p>
        {news.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-y py-4">
            <div className="relative w-full sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-3 size-4 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Cari berita"
                placeholder="Cari berita"
                className="h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <p role="status" className="text-sm text-muted-foreground">
              {filtered.length} berita
            </p>
          </div>
        )}
        {news.length > 0 && filtered.length === 0 && (
          <p className="py-8 text-sm text-muted-foreground">
            Tidak ada berita yang sesuai dengan pencarian.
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
        {!error && news.length === 0 && (
          <div className="mt-8 flex items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">
            <Newspaper aria-hidden="true" className="size-5 text-primary" />
            <p>Belum ada berita yang dipublikasikan.</p>
          </div>
        )}
        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {pager.pageItems.map((item) => (
            <article key={item.id} className="portal-card flex flex-col bg-card">
              {item.cover_image_url && (
                <img
                  src={item.cover_image_url}
                  alt=""
                  className="aspect-video w-full object-cover"
                />
              )}
              <div className="flex flex-1 flex-col p-5">
                {item.published_at && (
                  <time dateTime={item.published_at} className="text-xs text-muted-foreground">
                    {formatWitaDate(item.published_at)}
                  </time>
                )}
                <h2 className="mt-2 text-xl font-semibold text-foreground">
                  <Link to="/berita/$slug" params={{ slug: item.slug }}>
                    {item.title}
                  </Link>
                </h2>
                {item.summary && (
                  <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
                    {item.summary}
                  </p>
                )}
                <Button asChild variant="link" className="mt-4 justify-start px-0">
                  <Link to="/berita/$slug" params={{ slug: item.slug }}>
                    Baca berita <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
        <PaginationBar
          {...pager}
          onPage={(p) => {
            pager.setPage(p);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          label="berita"
        />
      </main>
    </PortalShell>
  );
}
