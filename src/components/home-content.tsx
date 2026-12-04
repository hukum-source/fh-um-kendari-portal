import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  MapPin,
  Scale,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatWitaDate, formatWitaDateTime } from "@/lib/portal-dates";
import { toYoutubeEmbedUrl, type HomeSection } from "@/lib/home-content";
import type { getPublicHomeContent } from "@/lib/public-content.functions";

type HomeContentData = Awaited<ReturnType<typeof getPublicHomeContent>>;
type HomeItem = HomeContentData["home"][HomeSection][number];
type Banner = HomeContentData["banners"][number];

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

function Section({ id, eyebrow, title, muted = false, children }: { id: string; eyebrow: string; title: string; muted?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className={`border-b ${muted ? "bg-muted/30" : ""}`}>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <SectionHeading id={`${id}-title`} eyebrow={eyebrow} title={title} />
        {children}
      </div>
    </section>
  );
}

function ContentLink({ item, children }: { item: Pick<HomeItem, "link_url">; children: ReactNode }) {
  if (!item.link_url) return <>{children}</>;
  const external = !item.link_url.startsWith("/");
  return <a href={item.link_url} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined}>{children}</a>;
}

function HeroSlider({ items }: { items: HomeItem[] }) {
  const [active, setActive] = useState(0);
  const current = items[active] ?? items[0];
  useEffect(() => {
    if (items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive((index) => (index + 1) % items.length), 7000);
    return () => window.clearInterval(timer);
  }, [items.length]);

  if (!current) {
    return (
      <section className="border-b bg-background">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <p className="text-sm font-bold uppercase text-primary">Portal Fakultas Hukum</p>
          <h1 className="mt-4 max-w-4xl text-4xl font-bold leading-tight text-foreground sm:text-5xl">Fakultas Hukum<span className="block text-primary">Universitas Muhammadiyah Kendari</span></h1>
          <p className="mt-5 max-w-2xl leading-7 text-muted-foreground">Informasi fakultas, program studi, agenda, dan layanan mahasiswa.</p>
          <Button asChild className="portal-gradient mt-7 text-primary-foreground"><Link to="/auth">Masuk ke portal</Link></Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-roledescription="carousel" aria-label="Sorotan fakultas" className="relative min-h-[30rem] overflow-hidden border-b bg-foreground text-primary-foreground">
      {current.media_url && <img src={current.media_url} alt="" className="absolute inset-0 size-full object-cover opacity-40" />}
      <div className="absolute inset-0 bg-gradient-to-r from-maroon via-maroon/85 to-campus-red/30" />
      <div className="relative mx-auto flex min-h-[30rem] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          {current.subtitle && <p className="text-sm font-bold uppercase">{current.subtitle}</p>}
          <h1 className="mt-3 text-4xl font-bold leading-tight sm:text-5xl">{current.title}</h1>
          {current.body && <p className="mt-5 max-w-2xl whitespace-pre-wrap leading-7">{current.body}</p>}
          {current.link_url && (
            <Button asChild variant="secondary" className="mt-7">
              <ContentLink item={current}>{current.link_label || "Selengkapnya"}<ArrowRight aria-hidden="true" /></ContentLink>
            </Button>
          )}
        </div>
        {items.length > 1 && (
          <div className="mt-10 flex items-center gap-2">
            <Button type="button" size="icon" variant="secondary" aria-label="Slide sebelumnya" onClick={() => setActive((active - 1 + items.length) % items.length)}><ChevronLeft aria-hidden="true" /></Button>
            <div className="flex gap-2" aria-label="Pilih slide">
              {items.map((item, index) => <button key={item.id} type="button" aria-label={`Tampilkan slide ${index + 1}`} aria-current={index === active} onClick={() => setActive(index)} className={`h-2 rounded-full transition-all ${index === active ? "w-8 bg-primary-foreground" : "w-2 bg-primary-foreground/50"}`} />)}
            </div>
            <Button type="button" size="icon" variant="secondary" aria-label="Slide berikutnya" onClick={() => setActive((active + 1) % items.length)}><ChevronRight aria-hidden="true" /></Button>
          </div>
        )}
      </div>
    </section>
  );
}

function PopupBanner({ banner }: { banner: Banner }) {
  const storageKey = `fh-banner-${banner.id}`;
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    setDismissed(banner.frequency === "once_per_session" && sessionStorage.getItem(storageKey) === "dismissed");
  }, [banner.frequency, storageKey]);
  if (dismissed) return null;
  const close = () => {
    if (banner.frequency === "once_per_session") sessionStorage.setItem(storageKey, "dismissed");
    setDismissed(true);
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-foreground/70 p-4" role="dialog" aria-modal="true" aria-label={banner.title}>
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-auto portal-card bg-card p-2 shadow-xl">
        <Button type="button" size="icon" variant="secondary" className="absolute right-3 top-3 z-10" aria-label="Tutup banner" onClick={close}><X aria-hidden="true" /></Button>
        <ContentLink item={banner}><img src={banner.image_url} alt={banner.title} className="max-h-[80vh] w-full object-contain" /></ContentLink>
      </div>
    </div>
  );
}

