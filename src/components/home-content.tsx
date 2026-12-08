import { activeServiceList } from "@/lib/public-service-list";
import { CountUp } from "@/components/count-up";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileCheck2,
  FileText,
  FolderOpen,
  GraduationCap,
  Handshake,
  Library,
  MapPin,
  Newspaper,
  Play,
  Quote,
  Scale,
  ScrollText,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { formatWitaDate, formatWitaDateTime } from "@/lib/portal-dates";
import {
  toYoutubeHdThumbnailUrl,
  toYoutubeThumbnailUrl,
  type HomeSection,
} from "@/lib/home-content";
import type { getPublicHomeContent } from "@/lib/public-content.functions";
import { ServiceWhatsAppButton } from "@/components/portal-floating-tools";
import { useServicePopup } from "@/components/service-popup";

type HomeContentData = Awaited<ReturnType<typeof getPublicHomeContent>>;
type HomeItem = HomeContentData["home"][HomeSection][number];
type Banner = HomeContentData["banners"][number];

const serviceIcons = {
  cek_plagiasi: FileCheck2,
  judul_skripsi: BookOpenCheck,
  validasi_jurnal: FileText,
  custom: FileText,
};

const statisticIcons = [GraduationCap, Users, BriefcaseBusiness, Handshake];

function EmptyState({ children, dark = false }: { children: string; dark?: boolean }) {
  return (
    <div
      className={`flex min-h-24 items-center gap-3 rounded-xl border border-dashed px-5 py-5 text-sm ${dark ? "border-campus-dark-foreground/20 text-campus-dark-foreground/65" : "border-primary/25 bg-muted/40 text-muted-foreground"}`}
    >
      <FolderOpen aria-hidden="true" className="size-5 shrink-0 text-primary" />
      <p>{children}</p>
    </div>
  );
}

