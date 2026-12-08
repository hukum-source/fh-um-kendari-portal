import { dashboardMenu, type DashboardSection } from "@/lib/dashboard-menu";
import { dashboardSearchFor, parseDashboardSearch } from "@/lib/dashboard-search";
import { dashboardLoadPlan, resolveDashboardLoadMenu } from "@/lib/dashboard-load-plan";
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { listManagedTendik } from "@/lib/tendik.functions";
import { getStudentLetterWorkspace } from "@/lib/student-letters.functions";
import { listPublishedCustomServices } from "@/lib/service-catalog.functions";
import {
  Search,
  ArrowUpRight,
  ChevronRight,
  Globe,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { SectionKey } from "@/components/cms-workspace";
import {
  getDashboardState,
  getPortalOverviewStats,
  listStudentProfiles,
} from "@/lib/dashboard.functions";
import { getVisitorAnalytics } from "@/lib/traffic.functions";
import { NotificationBell } from "@/components/notification-bell";
import { BroadcastTicker } from "@/components/broadcast-ticker";
import { ThemeToggleButton } from "@/components/portal-floating-tools";
import { listAnnouncements, listMyActiveBroadcasts } from "@/lib/announcements.functions";
import { listLetters } from "@/lib/letters.functions";
import { getLecturerWorkspace } from "@/lib/lecturer.functions";
import { getCmsWorkspace } from "@/lib/cms.functions";
import { listPortalAccounts } from "@/lib/accounts.functions";
import { listAllServiceRequests, listMyServiceRequests } from "@/lib/services.functions";
import { roleCanManageAccounts, roleCanManageContent } from "@/lib/access-rules";
import { supabase } from "@/integrations/supabase/client";
import { PortalLogo } from "@/components/portal-logo";
import { ProfilePhoto } from "@/components/profile-photo";
const AuditLog = lazy(() => import("@/components/audit-log").then((m) => ({ default: m.AuditLog })));
const BackupManager = lazy(() => import("@/components/backup-manager").then((m) => ({ default: m.BackupManager })));
const VisitorAnalytics = lazy(() => import("@/components/visitor-analytics").then((m) => ({ default: m.VisitorAnalytics })));
const TendikManager = lazy(() => import("@/components/tendik-manager").then((m) => ({ default: m.TendikManager })));
const ServiceCatalogManager = lazy(() => import("@/components/service-catalog-manager").then((m) => ({ default: m.ServiceCatalogManager })));
const PartnersManager = lazy(() => import("@/components/partners-manager").then((m) => ({ default: m.PartnersManager })));
const LetterheadManager = lazy(() => import("@/components/letterhead-manager").then((m) => ({ default: m.LetterheadManager })));
const StudentLetters = lazy(() => import("@/components/student-letters").then((m) => ({ default: m.StudentLetters })));
const AccountsManager = lazy(() => import("@/components/accounts-manager").then((m) => ({ default: m.AccountsManager })));
const FileManager = lazy(() => import("@/components/file-manager").then((m) => ({ default: m.FileManager })));
const CmsWorkspace = lazy(() => import("@/components/cms-workspace").then((m) => ({ default: m.CmsWorkspace })));
const ProfileEditor = lazy(() => import("@/components/profile-editor").then((m) => ({ default: m.ProfileEditor })));
const StudentIdentityManager = lazy(() => import("@/components/student-identity-manager").then((m) => ({ default: m.StudentIdentityManager })));
const LecturerWorkspace = lazy(() => import("@/components/lecturer-workspace").then((m) => ({ default: m.LecturerWorkspace })));
const PortalOverview = lazy(() => import("@/components/portal-overview").then((m) => ({ default: m.PortalOverview })));
const AnnouncementsManager = lazy(() => import("@/components/announcements-manager").then((m) => ({ default: m.AnnouncementsManager })));
const LettersManager = lazy(() => import("@/components/letters-manager").then((m) => ({ default: m.LettersManager })));
const StudentServices = lazy(() => import("@/components/service-requests").then((m) => ({ default: m.StudentServices })));
const AdminServiceTabs = lazy(() => import("@/components/admin-service-tabs").then((m) => ({ default: m.AdminServiceTabs })));
const EbimbinganWorkspace = lazy(() => import("@/components/ebimbingan-workspace").then((m) => ({ default: m.EbimbinganWorkspace })));
const InventoryWorkspace = lazy(() => import("@/components/inventory-workspace").then((m) => ({ default: m.InventoryWorkspace })));

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: parseDashboardSearch,
  loaderDeps: ({ search }) => ({ menu: search.menu }),
  loader: async ({ deps }) => {
    const state = await getDashboardState();
    const active = resolveDashboardLoadMenu(state.role, deps.menu, {
      ebimbingan: Boolean(state.canAccessEbimbingan || ((state.role === "student" || state.role === "lecturer" || state.hasLecturerRole) && state.ebimbinganEnabled !== false)),
      inventory: state.canAccessInventory,
    });
    const plan = dashboardLoadPlan(state.role, active);
    // Fetch only data used by the requested section, keeping authorization in each server function.
    const [
      workspace,
      accounts,
      lecturerWorkspace,
      services,
      overviewStats,
      announcements,
      letters,
      visitorAnalytics,
      tendikProfiles,
      studentLetters,
      activeBroadcastResult,
      studentProfilesResult,
      publishedCustomServicesResult,
    ] = await Promise.all([
      plan.cms ? getCmsWorkspace() : Promise.resolve(null),
      plan.accounts
        ? listPortalAccounts().catch(() => null)
        : Promise.resolve(null),
      plan.lecturers ? getLecturerWorkspace() : Promise.resolve(null),
      plan.services && roleCanManageContent(state.role)
        ? listAllServiceRequests().catch(() => null)
        : plan.services && state.role === "student"
          ? listMyServiceRequests().catch(() => null)
          : Promise.resolve(null),
      plan.overview ? getPortalOverviewStats() : Promise.resolve(null),
      plan.announcements ? listAnnouncements().catch(() => null) : Promise.resolve(null),
      plan.letters ? listLetters().catch(() => null) : Promise.resolve(null),
      plan.traffic
        ? getVisitorAnalytics().catch(() => null)
        : Promise.resolve(null),
      plan.tendik ? listManagedTendik().catch(() => null) : Promise.resolve(null),
      plan.studentLetters
        ? getStudentLetterWorkspace().catch(() => null)
        : Promise.resolve(null),
      listMyActiveBroadcasts().catch(() => ({ broadcasts: [] })),
      plan.students ? listStudentProfiles().catch(() => null) : Promise.resolve(null),
      plan.customServices
        ? listPublishedCustomServices().catch(() => ({ services: [] }))
        : Promise.resolve({ services: [] }),
    ]);
    return {
      state,
      workspace,
      accounts,
      lecturerWorkspace,
      services,
      overviewStats,
      announcements,
      letters,
      visitorAnalytics,
      tendikProfiles,
      studentLetters,
      activeBroadcasts: activeBroadcastResult.broadcasts,
      studentProfiles: studentProfilesResult?.students ?? null,
      publishedCustomServices: publishedCustomServicesResult.services,
    };
  },
  errorComponent: DashboardError,
  head: ({ loaderData }) => {
    const roleLabel =
      loaderData?.state.role === "super_admin"
        ? "Super Admin"
        : loaderData?.state.role === "admin"
          ? "Admin"
          : loaderData?.state.role === "lecturer"
            ? "Dosen"
            : loaderData?.state.role === "tendik"
              ? "Tendik"
              : "Mahasiswa";
    const title = `Dashboard ${roleLabel} | FH UM Kendari`;
    const description = `Ruang kerja ${roleLabel} pada Portal Fakultas Hukum Universitas Muhammadiyah Kendari.`;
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
  component: DashboardPage,
});

