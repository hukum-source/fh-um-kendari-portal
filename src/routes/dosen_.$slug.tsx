import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  BookMarked,
  BookOpen,
  ExternalLink,
  FileBadge,
  FlaskConical,
  GraduationCap,
  HandHeart,
  IdCard,
  Lightbulb,
  NotebookPen,
  Newspaper,
  Scale,
  Search,
  UserRound,
  type LucideIcon,
} from "lucide-react";

const categoryIcons: Record<string, LucideIcon> = {
  research: FlaskConical,
  community_service: HandHeart,
  books: BookOpen,
  journals: Newspaper,
  awards: Award,
  certifications: FileBadge,
  intellectual_property: Lightbulb,
  external_education: GraduationCap,
};
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ProfilePortrait } from "@/components/person-profile-card";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicLecturer } from "@/lib/lecturer-public.functions";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";
import {
  entryDetails,
  getLecturerCategory,
  lecturerCategories,
  type LecturerCategory,
} from "@/lib/lecturer";

type LecturerResult = Awaited<ReturnType<typeof getPublicLecturer>>;
type Entry = LecturerResult["entries"][number];

function absoluteHttpsImage(value: string | null | undefined) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/dosen_/$slug")({
  loader: async ({ params }) => {
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      getPublicLecturer({ data: { slug: params.slug } }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData, params }) => {
    const title = loaderData?.lecturer
      ? `${loaderData.lecturer.full_name} | Dosen FH UM Kendari`
      : "Profil Dosen Tidak Tersedia | FH UM Kendari";
    const description =
      loaderData?.lecturer?.expertise ||
      `Profil akademik ${params.slug} pada Fakultas Hukum UM Kendari.`;
    const image = absoluteHttpsImage(loaderData?.lecturer?.photo_url);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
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
  component: LecturerDetailPage,
});