function SectionHeading({
  title,
  subtitle,
  align = "left",
  dark = false,
  action,
}: {
  title: string;
  subtitle?: string | undefined;
  align?: "left" | "center";
  dark?: boolean;
  action?: ReactNode;
}) {
  return (
    <div
      className={`mb-8 flex gap-5 ${align === "center" ? "flex-col items-center text-center" : "flex-col sm:flex-row sm:items-end sm:justify-between"}`}
    >
      <div className={align === "center" ? "flex flex-col items-center" : ""}>
        <div className="mb-4 flex gap-1">
          <span className="h-1 w-10 rounded-full bg-campus-red dark:bg-[#781719]" />
          <span className="h-1 w-3 rounded-full bg-campus-gold" />
        </div>
        <h2
          className={`text-2xl font-extrabold  sm:text-3xl ${dark ? "text-campus-dark-foreground" : "text-foreground"}`}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className={`mt-2 text-sm ${dark ? "text-campus-dark-foreground/60" : "text-muted-foreground"}`}
          >
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function Section({
  id,
  title,
  subtitle,
  muted = false,
  dark = false,
  center = false,
  ornament = false,
  action,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  muted?: boolean;
  dark?: boolean;
  center?: boolean;
  ornament?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`${dark ? "campus-dark-section bg-campus-dark" : muted ? "bg-muted/35" : "bg-background"} ${ornament ? "relative isolate overflow-hidden" : ""}`}
    >
      {ornament && (
        <img
          src="/assets/aistudio/White_Islamic_Geometric_Lattice_Pattern_6e62e07d.webp"
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="pointer-events-none absolute inset-0 size-full select-none object-cover object-center opacity-[0.06] mix-blend-screen"
        />
      )}
      <div
        className={`${ornament ? "relative z-10 " : ""}mx-auto max-w-portal px-4 py-14 sm:px-6 sm:py-20 lg:px-8`}
      >
        <div id={`${id}-title`} className="contents">
          <SectionHeading
            title={title}
            subtitle={subtitle}
            align={center ? "center" : "left"}
            dark={dark}
            action={action}
          />
        </div>
        {children}
      </div>
    </section>
  );
}

function ContentLink({
  item,
  children,
  className,
  ariaHidden,
  tabIndex,
}: {
  item: Pick<HomeItem, "link_url">;
  children: ReactNode;
  className?: string;
  ariaHidden?: boolean;
  tabIndex?: number;
}) {
  const { hasProvider, openServicePopup } = useServicePopup();
  if (!item.link_url) return <>{children}</>;
  const external = !item.link_url.startsWith("/");
  const serviceSlug = item.link_url.startsWith("/layanan/")
    ? item.link_url.slice(9).replace(/\/+$/, "")
    : null;
  return (
    <a
      className={className}
      href={item.link_url}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      aria-hidden={ariaHidden}
      tabIndex={tabIndex}
      onClick={
        serviceSlug
          ? (event) => {
              if (!hasProvider) return;
              event.preventDefault();
              openServicePopup(serviceSlug);
            }
          : undefined
      }
    >
      {children}
    </a>
  );
}

function HeroSlider({ items }: { items: HomeItem[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const activeIndex = items.length > 0 ? active % items.length : 0;
  const current = items[activeIndex] ?? items[0];
  const hasMedia = items.some((item) => Boolean(item.media_url));

  useEffect(() => {
    if (items.length < 2 || paused) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = window.setTimeout(() => setActive((index) => (index + 1) % items.length), 7000);
    return () => window.clearTimeout(timer);
  }, [items.length, activeIndex, paused]);

  if (!current) {
    return (
      <section className="portal-gradient text-primary-foreground">
        <div className="mx-auto flex min-h-[18rem] max-w-portal flex-col justify-center px-4 py-10 sm:min-h-[24rem] sm:px-6 sm:py-14 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest sm:text-sm">
            Portal Fakultas Hukum
          </p>
          <h1 className="mt-3 max-w-3xl text-2xl font-extrabold leading-tight sm:mt-4 sm:text-5xl lg:text-6xl">
            Fakultas Hukum<span className="block">Universitas Muhammadiyah Kendari</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-primary-foreground/75 sm:mt-5 sm:text-base sm:leading-7">
            Informasi fakultas, program studi, agenda, dan layanan mahasiswa.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Sorotan fakultas"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(event) => {
        setPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX ?? null;
        touchStartX.current = null;
        setPaused(false);
        if (items.length < 2 || startX === null || endX === null) return;
        const delta = endX - startX;
        if (delta > 40) setActive((index) => (index - 1 + items.length) % items.length);
        else if (delta < -40) setActive((index) => (index + 1) % items.length);
      }}
      className="relative overflow-hidden bg-campus-dark text-campus-dark-foreground"
    >
      {hasMedia && (
        <div
          data-hero-media="true"
          className="relative h-[32svh] min-h-[12rem] max-h-[17rem] w-full overflow-hidden bg-campus-dark sm:h-[52svh] sm:min-h-[20rem] sm:max-h-[30rem] lg:h-[calc(100svh-17.5rem)] lg:min-h-[24rem] lg:max-h-none"
        >
          {items.map((item, index) =>
            item.media_url ? (
              <div
                key={item.id}
                data-hero-slide={index === activeIndex ? "active" : "inactive"}
                aria-hidden={index !== activeIndex}
                className={`hero-slide absolute inset-0 h-full w-full ${
                  index === activeIndex
                    ? "z-10 scale-100 opacity-100"
                    : "pointer-events-none z-0 scale-[1.03] opacity-0"
                }`}
              >
                <img
                  src={item.media_url}
                  alt=""
                  aria-hidden="true"
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                  className="pointer-events-none absolute inset-0 hidden size-full scale-110 object-cover object-center opacity-35 blur-2xl lg:block"
                />
                <img
                  src={item.media_url}
                  alt=""
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={index === 0 ? "high" : "low"}
                  className="hero-image relative z-10 size-full object-cover object-center lg:object-contain"
                />
              </div>
            ) : null,
          )}
        </div>
      )}
      <div
        data-hero-caption="true"
        className={`relative z-20 ${
          hasMedia
            ? "-mt-16 bg-gradient-to-t from-campus-dark from-50% via-campus-dark/80 via-80% to-transparent pt-10 sm:-mt-20 sm:pt-12 lg:mt-0 lg:bg-campus-dark lg:bg-none lg:pt-6"
            : "border-t border-campus-dark-foreground/15 bg-campus-dark"
        }`}
      >
        <div className="mx-auto flex max-w-portal flex-col justify-center px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:py-6">
          <div className="grid max-w-4xl">
            {items.map((item, index) => {
              const isActive = index === activeIndex;
              return (
                <div
                  key={item.id}
                  aria-hidden={!isActive}
                  data-hero-caption-item={isActive ? "active" : "inactive"}
                  className={`col-start-1 row-start-1 transition-opacity duration-500 ${
                    isActive
                      ? "relative z-10 opacity-100"
                      : "pointer-events-none select-none opacity-0"
                  }`}
                >
                  <div className="mb-2 h-1 w-12 bg-campus-gold sm:mb-2.5 sm:w-14" />
                  {item.subtitle && (
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-campus-gold sm:text-xs sm:tracking-[0.18em]">
                      {item.subtitle}
                    </p>
                  )}
                  <h1
                    className={`mt-1.5 break-words font-extrabold leading-tight sm:mt-2 ${item.title.length > 75 ? "text-lg leading-snug sm:text-xl sm:leading-tight lg:text-lg lg:leading-snug" : "text-xl leading-snug sm:text-2xl sm:leading-tight lg:text-xl lg:leading-snug"}`}
                  >
                    {item.title}
                  </h1>
                  {item.body && (
                    <p className="mt-1.5 line-clamp-2 max-w-3xl whitespace-pre-wrap text-xs leading-5 text-campus-dark-foreground/90 sm:mt-2 sm:text-sm sm:leading-6">
                      {item.body}
                    </p>
                  )}
                  {item.link_url && (
                    <Button
                      asChild
                      size="sm"
                      className="mt-3 rounded-lg bg-campus-gold text-campus-dark hover:bg-campus-gold/85 sm:mt-3.5"
                    >
                      <ContentLink
                        item={item}
                        {...(!isActive ? { ariaHidden: true, tabIndex: -1 } : {})}
                      >
                        {item.link_label || "Selengkapnya"}
                        <ArrowRight aria-hidden="true" />
                      </ContentLink>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
          {items.length > 1 && (
            <div className="mt-3.5 flex items-center border-t border-campus-dark-foreground/15 pt-3 sm:mt-4 sm:pt-3.5">
              <div className="flex min-w-0 gap-2 overflow-x-auto py-1" aria-label="Pilih slide">
                {items.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Tampilkan slide ${index + 1}`}
                    aria-current={index === activeIndex}
                    onClick={() => setActive(index)}
                    className={`h-1.5 shrink-0 rounded-full transition-all ${index === activeIndex ? "w-10 bg-campus-red dark:bg-campus-gold" : "w-5 bg-campus-dark-foreground/35"}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Statistics({ items }: { items: HomeItem[] }) {
  if (items.length === 0)
    return (
      <div className="mx-auto max-w-portal px-4 py-8 sm:px-6 lg:px-8">
        <EmptyState>Data statistik resmi belum tersedia.</EmptyState>
      </div>
    );
  return (
    <section
      aria-label="Statistik fakultas"
      className="relative z-10 mx-auto mt-5 max-w-portal px-4 sm:mt-8 sm:px-6 lg:px-8"
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        {items.map((item, index) => {
          const Icon = statisticIcons[index % statisticIcons.length] ?? GraduationCap;
          return (
            <article
              key={item.id}
              className="statistic-card bg-card px-3 py-4 text-center sm:px-5 sm:py-5"
            >
              <span
                className={`relative mx-auto flex size-11 items-center justify-center rounded-xl portal-gradient text-primary-foreground shadow-md shadow-primary/25 ring-2 sm:size-12 dark:shadow-sm dark:shadow-black/30 ${index < 2 ? "ring-campus-gold/30 dark:ring-campus-gold/45" : "ring-border dark:ring-campus-gold/25"}`}
              >
                <Icon aria-hidden="true" className="size-5 sm:size-5" strokeWidth={2.2} />
                <span
                  aria-hidden="true"
                  className={`absolute -right-1 -top-1 size-3.5 rounded-full border-2 border-card ${index < 2 ? "bg-campus-gold" : "bg-muted-foreground/35 dark:bg-campus-gold/65"}`}
                />
              </span>
              <p className="mt-2 text-xl font-extrabold text-foreground sm:text-2xl">
                <CountUp value={item.value} />
              </p>
              <h2 className="mt-1 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground sm:text-[11px]">
                {item.title}
              </h2>
              {item.subtitle && (
                <p className="mt-1 text-[10px] leading-4 text-muted-foreground sm:text-[11px]">
                  {item.subtitle}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function quickAccessIcon(title: string): LucideIcon {
  const value = title.toLowerCase();
  if (value.includes("perpus") || value.includes("repository")) return Library;
  if (value.includes("jurnal")) return ScrollText;
  if (value.includes("tracer") || value.includes("simak")) return Users;
  if (value.includes("admisi")) return BriefcaseBusiness;
  return GraduationCap;
}

function quickAccessDescription(item: HomeItem): string {
  const body = item.body?.trim();
  if (body) return body;
  const subtitle = item.subtitle?.trim();
  if (subtitle) return subtitle;
  return `Akses cepat menuju layanan ${item.title}.`;
}

const QUICK_ACCESS_AUTO_MS = 3200;
const QUICK_ACCESS_TRANSITION_MS = 700;

function readQuickAccessCols(): number {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return 4;
  if (window.matchMedia("(min-width: 1024px)").matches) return 4;
  if (window.matchMedia("(min-width: 640px)").matches) return 3;
  return 2;
}

function QuickAccessCarousel({ items }: { items: HomeItem[] }) {
  const [visibleCols, setVisibleCols] = useState(4);
  const [step, setStep] = useState(0);
  const [instantReset, setInstantReset] = useState(false);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const syncCols = () => setVisibleCols(readQuickAccessCols());
    syncCols();
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const lgQuery = window.matchMedia("(min-width: 1024px)");
    const smQuery = window.matchMedia("(min-width: 640px)");
    const onChange = () => syncCols();
    lgQuery.addEventListener?.("change", onChange);
    smQuery.addEventListener?.("change", onChange);
    return () => {
      lgQuery.removeEventListener?.("change", onChange);
      smQuery.removeEventListener?.("change", onChange);
    };
  }, []);

  const shouldSlide = items.length >= 2 && items.length >= visibleCols;
  const currentStep = shouldSlide ? step : 0;
  const normalizedStep = items.length > 0 ? currentStep % items.length : 0;

  useEffect(() => {
    if (!shouldSlide || paused) return;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const timer = window.setInterval(() => {
      setInstantReset(false);
      setStep((prev) => (prev >= items.length ? 1 : prev + 1));
    }, QUICK_ACCESS_AUTO_MS);
    return () => window.clearInterval(timer);
  }, [items.length, paused, shouldSlide]);

  useEffect(() => {
    if (!shouldSlide || currentStep !== items.length) return;
    const timer = window.setTimeout(() => {
      setInstantReset(true);
      setStep(0);
    }, QUICK_ACCESS_TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [currentStep, items.length, shouldSlide]);

  useEffect(() => {
    if (!instantReset) return;
    const frame = window.requestAnimationFrame(() => setInstantReset(false));
    return () => window.cancelAnimationFrame(frame);
  }, [instantReset]);

  if (items.length === 0) return <EmptyState>Tautan akses cepat belum diatur.</EmptyState>;

  const trackItems = shouldSlide
    ? [
        ...items.map((item) => ({ item, isClone: false })),
        ...items.slice(0, visibleCols).map((item) => ({ item, isClone: true })),
      ]
    : items.map((item) => ({ item, isClone: false }));

  const goNext = () => {
    if (!shouldSlide) return;
    setInstantReset(false);
    setStep((prev) => (prev >= items.length ? 1 : prev + 1));
  };

  const goPrev = () => {
    if (!shouldSlide) return;
    if (currentStep <= 0) {
      setInstantReset(true);
      setStep(items.length);
      window.requestAnimationFrame(() => {
        setInstantReset(false);
        setStep(Math.max(0, items.length - 1));
      });
      return;
    }
    setInstantReset(false);
    setStep((prev) => Math.max(0, prev - 1));
  };

  const goTo = (index: number) => {
    if (!shouldSlide) return;
    setInstantReset(false);
    setStep(index % items.length);
  };

  return (
    <div
      data-quick-access-slider="auto-square-single-row"
      data-active-index={normalizedStep}
      className="w-full"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={(event) => {
        setPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX ?? null;
        touchStartX.current = null;
        setPaused(false);
        if (startX === null || endX === null) return;
        const delta = endX - startX;
        if (delta > 40) goPrev();
        else if (delta < -40) goNext();
      }}
    >
      <div className="quick-access-viewport overflow-hidden px-0.5 py-2">
        <div
          data-quick-access-track="true"
          className={`flex flex-nowrap items-stretch gap-[var(--qa-gap)] ${
            shouldSlide
              ? instantReset
                ? "transition-none"
                : "transition-transform duration-700 ease-out"
              : "justify-center"
          }`}
          style={
            shouldSlide
              ? {
                  transform: `translate3d(calc(-${step} * ((100% + var(--qa-gap)) / var(--qa-cols))), 0, 0)`,
                }
              : undefined
          }
        >
          {trackItems.map(({ item, isClone }, index) => {
            const Icon = quickAccessIcon(item.title);
            const description = quickAccessDescription(item);
            const isExternal = Boolean(item.link_url && !item.link_url.startsWith("/"));
            return (
              <div
                key={`${item.id}-${isClone ? `clone-${index}` : "primary"}`}
                data-quick-access-clone={isClone ? "true" : "false"}
                aria-hidden={isClone || undefined}
                className="quick-access-slide min-w-0"
              >
                <ContentLink
                  item={item}
                  {...(isClone ? { ariaHidden: true, tabIndex: -1 } : {})}
                  className="quick-access-link group block h-full min-w-0"
                >
                  <article className="quick-access-card service-card relative flex aspect-square h-full w-full flex-col overflow-hidden rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-primary/[0.035] p-3.5 text-left shadow-sm transition-all duration-300 group-hover:-translate-y-1.5 group-hover:border-primary/45 group-hover:shadow-[0_18px_36px_-14px_color-mix(in_oklab,var(--primary)_28%,transparent)] dark:border-[#303441] dark:bg-[#171A26] dark:bg-none dark:group-hover:border-[#EAB83F]/50 dark:group-hover:bg-[#1D202C] dark:group-hover:shadow-[0_12px_28px_rgb(0_0_0_/_38%)] sm:p-5">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-1.5 portal-gradient opacity-90 transition-opacity group-hover:opacity-100"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-7 -top-7 size-24 rounded-full bg-gradient-to-br from-campus-gold/20 via-primary/10 to-transparent blur-xl transition-transform duration-300 group-hover:scale-125 dark:from-campus-gold/10 dark:via-[#781719]/10"
                    />
                    <div className="relative flex items-start justify-between gap-2">
                      {item.media_url ? (
                        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-background p-1.5 shadow-xs sm:size-12 dark:border-[#303441] dark:bg-[#1D202C]">
                          <img
                            src={item.media_url}
                            alt={isClone ? "" : item.title}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain"
                          />
                        </span>
                      ) : (
                        <span className="portal-gradient flex size-10 shrink-0 items-center justify-center rounded-xl text-primary-foreground shadow-md ring-1 ring-campus-gold/40 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-2 sm:size-12 dark:shadow-sm dark:shadow-black/30">
                          <Icon aria-hidden="true" className="size-5 text-campus-gold sm:size-6" />
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className="flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/15 bg-primary/[0.06] text-primary transition-all duration-300 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground dark:border-[#303441] dark:bg-[#1D202C] dark:text-[#EAB83F] dark:group-hover:border-[#EAB83F]/60 dark:group-hover:bg-[#781719] dark:group-hover:text-[#F5F5F5] sm:size-8"
                      >
                        {isExternal ? (
                          <ExternalLink className="size-3.5" />
                        ) : (
                          <ArrowRight className="size-3.5" />
                        )}
                      </span>
                    </div>
                    <h3 className="relative mt-2.5 line-clamp-2 text-[13px] font-bold leading-snug text-foreground transition-colors group-hover:text-primary sm:mt-4 sm:text-base">
                      {item.title}
                    </h3>
                    <p className="relative mt-1 line-clamp-2 text-[11px] leading-4 text-muted-foreground sm:mt-1.5 sm:text-xs sm:leading-5">
                      {description}
                    </p>
                    {item.link_url && (
                      <span className="relative mt-auto flex items-center justify-between border-t border-border/60 pt-2 text-[11px] font-semibold text-primary sm:pt-3 sm:text-xs">
                        <span className="truncate">
                          {item.link_label?.trim() || "Buka layanan"}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                        />
                      </span>
                    )}
                  </article>
                </ContentLink>
              </div>
            );
          })}
        </div>
      </div>
      {shouldSlide && (
        <div className="mt-4 flex items-center justify-center">
          <div className="flex items-center gap-1.5" aria-label="Pilih slide akses cepat">
            {items.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Tampilkan akses cepat ${index + 1}: ${item.title}`}
                aria-current={index === normalizedStep}
                onClick={() => goTo(index)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  index === normalizedStep
                    ? "w-7 portal-gradient dark:bg-campus-gold"
                    : "w-2 bg-muted-foreground/30 hover:bg-primary/40 dark:bg-[#303441] dark:hover:bg-[#D5A832]/65"
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ProgramLeaderSlider({ items }: { items: HomeItem[] }) {
  const track = useRef<HTMLDivElement>(null);

  const slideBy = (direction: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    const firstCard = el.firstElementChild as HTMLElement | null;
    const stepWidth = firstCard ? firstCard.offsetWidth + 16 : Math.max(240, el.clientWidth * 0.78);
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (direction > 0 && el.scrollLeft >= maxScroll - 8) {
      el.scrollTo({ left: 0, behavior: "smooth" });
    } else if (direction < 0 && el.scrollLeft <= 8) {
      el.scrollTo({ left: maxScroll, behavior: "smooth" });
    } else {
      el.scrollBy({ left: direction * stepWidth, behavior: "smooth" });
    }
  };

  if (items.length === 0) {
    return <EmptyState dark>Profil pimpinan fakultas dan program studi belum tersedia.</EmptyState>;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div
        ref={track}
        aria-label="Daftar Pimpinan Fakultas"
        className="program-leaders-track flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:justify-center sm:gap-6 sm:overflow-visible sm:pb-0"
      >
        {items.map((item) => (
          <article
            key={item.id}
            className="leader-card w-[74vw] max-w-[15rem] shrink-0 snap-center overflow-hidden rounded-2xl bg-campus-dark-foreground/5 text-center sm:w-full sm:flex-[0_1_15rem]"
          >
            {item.media_url ? (
              <div className="aspect-[4/5] w-full overflow-hidden bg-campus-dark-foreground/5">
                {item.lecturer_slug ? (
                  <Link
                    to="/dosen/$slug"
                    params={{ slug: item.lecturer_slug }}
                    aria-label={`Lihat profil ${item.title}`}
                  >
                    <img
                      src={item.media_url}
                      alt={`Foto ${item.title}`}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover object-center transition-opacity hover:opacity-90"
                    />
                  </Link>
                ) : (
                  <img
                    src={item.media_url}
                    alt={`Foto ${item.title}`}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover object-center"
                  />
                )}
              </div>
            ) : (
              <div className="flex aspect-[4/5] w-full items-center justify-center bg-campus-dark-foreground/5">
                <UserRound aria-hidden="true" className="size-14 text-campus-dark-foreground/30" />
              </div>
            )}
            {item.lecturer_slug ? (
              <Link
                to="/dosen/$slug"
                params={{ slug: item.lecturer_slug }}
                className="block h-full transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-campus-gold"
              >
                <div className="p-4">
                  <h3 className="text-sm font-bold text-campus-dark-foreground">{item.title}</h3>
                  {item.subtitle && (
                    <p className="mt-2 text-sm text-campus-gold">{item.subtitle}</p>
                  )}
                  {item.body && (
                    <p className="mt-3 text-sm leading-6 text-campus-dark-foreground/60">
                      {item.body}
                    </p>
                  )}
                </div>
              </Link>
            ) : (
              <div className="p-4">
                <h3 className="text-sm font-bold text-campus-dark-foreground">{item.title}</h3>
                {item.subtitle && <p className="mt-2 text-sm text-campus-gold">{item.subtitle}</p>}
                {item.body && (
                  <p className="mt-3 text-sm leading-6 text-campus-dark-foreground/60">
                    {item.body}
                  </p>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      {items.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 sm:hidden">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Geser pimpinan ke kiri"
            onClick={() => slideBy(-1)}
            className="size-11 rounded-full border-campus-dark-foreground/25 bg-campus-dark-foreground/10 text-campus-dark-foreground hover:bg-campus-dark-foreground/20 hover:text-campus-dark-foreground"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="text-xs font-medium text-campus-dark-foreground/70">
            Geser kiri atau kanan
          </span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Geser pimpinan ke kanan"
            onClick={() => slideBy(1)}
            className="size-11 rounded-full border-campus-dark-foreground/25 bg-campus-dark-foreground/10 text-campus-dark-foreground hover:bg-campus-dark-foreground/20 hover:text-campus-dark-foreground"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

function PopupBanner({ banner }: { banner: Banner }) {
  const storageKey = `fh-banner-${banner.id}`;
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    setDismissed(
      banner.frequency === "once_per_session" && sessionStorage.getItem(storageKey) === "dismissed",
    );
  }, [banner.frequency, storageKey]);
  if (dismissed) return null;
  const close = () => {
    if (banner.frequency === "once_per_session") sessionStorage.setItem(storageKey, "dismissed");
    setDismissed(true);
  };
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-campus-dark/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={banner.title}
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-card p-2 shadow-2xl">
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="absolute right-3 top-3 z-10"
          aria-label="Tutup banner"
          onClick={close}
        >
          <X aria-hidden="true" />
        </Button>
        <ContentLink item={banner}>
          <img
            src={banner.image_url}
            alt={banner.title}
            loading="lazy"
            decoding="async"
            onError={() => setDismissed(true)}
            className="max-h-[80vh] w-full rounded-lg object-contain"
          />
        </ContentLink>
      </div>
    </div>
  );
}

export function HomeContent({ content }: { content: HomeContentData }) {
  const { hasProvider, openServicePopup } = useServicePopup();
  const { home } = content;
  const visibleServices = activeServiceList(content.builtinServices, content.customServices);
  const horizontalBanner = content.banners.find((item) => item.placement === "horizontal");
  const popupBanner = content.banners.find((item) => item.placement === "popup");
  const dean = home.dean_welcome[0];
  const about = home.about[0];
  const featuredNews = content.news[0];
  const otherNews = content.news.slice(1, 5);
  const partnerItems =
    home.partnerships.length > 1 ? [...home.partnerships, ...home.partnerships] : home.partnerships;

  return (
    <main>
      {content.error && (
        <div
          role="alert"
          className="border-b bg-soft-red px-4 py-2 text-center text-sm text-accent-foreground"
        >
          {content.error}
        </div>
      )}
      {popupBanner && <PopupBanner banner={popupBanner} />}
      <HeroSlider items={home.hero} />
      <Statistics items={home.statistics} />

      <Section id="akses" title="Akses Cepat" subtitle="Portal layanan dan sistem informasi" center>
        <QuickAccessCarousel items={home.quick_access} />
      </Section>

      <section id="layanan" aria-labelledby="layanan-title" className="bg-muted/30">
        <div className="mx-auto max-w-portal px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
          <div id="layanan-title" className="contents">
            <SectionHeading
              title="Layanan Mahasiswa"
              subtitle="Ajukan permohonan layanan secara online"
              align="center"
            />
          </div>
          <div
            data-services-grid="single-row-desktop"
            className="mx-auto flex max-w-4xl flex-wrap justify-center gap-3 sm:gap-5 lg:max-w-none lg:flex-nowrap lg:items-stretch lg:overflow-x-auto"
          >
            {visibleServices.map(({ slug, label, description, icon }) => {
              const Icon = serviceIcons[icon];
              return (
                <Link
                  key={slug}
                  to="/layanan/$slug"
                  params={{ slug }}
                  onClick={(event) => {
                    if (!hasProvider) return;
                    event.preventDefault();
                    openServicePopup(slug);
                  }}
                  className="group w-[calc(50%-0.375rem)] sm:w-[calc(50%-0.625rem)] lg:w-auto lg:min-w-[13rem] lg:max-w-md lg:flex-1"
                >
                  <article className="service-card relative flex h-full min-h-[12rem] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card p-3.5 text-left shadow-sm transition-all duration-200 group-hover:-translate-y-1 group-hover:border-primary/40 group-hover:shadow-lg sm:min-h-[13.5rem] sm:p-6">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-1 portal-gradient opacity-85 transition-opacity group-hover:opacity-100"
                    />
                    <div className="flex items-start justify-between gap-3">
                      <span className="portal-gradient flex size-10 shrink-0 items-center justify-center rounded-xl text-primary-foreground shadow-md ring-1 ring-campus-gold/30 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105 sm:size-12">
                        <Icon aria-hidden="true" className="size-5 text-campus-gold sm:size-6" />
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-primary sm:mt-4 sm:text-base">
                      {label}
                    </h3>
                    <p className="mt-1.5 line-clamp-3 text-xs leading-5 text-muted-foreground">
                      {description}
                    </p>
                    <span className="mt-auto flex items-center justify-between border-t border-border/60 pt-3 text-xs font-semibold text-primary sm:pt-3.5">
                      <span>Ajukan layanan</span>
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                      />
                    </span>
                  </article>
                </Link>
              );
            })}
          </div>
          <div className="mt-7 flex justify-center">
            <ServiceWhatsAppButton />
          </div>
        </div>
      </section>

      <Section
        id="dekan"
        title="Sambutan Dekan Fakultas Hukum"
        subtitle="Pesan dan arah kepemimpinan fakultas"
      >
        {!dean ? (
          <EmptyState>Profil dan sambutan Dekan belum tersedia.</EmptyState>
        ) : (
          <article className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-campus-gold/25 bg-card shadow-[0_24px_70px_-38px_rgba(20,30,50,0.35)]">
            <div className="absolute inset-x-0 top-0 h-1.5 portal-gradient" />
            <div className="grid md:grid-cols-[minmax(16rem,0.78fr)_minmax(0,1.55fr)]">
              <div className="relative flex flex-col items-center justify-center overflow-hidden bg-muted/55 px-6 pb-8 pt-10 text-center sm:px-10 md:py-12">
                <div className="absolute -left-16 -top-16 size-48 rounded-full border border-campus-gold/20" />
                <div className="absolute -bottom-20 -right-12 size-56 rounded-full border border-primary/10" />
                <div className="relative">
                  <div className="absolute -inset-3 rounded-[1.6rem] border border-campus-gold/60" />
                  {dean.media_url ? (
                    dean.lecturer_slug ? (
                      <Link
                        to="/dosen/$slug"
                        params={{ slug: dean.lecturer_slug }}
                        aria-label={`Lihat profil ${dean.title}`}
                      >
                        <img
                          src={dean.media_url}
                          alt={dean.title}
                          loading="lazy"
                          decoding="async"
                          className="dean-photo relative aspect-[4/5] w-52 rounded-2xl bg-muted object-cover shadow-xl transition-opacity hover:opacity-90 sm:w-60"
                        />
                      </Link>
                    ) : (
                      <img
                        src={dean.media_url}
                        alt={dean.title}
                        loading="lazy"
                        decoding="async"
                        className="dean-photo relative aspect-[4/5] w-52 rounded-2xl bg-muted object-cover shadow-xl sm:w-60"
                      />
                    )
                  ) : (
                    <span className="relative flex aspect-[4/5] w-52 items-center justify-center rounded-2xl bg-background shadow-xl sm:w-60">
                      <UserRound aria-hidden="true" className="size-20 text-muted-foreground" />
                    </span>
                  )}
                </div>
                <div className="relative mt-7 max-w-sm">
                  <span className="mx-auto mb-3 block h-1 w-12 rounded-full bg-campus-gold" />
                  {dean.lecturer_slug ? (
                    <Link
                      to="/dosen/$slug"
                      params={{ slug: dean.lecturer_slug }}
                      className="text-xl font-extrabold  text-foreground hover:text-primary hover:underline"
                    >
                      {dean.title}
                    </Link>
                  ) : (
                    <h3 className="text-xl font-extrabold  text-foreground">{dean.title}</h3>
                  )}
                  {dean.subtitle && (
                    <p className="mt-2 text-sm font-medium leading-6 text-muted-foreground">
                      {dean.subtitle}
                    </p>
                  )}
                  <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
                    Fakultas Hukum · UM Kendari
                  </p>
                </div>
              </div>
              <div className="relative px-6 py-9 sm:px-10 sm:py-12 lg:px-14">
                <Quote
                  aria-hidden="true"
                  className="absolute right-7 top-7 size-16 text-campus-gold/20 sm:right-10 sm:top-9 sm:size-20"
                />
                <div className="relative max-w-none">
                  <p className="mb-5 text-xs font-bold uppercase tracking-[0.2em] text-primary">
                    Sambutan Dekan
                  </p>
                  <div className="mb-7 h-1 w-14 rounded-full bg-campus-red" />
                  <div className="space-y-3 text-[0.95rem] leading-7 text-muted-foreground sm:text-base sm:leading-8">
                    {(dean.body || "")
                      .split(/\n{2,}/)
                      .filter((paragraph) => paragraph.trim())
                      .map((paragraph, index) => (
                        <p key={index} className="whitespace-pre-wrap text-justify hyphens-auto">
                          {paragraph.trim()}
                        </p>
                      ))}
                  </div>
                  <div className="mt-9 flex items-center gap-3 border-t border-border pt-6">
                    <span className="flex size-10 items-center justify-center rounded-full bg-campus-gold/15 text-primary">
                      <Scale aria-hidden="true" className="size-5" />
                    </span>
                    <p className="text-xs font-semibold leading-5 text-muted-foreground">
                      Bersama membangun Fakultas Hukum yang unggul, berintegritas, dan berkemajuan.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </article>
        )}
      </Section>

      <Section
        id="prodi"
        title="Pimpinan Fakultas"
        subtitle="Mengenal para pimpinan yang mengemban amanah dalam memajukan Fakultas Hukum Universitas Muhammadiyah Kendari"
        center
        dark
        ornament
      >
        <ProgramLeaderSlider items={home.program_leaders} />
      </Section>

      <Section id="tentang" title="Tentang Fakultas" muted>
        {!about ? (
          <EmptyState>Ringkasan dan foto fakultas belum tersedia.</EmptyState>
        ) : (
          <article className="about-panel grid items-center gap-8 rounded-2xl bg-card p-5 sm:p-8 md:grid-cols-2 md:gap-12">
            <div className="relative">
              {about.media_url ? (
                <img
                  src={about.media_url}
                  alt="Fakultas Hukum"
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] w-full rounded-xl object-cover"
                />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-muted">
                  <Scale aria-hidden="true" className="size-20 text-primary/25" />
                </div>
              )}
              {about.value && (
                <div className="absolute -bottom-5 left-4 right-4 flex items-center gap-4 rounded-xl bg-card p-4 shadow-xl">
                  <span className="portal-gradient flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-foreground">
                    <Users aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xl font-extrabold text-foreground">{about.value}</p>
                    <p className="text-xs text-muted-foreground">{about.subtitle}</p>
                  </div>
                </div>
              )}
            </div>
            <div>
              <div className="mb-4 flex gap-1">
                <span className="h-1 w-10 bg-campus-red" />
                <span className="h-1 w-3 bg-campus-gold" />
              </div>
              <h3 className="text-2xl font-extrabold text-foreground">{about.title}</h3>
              <div className="mt-5 space-y-3 text-sm leading-7 text-muted-foreground">
                {(about.body || "")
                  .split(/\n{2,}/)
                  .filter((paragraph) => paragraph.trim())
                  .map((paragraph, index) => (
                    <p key={index} className="whitespace-pre-wrap text-justify hyphens-auto">
                      {paragraph.trim()}
                    </p>
                  ))}
              </div>
              {about.link_url && (
                <Button asChild variant="outline" className="mt-6">
                  <ContentLink item={about}>
                    {about.link_label || "Selengkapnya"}
                    <ArrowRight aria-hidden="true" />
                  </ContentLink>
                </Button>
              )}
            </div>
          </article>
        )}
      </Section>

      {horizontalBanner && (
        <section aria-label="Banner beranda" className="bg-background">
          <div className="mx-auto max-w-portal px-4 pb-14 sm:px-6 lg:px-8">
            <ContentLink
              item={horizontalBanner}
              className="block overflow-hidden rounded-2xl border shadow-lg"
            >
              <img
                src={horizontalBanner.image_url}
                alt={horizontalBanner.title}
                loading="lazy"
                decoding="async"
                className="block aspect-[16/5] w-full object-cover sm:aspect-[16/4]"
              />
            </ContentLink>
          </div>
        </section>
      )}

      <Section
        id="berita"
        title="Berita Terkini"
        subtitle="Informasi terbaru seputar Fakultas Hukum"
        action={
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/berita">
              Lihat semua <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        }
      >
        {!featuredNews ? (
          <EmptyState>Belum ada berita yang dipublikasikan.</EmptyState>
        ) : (
          <div className={`grid gap-6 ${otherNews.length > 0 ? "lg:grid-cols-2 lg:gap-8" : ""}`}>
            <article className="featured-news group relative min-h-[24rem] overflow-hidden rounded-2xl bg-campus-dark dark:border dark:border-[#781719]/70">
              {featuredNews.cover_image_url && (
                <img
                  src={featuredNews.cover_image_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-campus-dark via-campus-dark/50 to-transparent" />
              <div className="relative flex h-full min-h-[24rem] flex-col justify-end p-6 sm:p-8">
                {featuredNews.published_at && (
                  <time
                    dateTime={featuredNews.published_at}
                    className="flex items-center gap-2 text-xs text-campus-dark-foreground/75 dark:text-campus-gold"
                  >
                    <CalendarDays aria-hidden="true" className="size-4" />
                    {formatWitaDate(featuredNews.published_at)}
                  </time>
                )}
                <h3 className="mt-2.5 text-xl font-extrabold leading-7 text-campus-dark-foreground sm:text-2xl sm:leading-8">
                  <Link
                    to="/berita/$slug"
                    params={{ slug: featuredNews.slug }}
                    className="after:absolute after:inset-0 focus-visible:outline-none"
                  >
                    {featuredNews.title}
                  </Link>
                </h3>
                {featuredNews.summary && (
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-campus-dark-foreground/80">
                    {featuredNews.summary}
                  </p>
                )}
              </div>
            </article>
            {otherNews.length > 0 && (
              <div className="grid content-start gap-3.5">
                {otherNews.map((item) => (
                  <article
                    key={item.id}
                    className="news-list-card relative flex items-center gap-4 rounded-xl bg-card p-2.5 transition-colors hover:bg-muted/40 dark:hover:bg-[#1D202C]"
                  >
                    {item.cover_image_url ? (
                      <img
                        src={item.cover_image_url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-20 w-24 shrink-0 rounded-lg object-cover sm:h-24 sm:w-32"
                      />
                    ) : (
                      <span className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg bg-muted text-primary sm:h-24 sm:w-32">
                        <Newspaper aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      {item.published_at && (
                        <time
                          dateTime={item.published_at}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground"
                        >
                          <CalendarDays aria-hidden="true" className="size-3.5" />
                          {formatWitaDate(item.published_at)}
                        </time>
                      )}
                      <h3 className="mt-1.5 line-clamp-2 text-sm font-bold leading-5 text-foreground">
                        <Link
                          to="/berita/$slug"
                          params={{ slug: item.slug }}
                          className="after:absolute after:inset-0 hover:text-primary"
                        >
                          {item.title}
                        </Link>
                      </h3>
                      {item.summary && (
                        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                          {item.summary}
                        </p>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </Section>

      <Section
        id="agenda"
        title="Agenda Kegiatan"
        action={
          <Button asChild variant="ghost" className="rounded-full">
            <Link to="/agenda">
              Semua <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        }
      >
        {content.agendas.length === 0 ? (
          <EmptyState>Belum ada agenda mendatang.</EmptyState>
        ) : (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] table-auto border-collapse text-sm">
                <thead className="portal-gradient text-primary-foreground">
                  <tr>
                    <th className="w-12 whitespace-nowrap px-3 py-3.5 text-center font-semibold">
                      No
                    </th>
                    <th className="min-w-[240px] px-4 py-3.5 text-left font-semibold">Kegiatan</th>
                    <th className="min-w-[210px] whitespace-nowrap px-4 py-3.5 text-left font-semibold">
                      Waktu (WITA)
                    </th>
                    <th className="min-w-[160px] px-4 py-3.5 text-left font-semibold">Lokasi</th>
                    <th className="w-28 whitespace-nowrap px-4 py-3.5 text-center font-semibold">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {content.agendas.map((item, index) => (
                    <tr
                      key={item.id}
                      className="transition-colors odd:bg-background even:bg-muted/20 hover:bg-muted/40 dark:odd:bg-[#171A26] dark:even:bg-[#1D202C]/70 dark:hover:bg-[#241319]"
                    >
                      <td className="px-3 py-3.5 text-center align-middle text-muted-foreground">
                        {index + 1}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <Link
                          to="/agenda/$slug"
                          params={{ slug: item.slug }}
                          className="font-semibold text-foreground transition-colors hover:text-primary"
                        >
                          {item.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-muted-foreground">
                        <span className="inline-flex items-start gap-2">
                          <CalendarDays
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-primary"
                          />
                          <span>
                            <time dateTime={item.starts_at}>
                              {formatWitaDateTime(item.starts_at)}
                            </time>
                            {item.ends_at && (
                              <span className="block text-xs">
                                s.d.{" "}
                                <time dateTime={item.ends_at}>
                                  {formatWitaDateTime(item.ends_at)}
                                </time>
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-middle text-muted-foreground">
                        {item.location ? (
                          <span className="inline-flex items-start gap-2">
                            <MapPin
                              aria-hidden="true"
                              className="mt-0.5 size-4 shrink-0 text-primary"
                            />
                            <span>{item.location}</span>
                          </span>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center align-middle">
                        <Link
                          to="/agenda/$slug"
                          params={{ slug: item.slug }}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/30 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                        >
                          Detail <ArrowRight aria-hidden="true" className="size-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Section>

      <Section
        id="kemitraan"
        title="Mitra Kerja Sama"
        subtitle="Institusi dan organisasi yang menjalin kerja sama dengan Fakultas Hukum"
        center
        muted
      >
        {home.partnerships.length === 0 ? (
          <EmptyState>Belum ada mitra yang dipublikasikan.</EmptyState>
        ) : (
          <div className="partner-viewport overflow-hidden">
            <div
              className={`partner-track flex gap-4 ${home.partnerships.length > 1 ? "partner-track-animated" : "justify-center"}`}
            >
              {partnerItems.map((item, index) => (
                <ContentLink
                  key={`${item.id}-${index}`}
                  item={item}
                  className="block w-44 flex-none"
                >
                  <article className="flex aspect-square w-44 flex-none flex-col items-center justify-between rounded-xl border bg-card p-4 text-center shadow-xs">
                    <div className="flex w-full flex-1 items-center justify-center overflow-hidden p-1">
                      {item.media_url ? (
                        <img
                          src={item.media_url}
                          alt={item.title}
                          loading="lazy"
                          decoding="async"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <Handshake aria-hidden="true" className="size-10 text-primary" />
                      )}
                    </div>
                    <h3 className="mt-2 line-clamp-2 flex h-8 w-full items-center justify-center text-[10px] font-semibold uppercase leading-4 text-muted-foreground">
                      {item.title}
                    </h3>
                  </article>
                </ContentLink>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section
        id="video"
        title="Video Fakultas"
        subtitle="Kenali lebih dekat Fakultas Hukum UMK"
        dark
      >
        {home.video.length === 0 ? (
          <EmptyState dark>Belum ada video yang dipilih untuk ditampilkan.</EmptyState>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {home.video.slice(0, 3).map((item) => {
              const fallbackThumb = toYoutubeThumbnailUrl(item.link_url) ?? item.media_url;
              const thumbnail = toYoutubeHdThumbnailUrl(item.link_url) ?? fallbackThumb;
              return (
                <a
                  key={item.id}
                  href={item.link_url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="video-card group relative block aspect-video overflow-hidden rounded-2xl bg-campus-dark-foreground/5"
                >
                  {thumbnail ? (
                    <img
                      src={thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(event) => {
                        if (fallbackThumb && event.currentTarget.src !== fallbackThumb) {
                          event.currentTarget.src = fallbackThumb;
                        }
                      }}
                      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center">
                      <Play aria-hidden="true" className="size-12 text-campus-dark-foreground/30" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-campus-dark/90 via-transparent to-transparent" />
                  <span className="portal-gradient absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-primary-foreground shadow-xl transition-transform group-hover:scale-110">
                    <Play aria-hidden="true" className="ml-1 size-6 fill-current" />
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <h3 className="line-clamp-2 font-bold text-campus-dark-foreground">
                      {item.title}
                    </h3>
                    {item.body && (
                      <p className="mt-1 line-clamp-1 text-xs text-campus-dark-foreground/60">
                        {item.body}
                      </p>
                    )}
                  </div>
                  <ExternalLink
                    aria-hidden="true"
                    className="absolute right-4 top-4 size-4 text-campus-dark-foreground/70"
                  />
                </a>
              );
            })}
          </div>
        )}
      </Section>
    </main>
  );
}
