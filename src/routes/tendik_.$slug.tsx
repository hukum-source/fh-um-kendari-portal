import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { ArrowLeft, BriefcaseBusiness, Building2, GraduationCap, FileText } from "lucide-react";
import { ProfilePortrait } from "@/components/person-profile-card";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicTendik } from "@/lib/tendik-public.functions";
import { readTendikRecords } from "@/lib/tendik-schema";
import { TendikRecordTabs } from "@/components/tendik-record-tabs";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";
function personImage(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
export const Route = createFileRoute("/tendik_/$slug")({
  loader: async ({ params }) => {
    const [portal, person] = await Promise.all([
      getPublicPortal(),
      getPublicTendik({ data: { slug: params.slug } }),
    ]);
    if (!person) throw notFound();
    return { portal, person };
  },
  head: ({ loaderData }) => {
    const title = `${loaderData?.person.full_name ?? "Profil Tendik"} | FH UM Kendari`;
    const description =
      loaderData?.person.position ||
      "Profil tenaga kependidikan Fakultas Hukum Universitas Muhammadiyah Kendari.";
    const image = personImage(loaderData?.person.photo_url);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary" },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
      ],
    };
  },
  notFoundComponent: () => (
    <main className="mx-auto max-w-public-page px-3 py-16 sm:px-5">
      <h1 className="text-2xl font-bold">Profil tendik tidak ditemukan</h1>
      <Link to="/tendik" className="mt-4 inline-flex items-center gap-2 text-primary">
        <ArrowLeft className="size-4" />
        Direktori tendik
      </Link>
    </main>
  ),
  errorComponent: () => (
    <main className="mx-auto max-w-public-page px-3 py-16 sm:px-5">
      <h1 className="text-2xl font-bold">Profil belum dapat dimuat</h1>
      <Link to="/tendik" className="text-primary">
        Kembali ke direktori tendik
      </Link>
    </main>
  ),
  component: TendikDetail,
});
function TendikDetail() {
  const { portal, person } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["tendik_profiles", "profiles"], pollIntervalMs: 15_000 },
  );
  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-public-page px-3 py-10 sm:px-5 lg:px-5">
        <Button asChild variant="ghost" className="px-0">
          <Link to="/tendik">
            <ArrowLeft className="size-4" />
            Direktori tendik
          </Link>
        </Button>
        <div className="person-detail-header mt-8 grid gap-8 pt-8 sm:grid-cols-[240px_minmax(0,1fr)]">
          <div className="portal-reveal mx-auto self-start sm:mx-0">
            <ProfilePortrait photo={person.photo_url} name={person.full_name} detail />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase text-primary">Tenaga Kependidikan</p>
            <h1 className="mt-2 break-words text-3xl font-bold sm:text-4xl">{person.full_name}</h1>
            <dl className="mt-6 grid gap-5 sm:grid-cols-2">
              {[
                { label: "Jabatan", value: person.position, icon: BriefcaseBusiness },
                { label: "Unit kerja", value: person.unit, icon: Building2 },
                { label: "Pendidikan", value: person.education, icon: GraduationCap },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="flex gap-3">
                  <Icon className="mt-1 size-5 shrink-0 text-campus-gold" />
                  <div>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words font-medium">{value || "Belum diisi"}</dd>
                  </div>
                </div>
              ))}
            </dl>
            <section className="mt-8 border-t pt-6">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <FileText className="size-5 text-primary" />
                Biodata
              </h2>
              <p className="mt-4 whitespace-pre-wrap break-words leading-7 text-muted-foreground">
                {person.bio || "Biodata belum tersedia."}
              </p>
            </section>
          </div>
        </div>
        <div className="mt-8">
          <TendikRecordTabs records={readTendikRecords(person.career_records)} />
        </div>
      </main>
    </PortalShell>
  );
}
