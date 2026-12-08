import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  EyeOff,
  Eye,
  FilePlus2,
  LoaderCircle,
  Pencil,
  Save,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteCmsPage,
  deleteNavigationItem,
  getCmsWorkspace,
  reorderNavigationItem,
  saveNavigationItem,
  updatePortalIdentity,
} from "@/lib/cms.functions";
import {
  socialProviderLabels,
  socialProviders,
  type PortalIdentity,
  type SocialProvider,
} from "@/lib/portal.functions";
import { NewsManager } from "@/components/news-manager";
import { AgendaManager } from "@/components/agenda-manager";
import { HomeManager } from "@/components/home-manager";
import { BannerManager } from "@/components/banner-manager";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { ActionMenu, copyText } from "@/components/action-menu";
import { ImageUploadField } from "@/components/image-upload-field";
import { PortalLogo } from "@/components/portal-logo";
import { WhatsAppIcon } from "@/components/portal-floating-tools";
import { isValidWaPhone, normalizeWaPhone } from "@/lib/whatsapp";

type Workspace = Awaited<ReturnType<typeof getCmsWorkspace>>;
type PageRow = Workspace["pages"][number];
type MenuRow = Workspace["navigation"][number];
export type SectionKey =
  "home" | "pages" | "news" | "agendas" | "banners" | "navigation" | "identity";
type PageDraft = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  cover_image_url: string | null;
  body: string;
  status: "draft" | "published";
};
type MenuDraft = {
  id?: string;
  parent_id: string | null;
  label: string;
  target_type: "submenu" | "page" | "internal" | "external" | "service" | "module";
  target_url: string | null;
  page_slug: string | null;
  is_visible: boolean;
  is_active: boolean;
  sort_order: number;
};
type SocialFormItem = {
  provider: SocialProvider;
  label: string;
  url: string;
  is_visible: boolean;
  sort_order: number;
};
type IdentityDraft = {
  logo_url: string;
  name: string;
  name_visible: boolean;
  short_name: string;
  description: string;
  description_visible: boolean;
  contact_phone: string;
  contact_phone_visible: boolean;
  contact_email: string;
  contact_email_visible: boolean;
  whatsapp_number: string;
  whatsapp_visible: boolean;
  whatsapp_message: string;
  cta_label: string;
  cta_url: string;
  cta_visible: boolean;
  social_links: SocialFormItem[];
};
type MenuNode = { row: MenuRow; children: MenuNode[] };

const socialLabels = socialProviderLabels;

const blankPage = (): PageDraft => ({
  title: "",
  slug: "",
  summary: "",
  cover_image_url: null,
  body: "",
  status: "draft",
});

const blankMenu = (): MenuDraft => ({
  parent_id: null,
  label: "",
  target_type: "page",
  target_url: null,
  page_slug: "",
  is_visible: true,
  is_active: true,
  sort_order: 0,
});

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "");
}

function toIdentityDraft(identity: PortalIdentity | null): IdentityDraft {
  const providers: SocialProvider[] = ["facebook", "instagram", "tiktok", "youtube"];
  return {
    logo_url: identity?.logo_url ?? "",
    name: identity?.name ?? "Fakultas Hukum Universitas Muhammadiyah Kendari",
    name_visible: identity?.name_visible ?? false,
    short_name: identity?.short_name ?? "FH UM Kendari",
    description: identity?.description ?? "",
    description_visible: identity?.description_visible ?? false,
    contact_phone: identity?.contact_phone ?? "",
    contact_phone_visible: identity?.contact_phone_visible ?? true,
    contact_email: identity?.contact_email ?? "",
    contact_email_visible: identity?.contact_email_visible ?? true,
    whatsapp_number: identity?.whatsapp_number ?? "",
    whatsapp_visible: identity?.whatsapp_visible ?? true,
    whatsapp_message: identity?.whatsapp_message ?? "",
    cta_label: identity?.cta_label ?? "",
    cta_url: identity?.cta_url ?? "",
    cta_visible: identity?.cta_visible ?? true,
    social_links: [
      ...providers.map((provider, index) => {
        const existing = identity?.social_links.find((item) => item.provider === provider);
        return {
          provider,
          label: existing?.label ?? "",
          url: existing?.url ?? "",
          is_visible: existing?.is_visible ?? false,
          sort_order: existing?.sort_order ?? index,
        };
      }),
      ...(identity?.social_links ?? [])
        .filter((item) => !providers.includes(item.provider))
        .map((item) => ({
          provider: item.provider,
          label: item.label ?? "",
          url: item.url ?? "",
          is_visible: item.is_visible,
          sort_order: item.sort_order,
        })),
    ],
  };
}

