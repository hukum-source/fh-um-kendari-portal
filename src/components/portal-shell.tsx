import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  Facebook,
  Instagram,
  Menu,
  Music2,
  Youtube,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/auth-session";
import type { PublicNavigationItem, SocialProvider } from "@/lib/portal.functions";
import fhUmkendariLogo from "@/assets/fh-umkendari-logo.png.asset.json";

type PortalData = {
  identity: {
    name: string;
    short_name: string;
    description: string;
    contact_phone: string | null;
    contact_phone_visible?: boolean;
    contact_email: string | null;
    contact_email_visible?: boolean;
    cta_label: string | null;
    cta_url: string | null;
    cta_visible?: boolean;
    social_links: Array<{
      provider: SocialProvider;
      url: string | null;
      is_visible: boolean;
      sort_order: number;
    }>;
  } | null;
  navigation: PublicNavigationItem[];
  error: string | null;
};

type NavigationNode = { item: PublicNavigationItem; children: NavigationNode[] };

function buildNavigationTree(items: PublicNavigationItem[]) {
  const nodes = items.map((item) => ({ item, children: [] as NavigationNode[] }));
  const byId = new Map(nodes.map((node) => [node.item.id, node]));
  const roots: NavigationNode[] = [];

  for (const node of nodes) {
    if (node.item.parent_id) {
      const parent = byId.get(node.item.parent_id);
      if (parent) parent.children.push(node);
      else roots.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (siblings: NavigationNode[]) => {
    siblings.sort((first, second) => first.item.sort_order - second.item.sort_order);
    for (const sibling of siblings) sortNodes(sibling.children);
  };
  sortNodes(roots);
  return roots;
}

function isHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function NavigationLink({ item }: { item: PublicNavigationItem }) {
  if (item.target_type === "internal" && item.target_url === "/") {
    return (
      <Link to="/" className="nav-link">
        {item.label}
      </Link>
    );
  }

  if ((item.target_type === "internal" || item.target_type === "module") && item.target_url === "/berita") {
    return <Link to="/berita" className="nav-link">{item.label}</Link>;
  }

  if ((item.target_type === "internal" || item.target_type === "module") && item.target_url === "/agenda") {
    return <Link to="/agenda" className="nav-link">{item.label}</Link>;
  }

  if (item.target_type === "page" && item.page_slug) {
    return (
      <Link to="/laman/$slug" params={{ slug: item.page_slug }} className="nav-link">
        {item.label}
      </Link>
    );
  }

  if (item.target_type === "external" && isHttpsUrl(item.target_url)) {
    return (
      <a className="nav-link" href={item.target_url} target="_blank" rel="noreferrer">
        {item.label}
      </a>
    );
  }

  return (
    <span className="nav-link cursor-not-allowed opacity-60" title="Laman belum tersedia">
      {item.label}
    </span>
  );
}

function NavigationBranch({ node }: { node: NavigationNode }) {
  if (node.children.length === 0 && node.item.target_type !== "submenu") {
    return <NavigationLink item={node.item} />;
  }

  return (
    <details className="menu-dropdown">
      <summary className="nav-link flex cursor-pointer list-none items-center gap-1">
        {node.item.label}
        <ChevronDown aria-hidden="true" className="size-3.5" />
      </summary>
      <div className="menu-dropdown-panel">
        {node.children.map((child) => (
          <div className="menu-dropdown-child" key={child.item.id}>
            <NavigationBranch node={child} />
          </div>
        ))}
      </div>
    </details>
  );
}

function FooterMenuSection({ node }: { node: NavigationNode }) {
  const isGroupHeading = node.item.target_type === "submenu" && node.children.length > 0;

  return (
    <li className="mb-5 break-inside-avoid">
      {isGroupHeading ? (
        <p className="text-sm font-semibold text-foreground">{node.item.label}</p>
      ) : (
        <NavigationLink item={node.item} />
      )}
      {node.children.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {node.children.map((child) => (
            <FooterMenuSection key={child.item.id} node={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

function SocialMark({ provider }: { provider: SocialProvider }) {
  if (provider === "facebook") return <Facebook aria-hidden="true" />;
  if (provider === "instagram") return <Instagram aria-hidden="true" />;
  if (provider === "youtube") return <Youtube aria-hidden="true" />;
  return <Music2 aria-hidden="true" />;
}

function AccountActions({ stacked = false }: { stacked?: boolean }) {
  const { session, ready } = useAuthSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  if (!ready) {
    return <span className="text-sm text-muted-foreground" aria-live="polite">Memuat akun…</span>;
  }

  if (!session?.user) {
    return (
      <Button asChild size="sm" className={`portal-gradient text-primary-foreground ${stacked ? "w-full" : ""}`}>
        <Link to="/auth">Masuk</Link>
      </Button>
    );
  }

  return (
    <div className={stacked ? "grid grid-cols-2 gap-2" : "flex items-center gap-2"}>
      <Button asChild size="sm" variant="outline">
        <Link to="/dashboard">Dashboard</Link>
      </Button>
      <Button size="sm" variant="ghost" onClick={() => void signOut()}>
        Keluar
      </Button>
    </div>
  );
}

export function PortalShell({ portal, children }: { portal: PortalData; children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const identity = portal.identity;
  const institutionName = identity?.name ?? "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const shortName = identity?.short_name ?? "FH UM Kendari";
  const socialLinks = (identity?.social_links ?? [])
    .filter((link) => link.is_visible && isHttpsUrl(link.url))
    .sort((first, second) => first.sort_order - second.sort_order);
  const navigationTree = buildNavigationTree(portal.navigation);
  const phoneVisible = Boolean(identity?.contact_phone) && identity?.contact_phone_visible !== false;
  const emailVisible = Boolean(identity?.contact_email) && identity?.contact_email_visible !== false;
  const ctaVisible = Boolean(identity?.cta_label && identity?.cta_url) && identity?.cta_visible !== false;
  const hasTopBar = Boolean(
    phoneVisible || emailVisible || ctaVisible || socialLinks.length > 0,
  );

  async function openContact(url: string) {
    if (url.startsWith("/") && !url.startsWith("//")) {
      window.location.assign(url);
      return;
    }
    if (isHttpsUrl(url)) window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {hasTopBar && (
        <div className="hidden border-b bg-muted/50 sm:block">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {phoneVisible && identity?.contact_phone && (
                <a className="text-muted-foreground hover:text-foreground" href={`tel:${identity.contact_phone.replace(/[^\d+]/g, "")}`}>
                  {identity.contact_phone}
                </a>
              )}
              {emailVisible && identity?.contact_email && (
                <a className="text-muted-foreground hover:text-foreground" href={`mailto:${identity.contact_email}`}>
                  {identity.contact_email}
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {socialLinks.map((social) => (
                <a
                  key={social.provider}
                  href={social.url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Buka ${social.provider} Fakultas Hukum di tab baru`}
                  className="inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <SocialMark provider={social.provider} />
                </a>
              ))}
              {ctaVisible && identity?.cta_label && identity.cta_url && (
                <Button
                  type="button"
                  size="sm"
                  variant="link"
                  className="h-7 px-1"
                  onClick={() => void openContact(identity.cta_url ?? "")}
                >
                  {identity.cta_label}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <header className="portal-header-shadow sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex min-w-0 items-center gap-3" aria-label={`${institutionName}, beranda`}>
            <img src={fhUmkendariLogo.url} alt="" className="size-12 shrink-0 object-contain" />
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight text-foreground sm:text-base">{shortName}</span>
              <span className="block text-[11px] leading-snug text-muted-foreground sm:text-xs">{institutionName}</span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-1 lg:flex">
            {navigationTree.map((node) => (
              <NavigationBranch key={node.item.id} node={node} />
            ))}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <AccountActions />
          </div>

          <div className="flex shrink-0 items-center lg:hidden">
            <Button
              size="icon"
              variant="outline"
              aria-label={mobileOpen ? "Tutup navigasi" : "Buka navigasi"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-primary-navigation"
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-primary-navigation"
            aria-label="Navigasi utama"
            className="border-t bg-background px-4 py-3 lg:hidden"
          >
            <div className="mx-auto flex max-w-7xl flex-col gap-1">
              {navigationTree.map((node) => (
                <NavigationBranch key={node.item.id} node={node} />
              ))}
              <div className="mt-2 border-t pt-3">
                <AccountActions stacked />
              </div>
            </div>
          </nav>
        )}
      </header>

      {portal.error && (
        <div role="status" className="border-b bg-soft-red px-4 py-2 text-center text-sm text-accent-foreground">
          {portal.error}
        </div>
      )}

      {children}

      <footer className="border-t bg-muted/50">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <div>
              <div className="flex items-start gap-3">
                <img src={fhUmkendariLogo.url} alt="" className="size-12 shrink-0 object-contain" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight text-foreground">{shortName}</span>
                  <span className="block text-xs leading-snug text-muted-foreground">{institutionName}</span>
                </span>
              </div>

              {identity?.description && (
                <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">{identity.description}</p>
              )}

              {(phoneVisible || emailVisible) && (
                <div className="mt-4 flex flex-col gap-1 text-sm">
                  {phoneVisible && identity?.contact_phone && (
                    <a
                      className="text-muted-foreground transition-colors hover:text-primary"
                      href={`tel:${identity.contact_phone.replace(/[^\d+]/g, "")}`}
                    >
                      {identity.contact_phone}
                    </a>
                  )}
                  {emailVisible && identity?.contact_email && (
                    <a
                      className="text-muted-foreground transition-colors hover:text-primary"
                      href={`mailto:${identity.contact_email}`}
                    >
                      {identity.contact_email}
                    </a>
                  )}
                </div>
              )}

              {socialLinks.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {socialLinks.map((social) => (
                    <a
                      key={social.provider}
                      href={social.url ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Buka ${social.provider} Fakultas Hukum di tab baru`}
                      className="inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <SocialMark provider={social.provider} />
                    </a>
                  ))}
                </div>
              )}

              {ctaVisible && identity?.cta_label && identity.cta_url && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-4"
                  onClick={() => void openContact(identity.cta_url ?? "")}
                >
                  {identity.cta_label}
                </Button>
              )}
            </div>

            <nav aria-label="Menu footer" className="footer-nav">
              <h2 className="text-xs font-bold uppercase text-primary">Menu</h2>
              <ul className="mt-4 columns-1 gap-x-8 sm:columns-2 lg:columns-3">
                {navigationTree.map((node) => (
                  <FooterMenuSection key={node.item.id} node={node} />
                ))}
              </ul>
            </nav>
          </div>

          <div className="mt-10 border-t pt-4 text-xs text-muted-foreground">
            © {new Date().getFullYear()} Fakultas Hukum UM Kendari
          </div>
        </div>
      </footer>
    </div>
  );
}