import { createFileRoute, useRouter } from "@tanstack/react-router";
import { FileText, Landmark, FileQuestion } from "lucide-react";
import { RichContent } from "@/components/rich-content";
import { getPublicPortal, getPublishedPage } from "@/lib/portal.functions";
import { isMatchingPageSlug } from "@/lib/portal-navigation";
import { getPublicHomeContent } from "@/lib/public-content.functions";
import { PublicPageShell, facultyPages } from "@/components/public-page-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

export const Route = createFileRoute("/laman/$slug")({
  loader: async ({ params }) => {
    const [portal, result, home] = await Promise.all([
      getPublicPortal(),
      getPublishedPage({ data: { slug: params.slug } }),
      getPublicHomeContent(),
    ]);
    return { portal, ...result, dean: home.home.dean_welcome[0] ?? null };
  },
  head: ({ loaderData, params }) => {
    const profile = facultyPages.find((item) => isMatchingPageSlug(item.slug, params.slug));
    const navMatch = loaderData?.portal?.navigation.find((item) =>
      isMatchingPageSlug(item.page_slug, params.slug),
    );
    const title =
      loaderData?.page?.title ?? profile?.title ?? navMatch?.label ?? `Laman ${params.slug}`;
    const description =
      loaderData?.page?.summary ||
      profile?.short ||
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
  const { portal, page, error, dean } = Route.useLoaderData();
  const { slug } = Route.useParams();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["cms_pages", "home_content_items"], pollIntervalMs: 15_000 },
  );
  const profile = facultyPages.find((item) => isMatchingPageSlug(item.slug, slug));
  const navMatch = portal.navigation.find((item) => isMatchingPageSlug(item.page_slug, slug));
  const isDeanPage = profile?.slug === "sambutan-dekan";
  const title = page?.title ?? profile?.title ?? navMatch?.label ?? "Informasi Fakultas";
  const summary = page?.summary || (isDeanPage ? dean?.subtitle : profile?.short) || "";
  const imageUrl = page?.cover_image_url || (isDeanPage ? dean?.media_url : null);
  const heroVisual = imageUrl || profile?.visual || null;
  const body = page?.body || (isDeanPage ? dean?.body : "") || "";
  const Icon = profile?.icon ?? Landmark;
  const deanHasContent = isDeanPage && Boolean(dean?.body || dean?.media_url);

  return (
    <PublicPageShell
      portal={portal}
      title={title}
      summary={summary}
      icon={Icon}
      heroVisual={heroVisual}
      currentSlug={slug}
    >
      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/25 bg-card px-5 py-6 text-sm text-muted-foreground shadow-sm"
        >
          Laman belum dapat dimuat. Silakan coba kembali.
        </div>
      ) : page || deanHasContent ? (
        <article className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          {imageUrl && (
            <div className="relative overflow-hidden bg-muted">
              <img
                key={imageUrl}
                src={imageUrl}
                alt={isDeanPage && !page ? dean?.title || title : title}
                decoding="async"
                className={
                  isDeanPage
                    ? "mx-auto h-auto max-h-[40rem] w-auto max-w-full object-contain sm:max-w-xl"
                    : "mx-auto h-auto max-h-[48rem] w-auto max-w-full object-contain"
                }
              />
              {page?.cover_image_url && (
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-campus-dark/35 to-transparent" />
              )}
            </div>
          )}
          {isDeanPage && !page && dean && (
            <div className="border-b bg-muted/35 px-6 py-5 sm:px-9">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
                Pimpinan Fakultas Hukum
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-foreground">{dean.title}</h2>
              {dean.subtitle && (
                <p className="mt-1 text-sm text-muted-foreground">{dean.subtitle}</p>
              )}
            </div>
          )}
          <div className="px-4 py-6 sm:px-6 sm:py-8 lg:px-7">
            <div className="mb-6 flex items-center gap-3">
              <span className="h-1 w-9 rounded-full bg-campus-red" />
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                Informasi Resmi Fakultas
              </span>
            </div>
            <div className="rich-content text-[0.96rem] leading-8 text-foreground sm:text-base">
              <RichContent
                body={body}
                empty={
                  <div className="flex items-center gap-3 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                    <FileText aria-hidden="true" className="size-5 text-primary" />
                    Isi laman belum ditambahkan.
                  </div>
                }
              />
            </div>
          </div>
        </article>
      ) : (
        <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
          <span className="flex size-12 items-center justify-center rounded-xl bg-campus-gold/15 text-primary">
            <FileQuestion aria-hidden="true" className="size-6" />
          </span>
          <p className="mt-5 text-xs font-bold uppercase tracking-wider text-primary">
            Konten sedang disiapkan
          </p>
          <h2 className="mt-2 text-xl font-bold text-foreground">
            Informasi resmi belum diterbitkan
          </h2>
          <p className="mt-3 max-w-none text-sm leading-7 text-muted-foreground">
            Kerangka halaman ini sudah tersedia. Pengelola Fakultas Hukum dapat melengkapi narasi,
            foto, dokumen, dan informasi resmi melalui Dashboard → Laman. Halaman akan menampilkan
            banner dan materi visual setelah konten diunggah.
          </p>
        </section>
      )}
    </PublicPageShell>
  );
}