function buildMenuTree(items: MenuRow[]) {
  const nodes = items.map((row) => ({ row, children: [] as MenuNode[] }));
  const byId = new Map(nodes.map((node) => [node.row.id, node]));
  const roots: MenuNode[] = [];
  for (const node of nodes) {
    if (node.row.parent_id) {
      const parent = byId.get(node.row.parent_id);
      if (parent) parent.children.push(node);
      else roots.push(node);
    } else {
      roots.push(node);
    }
  }
  const sort = (siblings: MenuNode[]) => {
    siblings.sort((first, second) => first.row.sort_order - second.row.sort_order);
    for (const sibling of siblings) sort(sibling.children);
  };
  sort(roots);
  return roots;
}

function toPageDraft(page: PageRow): PageDraft {
  return {
    id: page.id,
    title: page.title,
    slug: page.slug,
    summary: page.summary,
    cover_image_url: page.cover_image_url,
    body: page.body,
    status: page.status === "published" ? "published" : "draft",
  };
}

function toMenuDraft(row: MenuRow): MenuDraft {
  const validTypes: MenuDraft["target_type"][] = [
    "submenu",
    "page",
    "internal",
    "external",
    "service",
    "module",
  ];
  return {
    id: row.id,
    parent_id: row.parent_id,
    label: row.label,
    target_type: validTypes.includes(row.target_type as MenuDraft["target_type"])
      ? (row.target_type as MenuDraft["target_type"])
      : "page",
    target_url: row.target_url,
    page_slug: row.page_slug,
    is_visible: row.is_visible,
    is_active: row.is_active,
    sort_order: row.sort_order,
  };
}

