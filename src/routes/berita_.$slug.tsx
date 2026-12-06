import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewsArticle } from "@/components/news-article";
import { PortalShell } from "@/components/portal-shell";
import { useRealtimeNews } from "@/hooks/use-realtime-news";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublishedNews } from "@/lib/public-content.functions";

function absoluteHttpsImage(value: string | null | undefined) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/berita_/$slug")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      getPublishedNews({ data: { slug: params.slug } }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData?.news?.title
      ? `${loaderData.news.title} | FH UM Kendari`
      : "Berita Tidak Tersedia | FH UM Kendari";
    const description =
      loaderData?.news?.summary ||
      `Informasi berita ${params.slug} dari Fakultas Hukum UM Kendari.`;
    const image = absoluteHttpsImage(loaderData?.news?.cover_image_url);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
      ],
    };
  },
  component: NewsDetailPage,
});

function NewsDetailPage() {
  const { portal, news: initialNews, error: initialError } = Route.useLoaderData();
  const { slug } = Route.useParams();
  const [news, setNews] = useState(initialNews);
  const [error, setError] = useState(initialError);
  const fetchNewsDetail = useServerFn(getPublishedNews);

  useEffect(() => {
    setNews(initialNews);
    setError(initialError);
  }, [initialNews, initialError]);

  const refreshDetail = useCallback(async () => {
    const next = await fetchNewsDetail({ data: { slug } });
    setNews(next.news);
    setError(next.error);
  }, [fetchNewsDetail, slug]);

  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useRealtimeNews(refreshDetail, { pollIntervalMs: 15_000 });

  const shareUrl = news ? `${origin}/berita/${news.slug}` : `${origin}/berita/${slug}`;

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/berita">
            <ArrowLeft aria-hidden="true" /> Arsip berita
          </Link>
        </Button>
        {error ? (
          <div
            role="alert"
            className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground"
          >
            {error}
          </div>
        ) : news ? (
          <NewsArticle news={news} shareUrl={shareUrl} emptyBody="Isi berita belum ditambahkan." />
        ) : (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <Newspaper aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold text-foreground">Berita belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Berita ini belum diterbitkan atau alamatnya tidak ditemukan.
            </p>
          </div>
        )}
      </main>
    </PortalShell>
  );
}
