import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal, getPublishedPage } from "@/lib/portal.functions";

export const Route = createFileRoute("/laman/$slug")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      getPublishedPage({ data: { slug: params.slug } }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData?.page?.title ?? `Laman ${params.slug}`;
    const description =
      loaderData?.page?.summary ||
      `Informasi ${title} pada Portal Fakultas Hukum Universitas Muhammadiyah Kendari.`;
    return {
      meta: [
        { title: `${title} | FH UM Kendari` },
        { name: "description", content: description },
        { property: "og:title", content: `${title} | FH UM Kendari` },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: PublicPage,
});

function PublicPage() {
  const { portal, page, error } = Route.useLoaderData();

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" /> Beranda
          </Link>
        </Button>
        {error ? (
          <div role="alert" className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground">
            Laman belum dapat dimuat. Silakan coba kembali.
          </div>
        ) : page ? (
          <article>
            <p className="text-xs font-bold uppercase text-primary">Fakultas Hukum UM Kendari</p>
            <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">{page.title}</h1>
            {page.summary && <p className="mt-4 text-lg leading-7 text-muted-foreground">{page.summary}</p>}
            <div className="mt-8 border-t pt-6 text-base leading-8 text-foreground">
              {page.body ? (
                page.body.split(/\n{2,}/).map((paragraph, index) => (
                  <p key={`${index}-${paragraph.slice(0, 20)}`} className="mb-5 whitespace-pre-wrap">
                    {paragraph}
                  </p>
                ))
              ) : (
                <div className="flex items-center gap-3 text-muted-foreground">
                  <FileText aria-hidden="true" className="size-5 text-primary" />
                  <span>Isi laman belum ditambahkan.</span>
                </div>
              )}
            </div>
          </article>
        ) : (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <p className="text-xs font-bold uppercase text-primary">Belum diterbitkan</p>
            <h1 className="mt-3 text-2xl font-bold text-foreground">Laman belum tersedia</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Laman ini belum diterbitkan oleh pengelola Fakultas Hukum.
            </p>
          </div>
        )}
      </main>
    </PortalShell>
  );
}