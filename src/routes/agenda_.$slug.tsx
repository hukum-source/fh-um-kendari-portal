import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublishedAgenda } from "@/lib/public-content.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

export const Route = createFileRoute("/agenda_/$slug")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      getPublishedAgenda({ data: { slug: params.slug } }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData }) => {
    const title = loaderData?.agenda?.title
      ? `${loaderData.agenda.title} | Agenda FH UM Kendari`
      : "Agenda Tidak Tersedia | FH UM Kendari";
    const description =
      loaderData?.agenda?.description.slice(0, 300) ||
      "Detail agenda Fakultas Hukum Universitas Muhammadiyah Kendari.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: AgendaDetailPage,
});

function AgendaDetailPage() {
  const { portal, agenda, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["agendas"], pollIntervalMs: 15_000 },
  );
  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-public-page px-3 py-10 sm:px-5 sm:py-14">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/agenda">
            <ArrowLeft aria-hidden="true" /> Daftar agenda
          </Link>
        </Button>
        {error ? (
          <div
            role="alert"
            className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground"
          >
            {error}
          </div>
        ) : agenda ? (
          <article>
            <p className="text-xs font-bold uppercase text-primary">Agenda Fakultas</p>
            <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">{agenda.title}</h1>
            <div className="mt-6 grid gap-3 border-y py-5 text-sm text-muted-foreground">
              <p className="flex items-start gap-3">
                <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                <span>
                  <time dateTime={agenda.starts_at}>{formatWitaDateTime(agenda.starts_at)}</time>
                  {agenda.ends_at && (
                    <>
                      {" "}
                      sampai{" "}
                      <time dateTime={agenda.ends_at}>{formatWitaDateTime(agenda.ends_at)}</time>
                    </>
                  )}
                </span>
              </p>
              {agenda.location && (
                <p className="flex items-start gap-3">
                  <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                  {agenda.location}
                </p>
              )}
            </div>
            <div className="mt-8 text-base leading-8 text-foreground">
              {agenda.description ? (
                agenda.description.split(/\n{2,}/).map((paragraph, index) => (
                  <p
                    key={`${index}-${paragraph.slice(0, 20)}`}
                    className="mb-5 whitespace-pre-wrap"
                  >
                    {paragraph}
                  </p>
                ))
              ) : (
                <p className="text-muted-foreground">Deskripsi agenda belum ditambahkan.</p>
              )}
            </div>
          </article>
        ) : (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <CalendarDays aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold text-foreground">Agenda belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Agenda ini belum diterbitkan atau alamatnya tidak ditemukan.
            </p>
          </div>
        )}
      </main>
    </PortalShell>
  );
}