function AcademicTable({ category, entries }: { category: LecturerCategory; entries: Entry[] }) {
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const definition = getLecturerCategory(category);
  const years = Array.from(
    new Set(entries.map((entry) => entry.year).filter((value): value is number => value !== null)),
  ).sort((a, b) => b - a);
  const query = search.trim().toLowerCase();
  const filtered = entries.filter((entry) => {
    const details = Object.values(entryDetails(entry.details)).join(" ");
    return (
      (!query || `${entry.title} ${details}`.toLowerCase().includes(query)) &&
      (!year || entry.year === Number(year))
    );
  });
  const visibleFields = definition.fields.filter((field) =>
    entries.some((entry) => entryDetails(entry.details)[field.key]),
  );

  if (entries.length === 0)
    return (
      <p className="mt-5 border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-sm text-muted-foreground">
        Belum ada data {definition.label} yang dipublikasikan.
      </p>
    );
  return (
    <div className="mt-5">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
          />
          <Input
            aria-label={`Cari ${definition.label}`}
            className="rounded-full pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Cari ${definition.label.toLowerCase()}`}
          />
        </div>
        <select
          aria-label={`Filter tahun ${definition.label}`}
          className="h-9 rounded-full border border-input bg-background px-4 text-sm"
          value={year}
          onChange={(event) => setYear(event.target.value)}
        >
          <option value="">Semua tahun</option>
          {years.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>
      {filtered.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Tidak ada entri yang sesuai.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="portal-gradient [&_th]:h-12 [&_th]:text-xs [&_th]:font-bold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-primary-foreground">
                <TableRow className="border-0 hover:bg-transparent">
                  <TableHead className="w-12 text-center">No</TableHead>
                  <TableHead className="min-w-56">{definition.titleLabel}</TableHead>
                  <TableHead>Tahun</TableHead>
                  {visibleFields.map((field) => (
                    <TableHead key={field.key} className="min-w-36">
                      {field.label}
                    </TableHead>
                  ))}
                  <TableHead>Tautan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((entry, index) => {
                  const details = entryDetails(entry.details);
                  return (
                    <TableRow
                      key={entry.id}
                      className="align-top transition-colors odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10"
                    >
                      <TableCell className="py-4 text-center text-xs font-bold text-muted-foreground">
                        {index + 1}
                      </TableCell>
                      <TableCell className="py-4 font-semibold leading-6 text-foreground">
                        {entry.title}
                      </TableCell>
                      <TableCell className="py-4">
                        {entry.year ? (
                          <span className="inline-flex rounded-full bg-campus-gold/20 px-2.5 py-0.5 text-xs font-bold text-foreground">
                            {entry.year}
                          </span>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                      {visibleFields.map((field) => (
                        <TableCell key={field.key} className="py-4 text-muted-foreground">
                          {details[field.key] || "-"}
                        </TableCell>
                      ))}
                      <TableCell className="py-4">
                        {entry.public_url ? (
                          <a
                            className="inline-flex items-center gap-1 rounded-full border border-primary/30 px-3 py-1 text-xs font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                            href={entry.public_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Buka <ExternalLink aria-hidden="true" className="size-3.5" />
                          </a>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

function LecturerDetailPage() {
  const { portal, lecturer, entries, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    {
      tables: ["lecturer_profiles", "lecturer_academic_entries", "profiles"],
      pollIntervalMs: 15_000,
    },
  );
  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-public-page px-3 py-10 sm:px-5 sm:py-14 lg:px-5">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/dosen">
            <ArrowLeft aria-hidden="true" /> Direktori dosen
          </Link>
        </Button>
        {error && (
          <div
            role="alert"
            className="mb-6 border-l-2 border-destructive bg-muted px-5 py-4 text-sm text-muted-foreground"
          >
            {error}
          </div>
        )}
        {!lecturer ? (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6">
            <UserRound aria-hidden="true" className="size-6 text-primary" />
            <h1 className="mt-3 text-2xl font-bold">Profil dosen belum tersedia</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Profil ini belum diterbitkan, tidak aktif, atau alamatnya tidak ditemukan.
            </p>
          </div>
        ) : (
          <>
            <header className="person-detail-header grid gap-8 border-b pb-8 pt-8 sm:grid-cols-[240px_minmax(0,1fr)]">
              <div className="portal-reveal mx-auto self-start sm:mx-0">
                <ProfilePortrait photo={lecturer.photo_url} name={lecturer.full_name} detail />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-primary">
                  <BadgeCheck aria-hidden="true" className="size-4 text-campus-gold" />
                  Profil Dosen
                </p>
                <h1 className="mt-2 break-words text-3xl font-bold leading-tight text-foreground sm:text-4xl">
                  {lecturer.full_name}
                </h1>
                {lecturer.academic_rank && (
                  <p className="mt-2 text-lg text-muted-foreground">{lecturer.academic_rank}</p>
                )}
                <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                  {lecturer.program && (
                    <div>
                      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <GraduationCap aria-hidden="true" className="size-3.5 text-primary" />
                        Program studi
                      </dt>
                      <dd className="mt-1 font-medium">
                        {lecturer.program.degree} {lecturer.program.name}
                      </dd>
                    </div>
                  )}
                  {lecturer.nidn && (
                    <div>
                      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <IdCard aria-hidden="true" className="size-3.5 text-primary" />
                        NIDN
                      </dt>
                      <dd className="mt-1 font-medium">{lecturer.nidn}</dd>
                    </div>
                  )}
                  {lecturer.expertise && (
                    <div className="sm:col-span-2">
                      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Scale aria-hidden="true" className="size-3.5 text-primary" />
                        Bidang keahlian
                      </dt>
                      <dd className="mt-1 font-medium">{lecturer.expertise}</dd>
                    </div>
                  )}
                </dl>
                <div className="mt-5 flex flex-wrap gap-2">
                  {(
                    [
                      [lecturer.scopus_url, "Scopus"],
                      [lecturer.google_scholar_url, "Google Scholar"],
                      [lecturer.sinta_url, "SINTA"],
                      [lecturer.orcid_url, "ORCID"],
                    ] as const
                  ).map(([url, label]) =>
                    url ? (
                      <Button key={label} asChild size="sm" variant="outline">
                        <a href={url} target="_blank" rel="noreferrer">
                          {label} <ExternalLink aria-hidden="true" />
                        </a>
                      </Button>
                    ) : null,
                  )}
                </div>
              </div>
            </header>
            {lecturer.biography && (
              <section className="border-b py-8">
                <h2 className="flex items-center gap-2 text-xl font-semibold">
                  <NotebookPen aria-hidden="true" className="size-5 text-primary" />
                  Biografi
                </h2>
                <p className="mt-3 max-w-5xl whitespace-pre-wrap leading-7 text-muted-foreground">
                  {lecturer.biography}
                </p>
              </section>
            )}
            <section className="py-8" aria-labelledby="academic-record-title">
              <h2 id="academic-record-title" className="flex items-center gap-2 text-2xl font-bold">
                <BookMarked aria-hidden="true" className="size-6 text-primary" />
                Rekam Jejak Akademik
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Entri terbaru ditampilkan lebih dahulu. Geser deretan tab pada layar ponsel.
              </p>
              <Tabs defaultValue="research" className="mt-5">
                <div className="overflow-x-auto pb-1">
                  <TabsList className="h-auto w-max justify-start gap-2 rounded-2xl border bg-muted/50 p-1.5">
                    {lecturerCategories.map((category) => (
                      <TabsTrigger
                        key={category.key}
                        value={category.key}
                        className="gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-muted-foreground transition-all hover:bg-background hover:text-primary data-[state=active]:bg-(image:--brand-gradient) data-[state=active]:text-primary-foreground data-[state=active]:shadow-md"
                      >
                        {(() => {
                          const Icon = categoryIcons[category.key] ?? BookOpen;
                          return <Icon aria-hidden="true" className="size-4 text-campus-gold" />;
                        })()}
                        {category.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
                {lecturerCategories.map((category) => (
                  <TabsContent key={category.key} value={category.key}>
                    <AcademicTable
                      category={category.key}
                      entries={entries.filter((entry) => entry.category === category.key)}
                    />
                  </TabsContent>
                ))}
              </Tabs>
            </section>
          </>
        )}
      </main>
    </PortalShell>
  );
}
