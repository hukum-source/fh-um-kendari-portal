import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BriefcaseBusiness, GraduationCap, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicTendik } from "@/lib/tendik-public.functions";

export const Route = createFileRoute("/tendik_/$userId")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      getPublicTendik({ data: { userId: params.userId } }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData }) => {
    const title = loaderData?.tendik
      ? `${loaderData.tendik.full_name} | Tenaga Kependidikan FH UM Kendari`
      : "Profil Tenaga Kependidikan | FH UM Kendari";
    return {
      meta: [
        { title },
        { name: "description", content: loaderData?.tendik?.bio || "Profil tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari." },
        { property: "og:title", content: title },
        { property: "og:type", content: "profile" },
      ],
    };
  },
  component: TendikDetailPage,
});

function TendikDetailPage() {
  const { portal, tendik, error } = Route.useLoaderData();

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/tendik"><ArrowLeft aria-hidden="true" /> Direktori tenaga kependidikan</Link>
        </Button>

        {error && (
          <div role="alert" className="mb-6 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground">
            {error}
          </div>
        )}

        {!tendik ? (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <BriefcaseBusiness aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold">Profil tenaga kependidikan belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Profil ini tidak ditemukan atau akun tersebut tidak terdaftar sebagai tenaga kependidikan.
            </p>
          </div>
        ) : (
          <article className="overflow-hidden rounded-lg border bg-card">
            <header className="grid gap-6 p-6 sm:grid-cols-[12rem_minmax(0,1fr)] sm:p-8">
              {tendik.photo_url ? (
                <img src={tendik.photo_url} alt={`Foto ${tendik.full_name}`} className="aspect-[4/5] w-full max-w-48 rounded-sm bg-muted object-cover" />
              ) : (
                <span className="flex aspect-[4/5] w-full max-w-48 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                  <UserRound aria-hidden="true" className="size-16" />
                </span>
              )}
              <div className="self-center">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary">
                  <BriefcaseBusiness aria-hidden="true" className="size-4" />
                  Tenaga Kependidikan
                </p>
                <h1 className="mt-3 text-3xl font-bold leading-tight text-foreground sm:text-4xl">{tendik.full_name}</h1>
                {tendik.username && <p className="mt-2 text-sm text-muted-foreground">@{tendik.username}</p>}
                {tendik.program && (
                  <div className="mt-5 flex items-start gap-2 text-sm text-muted-foreground">
                    <GraduationCap aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>{tendik.program.degree} {tendik.program.name}</span>
                  </div>
                )}
              </div>
            </header>
            <section className="border-t px-6 py-7 sm:px-8">
              <h2 className="text-lg font-semibold text-foreground">Tentang</h2>
              {tendik.bio ? (
                <p className="mt-3 max-w-4xl whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{tendik.bio}</p>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">Belum ada informasi biografi yang ditambahkan.</p>
              )}
            </section>
          </article>
        )}
      </main>
    </PortalShell>
  );
}
