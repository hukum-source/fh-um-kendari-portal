import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  FileText,
  GitBranch,
  GraduationCap,
  History,
  Landmark,
  MessageSquareQuote,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichContent } from "@/components/rich-content";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal, getPublishedPage } from "@/lib/portal.functions";
import { getPublicHomeContent } from "@/lib/public-content.functions";

const facultyPages = [
  {
    slug: "sejarah",
    title: "Sejarah Fakultas",
    short: "Perjalanan dan tonggak perkembangan Fakultas Hukum.",
    icon: History,
    visual:
      "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1800&q=85",
  },
  {
    slug: "visi-misi",
    title: "Visi dan Misi",
    short: "Arah, cita-cita, dan komitmen pengembangan fakultas.",
    icon: Target,
    visual:
      "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1800&q=85",
  },
  {
    slug: "struktur-organisasi",
    title: "Struktur Organisasi",
    short: "Tata kelola dan unsur pimpinan fakultas.",
    icon: GitBranch,
    visual:
      "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1800&q=85",
  },
  {
    slug: "sambutan-dekan",
    title: "Sambutan Dekan",
    short: "Pesan dan arah kepemimpinan Fakultas Hukum.",
    icon: MessageSquareQuote,
    visual:
      "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1800&q=85",
  },
  {
    slug: "profil-prodi-s1",
    title: "Profil Prodi S1 Ilmu Hukum",
    short: "Informasi program sarjana Ilmu Hukum.",
    icon: GraduationCap,
    visual:
      "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1800&q=85",
  },
  {
    slug: "profil-prodi-s2",
    title: "Profil Prodi S2 Magister Hukum",
    short: "Informasi program magister Hukum.",
    icon: BookOpenCheck,
    visual:
      "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=1800&q=85",
  },
] as const;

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
    const profile = facultyPages.find((item) => item.slug === params.slug);
    const title = loaderData?.page?.title ?? profile?.title ?? `Laman ${params.slug}`;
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
  const profile = facultyPages.find((item) => item.slug === slug);
  const isDeanPage = profile?.slug === "sambutan-dekan";
  const title = page?.title ?? profile?.title ?? "Informasi Fakultas";
  const summary = page?.summary || (isDeanPage ? dean?.subtitle : profile?.short) || "";
  const imageUrl = page?.cover_image_url || (isDeanPage ? dean?.media_url : null);
  const heroVisual = imageUrl || profile?.visual || null;
  const body = page?.body || (isDeanPage ? dean?.body : "") || "";
  const Icon = profile?.icon ?? Landmark;
  const deanHasContent = isDeanPage && Boolean(dean?.body || dean?.media_url);

  return (
    <PortalShell portal={portal}>
      <main className="min-h-[65vh] bg-muted/25 pb-16">
        <section className="relative isolate overflow-hidden bg-campus-dark text-campus-dark-foreground">
          {heroVisual ? (
            <img
              src={heroVisual}
              alt=""
              className="absolute inset-0 -z-20 size-full object-cover object-center"
            />
          ) : null}
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-campus-dark via-campus-dark/90 to-campus-dark/65" />
          <div className="absolute -right-24 -top-32 -z-10 size-[28rem] rounded-full border border-campus-gold/20" />
          <div className="mx-auto max-w-portal px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-campus-dark-foreground/65 transition-colors hover:text-campus-gold"
            >
              <ArrowLeft aria-hidden="true" className="size-4" /> Beranda
            </Link>
            <div className="mt-9 max-w-3xl">
              <div className="mb-5 flex size-12 items-center justify-center rounded-2xl border border-campus-gold/35 bg-campus-gold/10 text-campus-gold">
                <Icon aria-hidden="true" className="size-6" />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-campus-gold">
                Fakultas Hukum · Universitas Muhammadiyah Kendari
              </p>
              <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                {title}
              </h1>
              {summary && (
                <p className="mt-5 max-w-2xl text-sm leading-7 text-campus-dark-foreground/75 sm:text-base">
                  {summary}
                </p>
              )}
              <div className="mt-7 h-1 w-16 rounded-full bg-campus-red" />
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-portal gap-8 px-4 pt-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:px-8 lg:pt-12">
          <div className="min-w-0">
            {error ? (
              <div
                role="alert"
                className="rounded-2xl border border-destructive/20 bg-card px-5 py-6 text-sm text-muted-foreground"
              >
                Laman belum dapat dimuat. Silakan coba kembali.
              </div>
            ) : page || deanHasContent ? (
              <article className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                {imageUrl && (
                  <div className="relative overflow-hidden bg-muted">
                    <img
                      src={imageUrl}
                      alt={isDeanPage && !page ? dean?.title || title : title}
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
                <div className="px-5 py-7 sm:px-9 sm:py-10 lg:px-12">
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
              <section className="rounded-2xl border bg-card p-7 shadow-sm sm:p-10">
                <span className="flex size-12 items-center justify-center rounded-xl bg-campus-gold/15 text-primary">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <p className="mt-5 text-xs font-bold uppercase tracking-wider text-primary">
                  Konten sedang disiapkan
                </p>
                <h2 className="mt-2 text-xl font-bold text-foreground">
                  Informasi resmi belum diterbitkan
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">
                  Kerangka halaman ini sudah tersedia. Pengelola Fakultas Hukum dapat melengkapi
                  narasi, foto, dokumen, dan informasi resmi melalui Dashboard → Laman. Halaman akan
                  menampilkan banner dan materi visual setelah foto sampul diunggah.
                </p>
              </section>
            )}
          </div>

          <aside className="grid content-start gap-5">
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                Jelajahi
              </p>
              <h2 className="mt-2 text-base font-extrabold text-foreground">Profil Fakultas</h2>
              <nav aria-label="Halaman profil fakultas" className="mt-4 grid gap-1">
                {facultyPages.map((item) => {
                  const ItemIcon = item.icon;
                  const active = item.slug === slug;
                  return (
                    <Link
                      key={item.slug}
                      to="/laman/$slug"
                      params={{ slug: item.slug }}
                      className={`flex items-start gap-3 rounded-xl px-3 py-3 text-sm transition-colors ${active ? "bg-primary/8 font-semibold text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                    >
                      <ItemIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <span>{item.title}</span>
                    </Link>
                  );
                })}
              </nav>
            </section>
            <section className="overflow-hidden rounded-2xl bg-campus-dark p-5 text-campus-dark-foreground">
              <span className="flex size-10 items-center justify-center rounded-xl bg-campus-gold/15 text-campus-gold">
                <BookOpen aria-hidden="true" className="size-5" />
              </span>
              <h2 className="mt-4 text-sm font-bold">Fakultas Hukum UM Kendari</h2>
              <p className="mt-2 text-xs leading-6 text-campus-dark-foreground/65">
                Membangun lingkungan akademik hukum yang unggul, berintegritas, dan berkemajuan.
              </p>
              <Link
                to="/"
                className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-campus-gold hover:underline"
              >
                Kembali ke beranda <ArrowLeft aria-hidden="true" className="size-3 rotate-180" />
              </Link>
            </section>
          </aside>
        </div>
      </main>
    </PortalShell>
  );
}
