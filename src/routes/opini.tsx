import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublishedOpinions } from "@/lib/opinion-public.functions";
import { formatWitaDate } from "@/lib/portal-dates";

export const Route = createFileRoute("/opini")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublishedOpinions()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Opini & Artikel | FH UM Kendari" },
      { name: "description", content: "Pemikiran, analisis, dan artikel dari sivitas akademika Fakultas Hukum Universitas Muhammadiyah Kendari." },
      { property: "og:title", content: "Opini & Artikel | FH UM Kendari" },
      { property: "og:description", content: "Pemikiran dan analisis dari Fakultas Hukum UM Kendari." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OpinionArchivePage,
});

function OpinionArchivePage() {
  const { portal, opinions, error } = Route.useLoaderData();
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0"><Link to="/"><ArrowLeft aria-hidden="true" /> Beranda</Link></Button>
        <div className="h-1 w-12 bg-primary" />
        <p className="mt-5 text-xs font-bold uppercase tracking-wider text-primary">Pemikiran dan analisis</p>
        <h1 className="mt-2 text-3xl font-bold text-foreground sm:text-4xl">Opini & Artikel</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">Artikel yang telah diterbitkan oleh pengelola Fakultas Hukum UM Kendari.</p>
        {error && <div role="alert" className="mt-8 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground">{error}</div>}
        {!error && opinions.length === 0 && <div className="mt-8 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-muted-foreground">Belum ada opini atau artikel yang dipublikasikan.</div>}
        <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {opinions.map((item) => (
            <article key={item.id} className="portal-card flex flex-col bg-card p-6">
              <span className="flex size-11 items-center justify-center rounded-lg bg-soft-red text-primary"><Quote aria-hidden="true" className="size-5" /></span>
              {item.published_at && <time dateTime={item.published_at} className="mt-5 text-xs text-muted-foreground">{formatWitaDate(item.published_at)}</time>}
              <h2 className="mt-2 text-xl font-semibold leading-7 text-foreground"><Link to="/opini/$slug" params={{ slug: item.slug }}>{item.title}</Link></h2>
              <p className="mt-3 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{item.summary || "Ringkasan belum ditambahkan."}</p>
              <div className="mt-6 border-t pt-4">
                <p className="text-sm font-semibold text-foreground">{item.author_name}</p>
                {item.author_role && <p className="mt-1 text-xs text-muted-foreground">{item.author_role}</p>}
              </div>
              <Button asChild variant="link" className="mt-3 justify-start px-0"><Link to="/opini/$slug" params={{ slug: item.slug }}>Baca artikel <ArrowRight aria-hidden="true" /></Link></Button>
            </article>
          ))}
        </div>
      </main>
    </PortalShell>
  );
}
