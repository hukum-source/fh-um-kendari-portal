import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  FileCheck2,
  FolderOpen,
  Handshake,
  Landmark,
  MapPin,
  Scale,
  Users,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatWitaDate, formatWitaDateTime } from "@/lib/portal-dates";
import type { getPublicHomeContent } from "@/lib/public-content.functions";

type HomeContentData = Awaited<ReturnType<typeof getPublicHomeContent>>;

const statistics = [
  { label: "Mahasiswa Aktif", icon: Users },
  { label: "Dosen Aktif", icon: Landmark },
  { label: "Tenaga Kependidikan", icon: Users },
  { label: "Kerja Sama", icon: Handshake },
];

const quickAccess = ["Tracer Study", "Admisi", "RPL", "Repository", "SIMAK"];

const services = [
  { label: "Pengajuan Judul Skripsi", icon: BookOpen },
  { label: "Pengajuan Cek Plagiasi", icon: FileCheck2 },
  { label: "Validasi Jurnal", icon: Scale },
];

function EmptyState({ children }: { children: string }) {
  return (
    <div className="flex min-h-24 items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
      <FolderOpen aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <p>{children}</p>
    </div>
  );
}

function SectionHeading({ eyebrow, title, id }: { eyebrow: string; title: string; id: string }) {
  return (
    <div className="mb-6">
      <p className="text-xs font-bold uppercase text-primary">{eyebrow}</p>
      <h2 id={id} className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">{title}</h2>
    </div>
  );
}

