import { useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Search, ArrowRight, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedNews } from "@/lib/public-content.functions";
import { formatWitaDate } from "@/lib/portal-dates";
import { useRealtimeNews } from "@/hooks/use-realtime-news";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PublicPageShell } from "@/components/public-page-shell";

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
  const { portal, news: initialNews, error: initialError } = Route.useLoaderData();
  const [news, setNews] = useState(initialNews);
  const [error, setError] = useState(initialError);
  const [search, setSearch] = useState("");
  const fetchPublishedNews = useServerFn(listPublishedNews);

  useEffect(() => {
    setNews(initialNews);
    setError(initialError);
  }, [initialNews, initialError]);

  const refreshArchive = useCallback(async () => {
    const result = await fetchPublishedNews();
    setNews(result.news);
    setError(result.error);
  }, [fetchPublishedNews]);

  useRealtimeNews(refreshArchive, { pollIntervalMs: 15_000 });

  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = news.filter((item) =>
    `${item.title} ${item.summary ?? ""}`.toLocaleLowerCase("id-ID").includes(query),
  );
  const pager = usePagination(filtered, 12);

  return (
    <PublicPageShell
      portal={portal}
      title="Arsip Berita"
      summary="Informasi, pengumuman, dan berita terbaru seputar kegiatan akademik dan kemahasiswaan Fakultas Hukum."
      icon={Newspaper}
      heroVisual="https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1280&q=75"
      currentPath="/berita"
    >
      <div className="space-y-6">
        {news.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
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
            <p role="status" className="text-sm font-semibold text-muted-foreground">
              {filtered.length} berita
            </p>
          </div>
        )}
        {news.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
            Tidak ada berita yang sesuai dengan pencarian.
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
        {!error && news.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-12 text-center text-muted-foreground shadow-sm">
            Belum ada berita yang dipublikasikan.
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {pager.pageItems.map((item) => (
            <article key={item.id} className="portal-card group flex flex-col bg-card">
              {item.cover_image_url ? (
                <Link
                  to="/berita/$slug"
                  params={{ slug: item.slug }}
                  className="block overflow-hidden"
                >
                  <img
                    key={item.cover_image_url}
                    src={item.cover_image_url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </Link>
              ) : (
                <Link
                  to="/berita/$slug"
                  params={{ slug: item.slug }}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="flex aspect-[16/10] w-full items-center justify-center bg-muted/60 text-primary/40"
                >
                  <Newspaper className="size-8" />
                </Link>
              )}
              <div className="flex flex-1 flex-col p-3.5">
                {item.published_at && (
                  <time dateTime={item.published_at} className="text-[11px] text-muted-foreground">
                    {formatWitaDate(item.published_at)}
                  </time>
                )}
                <h2 className="mt-1.5 line-clamp-2 text-sm font-bold leading-snug text-foreground">
                  <Link
                    to="/berita/$slug"
                    params={{ slug: item.slug }}
                    className="transition-colors hover:text-primary"
                  >
                    {item.title}
                  </Link>
                </h2>
                {item.summary && (
                  <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-5 text-muted-foreground">
                    {item.summary}
                  </p>
                )}
                <Button
                  asChild
                  variant="link"
                  className="mt-2.5 h-auto justify-start px-0 py-0 text-xs"
                >
                  <Link to="/berita/$slug" params={{ slug: item.slug }}>
                    Baca berita <ArrowRight aria-hidden="true" className="size-3.5" />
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
      </div>
    </PublicPageShell>
  );
}
