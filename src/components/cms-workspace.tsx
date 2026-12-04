import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  FilePlus2,
  LoaderCircle,
  Pencil,
  Save,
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
  saveCmsPage,
  saveNavigationItem,
  updatePortalIdentity,
} from "@/lib/cms.functions";
import type { PortalIdentity, SocialProvider } from "@/lib/portal.functions";
import { NewsManager } from "@/components/news-manager";
import { AgendaManager } from "@/components/agenda-manager";
import { HomeManager } from "@/components/home-manager";
import { BannerManager } from "@/components/banner-manager";
import { OpinionManager } from "@/components/opinion-manager";

type Workspace = Awaited<ReturnType<typeof getCmsWorkspace>>;
type PageRow = Workspace["pages"][number];
type MenuRow = Workspace["navigation"][number];
export type SectionKey = "home" | "pages" | "news" | "opinions" | "agendas" | "banners" | "navigation" | "identity";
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
type SocialFormItem = { provider: SocialProvider; url: string; is_visible: boolean; sort_order: number };
type IdentityDraft = {
  name: string;
  short_name: string;
  description: string;
  contact_phone: string;
  contact_phone_visible: boolean;
  contact_email: string;
  contact_email_visible: boolean;
  cta_label: string;
  cta_url: string;
  cta_visible: boolean;
  social_links: SocialFormItem[];
};
type MenuNode = { row: MenuRow; children: MenuNode[] };

const socialLabels: Record<SocialProvider, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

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
    .replace(/^-|-$/g, "");
}