function DashboardPage() {
  const {
    state,
    workspace,
    accounts,
    lecturerWorkspace,
    services,
    overviewStats,
    announcements,
    letters,
    visitorAnalytics,
    tendikProfiles,
    studentLetters,
    activeBroadcasts,
    studentProfiles,
    publishedCustomServices,
  } = Route.useLoaderData();
  const dashboardRouter = useRouter();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [liveBroadcasts, setLiveBroadcasts] = useState(activeBroadcasts);

  useEffect(() => {
    setLiveBroadcasts(activeBroadcasts);
  }, [activeBroadcasts]);

  useEffect(() => {
    let mounted = true;
    const refreshBroadcasts = async () => {
      try {
        const res = await listMyActiveBroadcasts();
        if (mounted && Array.isArray(res?.broadcasts)) {
          setLiveBroadcasts(res.broadcasts);
        }
      } catch {
        /* Keep existing broadcasts when offline. */
      }
    };
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshBroadcasts();
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshBroadcasts();
      }
    }, 60_000);
    const channel = supabase
      .channel(`dashboard-broadcasts-${state.userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "announcements",
        },
        () => {
          void refreshBroadcasts();
        },
      )
      .subscribe();
    return () => {
      mounted = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(intervalId);
      void supabase.removeChannel(channel);
    };
  }, [state.userId]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  const roleLabel =
    state.role === "super_admin"
      ? "Super Admin"
      : state.role === "admin"
        ? "Admin"
        : state.role === "lecturer"
          ? "Dosen"
          : state.role === "tendik"
            ? "Tendik"
            : state.role === "student"
              ? "Mahasiswa"
              : "Belum ada peran";

  const sidebarAccount = (icons = false) => (
    <div className={`mt-4 flex items-center gap-3 border-t pt-4 ${icons ? "justify-center" : ""}`}>
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-campus-gold/60 bg-muted">
        <ProfilePhoto
          src={state.profile?.photo_url}
          alt={`Foto ${state.profile?.display_name || "akun"}`}
          className="size-full object-cover"
        />
      </span>
      {!icons && (
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">
            {state.profile?.display_name || "Akun"}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{roleLabel}</span>
        </span>
      )}
    </div>
  );

  const isContentAdmin = roleCanManageContent(state.role);
  const canManageAnnouncements = isContentAdmin || state.role === "tendik";
  const canManageCorrespondence = isContentAdmin || state.role === "tendik";
  const isSuperAdmin = state.role === "super_admin";
  const canOpenEbimbingan =
    state.canAccessEbimbingan ||
    ((state.role === "student" || state.role === "lecturer" || state.hasLecturerRole) &&
      state.ebimbinganEnabled !== false);
  type DashSection = DashboardSection;
  const menuGroups = dashboardMenu(state.role, {
    accounts: roleCanManageAccounts(state.role),
    lecturer: isContentAdmin || state.role === "lecturer",
    ebimbingan: canOpenEbimbingan,
    inventory: state.canAccessInventory,
  });
  const items = menuGroups.flatMap((item) => item.sections);
  const { menu, projectId, stage } = Route.useSearch();
  // Resolve deep links only against the current user's available sections.
  const activeItem = items.find((item) => item.key === menu) ?? items[0];
  const active = activeItem?.key ?? "overview";
  const activeGroup = menuGroups.find((item) =>
    item.sections.some((section) => section.key === active),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState("");
  useEffect(() => {
    try {
      setCompact(localStorage.getItem("fh-sidebar") === "compact");
    } catch {
      /* optional */
    }
  }, []);
  function toggleSidebar() {
    setCompact(!compact);
    try {
      localStorage.setItem("fh-sidebar", compact ? "expanded" : "compact");
    } catch {
      /* optional */
    }
  }
  const activeLabel = activeItem?.label ?? "Dashboard";
  const filteredMenu = items.filter((item) =>
    `${item.label} ${item.group}`
      .toLocaleLowerCase("id-ID")
      .includes(menuQuery.trim().toLocaleLowerCase("id-ID")),
  );
  const quickItems = menuGroups
    .filter((item) => item.key !== "overview" && item.key !== "profile")
    .slice(0, 4);
  function openSection(key: DashSection) {
    if (!items.some((item) => item.key === key)) return;
    if (key !== active || (menu && menu !== key)) {
      void navigate({
        to: "/dashboard",
        search: (previous) => dashboardSearchFor(previous, key),
      });
    }
    setMenuOpen(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const todayLabel = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Makassar",
  }).format(new Date());
  const cmsSection: SectionKey | null =
    active === "home" ||
    active === "pages" ||
    active === "news" ||
    active === "agendas" ||
    active === "banners" ||
    active === "navigation" ||
    active === "identity"
      ? active
      : null;

  function SidebarNav({ icons = false }: { icons?: boolean }) {
    return (
      <nav aria-label="Menu dashboard" className="flex flex-col gap-0.5">
        {menuGroups.map(({ key, label, icon: Icon, group, sections }, index) => (
          <div key={key}>
            {index === 0 || menuGroups[index - 1]?.group !== group ? (
              icons ? (
                <div aria-hidden="true" className="mx-2 my-1.5 border-t" />
              ) : (
                <p
                  className={`px-2.5 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/75 ${index === 0 ? "pt-1" : ""}`}
                >
                  {group}
                </p>
              )
            ) : null}
            <Button
              type="button"
              variant="ghost"
              title={label}
              aria-current={activeGroup?.key === key ? "page" : undefined}
              onClick={() =>
                openSection(sections.some((section) => section.key === active) ? active : key)
              }
              className={`group relative flex h-auto min-h-9.5 w-full items-center justify-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors ${icons ? "justify-center px-1" : ""} ${
                activeGroup?.key === key
                  ? "portal-gradient text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground"
                  : "text-muted-foreground hover:bg-primary/5 hover:text-primary"
              }`}
            >
              {activeGroup?.key === key ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-campus-gold"
                />
              ) : null}
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-md transition-colors ${
                  activeGroup?.key === key
                    ? "bg-primary-foreground/15 text-campus-gold"
                    : "bg-muted/80 text-primary group-hover:bg-campus-gold/20"
                }`}
              >
                <Icon aria-hidden="true" className="size-3.5" />
              </span>
              <span className={icons ? "sr-only" : "min-w-0 flex-1 whitespace-normal leading-snug"}>
                {label}
              </span>
              {!icons && sections.length > 1 && (
                <ChevronRight aria-hidden="true" className="size-3 shrink-0 opacity-60" />
              )}
            </Button>
          </div>
        ))}
        <div className="my-3 border-t" />
        <Link
          to="/"
          title={icons ? "Laman publik" : undefined}
          className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-primary/5 hover:text-primary ${icons ? "justify-center px-1" : ""}`}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/80 text-primary">
            <Globe aria-hidden="true" className="size-4" />
          </span>
          <span className={icons ? "sr-only" : undefined}>Laman publik</span>
        </Link>
        <Button
          type="button"
          variant="ghost"
          title="Keluar"
          onClick={() => void signOut()}
          className={`flex h-auto w-full items-center justify-start gap-3 rounded-md px-3 py-2 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive ${icons ? "justify-center px-1" : ""}`}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/80">
            <LogOut aria-hidden="true" className="size-4" />
          </span>
          <span className={icons ? "sr-only" : undefined}>Keluar</span>
        </Button>
      </nav>
    );
  }

  return (
    <div data-dashboard-portal="" className="min-h-screen bg-background">
      <a href="#dashboard-content" className="portal-skip-link">
        Ke isi halaman
      </a>
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="shrink-0 lg:hidden"
            aria-label="Buka menu dashboard"
            onClick={() => setMenuOpen(true)}
          >
            <Menu aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="hidden shrink-0 lg:inline-flex"
            aria-controls="dashboard-sidebar"
            aria-expanded={!compact}
            aria-label={compact ? "Perbesar sidebar" : "Perkecil sidebar"}
            title={compact ? "Perbesar sidebar" : "Perkecil sidebar"}
            onClick={toggleSidebar}
          >
            {compact ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </Button>
          <Link
            to="/"
            className="block w-full min-w-0 max-w-40 sm:max-w-52"
            aria-label="Beranda Fakultas Hukum UM Kendari"
          >
            <PortalLogo />
          </Link>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeToggleButton />
            <Button
              variant="outline"
              size="icon"
              aria-label="Cari menu dashboard"
              title="Cari menu dashboard"
              onClick={() => {
                setMenuQuery("");
                setSearchOpen(true);
              }}
            >
              <Search aria-hidden="true" />
            </Button>
            {state.role && <NotificationBell userId={state.userId} />}
          </div>
          <span className="hidden shrink-0 rounded-full bg-campus-gold/20 px-3 py-1 text-xs font-bold text-primary sm:inline-block">
            {roleLabel}
          </span>
        </div>
        <div aria-hidden="true" className="portal-gradient h-px" />
        <BroadcastTicker items={liveBroadcasts} variant="dashboard" />
      </header>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cari menu dashboard</DialogTitle>
            <DialogDescription>Ruang kerja {roleLabel}</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search
              className="absolute left-3 top-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              autoFocus
              aria-label="Cari menu"
              placeholder="Nama menu atau kategori"
              className="h-10 pl-9"
              value={menuQuery}
              onChange={(event) => setMenuQuery(event.target.value)}
            />
          </div>
          <nav
            aria-label="Hasil pencarian menu"
            className="max-h-[50dvh] overflow-y-auto space-y-1"
          >
            {filteredMenu.map(({ key, label, group, icon: Icon }) => (
              <Button
                key={key}
                variant="ghost"
                className="h-auto w-full justify-start gap-3 py-3 text-left"
                onClick={() => openSection(key)}
              >
                <Icon className="size-4 text-primary" />
                <span className="min-w-0 flex-1 whitespace-normal">
                  <span className="block">{label}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{group}</span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Button>
            ))}
            {filteredMenu.length === 0 && (
              <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                Menu tidak ditemukan.
              </p>
            )}
          </nav>
        </DialogContent>
      </Dialog>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 overflow-y-auto p-4">
          <SheetHeader className="mb-4 border-b pb-4 pr-8 text-left">
            <SheetTitle className="sr-only">Menu {roleLabel}</SheetTitle>
            <Link
              to="/"
              className="block w-full"
              aria-label="Beranda Fakultas Hukum UM Kendari"
              onClick={() => setMenuOpen(false)}
            >
              <PortalLogo />
            </Link>
          </SheetHeader>
          <SidebarNav />
          {sidebarAccount()}
        </SheetContent>
      </Sheet>

      <div
        className={`lg:grid motion-safe:transition-[grid-template-columns] motion-safe:duration-200 ${compact ? "lg:grid-cols-[4.5rem_minmax(0,1fr)]" : "lg:grid-cols-[16rem_minmax(0,1fr)]"}`}
      >
        <aside id="dashboard-sidebar" className="hidden min-w-0 border-r bg-card lg:block">
          <div
            className={`sticky overflow-y-auto py-4 ${
              activeBroadcasts.length > 0
                ? "top-[102px] max-h-[calc(100dvh-102px)]"
                : "top-[65px] max-h-[calc(100dvh-65px)]"
            } ${compact ? "px-1 [&_nav>a]:justify-center [&_nav>button]:justify-center [&_nav>button]:px-1" : "px-4"}`}
          >
            {!compact && (
              <>
                <div className="mb-4 flex items-center justify-between border-b px-3 pb-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Masuk sebagai
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-primary">{roleLabel}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Cari menu sidebar"
                    title="Cari menu"
                    onClick={() => {
                      setMenuQuery("");
                      setSearchOpen(true);
                    }}
                  >
                    <Search />
                  </Button>
                </div>
              </>
            )}
            <SidebarNav icons={compact} />
            {sidebarAccount(compact)}
          </div>
        </aside>

        <main
          id="dashboard-content"
          tabIndex={-1}
          className="dashboard-shell min-w-0 px-4 py-6 sm:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-portal">
            <header className="border-b pb-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex flex-wrap items-center gap-2">
                  Dashboard <ChevronRight className="size-3" aria-hidden="true" />{" "}
                  {activeGroup?.group}
                  {activeGroup && activeGroup.sections.length > 1 && (
                    <>
                      <ChevronRight className="size-3" aria-hidden="true" />
                      {activeGroup.label}
                    </>
                  )}
                </span>
                <span>{todayLabel}</span>
              </div>
              <h1 className="mt-3 text-2xl font-bold text-foreground">{activeLabel}</h1>
              {active === "overview" && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Selamat datang
                  {state.profile?.display_name ? `, ${state.profile.display_name}` : ""}.
                </p>
              )}
            </header>
            {active === "overview" && quickItems.length > 0 && (
              <nav
                aria-label="Akses cepat dashboard"
                className="grid grid-cols-2 gap-2.5 pt-5 sm:gap-3 xl:grid-cols-4"
              >
                {quickItems.map(({ key, label, icon: Icon }) => (
                  <Button
                    key={key}
                    variant="outline"
                    className="h-auto min-h-14 justify-start gap-2 whitespace-normal bg-card px-3 py-2.5 text-left text-xs sm:min-h-16 sm:gap-3 sm:px-4 sm:py-3 sm:text-sm"
                    onClick={() => openSection(key)}
                  >
                    <Icon className="size-4 shrink-0 text-primary sm:size-5" />
                    <span className="min-w-0 flex-1">{label}</span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground sm:size-4" />
                  </Button>
                ))}
              </nav>
            )}
            {activeGroup && activeGroup.sections.length > 1 && (
              <nav
                aria-label={`Bagian ${activeGroup.label}`}
                className="flex flex-wrap gap-1 border-b py-3"
              >
                {activeGroup.sections.map(({ key, label, icon: Icon }) => (
                  <Button
                    key={key}
                    variant={active === key ? "secondary" : "ghost"}
                    aria-current={active === key ? "page" : undefined}
                    onClick={() => openSection(key)}
                    className={`h-auto min-h-9 min-w-0 whitespace-normal text-left ${active === key ? "text-primary" : "text-muted-foreground"}`}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span>{label}</span>
                  </Button>
                ))}
              </nav>
            )}
            <div className="dashboard-panel dashboard-module portal-reveal" key={active}>
              <Suspense fallback={<p role="status" className="py-6 text-sm text-muted-foreground">Memuat bagian ini…</p>}>
              {isContentAdmin && cmsSection ? (
                workspace ? (
                  <CmsWorkspace
                    initialData={workspace}
                    section={cmsSection}
                    onSectionChange={openSection}
                  />
                ) : (
                  <p role="status">Memuat ruang pengelolaan…</p>
                )
              ) : isContentAdmin && active === "overview" ? (
                overviewStats ? (
                  <PortalOverview stats={overviewStats} />
                ) : (
                  <p role="status">
                    Statistik portal belum dapat dimuat. Silakan muat ulang halaman.
                  </p>
                )
              ) : active === "student-letters" && (isContentAdmin || state.role === "student") ? (
                studentLetters ? (
                  <StudentLetters
                    initialData={studentLetters}
                    customServices={publishedCustomServices}
                  />
                ) : (
                  <section className="space-y-3">
                    <p role="alert">Layanan surat belum dapat dimuat.</p>
                    <Button variant="outline" onClick={() => void dashboardRouter.invalidate()}>
                      Muat ulang
                    </Button>
                  </section>
                )
              ) : active === "letters" && canManageCorrespondence ? (
                letters ? (
                  <LettersManager
                    initialData={letters}
                    mode="compose"
                    onNavigateSection={openSection}
                  />
                ) : (
                  <p role="status">
                    Data persuratan belum dapat dimuat. Periksa migration database 0022.
                  </p>
                )
              ) : active === "letter-numbering" && canManageCorrespondence ? (
                <LettersManager
                  initialData={letters ?? { letters: [], events: [] }}
                  mode="numbering"
                  onNavigateSection={openSection}
                />
              ) : active === "announcements" && canManageAnnouncements ? (
                announcements ? (
                  <AnnouncementsManager initialData={announcements} />
                ) : (
                  <p role="status">
                    Pengumuman belum dapat dimuat. Muat ulang halaman atau periksa migrasi database.
                  </p>
                )
              ) : active === "files" ? (
                <FileManager userId={state.userId} />
              ) : active === "service-catalog" && isContentAdmin ? (
                <ServiceCatalogManager
                  studentLetters={studentLetters}
                  onOpenRequests={() => openSection("services")}
                />
              ) : active === "services" && !services ? (
                <section className="space-y-4">
                  <h2 className="font-bold">{activeLabel}</h2>
                  <p role="alert">
                    Daftar pengajuan belum dapat dimuat. Coba ambil ulang data layanan.
                  </p>
                  <Button variant="outline" onClick={() => void dashboardRouter.invalidate()}>
                    Muat ulang layanan
                  </Button>
                </section>
              ) : active === "services" && services ? (
                isContentAdmin ? (
                  <AdminServiceTabs requests={services.requests} letters={studentLetters} />
                ) : (
                  <StudentServices
                    userId={state.userId}
                    initialRequests={services.requests}
                    profile={state.profile}
                    initialCustomServices={publishedCustomServices}
                  />
                )
              ) : active === "letterhead" && isContentAdmin ? (
                <LetterheadManager />
              ) : active === "partners" && isContentAdmin ? (
                <PartnersManager />
              ) : active === "backup" && isSuperAdmin ? (
                <BackupManager />
              ) : active === "traffic" && isSuperAdmin ? (
                visitorAnalytics ? (
                  <VisitorAnalytics data={visitorAnalytics} />
                ) : (
                  <section className="space-y-2">
                    <h2 className="font-bold">Statistik Pengunjung</h2>
                    <p role="status">
                      Data analitik belum dapat dimuat. Periksa tabel page_views dan migrasi
                      database 0018.
                    </p>
                    <Button variant="outline" onClick={() => void dashboardRouter.invalidate()}>
                      Muat ulang data
                    </Button>
                  </section>
                )
              ) : active === "audit" && isSuperAdmin ? (
                <AuditLog />
              ) : active === "accounts" && isSuperAdmin && accounts ? (
                <AccountsManager initialData={accounts} />
              ) : active === "tendik" && isContentAdmin ? (
                tendikProfiles ? (
                  <TendikManager profiles={tendikProfiles} />
                ) : (
                  <section>
                    <p role="alert">Daftar tendik belum dapat dimuat.</p>
                    <Button variant="outline" onClick={() => void dashboardRouter.invalidate()}>
                      Muat ulang tendik
                    </Button>
                  </section>
                )
              ) : active === "students" && isContentAdmin ? (
                studentProfiles ? (
                  <StudentIdentityManager initialStudents={studentProfiles} />
                ) : (
                  <section>
                    <p role="alert">Daftar mahasiswa belum dapat dimuat.</p>
                    <Button variant="outline" onClick={() => void dashboardRouter.invalidate()}>
                      Muat ulang data mahasiswa
                    </Button>
                  </section>
                )
              ) : active === "lecturers" && lecturerWorkspace ? (
                <LecturerWorkspace initialData={lecturerWorkspace} />
              ) : active === "ebimbingan" && canOpenEbimbingan ? (
                <EbimbinganWorkspace
                  userId={state.userId}
                  initialProjectId={projectId}
                  initialStage={stage}
                />
              ) : active === "inventory" && state.canAccessInventory ? (
                <InventoryWorkspace />
              ) : active === "profile" ? (
                <ProfileEditor
                  profile={state.profile}
                  userId={state.userId}
                  role={state.role}
                  studyPrograms={state.studyPrograms}
                />
              ) : state.role ? (
                <section className="space-y-4">
                  <h2 className="text-lg font-semibold">Akun Saya</h2>
                  <div className="flex flex-wrap items-center gap-4 border-y py-4">
                    <span className="flex size-12 items-center justify-center rounded-md bg-card text-primary">
                      <UserRound />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{state.profile?.display_name || "Akun"}</p>
                      <p className="break-all text-sm text-muted-foreground">{state.email}</p>
                    </div>
                    <Button variant="outline" onClick={() => openSection("profile")}>
                      <UserRound className="size-4" />
                      Profil Akun
                    </Button>
                  </div>
                </section>
              ) : (
                <div
                  role="alert"
                  className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground"
                >
                  Akun belum memiliki peran portal. Hubungi pengelola untuk pemeriksaan akses.
                </div>
              )}
              </Suspense>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function DashboardError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-bold text-foreground">Dashboard belum dapat dimuat</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Koneksi ke server sempat terputus. Silakan coba lagi.
        </p>
        <Button
          type="button"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
          className="portal-gradient mt-5 inline-flex rounded-full px-5 py-2 text-sm font-semibold text-primary-foreground"
        >
          Coba lagi
        </Button>
      </div>
    </div>
  );
}
