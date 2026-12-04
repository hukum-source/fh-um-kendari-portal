import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Newspaper } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublishedNews } from "@/lib/public-content.functions";
import { formatWitaDate } from "@/lib/portal-dates";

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
    const [portal, result] = await Promise.all([getPublicPortal(), getPublishedNews({ data: { slug: params.slug } })]);
    return { portal, ...result };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData?.news?.title ? `${loaderData.news.title} | FH UM Kendari` : "Berita Tidak Tersedia | FH UM Kendari";
    const description = loaderData?.news?.summary || `Informasi berita ${params.slug} dari Fakultas Hukum UM Kendari.`;
    const image = absoluteHttpsImage(loaderData?.news?.cover_image_url);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image ? [{ property: "og:image", content: image }, { name: "twitter:image", content: image }] : []),
      ],
    };
  },
  component: NewsDetailPage,
});

function NewsDetailPage() {
  const { portal, news, error } = Route.useLoaderData();
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14">
        <Button asChild variant="ghost" className="mb-8 px-0"><Link to="/berita"><ArrowLeft aria-hidden="true" /> Arsip berita</Link></Button>
        {error ? (
          <div role="alert" className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground">{error}</div>
        ) : news ? (
          <article>
            <p className="text-xs font-bold uppercase text-primary">Berita Fakultas</p>
            <h1 className="mt-3 text-3xl font-bold leading-tight text-foreground sm:text-4xl">{news.title}</h1>
            {news.published_at && <time dateTime={news.published_at} className="mt-4 block text-sm text-muted-foreground">{formatWitaDate(news.published_at)}</time>}
            {news.cover_image_url && <img src={news.cover_image_url} alt="" className="mt-8 max-h-[32rem] w-full object-cover" />}
            {news.summary && <p className="mt-8 text-lg leading-8 text-muted-foreground">{news.summary}</p>}
            <div className="mt-8 border-t pt-6 text-base leading-8 text-foreground">
              {news.body ? news.body.split(/\n{2,}/).map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 20)}`} className="mb-5 whitespace-pre-wrap">{paragraph}</p>
              )) : <p className="text-muted-foreground">Isi berita belum ditambahkan.</p>}
            </div>
          </article>
        ) : (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <Newspaper aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold text-foreground">Berita belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">Berita ini belum diterbitkan atau alamatnya tidak ditemukan.</p>
          </div>
        )}
      </main>
    </PortalShell>
  );
}