function toIdentityDraft(identity: PortalIdentity | null): IdentityDraft {
  const providers: SocialProvider[] = ["facebook", "instagram", "tiktok", "youtube"];
  return {
    name: identity?.name ?? "Fakultas Hukum Universitas Muhammadiyah Kendari",
    short_name: identity?.short_name ?? "FH UM Kendari",
    description: identity?.description ?? "",
    contact_phone: identity?.contact_phone ?? "",
    contact_phone_visible: identity?.contact_phone_visible ?? true,
    contact_email: identity?.contact_email ?? "",
    contact_email_visible: identity?.contact_email_visible ?? true,
    cta_label: identity?.cta_label ?? "",
    cta_url: identity?.cta_url ?? "",
    cta_visible: identity?.cta_visible ?? true,
    social_links: providers.map((provider, index) => {
      const existing = identity?.social_links.find((item) => item.provider === provider);
      return {
        provider,
        url: existing?.url ?? "",
        is_visible: existing?.is_visible ?? false,
        sort_order: existing?.sort_order ?? index,
      };
    }),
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
  const validTypes: MenuDraft["target_type"][] = ["submenu", "page", "internal", "external", "service", "module"];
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

export function CmsWorkspace({ initialData, section, onSectionChange }: { initialData: Workspace; section: SectionKey; onSectionChange: (section: SectionKey) => void }) {
  const [workspace, setWorkspace] = useState(initialData);
  const activeSection = section;
  const [pageDraft, setPageDraft] = useState<PageDraft | null>(null);
  const [pagePreview, setPagePreview] = useState(false);
  const [menuDraft, setMenuDraft] = useState<MenuDraft | null>(null);
  const [identityDraft, setIdentityDraft] = useState(() => toIdentityDraft(initialData.identity));
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const loadWorkspace = useServerFn(getCmsWorkspace);
  const savePage = useServerFn(saveCmsPage);
  const removePage = useServerFn(deleteCmsPage);
  const saveMenu = useServerFn(saveNavigationItem);
  const removeMenu = useServerFn(deleteNavigationItem);
  const reorderMenu = useServerFn(reorderNavigationItem);
  const saveIdentity = useServerFn(updatePortalIdentity);

  async function refreshWorkspace() {
    const refreshed = await loadWorkspace();
    setWorkspace(refreshed);
  }

  function startPageFromMenu(slug: string, title: string) {
    const existing = workspace.pages.find((page) => page.slug === slug);
    setPageDraft(
      existing
        ? toPageDraft(existing)
        : {
            ...blankPage(),
            title,
            slug,
          },
    );
    setPagePreview(false);
    onSectionChange("pages");
  }

  async function submitPage(status: PageDraft["status"]) {
    if (!pageDraft) return;
    setSaving(true);
    setMessage(null);
    try {
      const input = {
        ...(pageDraft.id ? { id: pageDraft.id } : {}),
        title: pageDraft.title,
        slug: pageDraft.slug,
        summary: pageDraft.summary,
        cover_image_url: pageDraft.cover_image_url,
        body: pageDraft.body,
        status,
      };
      const saved = await savePage({ data: input });
      setWorkspace((current) => ({
        ...current,
        pages: [saved, ...current.pages.filter((page) => page.id !== saved.id)],
      }));
      setPageDraft(toPageDraft(saved));
      setMessage(status === "published" ? "Laman diterbitkan." : "Draf laman tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Laman belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removePageById(page: PageRow) {
    if (!window.confirm(`Hapus laman “${page.title}”?`)) return;
    setMessage(null);
    try {
      await removePage({ data: { id: page.id } });
      setWorkspace((current) => ({ ...current, pages: current.pages.filter((item) => item.id !== page.id) }));
      if (pageDraft?.id === page.id) setPageDraft(null);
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
      setMessage(row.is_visible ? "Menu disembunyikan dari navigasi." : "Menu ditampilkan pada navigasi.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Visibilitas menu belum dapat diubah.");
    }
  }

  async function removeMenuById(row: MenuRow) {
    if (!window.confirm(`Hapus menu “${row.label}”?`)) return;
    try {
      await removeMenu({ data: { id: row.id } });
      setWorkspace((current) => ({ ...current, navigation: current.navigation.filter((item) => item.id !== row.id) }));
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
          name: identityDraft.name,
          short_name: identityDraft.short_name,
          description: identityDraft.description,
          contact_phone: identityDraft.contact_phone || null,
          contact_phone_visible: identityDraft.contact_phone_visible,
          contact_email: identityDraft.contact_email || null,
          contact_email_visible: identityDraft.contact_email_visible,
          cta_label: identityDraft.cta_label || null,
          cta_url: identityDraft.cta_url || null,
          cta_visible: identityDraft.cta_visible,
          social_links: identityDraft.social_links.map((item) => ({
            ...item,
            url: item.url || null,
          })),
        },
      });
      await refreshWorkspace();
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
              {row.target_type === "submenu" ? "Induk menu" : row.target_url ?? "Tujuan belum diatur"}
              {!row.is_visible && " · Tersembunyi"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Pindahkan ${row.label} ke atas`}
              title="Pindah ke atas"
              onClick={() => void moveMenu(row, "up")}
            >
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Pindahkan ${row.label} ke bawah`}
              title="Pindah ke bawah"
              onClick={() => void moveMenu(row, "down")}
            >
              <ArrowDown aria-hidden="true" />
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setMenuDraft(toMenuDraft(row))}>
              <Pencil aria-hidden="true" /> Ubah
            </Button>
            {row.target_type === "page" && row.page_slug && (
              <Button type="button" size="sm" variant="ghost" onClick={() => startPageFromMenu(row.page_slug ?? "", row.label)}>
                <FilePlus2 aria-hidden="true" />
                {workspace.pages.some((page) => page.slug === row.page_slug) ? "Edit isi laman" : "Buat laman"}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => void toggleMenuVisibility(row)}>
              {row.is_visible ? "Sembunyikan" : "Tampilkan"}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Hapus ${row.label}`}
              title="Hapus menu"
              onClick={() => void removeMenuById(row)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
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
          <h2 id="cms-title" className="mt-2 text-2xl font-bold text-foreground">Konten Publik</h2>
        </div>
      </div>

      {message && <p role="status" className="mt-4 text-sm text-muted-foreground">{message}</p>}

      {activeSection === "pages" && (
        <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
          <div>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="font-semibold text-foreground">Daftar laman</h3>
              <Button type="button" size="sm" onClick={() => { setPageDraft(blankPage()); setPagePreview(false); }}>
                <FilePlus2 aria-hidden="true" /> Buat laman
              </Button>
            </div>
            {workspace.pages.length === 0 ? (
              <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
                Belum ada laman tersimpan.
              </p>
            ) : (
              <div className="divide-y border-y">
                {workspace.pages.map((page) => (
                  <article key={page.id} className="flex items-start justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <h4 className="truncate font-semibold text-foreground">{page.title}</h4>
                      <p className="mt-1 truncate text-xs text-muted-foreground">/laman/{page.slug}</p>
                      <p className="mt-2 text-xs font-medium text-primary">
                        {page.status === "published" ? "Terbit" : "Draf"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${page.title}`} onClick={() => { setPageDraft(toPageDraft(page)); setPagePreview(false); }}>
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" aria-label={`Hapus ${page.title}`} onClick={() => void removePageById(page)}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {pageDraft && (
            <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 className="font-semibold text-foreground">{pageDraft.id ? "Edit laman" : "Laman baru"}</h3>
                <Button type="button" size="icon" variant="ghost" aria-label="Pratinjau laman" onClick={() => setPagePreview((value) => !value)}>
                  <Eye aria-hidden="true" />
                </Button>
              </div>
              {pagePreview ? (
                <article className="border bg-card p-5">
                  <p className="text-xs font-bold uppercase text-primary">Pratinjau</p>
                  <h4 className="mt-3 text-xl font-bold text-foreground">{pageDraft.title || "Judul laman"}</h4>
                  {pageDraft.summary && <p className="mt-2 text-sm text-muted-foreground">{pageDraft.summary}</p>}
                  <div className="mt-4 whitespace-pre-wrap text-sm leading-7 text-foreground">
                    {pageDraft.body || "Isi laman belum ditambahkan."}
                  </div>
                </article>
              ) : (
                <div className="grid gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="page-title">Judul laman</Label>
                    <Input
                      id="page-title"
                      value={pageDraft.title}
                      maxLength={200}
                      onChange={(event) => setPageDraft((current) => current && ({
                        ...current,
                        title: event.target.value,
                        slug: current.id ? current.slug : slugify(event.target.value),
                      }))}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="page-slug">Alamat laman</Label>
                    <Input
                      id="page-slug"
                      value={pageDraft.slug}
                      maxLength={120}
                      onChange={(event) => setPageDraft((current) => current && ({ ...current, slug: slugify(event.target.value) }))}
                    />
                    <p className="text-xs text-muted-foreground">/laman/{pageDraft.slug || "alamat-laman"}</p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="page-summary">Ringkasan</Label>
                    <Textarea id="page-summary" value={pageDraft.summary} rows={2} maxLength={800} onChange={(event) => setPageDraft((current) => current && ({ ...current, summary: event.target.value }))} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="page-body">Isi laman</Label>
                    <Textarea id="page-body" value={pageDraft.body} rows={8} maxLength={50000} onChange={(event) => setPageDraft((current) => current && ({ ...current, body: event.target.value }))} />
                    <p className="text-xs text-muted-foreground">Teks ditampilkan sebagai teks biasa; fitur editor berformat dan lampiran menyusul.</p>
                  </div>
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={saving || !pageDraft.title || !pageDraft.slug} onClick={() => void submitPage("draft")}>
                  {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
                  Simpan draf
                </Button>
                <Button type="button" className="portal-gradient text-primary-foreground" disabled={saving || !pageDraft.title || !pageDraft.slug} onClick={() => void submitPage("published")}>
                  Terbitkan
                </Button>
                {pageDraft.status === "published" && pageDraft.slug && (
                  <Button asChild type="button" variant="ghost">
                    <Link to="/laman/$slug" params={{ slug: pageDraft.slug }}>Lihat laman</Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {activeSection === "home" && <HomeManager initialItems={workspace.homeItems} onItemsChange={(homeItems) => setWorkspace((current) => ({ ...current, homeItems }))} />}

      {activeSection === "news" && <NewsManager initialNews={workspace.news} />}

      {activeSection === "opinions" && <OpinionManager initialOpinions={workspace.opinions} />}

      {activeSection === "agendas" && <AgendaManager initialAgendas={workspace.agendas} />}

      {activeSection === "banners" && <BannerManager initialBanners={workspace.banners} onBannersChange={(banners) => setWorkspace((current) => ({ ...current, banners }))} />}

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
              <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">Belum ada menu.</p>
            ) : (
              <div className="divide-y border-y">{menuTree.map((node) => renderMenuNode(node))}</div>
            )}
          </div>

          {menuDraft && (
            <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-semibold text-foreground">{menuDraft.id ? "Ubah menu" : "Menu baru"}</h3>
                <Button type="button" variant="ghost" size="sm" onClick={() => setMenuDraft(null)}>Batal</Button>
              </div>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="menu-label">Nama menu</Label>
                  <Input id="menu-label" value={menuDraft.label} maxLength={100} onChange={(event) => setMenuDraft((current) => current && ({ ...current, label: event.target.value }))} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="menu-parent">Menu induk</Label>
                  <select
                    id="menu-parent"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    value={menuDraft.parent_id ?? ""}
                    onChange={(event) => setMenuDraft((current) => current && ({ ...current, parent_id: event.target.value || null }))}
                  >
                    <option value="">Menu utama</option>
                    {workspace.navigation
                      .filter((item) => item.id !== menuDraft.id)
                      .map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="menu-type">Tujuan</Label>
                  <select
                    id="menu-type"
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                    value={menuDraft.target_type}
                    onChange={(event) => setMenuDraft((current) => current && ({ ...current, target_type: event.target.value as MenuDraft["target_type"] }))}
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
                    <Input id="menu-page-slug" value={menuDraft.page_slug ?? ""} maxLength={120} onChange={(event) => setMenuDraft((current) => current && ({ ...current, page_slug: slugify(event.target.value) }))} />
                  </div>
                ) : menuDraft.target_type !== "submenu" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="menu-target-url">Tautan tujuan</Label>
                    <Input id="menu-target-url" value={menuDraft.target_url ?? ""} maxLength={2048} placeholder={menuDraft.target_type === "external" ? "https://…" : "/alamat-portal"} onChange={(event) => setMenuDraft((current) => current && ({ ...current, target_url: event.target.value || null }))} />
                  </div>
                ) : null}
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Switch checked={menuDraft.is_visible} onCheckedChange={(checked) => setMenuDraft((current) => current && ({ ...current, is_visible: checked }))} />
                  Tampilkan pada navigasi publik
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <Switch checked={menuDraft.is_active} onCheckedChange={(checked) => setMenuDraft((current) => current && ({ ...current, is_active: checked }))} />
                  Aktif
                </label>
                <div className="grid gap-2">
                  <Label htmlFor="menu-order">Urutan</Label>
                  <Input id="menu-order" type="number" value={menuDraft.sort_order} onChange={(event) => setMenuDraft((current) => current && ({ ...current, sort_order: Number(event.target.value) }))} />
                </div>
                <Button type="button" disabled={saving || !menuDraft.label.trim()} className="portal-gradient text-primary-foreground" onClick={() => void submitMenu()}>
                  {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
                  Simpan menu
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSection === "identity" && (
        <div className="mt-6 grid max-w-3xl gap-5">
          <div className="grid gap-2">
            <Label htmlFor="identity-name">Nama fakultas</Label>
            <Input id="identity-name" value={identityDraft.name} maxLength={160} onChange={(event) => setIdentityDraft((current) => ({ ...current, name: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="identity-short-name">Nama singkat</Label>
            <Input id="identity-short-name" value={identityDraft.short_name} maxLength={80} onChange={(event) => setIdentityDraft((current) => ({ ...current, short_name: event.target.value }))} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="identity-description">Deskripsi</Label>
            <Textarea id="identity-description" value={identityDraft.description} rows={3} maxLength={500} onChange={(event) => setIdentityDraft((current) => ({ ...current, description: event.target.value }))} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="identity-phone">Nomor kontak</Label>
              <Input id="identity-phone" type="tel" value={identityDraft.contact_phone} maxLength={40} onChange={(event) => setIdentityDraft((current) => ({ ...current, contact_phone: event.target.value }))} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={identityDraft.contact_phone_visible} aria-label="Tampilkan nomor kontak" onCheckedChange={(checked) => setIdentityDraft((current) => ({ ...current, contact_phone_visible: checked }))} />
                Tampilkan nomor kontak
              </label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="identity-email">Email kontak</Label>
              <Input id="identity-email" type="email" value={identityDraft.contact_email} maxLength={254} onChange={(event) => setIdentityDraft((current) => ({ ...current, contact_email: event.target.value }))} />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Switch checked={identityDraft.contact_email_visible} aria-label="Tampilkan email kontak" onCheckedChange={(checked) => setIdentityDraft((current) => ({ ...current, contact_email_visible: checked }))} />
                Tampilkan email kontak
              </label>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="identity-cta-label">Teks tombol kontak</Label>
              <Input id="identity-cta-label" value={identityDraft.cta_label} maxLength={80} onChange={(event) => setIdentityDraft((current) => ({ ...current, cta_label: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="identity-cta-url">Tujuan tombol</Label>
              <Input id="identity-cta-url" value={identityDraft.cta_url} maxLength={2048} placeholder="https://… atau /laman/kontak" onChange={(event) => setIdentityDraft((current) => ({ ...current, cta_url: event.target.value }))} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={identityDraft.cta_visible} aria-label="Tampilkan tombol kontak" onCheckedChange={(checked) => setIdentityDraft((current) => ({ ...current, cta_visible: checked }))} />
            Tampilkan tombol kontak
          </label>
          <fieldset className="grid gap-3 border-t pt-5">
            <legend className="font-semibold text-foreground">Media sosial</legend>
            {identityDraft.social_links.map((item, index) => (
              <div key={item.provider} className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_5rem_auto] sm:items-center">
                <span className="text-sm font-medium text-foreground">{socialLabels[item.provider]}</span>
                <Input
                  aria-label={`Tautan ${socialLabels[item.provider]}`}
                  type="url"
                  placeholder="https://…"
                  value={item.url}
                  onChange={(event) => setIdentityDraft((current) => ({
                    ...current,
                    social_links: current.social_links.map((social, socialIndex) => socialIndex === index ? { ...social, url: event.target.value } : social),
                  }))}
                />
                <Input
                  type="number"
                  min={0}
                  max={10}
                  aria-label={`Urutan ${socialLabels[item.provider]}`}
                  value={item.sort_order}
                  onChange={(event) => setIdentityDraft((current) => ({
                    ...current,
                    social_links: current.social_links.map((social, socialIndex) => socialIndex === index ? { ...social, sort_order: Number(event.target.value) } : social),
                  }))}
                />
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    checked={item.is_visible}
                    aria-label={`Tampilkan ${socialLabels[item.provider]}`}
                    onCheckedChange={(checked) => setIdentityDraft((current) => ({
                      ...current,
                      social_links: current.social_links.map((social, socialIndex) => socialIndex === index ? { ...social, is_visible: checked } : social),
                    }))}
                  />
                  Tampilkan
                </label>
              </div>
            ))}
          </fieldset>
          <div>
            <Button type="button" disabled={saving} className="portal-gradient text-primary-foreground" onClick={() => void submitIdentity()}>
              {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />}
              Simpan identitas
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}