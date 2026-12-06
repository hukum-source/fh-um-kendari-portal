import { Link } from "@tanstack/react-router";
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
  Handshake,
  Users,
  CalendarDays,
  Newspaper,
} from "lucide-react";
import type { ReactNode } from "react";
import type { PortalSettings } from "@/lib/portal.functions";
import { PortalShell } from "@/components/portal-shell";

export const facultyPages = [
  {
    slug: "sejarah",
    title: "Sejarah Fakultas",
    short: "Perjalanan dan tonggak perkembangan Fakultas Hukum.",
    icon: History,
    visual:
      "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1920&q=95",
  },
  {
    slug: "visi-misi",
    title: "Visi dan Misi",
    short: "Arah, cita-cita, dan komitmen pengembangan fakultas.",
    icon: Target,
    visual:
      "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1920&q=95",
  },
  {
    slug: "struktur-organisasi",
    title: "Struktur Organisasi",
    short: "Tata kelola dan unsur pimpinan fakultas.",
    icon: GitBranch,
    visual:
      "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1920&q=95",
  },
  {
    slug: "sambutan-dekan",
    title: "Sambutan Dekan",
    short: "Pesan dan arah kepemimpinan Fakultas Hukum.",
    icon: MessageSquareQuote,
    visual:
      "https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1920&q=95",
  },
  {
    slug: "profil-prodi-s1",
    title: "Profil Prodi S1 Ilmu Hukum",
    short: "Informasi program sarjana Ilmu Hukum.",
    icon: GraduationCap,
    visual:
      "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1920&q=95",
  },
  {
    slug: "profil-prodi-s2",
    title: "Profil Prodi S2 Magister Hukum",
    short: "Informasi program magister Hukum.",
    icon: BookOpenCheck,
    visual:
      "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=1920&q=95",
  },
] as const;

export const publicDirectoryNav = [
  { title: "Direktori Dosen", to: "/dosen", icon: Users },
  { title: "Direktori Tendik", to: "/tendik", icon: Users },
  { title: "Mitra Kerja Sama", to: "/mitra", icon: Handshake },
  { title: "Berita & Pengumuman", to: "/berita", icon: Newspaper },
  { title: "Agenda Fakultas", to: "/agenda", icon: CalendarDays },
] as const;

export function PublicPageShell({
  portal,
  title,
  summary,
  icon: Icon = Landmark,
  heroVisual,
  children,
  currentSlug,
}: {
  portal: PortalSettings;
  title: string;
  summary?: string;
  icon?: typeof Landmark;
  heroVisual?: string | null;
  children: ReactNode;
  currentSlug?: string;
}) {
  const defaultVisual =
    "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1920&q=95";
  const visual = heroVisual || defaultVisual;

  return (
    <PortalShell portal={portal} wideContainer>
      <main className="min-h-[65vh] bg-muted/25 pb-16">
        <section className="relative isolate overflow-hidden bg-campus-dark text-campus-dark-foreground">
          {visual ? (
            <img
              src={visual}
              alt=""
              className="absolute inset-0 -z-20 size-full object-cover object-center"
            />
          ) : null}
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-campus-dark via-campus-dark/90 to-campus-dark/65" />
          <div className="absolute -right-24 -top-32 -z-10 size-[28rem] rounded-full border border-campus-gold/20" />
          <div className="mx-auto max-w-public-page px-3 py-14 sm:px-5 sm:py-20 lg:px-5">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-campus-dark-foreground/65 transition-colors hover:text-campus-gold"
            >
              <ArrowLeft aria-hidden="true" className="size-4" /> Beranda
            </Link>
            <div className="mt-9 max-w-none">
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
                <p className="mt-5 max-w-6xl text-sm leading-7 text-campus-dark-foreground/75 sm:text-base">
                  {summary}
                </p>
              )}
              <div className="mt-7 h-1 w-16 rounded-full bg-campus-red" />
            </div>
          </div>
        </section>

        <div className="mx-auto grid max-w-public-page gap-5 px-3 pt-8 sm:px-5 lg:grid-cols-[minmax(0,1fr)_14.5rem] lg:px-5 lg:pt-10">
          <div className="min-w-0">{children}</div>

          <aside className="grid content-start gap-5">
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                Jelajahi
              </p>
              <h2 className="mt-2 text-base font-extrabold text-foreground">Profil Fakultas</h2>
              <nav aria-label="Halaman profil fakultas" className="mt-4 grid gap-1">
                {facultyPages.map((item) => {
                  const ItemIcon = item.icon;
                  const active = item.slug === currentSlug;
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

              <hr className="my-4 border-border" />
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                Direktori & Layanan
              </p>
              <nav aria-label="Direktori dan layanan" className="mt-3 grid gap-1">
                {publicDirectoryNav.map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