export function CmsWorkspace({
  initialData,
  section,
  onSectionChange,
}: {
  initialData: Workspace;
  section: SectionKey;
  onSectionChange: (section: SectionKey) => void;
}) {
  const [workspace, setWorkspace] = useState(initialData);
  useEffect(() => {
    setWorkspace(initialData);
  }, [initialData]);
  const activeSection = section;
  const navigate = useNavigate();
  const pagePager = usePagination(workspace.pages, 10);
  const [menuDraft, setMenuDraft] = useState<MenuDraft | null>(null);
  const [identityDraft, setIdentityDraft] = useState(() => toIdentityDraft(initialData.identity));
  const identityFingerprint = JSON.stringify(initialData.identity);
  useEffect(() => {
    setIdentityDraft(toIdentityDraft(initialData.identity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identityFingerprint]);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const loadWorkspace = useServerFn(getCmsWorkspace);
  const removePage = useSavingServerFn(deleteCmsPage);
  const saveMenu = useSavingServerFn(saveNavigationItem);
  const removeMenu = useSavingServerFn(deleteNavigationItem);
  const reorderMenu = useSavingServerFn(reorderNavigationItem);
  const saveIdentity = useSavingServerFn(updatePortalIdentity);

  async function refreshWorkspace() {
    const refreshed = await loadWorkspace();
    setWorkspace(refreshed);
    return refreshed;
  }

  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  async function copyPageLink(slug: string) {
    const ok = await copyText(`/laman/${slug}`);
    setMessage(
      ok
        ? `Tautan /laman/${slug} tersalin. Tempel di kolom tujuan menu (jenis "Laman portal").`
        : "Tautan belum dapat disalin.",
    );
    if (ok) {
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug((c) => (c === slug ? null : c)), 2000);
    }
  }

  function startPageFromMenu(slug: string, title: string) {
    void navigate({ to: "/dashboard/laman/tulis", search: { slug, title } });
  }

  async function removePageById(page: PageRow) {
    if (!(await confirmAction(`Hapus laman “${page.title}”?`))) return;
    setMessage(null);
    try {
      await removePage({ data: { id: page.id } });
      setWorkspace((current) => ({
        ...current,
        pages: current.pages.filter((item) => item.id !== page.id),
      }));
      setMessage("Laman dihapus.");
    } catch {
      setMessage("Laman belum dapat dihapus.");
    }
  }

  async function submitMenu() {
    if (!menuDraft) return;
    setSaving(true);
    setMessage(null);
    try {
      const input = {
        ...(menuDraft.id ? { id: menuDraft.id } : {}),
        ...menuDraft,
        sort_order: Math.round(Number(menuDraft.sort_order) || 0),
      };
      const saved = await saveMenu({ data: input });
      setWorkspace((current) => ({
        ...current,
        navigation: [saved, ...current.navigation.filter((item) => item.id !== saved.id)],
      }));
      setMenuDraft(null);
      setMessage("Menu tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Menu belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleMenuVisibility(row: MenuRow) {
    try {
      await saveMenu({
        data: {
          ...toMenuDraft(row),
          is_visible: !row.is_visible,
        },
      });
      await refreshWorkspace();
      setMessage(
        row.is_visible ? "Menu disembunyikan dari navigasi." : "Menu ditampilkan pada navigasi.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Visibilitas menu belum dapat diubah.");
    }
  }

  async function removeMenuById(row: MenuRow) {
    if (!(await confirmAction(`Hapus menu “${row.label}”?`))) return;
    try {
      await removeMenu({ data: { id: row.id } });
      setWorkspace((current) => ({
        ...current,
        navigation: current.navigation.filter((item) => item.id !== row.id),
      }));
      setMessage("Menu dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Menu belum dapat dihapus.");
    }
  }

  async function moveMenu(row: MenuRow, direction: "up" | "down") {
    try {
      await reorderMenu({ data: { id: row.id, direction } });
      await refreshWorkspace();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Urutan menu belum dapat diubah.");
    }
  }

  async function submitIdentity() {
    setSaving(true);
    setMessage(null);
    try {
      await saveIdentity({
        data: {
          logo_url: identityDraft.logo_url || null,
          name: identityDraft.name,
          name_visible: identityDraft.name_visible,
          short_name: identityDraft.short_name,
          description: identityDraft.description,
          description_visible: identityDraft.description_visible,
          contact_phone: identityDraft.contact_phone || null,
          contact_phone_visible: identityDraft.contact_phone_visible,
          contact_email: identityDraft.contact_email || null,
          contact_email_visible: identityDraft.contact_email_visible,
          whatsapp_number: identityDraft.whatsapp_number.trim() || null,
          whatsapp_visible: identityDraft.whatsapp_visible,
          whatsapp_message: identityDraft.whatsapp_message.trim() || null,
          cta_label: identityDraft.cta_label || null,
          cta_url: identityDraft.cta_url || null,
          cta_visible: identityDraft.cta_visible,
          social_links: identityDraft.social_links.map((item) => ({
            ...item,
            url: item.url || null,
          })),
        },
      });
      const refreshed = await refreshWorkspace();
      setIdentityDraft(toIdentityDraft(refreshed.identity));
      setMessage("Identitas portal tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Identitas portal belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  const menuTree = buildMenuTree(workspace.navigation);

  function renderMenuNode(node: MenuNode): ReactNode {
    const row = node.row;
    return (
      <div key={row.id} className="py-2">
        <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium text-foreground">{row.label}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {row.target_type === "submenu"
                ? "Induk menu"
                : (row.target_url ?? "Tujuan belum diatur")}
              {!row.is_visible && " · Tersembunyi"}
            </p>
          </div>
          <ActionMenu
            label={row.label}
            items={[
              { label: "Ubah", icon: Pencil, onSelect: () => setMenuDraft(toMenuDraft(row)) },
              { label: "Pindah ke atas", icon: ArrowUp, onSelect: () => void moveMenu(row, "up") },
              {
                label: "Pindah ke bawah",
                icon: ArrowDown,
                onSelect: () => void moveMenu(row, "down"),
              },
              {
                label: workspace.pages.some((page) => page.slug === row.page_slug)
                  ? "Edit isi laman"
                  : "Buat laman",
                icon: FilePlus2,
                hidden: !(row.target_type === "page" && row.page_slug),
                onSelect: () => startPageFromMenu(row.page_slug ?? "", row.label),
              },
              {
                label: row.is_visible ? "Sembunyikan" : "Tampilkan",
                icon: row.is_visible ? EyeOff : Eye,
                onSelect: () => void toggleMenuVisibility(row),
              },
              {
                label: "Hapus menu",
                icon: Trash2,
                destructive: true,
                onSelect: () => void removeMenuById(row),
              },
            ]}
          />
        </div>
        {node.children.length > 0 && (
          <div className="ml-4 border-l pl-3">
            {node.children.map((child) => renderMenuNode(child))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="border-t pt-8" aria-labelledby="cms-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase text-primary">Pengelolaan portal</p>
          <h2 id="cms-title" className="mt-2 text-2xl font-bold text-foreground">
            Konten Publik
          </h2>
        </div>
      </div>

      {message && (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          {message}
        </p>
      )}

      {activeSection === "pages" && (
        <div className="mt-6">
          <div>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="font-semibold text-foreground">Daftar laman</h3>
              <Button asChild size="sm" className="portal-gradient text-primary-foreground">
                <Link to="/dashboard/laman/tulis" search={{}}>
                  <FilePlus2 aria-hidden="true" /> Buat laman
                </Link>
              </Button>
            </div>
            {workspace.pages.length === 0 ? (
              <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
                Belum ada laman tersimpan.
              </p>
            ) : (
              <div className="divide-y border-y">
                {pagePager.pageItems.map((page) => (
                  <article key={page.id} className="flex items-start justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <h4 className="truncate font-semibold text-foreground">{page.title}</h4>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        /laman/{page.slug}
                      </p>
                      <p className="mt-2 text-xs font-medium text-primary">
                        {page.status === "published" ? "Terbit" : "Draf"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="rounded-full text-primary"
                        onClick={() => void copyPageLink(page.slug)}
                      >
                        {copiedSlug === page.slug ? (
                          <Check aria-hidden="true" />
                        ) : (
                          <Copy aria-hidden="true" />
                        )}
                        {copiedSlug === page.slug ? "Tersalin" : "Salin tautan"}
                      </Button>
                      <ActionMenu
                        label={page.title}
                        items={[
                          {
                            label: "Edit",
                            icon: Pencil,
                            onSelect: () =>
                              void navigate({
                                to: "/dashboard/laman/tulis",
                                search: { id: page.id },
                              }),
                          },
                          {
                            label: "Salin tautan untuk menu",
                            icon: Copy,
                            onSelect: () => void copyPageLink(page.slug),
                          },
                          {
                            label: "Lihat laman",
                            icon: Eye,
                            hidden: page.status !== "published",
                            onSelect: () =>
                              window.open(`/laman/${page.slug}`, "_blank", "noopener"),
                          },
                          {
                            label: "Hapus",
                            icon: Trash2,
                            destructive: true,
                            onSelect: () => void removePageById(page),
                          },
                        ]}
                      />
                    </div>
                  </article>
                ))}
              </div>
            )}
            <PaginationBar {...pagePager} onPage={pagePager.setPage} label="laman" />
          </div>
        </div>
      )}

      {activeSection === "home" && (
        <HomeManager
          news={workspace.news}
          initialItems={workspace.homeItems}
          onItemsChange={(homeItems) => setWorkspace((current) => ({ ...current, homeItems }))}
        />
      )}

      {activeSection === "news" && (
        <NewsManager
          initialNews={workspace.news}
          onNewsChange={(news) => setWorkspace((current) => ({ ...current, news }))}
          homeItems={workspace.homeItems}
          onItemsChange={(homeItems) => setWorkspace((current) => ({ ...current, homeItems }))}
        />
      )}

      {activeSection === "agendas" && <AgendaManager initialAgendas={workspace.agendas} />}

      {activeSection === "banners" && (
        <BannerManager
          initialBanners={workspace.banners}
          onBannersChange={(banners) => setWorkspace((current) => ({ ...current, banners }))}
        />
      )}

      {activeSection === "navigation" && (
        <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
          <div>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="font-semibold text-foreground">Susunan menu</h3>
              <Button type="button" size="sm" onClick={() => setMenuDraft(blankMenu())}>
                <FilePlus2 aria-hidden="true" /> Tambah menu
              </Button>
            </div>
            {menuTree.length === 0 ? (
              <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
                Belum ada menu.
              </p>
            ) : (
              <div className="divide-y border-y">
                {menuTree.map((node) => renderMenuNode(node))}
              </div>
            )}
          </div>

          {menuDraft && (
            <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-semibold text-foreground">
                  {menuDraft.id ? "Ubah menu" : "Menu baru"}
                </h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => setMenuDraft(null)}>
                  Batal
                </Button>
              </div>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="menu-label">Nama menu</Label>
                  <Input
                    id="menu-label"
                    value={menuDraft.label}
                    maxLength={100}
                    onChange={(event) =>
                      setMenuDraft(
                        (current) => current && { ...current, label: event.target.value },
                      )
                    }
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="menu-parent">Menu induk</Label>
                  <select
                    id="menu-parent"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    value={menuDraft.parent_id ?? ""}
                    onChange={(event) =>
                      setMenuDraft(
                        (current) =>
                          current && { ...current, parent_id: event.target.value || null },
                      )
                    }
                  >
                    <option value="">Menu utama</option>
                    {workspace.navigation
                      .filter((item) => item.id !== menuDraft.id)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="menu-type">Tujuan</Label>
                  <select
                    id="menu-type"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    value={menuDraft.target_type}
                    onChange={(event) =>
                      setMenuDraft(
                        (current) =>
                          current && {
                            ...current,
                            target_type: event.target.value as MenuDraft["target_type"],
                          },
                      )
                    }
                  >
                    <option value="submenu">Induk submenu</option>
                    <option value="page">Laman</option>
                    <option value="internal">Laman portal</option>
                    <option value="external">Tautan luar</option>
                    <option value="service">Layanan</option>
                    <option value="module">Modul portal</option>
                  </select>
                </div>
                {menuDraft.target_type === "page" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="menu-page-slug">Alamat laman</Label>
                    <Input
                      id="menu-page-slug"
                      value={menuDraft.page_slug ?? ""}
                      maxLength={120}
                      onChange={(event) =>
                        setMenuDraft(
                          (current) =>
                            current && { ...current, page_slug: slugify(event.target.value) },
                        )
                      }
                    />
                  </div>
                ) : menuDraft.target_type !== "submenu" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="menu-target-url">Tautan tujuan</Label>
                    <Input
                      id="menu-target-url"
                      value={menuDraft.target_url ?? ""}
                      maxLength={2048}
                      placeholder={
                        menuDraft.target_type === "external" ? "https://…" : "/alamat-portal"
                      }
                      onChange={(event) =>
                        setMenuDraft(
                          (current) =>
                            current && { ...current, target_url: event.target.value || null },
                        )
                      }
                    />
                    {menuDraft.target_type === "module" && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {[
                          { label: "Inventaris", url: "/inventaris", slug: "inventaris" },
                          { label: "Daftar Dosen", url: "/dosen", slug: "daftar-dosen" },
                          {
                            label: "Tendik",
                            url: "/tendik",
                            slug: "daftar-tenaga-kependidikan",
                          },
                          { label: "Berita", url: "/berita", slug: "arsip-berita" },
                          { label: "Agenda", url: "/agenda", slug: "daftar-agenda" },
                          { label: "Mitra", url: "/mitra", slug: "mitra" },
                        ].map((preset) => (
                          <button
                            key={preset.url}
                            type="button"
                            onClick={() =>
                              setMenuDraft(
                                (current) =>
                                  current && {
                                    ...current,
                                    label: current.label.trim() ? current.label : preset.label,
                                    target_url: preset.url,
                                    page_slug: preset.slug,
                                  },
                              )
                            }
                            className={`rounded-md border px-2 py-1 text-xs transition-colors ${menuDraft.target_url === preset.url ? "border-primary bg-primary/10 font-medium text-primary" : "border-input text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Switch
                    checked={menuDraft.is_visible}
                    onCheckedChange={(checked) =>
                      setMenuDraft((current) => current && { ...current, is_visible: checked })
                    }
                  />
                  Tampilkan pada navigasi publik
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Switch
                    checked={menuDraft.is_active}
                    onCheckedChange={(checked) =>
                      setMenuDraft((current) => current && { ...current, is_active: checked })
                    }
                  />
                  Aktif
                </label>
                <div className="grid gap-2">
                  <Label htmlFor="menu-order">Urutan</Label>
                  <Input
                    id="menu-order"
                    type="number"
                    value={menuDraft.sort_order}
                    onChange={(event) =>
                      setMenuDraft(
                        (current) =>
                          current && { ...current, sort_order: Number(event.target.value) },
                      )
                    }
                  />
                </div>
                <Button
                  type="button"
                  disabled={saving || !menuDraft.label.trim()}
                  className="portal-gradient text-primary-foreground"
                  onClick={() => void submitMenu()}
                >
                  {saving ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Save aria-hidden="true" />
                  )}
                  Simpan menu
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSection === "identity" && (
        <div className="mt-6 grid max-w-3xl gap-5">
          <fieldset className="grid gap-3 border-b pb-5">
            <legend className="mb-3 font-semibold">Logo portal</legend>
            <ImageUploadField
              id="identity-logo"
              label="Gambar logo"
              folder="home"
              originalPreview
              value={identityDraft.logo_url}
              onChange={(url) =>
                setIdentityDraft((current) => ({
                  ...current,
                  logo_url: url ? new URL(url, window.location.origin).pathname : "",
                }))
              }
            />
            {!identityDraft.logo_url && (
              <div className="w-full max-w-80">
                <PortalLogo src={null} />
              </div>
            )}
          </fieldset>
          <div className="grid gap-2">
            <Label htmlFor="identity-name">Nama fakultas</Label>
            <Input
              id="identity-name"
              value={identityDraft.name}
              maxLength={160}
              onChange={(event) =>
                setIdentityDraft((current) => ({ ...current, name: event.target.value }))
              }
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch
                checked={identityDraft.name_visible}
                aria-label="Tampilkan nama web"
                onCheckedChange={(checked) =>
                  setIdentityDraft((current) => ({ ...current, name_visible: checked }))
                }
              />
              Tampilkan nama web
            </label>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="identity-short-name">Nama singkat</Label>
            <Input
              id="identity-short-name"
              value={identityDraft.short_name}
              maxLength={80}
              onChange={(event) =>
                setIdentityDraft((current) => ({ ...current, short_name: event.target.value }))
              }
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="identity-description">Deskripsi</Label>
            <Textarea
              id="identity-description"
              value={identityDraft.description}
              rows={3}
              maxLength={500}
              onChange={(event) =>
                setIdentityDraft((current) => ({ ...current, description: event.target.value }))
              }
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch
                checked={identityDraft.description_visible}
                aria-label="Tampilkan deskripsi web"
                onCheckedChange={(checked) =>
                  setIdentityDraft((current) => ({ ...current, description_visible: checked }))
                }
              />
              Tampilkan deskripsi web
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="identity-phone">Nomor kontak</Label>
              <Input
                id="identity-phone"
                type="tel"
                value={identityDraft.contact_phone}
                maxLength={40}
                onChange={(event) =>
                  setIdentityDraft((current) => ({ ...current, contact_phone: event.target.value }))
                }
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch
                  checked={identityDraft.contact_phone_visible}
                  aria-label="Tampilkan nomor kontak"
                  onCheckedChange={(checked) =>
                    setIdentityDraft((current) => ({ ...current, contact_phone_visible: checked }))
                  }
                />
                Tampilkan nomor kontak
              </label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="identity-email">Email kontak</Label>
              <Input
                id="identity-email"
                type="email"
                value={identityDraft.contact_email}
                maxLength={254}
                onChange={(event) =>
                  setIdentityDraft((current) => ({ ...current, contact_email: event.target.value }))
                }
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch
                  checked={identityDraft.contact_email_visible}
                  aria-label="Tampilkan email kontak"
                  onCheckedChange={(checked) =>
                    setIdentityDraft((current) => ({ ...current, contact_email_visible: checked }))
                  }
                />
                Tampilkan email kontak
              </label>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="identity-cta-label">Teks tombol kontak</Label>
              <Input
                id="identity-cta-label"
                value={identityDraft.cta_label}
                maxLength={80}
                onChange={(event) =>
                  setIdentityDraft((current) => ({ ...current, cta_label: event.target.value }))
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="identity-cta-url">Tujuan tombol</Label>
              <Input
                id="identity-cta-url"
                value={identityDraft.cta_url}
                maxLength={2048}
                placeholder="https://… atau /laman/kontak"
                onChange={(event) =>
                  setIdentityDraft((current) => ({ ...current, cta_url: event.target.value }))
                }
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch
              checked={identityDraft.cta_visible}
              aria-label="Tampilkan tombol kontak"
              onCheckedChange={(checked) =>
                setIdentityDraft((current) => ({ ...current, cta_visible: checked }))
              }
            />
            Tampilkan tombol kontak
          </label>
          <fieldset className="grid gap-4 rounded-xl border bg-muted/20 p-4 sm:p-5">
            <legend className="flex items-center gap-2 px-1 font-semibold text-foreground">
              <WhatsAppIcon className="size-4 text-[#15803d]" />
              Manajemen Kontak WhatsApp (wa.me) Layanan Publik
            </legend>
            <p className="text-xs text-muted-foreground">
              Atur nomor WhatsApp dan pesan pembuka yang dipakai oleh ikon WhatsApp mengapung,
              sidebar mobile, serta halaman layanan mahasiswa publik. Jika nomor dikosongkan, sistem
              menggunakan nomor kontak utama fakultas.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="identity-whatsapp-number">Nomor WhatsApp (wa.me)</Label>
                <Input
                  id="identity-whatsapp-number"
                  type="tel"
                  placeholder="081234567890 atau 6281234567890"
                  value={identityDraft.whatsapp_number}
                  maxLength={30}
                  onChange={(event) =>
                    setIdentityDraft((current) => ({
                      ...current,
                      whatsapp_number: event.target.value,
                    }))
                  }
                />
                {identityDraft.whatsapp_number.trim() ? (
                  isValidWaPhone(identityDraft.whatsapp_number) ? (
                    <p className="text-xs text-[#15803d] dark:text-[#4ade80]">
                      Tautan aktif:{" "}
                      {`https://wa.me/${normalizeWaPhone(identityDraft.whatsapp_number)}`}
                    </p>
                  ) : (
                    <p className="text-xs text-destructive">
                      Masukkan minimal 8 digit angka nomor WhatsApp yang valid.
                    </p>
                  )
                ) : null}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="identity-whatsapp-message">Pesan default WhatsApp</Label>
                <Textarea
                  id="identity-whatsapp-message"
                  rows={2}
                  maxLength={300}
                  placeholder="Halo Admin Fakultas Hukum UM Kendari, saya ingin menanyakan informasi layanan publik."
                  value={identityDraft.whatsapp_message}
                  onChange={(event) =>
                    setIdentityDraft((current) => ({
                      ...current,
                      whatsapp_message: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm text-foreground">
              <Switch
                checked={identityDraft.whatsapp_visible}
                aria-label="Tampilkan kontak WhatsApp (wa.me) pada layanan publik"
                onCheckedChange={(checked) =>
                  setIdentityDraft((current) => ({ ...current, whatsapp_visible: checked }))
                }
              />
              Tampilkan kontak WhatsApp (wa.me) pada layanan publik
            </label>
          </fieldset>
          <fieldset className="grid gap-3 border-t pt-5">
            <legend className="font-semibold text-foreground">Media sosial</legend>
            <p className="text-xs text-muted-foreground">
              Kosongkan tautan jika tidak dipakai. Tambahkan media sosial lain dengan tombol di
              bawah.
            </p>
            {identityDraft.social_links.map((item, index) => {
              const fixed = index < 4;
              const updateItem = (patch: Partial<SocialFormItem>) =>
                setIdentityDraft((current) => ({
                  ...current,
                  social_links: current.social_links.map((social, socialIndex) =>
                    socialIndex === index ? { ...social, ...patch } : social,
                  ),
                }));
              return (
                <div
                  key={index}
                  className="grid gap-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-[11rem_minmax(0,1fr)_5rem_auto_auto] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
                >
                  {fixed ? (
                    <span className="text-sm font-medium text-foreground">
                      {socialLabels[item.provider]}
                    </span>
                  ) : (
                    <div className="grid gap-1.5">
                      <select
                        aria-label="Jenis media sosial"
                        value={item.provider}
                        onChange={(e) => updateItem({ provider: e.target.value as SocialProvider })}
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        {socialProviders.map((p) => (
                          <option key={p} value={p}>
                            {socialLabels[p]}
                          </option>
                        ))}
                      </select>
                      {item.provider === "custom" && (
                        <Input
                          aria-label="Nama media sosial"
                          placeholder="Nama, mis. Telegram"
                          maxLength={40}
                          value={item.label}
                          onChange={(e) => updateItem({ label: e.target.value })}
                        />
                      )}
                    </div>
                  )}
                  <Input
                    aria-label={`Tautan ${socialLabels[item.provider]}`}
                    type="url"
                    placeholder="https://…"
                    value={item.url}
                    onChange={(event) =>
                      setIdentityDraft((current) => ({
                        ...current,
                        social_links: current.social_links.map((social, socialIndex) =>
                          socialIndex === index ? { ...social, url: event.target.value } : social,
                        ),
                      }))
                    }
                  />
                  <Input
                    type="number"
                    min={0}
                    max={99}
                    aria-label={`Urutan ${socialLabels[item.provider]}`}
                    value={item.sort_order}
                    onChange={(event) =>
                      setIdentityDraft((current) => ({
                        ...current,
                        social_links: current.social_links.map((social, socialIndex) =>
                          socialIndex === index
                            ? { ...social, sort_order: Number(event.target.value) }
                            : social,
                        ),
                      }))
                    }
                  />
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={item.is_visible}
                      aria-label={`Tampilkan ${socialLabels[item.provider]}`}
                      onCheckedChange={(checked) =>
                        setIdentityDraft((current) => ({
                          ...current,
                          social_links: current.social_links.map((social, socialIndex) =>
                            socialIndex === index ? { ...social, is_visible: checked } : social,
                          ),
                        }))
                      }
                    />
                    Tampilkan
                  </label>
                  {fixed ? (
                    <span className="hidden sm:block sm:w-9" />
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Hapus media sosial ini"
                      className="text-destructive hover:bg-destructive/10"
                      onClick={() =>
                        setIdentityDraft((current) => ({
                          ...current,
                          social_links: current.social_links.filter((_, i) => i !== index),
                        }))
                      }
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </div>
              );
            })}
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={identityDraft.social_links.length >= 20}
                onClick={() =>
                  setIdentityDraft((current) => ({
                    ...current,
                    social_links: [
                      ...current.social_links,
                      {
                        provider: "x",
                        label: "",
                        url: "",
                        is_visible: true,
                        sort_order: current.social_links.length,
                      },
                    ],
                  }))
                }
              >
                <Plus aria-hidden="true" className="text-campus-gold" /> Tambah media sosial
              </Button>
            </div>
          </fieldset>
          <div>
            <Button
              type="button"
              disabled={saving}
              className="portal-gradient text-primary-foreground"
              onClick={() => void submitIdentity()}
            >
              {saving ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <Save aria-hidden="true" />
              )}
              Simpan identitas
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
