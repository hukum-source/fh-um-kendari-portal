import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountsManager } from "@/components/accounts-manager";
import { CmsWorkspace } from "@/components/cms-workspace";
import { ProfileEditor } from "@/components/profile-editor";
import { getDashboardState } from "@/lib/dashboard.functions";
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
    return { state, workspace, accounts };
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
  const { state, workspace, accounts } = Route.useLoaderData();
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

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img src={fhUmkendariLogo.url} alt="" className="size-11 shrink-0 object-contain" />
            <span className="min-w-0">
              <span className="block truncate font-bold text-foreground">Ruang Kerja Fakultas</span>
              <span className="block truncate text-xs text-muted-foreground">{state.email}</span>
            </span>
          </Link>
          <Button type="button" variant="outline" size="sm" onClick={() => void signOut()}>
            <LogOut aria-hidden="true" /> Keluar
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase text-primary">{roleLabel}</p>
            <h1 className="mt-2 text-3xl font-bold text-foreground">
              {state.profile?.display_name ? `Selamat datang, ${state.profile.display_name}` : "Dashboard"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">Fakultas Hukum Universitas Muhammadiyah Kendari</p>
          </div>
          <Button asChild variant="ghost">
            <Link to="/"><UserRound aria-hidden="true" /> Laman publik</Link>
          </Button>
        </div>

        {roleCanManageContent(state.role) ? (
          workspace ? <CmsWorkspace initialData={workspace} /> : <p role="status">Memuat ruang pengelolaan…</p>
        ) : state.role === "lecturer" ? (
          <>
            <div className="mb-8 border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
              Profil akademik dan data publikasi dikelola di ruang dosen. Informasi pribadi tetap dibatasi pada akun Anda.
            </div>
            <ProfileEditor profile={state.profile} />
          </>
        ) : state.role === "student" ? (
          <>
            <div className="mb-8 border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
              Pengajuan layanan mahasiswa akan tampil di sini setelah modul layanan tersedia.
            </div>
            <ProfileEditor profile={state.profile} />
          </>
        ) : (
          <div role="alert" className="border-l-2 border-destructive bg-muted px-5 py-5 text-sm text-muted-foreground">
            Akun belum memiliki peran portal. Hubungi pengelola untuk pemeriksaan akses.
          </div>
        )}

        {state.role === "super_admin" && accounts && <AccountsManager initialData={accounts} />}
      </main>
    </div>
  );
}