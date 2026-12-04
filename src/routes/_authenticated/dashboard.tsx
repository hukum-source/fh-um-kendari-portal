import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  CalendarDays,
  FileText,
  Globe,
  GraduationCap,
  Info,
  Image,
  LayoutList,
  LayoutTemplate,
  LogOut,
  Menu,
  Newspaper,
  Quote,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { AccountsManager } from "@/components/accounts-manager";
import { CmsWorkspace, type SectionKey } from "@/components/cms-workspace";
import { ProfileEditor } from "@/components/profile-editor";
import { LecturerWorkspace } from "@/components/lecturer-workspace";
import { getDashboardState } from "@/lib/dashboard.functions";
import { getLecturerWorkspace } from "@/lib/lecturer.functions";
import { getCmsWorkspace } from "@/lib/cms.functions";
import { listPortalAccounts } from "@/lib/accounts.functions";
import { roleCanManageAccounts, roleCanManageContent } from "@/lib/access-rules";
import { supabase } from "@/integrations/supabase/client";
import fhUmkendariLogo from "@/assets/fh-umkendari-logo.png.asset.json";

export const Route = createFileRoute("/_authenticated/dashboard")({
  loader: async () => {
    const state = await getDashboardState();
    const isContentAdmin = roleCanManageContent(state.role);
    const workspace = isContentAdmin ? await getCmsWorkspace() : null;
    const accounts = roleCanManageAccounts(state.role) ? await listPortalAccounts() : null;
    const lecturerWorkspace = isContentAdmin || state.role === "lecturer" ? await getLecturerWorkspace() : null;
    return { state, workspace, accounts, lecturerWorkspace };
  },
  head: ({ loaderData }) => {
    const roleLabel =
      loaderData?.state.role === "super_admin"
        ? "Super Admin"
        : loaderData?.state.role === "admin"
          ? "Admin"
          : loaderData?.state.role === "lecturer"
            ? "Dosen"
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
  const { state, workspace, accounts, lecturerWorkspace } = Route.useLoaderData();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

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
          : state.role === "student"
            ? "Mahasiswa"
            : "Belum ada peran";

  const isContentAdmin = roleCanManageContent(state.role);
  const isSuperAdmin = state.role === "super_admin";
  type DashSection = SectionKey | "accounts" | "profile" | "overview" | "lecturers";
  const items: Array<{ key: DashSection; label: string; icon: LucideIcon }> = isContentAdmin
    ? [
        { key: "home", label: "Beranda", icon: LayoutTemplate },
        { key: "pages", label: "Laman", icon: FileText },
        { key: "news", label: "Berita", icon: Newspaper },
        { key: "opinions", label: "Opini & Artikel", icon: Quote },
        { key: "agendas", label: "Agenda", icon: CalendarDays },
        { key: "banners", label: "Banner", icon: Image },
        { key: "lecturers", label: "Dosen", icon: GraduationCap },
        { key: "navigation", label: "Menu", icon: LayoutList },
        { key: "identity", label: "Identitas", icon: Info },
        ...(isSuperAdmin && accounts ? [{ key: "accounts" as const, label: "Akun & Peran", icon: Users }] : []),
      ]
    : state.role
      ? [
          { key: "overview", label: "Ringkasan", icon: Info },
          ...(state.role === "lecturer" && lecturerWorkspace ? [{ key: "lecturers" as const, label: "Profil Akademik", icon: GraduationCap }] : []),
          { key: "profile", label: "Profil Akun", icon: UserRound },
        ]
      : [{ key: "overview", label: "Ringkasan", icon: Info }];
  const [active, setActive] = useState<DashSection>(items[0]?.key ?? "overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const cmsSection: SectionKey | null =
    active === "home" || active === "pages" || active === "news" || active === "opinions" || active === "agendas" || active === "banners" || active === "navigation" || active === "identity"
      ? active
      : null;

  function SidebarNav() {
    return (
      <nav aria-label="Menu dashboard" className="flex flex-col gap-1">
        {items.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-current={active === key ? "page" : undefined}
            onClick={() => {
              setActive(key);
              setMenuOpen(false);
            }}
            className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors ${
              active === key ? "portal-gradient text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            }`}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {label}
          </button>
        ))}
        <div className="my-2 border-t" />
        <Link
          to="/"
          className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Globe aria-hidden="true" className="size-4 shrink-0" /> Laman publik
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <LogOut aria-hidden="true" className="size-4 shrink-0" /> Keluar
        </button>
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-card">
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
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src={fhUmkendariLogo.url} alt="" className="size-10 shrink-0 object-contain" />
            <span className="min-w-0">
              <span className="block font-bold leading-tight text-foreground">Ruang Kerja Fakultas</span>
              <span className="block truncate text-xs text-muted-foreground">{state.email}</span>
            </span>
          </Link>
        </div>
      </header>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 p-4">
          <SheetHeader className="mb-4 text-left">
            <SheetTitle>Menu {roleLabel}</SheetTitle>
          </SheetHeader>
          <SidebarNav />
        </SheetContent>
      </Sheet>

      <div className="lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="hidden border-r bg-card lg:block">
          <div className="sticky top-[65px] p-4">
            <p className="mb-3 px-3 text-xs font-bold uppercase text-primary">{roleLabel}</p>
            <SidebarNav />
          </div>
        </aside>

        <main className="dashboard-shell min-w-0 px-4 py-8 sm:px-6 lg:px-8">
          <div className="dashboard-welcome portal-reveal mb-8 p-5 sm:p-6">
            <p className="text-xs font-bold uppercase text-primary lg:hidden">{roleLabel}</p>
            <h1 className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">
              {state.profile?.display_name ? `Selamat datang, ${state.profile.display_name}` : "Dashboard"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">Fakultas Hukum Universitas Muhammadiyah Kendari</p>
          </div>

          <div className="dashboard-panel portal-reveal" key={active}>
          {isContentAdmin && cmsSection ? (
            workspace ? (
              <CmsWorkspace initialData={workspace} section={cmsSection} onSectionChange={setActive} />
            ) : (
              <p role="status">Memuat ruang pengelolaan…</p>
            )
          ) : active === "accounts" && isSuperAdmin && accounts ? (
            <AccountsManager initialData={accounts} />
          ) : active === "lecturers" && lecturerWorkspace ? (
            <LecturerWorkspace initialData={lecturerWorkspace} />
          ) : active === "profile" ? (
            <ProfileEditor profile={state.profile} />
          ) : state.role === "lecturer" ? (
            <div className="border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
              Profil akademik dan data publikasi dikelola di ruang dosen. Informasi pribadi tetap dibatasi pada akun Anda. Buka menu Profil Saya untuk memperbarui data.
            </div>
          ) : state.role === "student" ? (
            <div className="border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
              Pengajuan layanan mahasiswa akan tampil di sini setelah modul layanan tersedia. Buka menu Profil Saya untuk memperbarui data.
            </div>
          ) : (
            <div role="alert" className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground">
              Akun belum memiliki peran portal. Hubungi pengelola untuk pemeriksaan akses.
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
  );
}