export function HomeContent({ content }: { content: HomeContentData }) {
  return (
    <main>
      {content.error && <div role="alert" className="border-b bg-soft-red px-4 py-2 text-center text-sm text-accent-foreground">{content.error}</div>}
      <section className="border-b bg-background">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-4xl">
            <p className="text-sm font-bold uppercase text-primary">Portal Fakultas Hukum</p>
            <h1 className="mt-4 text-4xl font-bold leading-tight text-foreground sm:text-5xl">
              Fakultas Hukum
              <span className="block text-primary">Universitas Muhammadiyah Kendari</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
              Informasi fakultas, program studi, agenda, dan layanan mahasiswa.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild className="portal-gradient text-primary-foreground">
                <Link to="/auth">Masuk ke portal</Link>
              </Button>
              <Button asChild variant="outline">
                <a href="#layanan">
                  Layanan Mahasiswa <ArrowRight aria-hidden="true" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="kegiatan-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="kegiatan-title" eyebrow="Kegiatan" title="Kegiatan Fakultas" />
          <EmptyState>Belum ada kegiatan yang dipublikasikan.</EmptyState>
        </div>
      </section>

      <section aria-labelledby="statistik-title" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="statistik-title" eyebrow="Fakultas dalam angka" title="Statistik Fakultas" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {statistics.map(({ label, icon: Icon }) => (
              <div key={label} className="border bg-card px-4 py-5 sm:px-5">
                <Icon aria-hidden="true" className="size-5 text-primary" />
                <h3 className="mt-4 text-sm font-semibold text-foreground">{label}</h3>
                <p className="mt-1 text-xs text-muted-foreground">Data belum tersedia</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="akses-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="akses-title" eyebrow="Tautan portal" title="Akses Cepat" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {quickAccess.map((label) => (
              <div key={label} className="border bg-card px-4 py-5">
                <p className="font-semibold text-foreground">{label}</p>
                <p className="mt-2 text-xs text-muted-foreground">Tautan belum diatur</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="Banner beranda" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <EmptyState>Belum ada banner beranda yang aktif.</EmptyState>
        </div>
      </section>

      <section id="layanan" aria-labelledby="layanan-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="layanan-title" eyebrow="Untuk mahasiswa" title="Layanan Mahasiswa" />
          <div className="grid gap-3 md:grid-cols-3">
            {services.map(({ label, icon: Icon }) => (
              <div key={label} className="flex min-h-28 items-start gap-4 border bg-card p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-soft-red text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-foreground">{label}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">Persyaratan dan formulir belum tersedia.</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="dekan-title" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="dekan-title" eyebrow="Pimpinan fakultas" title="Sambutan Dekan" />
          <EmptyState>Profil dan sambutan Dekan belum tersedia.</EmptyState>
        </div>
      </section>

      <section aria-labelledby="prodi-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="prodi-title" eyebrow="Program studi" title="Pimpinan Program Studi" />
          <div className="grid gap-3 sm:grid-cols-2">
            <EmptyState>Profil Ketua Prodi S1 belum tersedia.</EmptyState>
            <EmptyState>Profil Ketua Prodi S2 belum tersedia.</EmptyState>
          </div>
        </div>
      </section>

      <section aria-labelledby="tentang-title" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="tentang-title" eyebrow="Mengenal fakultas" title="Tentang Fakultas" />
          <EmptyState>Ringkasan dan foto fakultas belum tersedia.</EmptyState>
        </div>
      </section>

      <section aria-labelledby="berita-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="berita-title" eyebrow="Informasi terbaru" title="Berita Fakultas" />
          {content.news.length === 0 ? (
            <EmptyState>Belum ada berita yang dipublikasikan.</EmptyState>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {content.news.map((item) => (
                <article key={item.id} className="flex flex-col border bg-card">
                  {item.cover_image_url && <img src={item.cover_image_url} alt="" className="aspect-video w-full object-cover" />}
                  <div className="flex flex-1 flex-col p-5">
                    {item.published_at && <time dateTime={item.published_at} className="text-xs text-muted-foreground">{formatWitaDate(item.published_at)}</time>}
                    <h3 className="mt-2 text-lg font-semibold text-foreground"><Link to="/berita/$slug" params={{ slug: item.slug }}>{item.title}</Link></h3>
                    {item.summary && <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{item.summary}</p>}
                    <Button asChild variant="link" className="mt-3 justify-start px-0"><Link to="/berita/$slug" params={{ slug: item.slug }}>Baca berita <ArrowRight aria-hidden="true" /></Link></Button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <Button asChild variant="outline" className="mt-5"><Link to="/berita">Lihat arsip berita <ArrowRight aria-hidden="true" /></Link></Button>
        </div>
      </section>

      <section aria-labelledby="agenda-title" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="agenda-title" eyebrow="Jadwal fakultas" title="Agenda" />
          {content.agendas.length === 0 ? (
            <div className="flex items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
              <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-primary" />
              <p>Belum ada agenda mendatang.</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {content.agendas.map((item) => (
                <article key={item.id} className="border bg-card p-5">
                  <h3 className="text-lg font-semibold text-foreground"><Link to="/agenda/$slug" params={{ slug: item.slug }}>{item.title}</Link></h3>
                  <time dateTime={item.starts_at} className="mt-3 flex items-start gap-2 text-sm text-muted-foreground"><CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{formatWitaDateTime(item.starts_at)}</time>
                  {item.location && <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground"><MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{item.location}</p>}
                  <Button asChild variant="link" className="mt-2 px-0"><Link to="/agenda/$slug" params={{ slug: item.slug }}>Detail agenda</Link></Button>
                </article>
              ))}
            </div>
          )}
          <Button asChild variant="outline" className="mt-5"><Link to="/agenda">Lihat seluruh agenda <ArrowRight aria-hidden="true" /></Link></Button>
        </div>
      </section>

      <section aria-labelledby="kemitraan-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="kemitraan-title" eyebrow="Kolaborasi" title="Kemitraan" />
          <EmptyState>Belum ada mitra yang dipublikasikan.</EmptyState>
        </div>
      </section>

      <section aria-labelledby="video-title" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="video-title" eyebrow="Media fakultas" title="Video Fakultas" />
          <EmptyState>Belum ada video yang dipilih untuk ditampilkan.</EmptyState>
        </div>
      </section>
    </main>
  );
}