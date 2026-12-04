import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublishedOpinion } from "@/lib/opinion-public.functions";
import { formatWitaDate } from "@/lib/portal-dates";

function absoluteHttpsImage(value: string | null | undefined) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/opini_/$slug")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([getPublicPortal(), getPublishedOpinion({ data: { slug: params.slug } })]);
    return { portal, ...result };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData?.opinion?.title ? `${loaderData.opinion.title} | FH UM Kendari` : "Artikel Tidak Tersedia | FH UM Kendari";
    const description = loaderData?.opinion?.summary || `Opini dan artikel ${params.slug} dari Fakultas Hukum UM Kendari.`;
    const image = absoluteHttpsImage(loaderData?.opinion?.cover_image_url);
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
  component: OpinionDetailPage,
});

function OpinionDetailPage() {
  const { portal, opinion, error } = Route.useLoaderData();
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Button asChild variant="ghost" className="mb-8 px-0"><Link to="/opini"><ArrowLeft aria-hidden="true" /> Opini & Artikel</Link></Button>
        {error ? (
          <div role="alert" className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground">{error}</div>
        ) : opinion ? (
          <article>
            <Quote aria-hidden="true" className="size-9 text-primary" />
            <p className="mt-4 text-xs font-bold uppercase tracking-wider text-primary">Opini & Artikel</p>
            <h1 className="mt-3 text-3xl font-bold leading-tight text-foreground sm:text-4xl">{opinion.title}</h1>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{opinion.author_name}</span>
              {opinion.author_role && <span>{opinion.author_role}</span>}
              {opinion.published_at && <time dateTime={opinion.published_at}>{formatWitaDate(opinion.published_at)}</time>}
            </div>
            {opinion.cover_image_url && <img src={opinion.cover_image_url} alt="" className="mt-8 max-h-[32rem] w-full rounded-xl object-cover" />}
            {opinion.summary && <p className="mt-8 text-lg leading-8 text-muted-foreground">{opinion.summary}</p>}
            <div className="mt-8 border-t pt-6 text-base leading-8 text-foreground">
              {opinion.body ? opinion.body.split(/\n{2,}/).map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 20)}`} className="mb-5 whitespace-pre-wrap">{paragraph}</p>
              )) : <p className="text-muted-foreground">Isi artikel belum ditambahkan.</p>}
            </div>
          </article>
        ) : (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <Quote aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold text-foreground">Artikel belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">Artikel ini belum diterbitkan atau alamatnya tidak ditemukan.</p>
          </div>
        )}
      </main>
    </PortalShell>
  );
}