export function HomeContent({ content }: { content: HomeContentData }) {
  const { home } = content;
  const horizontalBanner = content.banners.find((item) => item.placement === "horizontal");
  const popupBanner = content.banners.find((item) => item.placement === "popup");
  const dean = home.dean_welcome[0];
  const about = home.about[0];
  const video = home.video[0];
  const videoEmbed = toYoutubeEmbedUrl(video?.link_url ?? null);

  return (
    <main>
      {content.error && <div role="alert" className="border-b bg-soft-red px-4 py-2 text-center text-sm text-accent-foreground">{content.error}</div>}
      {popupBanner && <PopupBanner banner={popupBanner} />}
      <HeroSlider items={home.hero} />

      <Section id="statistik" eyebrow="Fakultas dalam angka" title="Statistik Fakultas">
        {home.statistics.length === 0 ? <EmptyState>Data statistik resmi belum tersedia.</EmptyState> : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {home.statistics.map((item) => <article key={item.id} className="portal-card bg-card px-4 py-5 sm:px-5"><p className="text-3xl font-bold text-primary">{item.value}</p><h3 className="mt-3 text-sm font-semibold text-foreground">{item.title}</h3>{item.subtitle && <p className="mt-1 text-xs text-muted-foreground">{item.subtitle}</p>}</article>)}
          </div>
        )}
      </Section>

      <Section id="akses" eyebrow="Tautan portal" title="Akses Cepat" muted>
        {home.quick_access.length === 0 ? <EmptyState>Tautan akses cepat belum diatur.</EmptyState> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {home.quick_access.map((item) => <ContentLink key={item.id} item={item}><article className="h-full portal-card bg-card px-4 py-5 transition-colors hover:border-primary"><p className="font-semibold text-foreground">{item.title}</p><p className="mt-3 flex items-center gap-1 text-xs text-primary">{item.link_url ? <>Buka tautan <ArrowRight aria-hidden="true" className="size-3" /></> : "Tautan belum diatur"}</p></article></ContentLink>)}
          </div>
        )}
      </Section>

      <section aria-label="Banner beranda" className="border-b">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {horizontalBanner ? <ContentLink item={horizontalBanner}><img src={horizontalBanner.image_url} alt={horizontalBanner.title} className="max-h-96 w-full border object-contain" /></ContentLink> : <EmptyState>Belum ada banner beranda yang aktif.</EmptyState>}
        </div>
      </section>

      <section id="layanan" aria-labelledby="layanan-title" className="border-b bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <SectionHeading id="layanan-title" eyebrow="Untuk mahasiswa" title="Layanan Mahasiswa" />
          <div className="grid gap-3 md:grid-cols-3">
            {services.map(({ label, icon: Icon }) => <div key={label} className="flex min-h-28 items-start gap-4 portal-card bg-card p-5"><span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-soft-red text-primary"><Icon aria-hidden="true" className="size-5" /></span><div><h3 className="font-semibold text-foreground">{label}</h3><p className="mt-2 text-sm text-muted-foreground">Persyaratan dan formulir belum tersedia.</p></div></div>)}
          </div>
        </div>
      </section>

      <Section id="dekan" eyebrow="Pimpinan fakultas" title="Sambutan Dekan">
        {!dean ? <EmptyState>Profil dan sambutan Dekan belum tersedia.</EmptyState> : <article className="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-8">{dean.media_url && <img src={dean.media_url} alt={dean.title} className="aspect-[4/5] w-full max-w-xs border object-cover" />}<div><h3 className="text-xl font-bold text-foreground">{dean.title}</h3>{dean.subtitle && <p className="mt-1 text-sm font-medium text-primary">{dean.subtitle}</p>}<p className="mt-4 whitespace-pre-wrap leading-7 text-muted-foreground">{dean.body}</p></div></article>}
      </Section>

      <Section id="prodi" eyebrow="Program studi" title="Pimpinan Program Studi" muted>
        {home.program_leaders.length === 0 ? <EmptyState>Profil pimpinan program studi belum tersedia.</EmptyState> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{home.program_leaders.map((item) => <article key={item.id} className="portal-card bg-card p-5">{item.media_url && <img src={item.media_url} alt={item.title} className="mb-4 aspect-square w-full object-cover" />}<h3 className="font-semibold text-foreground">{item.title}</h3>{item.subtitle && <p className="mt-1 text-sm text-primary">{item.subtitle}</p>}{item.body && <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.body}</p>}</article>)}</div>}
      </Section>

      <Section id="tentang" eyebrow="Mengenal fakultas" title="Tentang Fakultas">
        {!about ? <EmptyState>Ringkasan dan foto fakultas belum tersedia.</EmptyState> : <article className="grid items-center gap-6 md:grid-cols-2">{about.media_url && <img src={about.media_url} alt="" className="aspect-video w-full border object-cover" />}<div><h3 className="text-xl font-semibold text-foreground">{about.title}</h3>{about.subtitle && <p className="mt-1 text-sm text-primary">{about.subtitle}</p>}<p className="mt-4 whitespace-pre-wrap leading-7 text-muted-foreground">{about.body}</p>{about.link_url && <Button asChild variant="outline" className="mt-5"><ContentLink item={about}>{about.link_label || "Selengkapnya"}<ArrowRight aria-hidden="true" /></ContentLink></Button>}</div></article>}
      </Section>

      <Section id="berita" eyebrow="Informasi terbaru" title="Berita Fakultas" muted>
        {content.news.length === 0 ? <EmptyState>Belum ada berita yang dipublikasikan.</EmptyState> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{content.news.map((item) => <article key={item.id} className="flex flex-col portal-card bg-card">{item.cover_image_url && <img src={item.cover_image_url} alt="" className="aspect-video w-full object-cover" />}<div className="flex flex-1 flex-col p-5">{item.published_at && <time dateTime={item.published_at} className="text-xs text-muted-foreground">{formatWitaDate(item.published_at)}</time>}<h3 className="mt-2 text-lg font-semibold text-foreground"><Link to="/berita/$slug" params={{ slug: item.slug }}>{item.title}</Link></h3>{item.summary && <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">{item.summary}</p>}<Button asChild variant="link" className="mt-3 justify-start px-0"><Link to="/berita/$slug" params={{ slug: item.slug }}>Baca berita <ArrowRight aria-hidden="true" /></Link></Button></div></article>)}</div>}
        <Button asChild variant="outline" className="mt-5"><Link to="/berita">Lihat arsip berita <ArrowRight aria-hidden="true" /></Link></Button>
      </Section>

      <Section id="agenda" eyebrow="Jadwal fakultas" title="Agenda">
        {content.agendas.length === 0 ? <EmptyState>Belum ada agenda mendatang.</EmptyState> : <div className="grid gap-3 md:grid-cols-2">{content.agendas.map((item) => <article key={item.id} className="portal-card bg-card p-5"><h3 className="text-lg font-semibold text-foreground"><Link to="/agenda/$slug" params={{ slug: item.slug }}>{item.title}</Link></h3><time dateTime={item.starts_at} className="mt-3 flex items-start gap-2 text-sm text-muted-foreground"><CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{formatWitaDateTime(item.starts_at)}</time>{item.location && <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground"><MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{item.location}</p>}<Button asChild variant="link" className="mt-2 px-0"><Link to="/agenda/$slug" params={{ slug: item.slug }}>Detail agenda</Link></Button></article>)}</div>}
        <Button asChild variant="outline" className="mt-5"><Link to="/agenda">Lihat seluruh agenda <ArrowRight aria-hidden="true" /></Link></Button>
      </Section>

      <Section id="kemitraan" eyebrow="Kolaborasi" title="Kemitraan" muted>
        {home.partnerships.length === 0 ? <EmptyState>Belum ada mitra yang dipublikasikan.</EmptyState> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{home.partnerships.map((item) => <ContentLink key={item.id} item={item}><article className="flex h-full min-h-36 flex-col items-center justify-center portal-card bg-card p-4 text-center">{item.media_url ? <img src={item.media_url} alt={item.title} className="max-h-20 object-contain" /> : <span className="font-semibold text-foreground">{item.title}</span>}{item.media_url && <h3 className="mt-3 text-sm font-medium text-foreground">{item.title}</h3>}</article></ContentLink>)}</div>}
      </Section>

      <Section id="video" eyebrow="Media fakultas" title="Video Fakultas">
        {!video ? <EmptyState>Belum ada video yang dipilih untuk ditampilkan.</EmptyState> : <article><h3 className="mb-4 text-lg font-semibold text-foreground">{video.title}</h3>{videoEmbed ? <div className="aspect-video w-full bg-foreground"><iframe src={videoEmbed} title={video.title} className="size-full" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen /></div> : video.link_url ? <Button asChild variant="outline"><a href={video.link_url} target="_blank" rel="noreferrer">Tonton video <ExternalLink aria-hidden="true" /></a></Button> : <EmptyState>Tautan video belum diatur.</EmptyState>}{video.body && <p className="mt-4 whitespace-pre-wrap leading-7 text-muted-foreground">{video.body}</p>}</article>}
      </Section>
    </main>
  );
}
