import { TrafficWidget } from "@/components/traffic-widget";
import { LanguageSwitch } from "@/lib/language-switch";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Search,
  ArrowUpRight,
  ChevronDown,
  Facebook,
  Instagram,
  LogIn,
  Mail,
  MapPin,
  Menu,
  Music2,
  Linkedin,
  Twitter,
  MessageCircle,
  AtSign,
  Globe,
  Phone,
  Youtube,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { useAuthSession } from "@/lib/auth-session";
import {
  socialProviderLabels,
  type PublicNavigationItem,
  type SocialProvider,
} from "@/lib/portal.functions";
import {
  buildNavigationTree,
  navigationEntries,
  type NavigationNode,
} from "@/lib/portal-navigation";
import { PortalLogo } from "@/components/portal-logo";
import { BroadcastTicker } from "@/components/broadcast-ticker";
import { NotificationBell } from "@/components/notification-bell";
import { listPublicActiveBroadcasts } from "@/lib/announcements.functions";
import {
  PortalToolsProvider,
  SidebarUtilityButtons,
  ThemeToggleButton,
  WhatsAppIcon,
} from "@/components/portal-floating-tools";
import { ServicePopupProvider, useServicePopup } from "@/components/service-popup";
import type { PublicBroadcast } from "@/lib/announcements";

const campusAddress = "Jl. K.H. Ahmad Dahlan No. 10, Kendari, Sulawesi Tenggara";
const campusMapUrl =
  "https://maps.google.com/?q=Jl.KH.Ahmad%20Dahlan%20No.%2010%2C%20Kendari%20%2C%20Sulawesi%20Tenggara";

type PortalData = {
  identity: {
    name: string;
    short_name: string;
    description: string;
    contact_phone: string | null;
    contact_phone_visible?: boolean;
    contact_email: string | null;
    contact_email_visible?: boolean;
    whatsapp_number?: string | null;
    whatsapp_visible?: boolean;
    whatsapp_message?: string | null;
    cta_label: string | null;
    cta_url: string | null;
    cta_visible?: boolean;
    social_links: Array<{
      provider: SocialProvider;
      label?: string;
      url: string | null;
      is_visible: boolean;
      sort_order: number;
    }>;
  } | null;
  navigation: PublicNavigationItem[];
  broadcasts?: PublicBroadcast[];
  error: string | null;
};

function isHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function NavigationLink({
  item,
  className = "nav-link",
  prefix,
  isCurrent,
}: {
  item: PublicNavigationItem;
  className?: string;
  prefix?: ReactNode;
  isCurrent?: boolean;
}) {
  const { hasProvider, openServicePopup } = useServicePopup();
  const normalizedUrl = item.target_url?.replace(/\/+$/, "") || "/";
  const currentProps = isCurrent ? ({ "aria-current": "page" } as const) : {};

  if (item.target_type === "internal" && item.target_url === "/")
    return (
      <Link to="/" className={className} activeProps={{ "aria-current": "page" }} {...currentProps}>
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (
    (item.target_type === "internal" || item.target_type === "module") &&
    normalizedUrl === "/berita"
  )
    return (
      <Link
        to="/berita"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (
    (item.target_type === "internal" || item.target_type === "module") &&
    normalizedUrl === "/agenda"
  )
    return (
      <Link
        to="/agenda"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (
    (item.target_type === "internal" || item.target_type === "module") &&
    normalizedUrl === "/dosen"
  )
    return (
      <Link
        to="/dosen"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (["internal", "module"].includes(item.target_type) && normalizedUrl === "/tendik")
    return (
      <Link
        to="/tendik"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (["internal", "module"].includes(item.target_type) && normalizedUrl === "/mitra")
    return (
      <Link
        to="/mitra"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (["internal", "module"].includes(item.target_type) && normalizedUrl === "/inventaris")
    return (
      <Link
        to="/inventaris"
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (
    ["internal", "module", "service"].includes(item.target_type) &&
    item.target_url?.startsWith("/layanan/")
  ) {
    const slug = item.target_url.slice(9).replace(/\/$/, "");
    return (
      <Link
        to="/layanan/$slug"
        params={{ slug }}
        onClick={(event) => {
          if (
            !hasProvider ||
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          openServicePopup(slug);
        }}
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  }
  if (item.target_type === "page" && item.page_slug)
    return (
      <Link
        to="/laman/$slug"
        params={{ slug: item.page_slug }}
        className={className}
        activeProps={{ "aria-current": "page" }}
        {...currentProps}
      >
        {prefix}
        <span>{item.label}</span>
      </Link>
    );
  if (item.target_type === "external" && isHttpsUrl(item.target_url))
    return (
      <a className={className} href={item.target_url} target="_blank" rel="noreferrer">
        {prefix}
        <span>{item.label}</span>
      </a>
    );
  if (
    ["internal", "module", "service"].includes(item.target_type) &&
    item.target_url?.startsWith("/") &&
    !item.target_url.startsWith("//")
  )
    return (
      <a className={className} href={item.target_url} {...currentProps}>
        {prefix}
        <span>{item.label}</span>
      </a>
    );
  return (
    <span className={`${className} cursor-not-allowed opacity-60`} title="Laman belum tersedia">
      {prefix}
      <span>{item.label}</span>
    </span>
  );
}

function NavigationBranch({ node }: { node: NavigationNode }) {
  if (node.children.length === 0 && node.item.target_type !== "submenu")
    return <NavigationLink item={node.item} />;
  return (
    <details
      className="menu-dropdown"
      onMouseLeave={(event) => {
        if (window.matchMedia("(min-width: 64rem) and (hover: hover)").matches)
          event.currentTarget.open = false;
      }}
      onToggle={(event) => {
        const menu = event.currentTarget;
        if (!menu.open) return;
        menu.parentElement
          ?.querySelectorAll<HTMLDetailsElement>(":scope > details.menu-dropdown[open]")
          .forEach((other) => {
            if (other !== menu) other.open = false;
          });
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.stopPropagation();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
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

function SocialMark({ provider }: { provider: SocialProvider }) {
  if (provider === "facebook") return <Facebook aria-hidden="true" />;
  if (provider === "instagram") return <Instagram aria-hidden="true" />;
  if (provider === "youtube") return <Youtube aria-hidden="true" />;
  if (provider === "tiktok") return <Music2 aria-hidden="true" />;
  if (provider === "x") return <Twitter aria-hidden="true" />;
  if (provider === "linkedin") return <Linkedin aria-hidden="true" />;
  if (provider === "whatsapp") return <WhatsAppIcon />;
  if (provider === "threads") return <AtSign aria-hidden="true" />;
  return <Globe aria-hidden="true" />;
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
  if (!ready)
    return (
      <span className="text-sm text-muted-foreground" aria-live="polite">
        Memuat akun…
      </span>
    );
  if (!session?.user)
    return (
      <Button
        asChild
        size="sm"
        className={`portal-gradient rounded-lg text-primary-foreground lg:text-[13px] ${stacked ? "h-8 px-3 text-xs" : ""}`}
      >
        <Link to="/auth">
          <LogIn aria-hidden="true" /> Masuk
        </Link>
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!stacked && <NotificationBell userId={session.user.id} />}
      <Button
        asChild
        size="sm"
        variant="outline"
        className={stacked ? "h-8 px-3 text-xs" : "lg:text-[13px]"}
      >
        <Link to="/dashboard">Dashboard</Link>
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={stacked ? "h-8 px-3 text-xs" : "lg:text-[13px]"}
        onClick={() => void signOut()}
      >
        Keluar
      </Button>
    </div>
  );
}

export function PortalShell({
  portal,
  children,
  wideContainer = false,
}: {
  portal: PortalData;
  children: ReactNode;
  wideContainer?: boolean;
}) {
  const shellContainerClass = "max-w-public-page px-3 sm:px-5 lg:px-5";
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const closeNavigation = useCallback(() => {
    setMobileOpen(false);
    headerRef.current
      ?.querySelectorAll<HTMLDetailsElement>("details.menu-dropdown[open]")
      .forEach((menu) => {
        menu.open = false;
      });
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    desktop.addEventListener("change", closeNavigation);
    return () => desktop.removeEventListener("change", closeNavigation);
  }, [closeNavigation]);
  const [liveBroadcasts, setLiveBroadcasts] = useState<PublicBroadcast[]>(portal.broadcasts ?? []);
  useEffect(() => {
    setLiveBroadcasts(portal.broadcasts ?? []);
  }, [portal.broadcasts]);
  useEffect(() => {
    let active = true;
    const refreshBroadcasts = async () => {
      try {
        const res = await listPublicActiveBroadcasts();
        if (active && Array.isArray(res?.broadcasts)) {
          setLiveBroadcasts(res.broadcasts);
        }
      } catch {
        /* Keep existing broadcasts when offline or during test mocks. */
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
      .channel("public-broadcasts-sync")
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
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(intervalId);
      void supabase.removeChannel(channel);
    };
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const identity = portal.identity;
  const institutionName = identity?.name ?? "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const shortName = identity?.short_name ?? "FH UM Kendari";
  const socialLinks = (identity?.social_links ?? [])
    .filter((link) => link.is_visible && isHttpsUrl(link.url))
    .sort((first, second) => first.sort_order - second.sort_order);
  const navigationTree = buildNavigationTree(portal.navigation);
  const menuEntries = navigationEntries(navigationTree).filter((entry) =>
    `${entry.item.label} ${entry.category}`
      .toLocaleLowerCase("id-ID")
      .includes(search.trim().toLocaleLowerCase("id-ID")),
  );
  const phoneVisible =
    Boolean(identity?.contact_phone) && identity?.contact_phone_visible !== false;
  const emailVisible =
    Boolean(identity?.contact_email) && identity?.contact_email_visible !== false;
  const ctaVisible =
    Boolean(identity?.cta_label && identity?.cta_url) && identity?.cta_visible !== false;

  async function openContact(url: string) {
    if (url.startsWith("/") && !url.startsWith("//")) {
      window.location.assign(url);
      return;
    }
    if (isHttpsUrl(url)) window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <PortalToolsProvider identity={identity}>
      <ServicePopupProvider>
        <PortalShellBody
          portal={portal}
          wideContainer={wideContainer}
          shellContainerClass={shellContainerClass}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          headerRef={headerRef}
          closeNavigation={closeNavigation}
          liveBroadcasts={liveBroadcasts}
          searchOpen={searchOpen}
          setSearchOpen={setSearchOpen}
          search={search}
          setSearch={setSearch}
          identity={identity}
          institutionName={institutionName}
          shortName={shortName}
          socialLinks={socialLinks}
          navigationTree={navigationTree}
          menuEntries={menuEntries}
          phoneVisible={phoneVisible}
          emailVisible={emailVisible}
          ctaVisible={ctaVisible}
          openContact={openContact}
        >
          {children}
        </PortalShellBody>
      </ServicePopupProvider>
    </PortalToolsProvider>
  );
}

function PortalShellBody({
  portal,
  children,
  wideContainer,
  shellContainerClass,
  mobileOpen,
  setMobileOpen,
  headerRef,
  closeNavigation,
  liveBroadcasts,
  searchOpen,
  setSearchOpen,
  search,
  setSearch,
  identity,
  institutionName,
  shortName,
  socialLinks,
  navigationTree,
  menuEntries,
  phoneVisible,
  emailVisible,
  ctaVisible,
  openContact,
}: {
  portal: PortalData;
  children: ReactNode;
  wideContainer: boolean;
  shellContainerClass: string;
  mobileOpen: boolean;
  setMobileOpen: (value: boolean | ((open: boolean) => boolean)) => void;
  headerRef: React.RefObject<HTMLElement | null>;
  closeNavigation: () => void;
  liveBroadcasts: PublicBroadcast[];
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  search: string;
  setSearch: (value: string) => void;
  identity: PortalData["identity"];
  institutionName: string;
  shortName: string;
  socialLinks: NonNullable<PortalData["identity"]>["social_links"];
  navigationTree: NavigationNode[];
  menuEntries: ReturnType<typeof navigationEntries>;
  phoneVisible: boolean;
  emailVisible: boolean;
  ctaVisible: boolean;
  openContact: (url: string) => Promise<void>;
}) {
  const { openServicePopup } = useServicePopup();
  return (
    <div
      data-public-portal=""
      data-wide-container={wideContainer ? "" : undefined}
      className="min-h-screen bg-background text-foreground"
    >
      <a href="#portal-content" className="portal-skip-link">
        Ke isi halaman
      </a>
      <div className="portal-gradient text-primary-foreground">
        <div
          className={`mx-auto flex flex-col gap-1 py-1.5 text-[11px] md:flex-row md:items-center md:justify-between ${shellContainerClass}`}
        >
          <div className="hidden flex-wrap items-center gap-x-5 gap-y-1 sm:flex">
            <a
              className="inline-flex items-center gap-1.5 text-primary-foreground/85 hover:text-primary-foreground"
              href={campusMapUrl}
              target="_blank"
              rel="noreferrer"
            >
              <MapPin aria-hidden="true" className="size-3.5" />
              {campusAddress}
            </a>
            {phoneVisible && identity?.contact_phone && (
              <a
                className="inline-flex items-center gap-1.5 text-primary-foreground/85 hover:text-primary-foreground"
                href={`tel:${identity.contact_phone.replace(/[^\d+]/g, "")}`}
              >
                <Phone aria-hidden="true" className="size-3.5" />
                {identity.contact_phone}
              </a>
            )}
            {emailVisible && identity?.contact_email && (
              <a
                className="inline-flex items-center gap-1.5 text-primary-foreground/85 hover:text-primary-foreground"
                href={`mailto:${identity.contact_email}`}
              >
                <Mail aria-hidden="true" className="size-3.5" />
                {identity.contact_email}
              </a>
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            <div className="mr-1 flex [&_[data-language-slot]]:flex sm:[&_button]:min-h-[22px]">
              <LanguageSwitch />
            </div>
            {socialLinks.map((social, socialIndex) => (
              <a
                key={`${social.provider}-${socialIndex}`}
                href={social.url ?? undefined}
                target="_blank"
                rel="noreferrer"
                title={social.label || socialProviderLabels[social.provider]}
                aria-label={`Buka ${social.label || socialProviderLabels[social.provider]} Fakultas Hukum di tab baru`}
                className="inline-flex size-7 items-center justify-center rounded-full [&_svg]:size-4 text-primary-foreground/85 transition-colors hover:bg-primary-foreground/15 hover:text-primary-foreground"
              >
                <SocialMark provider={social.provider} />
              </a>
            ))}
            {ctaVisible && identity?.cta_label && identity.cta_url && (
              <Button
                type="button"
                size="sm"
                className="ml-1 h-6 shrink-0 rounded-full bg-campus-gold px-3 text-[11px] font-bold text-campus-dark hover:bg-campus-gold/85"
                onClick={() => void openContact(identity.cta_url ?? "")}
              >
                {identity.cta_label}
              </Button>
            )}
          </div>
        </div>
      </div>

      <header
        className="portal-header-shadow sticky top-0 z-40 bg-background/95 backdrop-blur"
        ref={headerRef}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) closeNavigation();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !mobileOpen) return;
          closeNavigation();
          headerRef.current
            ?.querySelector<HTMLButtonElement>('[aria-controls="mobile-primary-navigation"]')
            ?.focus();
        }}
      >
        <div
          className={`mx-auto grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-3 sm:gap-3 lg:flex lg:items-center lg:justify-between lg:gap-4 ${shellContainerClass}`}
        >
          <Link
            to="/"
            className="block w-full min-w-0 max-w-44 sm:max-w-52 lg:w-48 lg:shrink-0 xl:w-52"
            aria-label={`${institutionName}, beranda`}
          >
            <PortalLogo />
          </Link>

          <nav
            aria-label="Navigasi utama"
            className="hidden min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1 gap-y-0.5 lg:flex lg:px-2"
          >
            {navigationTree.map((node) => (
              <NavigationBranch key={node.item.id} node={node} />
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
            <ThemeToggleButton className="h-9 w-9 sm:h-10 sm:w-10" />
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9 sm:h-10 sm:w-10 dark:border-[#303441] dark:bg-[#171A26] dark:text-[#F5F5F5] dark:hover:border-[#EAB83F]/60 dark:hover:bg-[#1D202C] dark:hover:text-[#EAB83F]"
              aria-label="Cari halaman"
              title="Cari halaman"
              onClick={() => {
                setSearch("");
                setSearchOpen(true);
              }}
            >
              <Search aria-hidden="true" />
            </Button>
            <div className="hidden lg:block">
              <AccountActions />
            </div>
          </div>
          <div className="flex shrink-0 items-center lg:hidden">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <Button
                size="icon"
                variant="outline"
                className="h-9 w-9 sm:h-10 sm:w-10 dark:border-[#303441] dark:bg-[#171A26] dark:text-[#F5F5F5] dark:hover:border-[#EAB83F]/60 dark:hover:bg-[#1D202C] dark:hover:text-[#EAB83F]"
                aria-label={mobileOpen ? "Tutup navigasi" : "Buka navigasi"}
                aria-expanded={mobileOpen}
                aria-controls="mobile-primary-navigation"
                onClick={() => setMobileOpen((open) => !open)}
              >
                {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
              </Button>
              <SheetContent
                id="mobile-primary-navigation"
                side="left"
                className="flex w-[min(88vw,22rem)] flex-col overflow-hidden px-4 pb-4 pt-6 dark:border-[#303441] dark:bg-[#0D1019]"
                aria-describedby={undefined}
              >
                <SheetHeader className="shrink-0 border-b pb-4 pr-10 text-left">
                  <SheetTitle className="sr-only">Navigasi portal</SheetTitle>
                  <Link to="/" onClick={closeNavigation} className="block w-full min-w-0 text-left">
                    <PortalLogo />
                  </Link>
                </SheetHeader>
                <nav
                  className="min-h-0 flex-1 overflow-y-auto"
                  aria-label="Navigasi utama"
                  onClick={(event) => {
                    if (event.target instanceof Element && event.target.closest("a"))
                      closeNavigation();
                  }}
                >
                  <div className="flex flex-col gap-1">
                    {navigationTree.map((node) => (
                      <NavigationBranch key={node.item.id} node={node} />
                    ))}
                  </div>
                </nav>
                <div className="mt-auto shrink-0 space-y-3 border-t pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {ctaVisible && identity?.cta_url ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-auto min-h-8 max-w-full whitespace-normal px-3 py-1.5 text-xs bg-campus-gold font-bold text-campus-dark hover:bg-campus-gold/85"
                        onClick={() => {
                          closeNavigation();
                          void openContact(identity.cta_url ?? "");
                        }}
                      >
                        {identity.cta_label || "Pendaftaran"}
                      </Button>
                    ) : (
                      <Button
                        asChild
                        size="sm"
                        className="h-8 px-3 text-xs bg-campus-gold font-bold text-campus-dark hover:bg-campus-gold/85"
                      >
                        <Link to="/auth" onClick={closeNavigation}>
                          Pendaftaran
                        </Link>
                      </Button>
                    )}
                    <AccountActions stacked />
                  </div>
                  <div className="border-t pt-3">
                    <SidebarUtilityButtons onBeforeOpen={closeNavigation} />
                  </div>
                  {socialLinks.length > 0 && (
                    <div aria-label="Media sosial" className="border-t pt-3">
                      <div className="flex flex-wrap gap-2">
                        {socialLinks.map((social, socialIndex) => (
                          <a
                            key={`${social.provider}-sidebar-${socialIndex}`}
                            href={social.url ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            title={social.label || socialProviderLabels[social.provider]}
                            aria-label={`Buka ${social.label || socialProviderLabels[social.provider]} Fakultas Hukum di tab baru`}
                            className="inline-flex size-8 items-center justify-center rounded-full border bg-muted/40 text-foreground/80 transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground [&_svg]:size-3.5"
                          >
                            <SocialMark provider={social.provider} />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
        <div aria-hidden="true" className="header-accent" />
        <BroadcastTicker items={liveBroadcasts} />
      </header>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cari halaman</DialogTitle>
            <DialogDescription>{shortName}</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-3 size-4 text-muted-foreground"
            />
            <Input
              autoFocus
              aria-label="Cari halaman portal"
              placeholder="Nama halaman atau layanan"
              className="h-10 pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <nav
            aria-label="Hasil pencarian halaman"
            className="max-h-[50dvh] overflow-y-auto space-y-1"
            onClick={(event) => {
              if (event.target instanceof Element && event.target.closest("a")) {
                setSearchOpen(false);
                setMobileOpen(false);
              }
            }}
          >
            {menuEntries.map(({ item, category }) => (
              <div
                key={item.id}
                className="border-b pb-2 last:border-0 [&_.nav-link]:min-h-10 [&_.nav-link]:font-medium"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <NavigationLink item={item} />
                    {category && <p className="px-3 text-xs text-muted-foreground">{category}</p>}
                  </div>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="mr-2 size-4 shrink-0 text-muted-foreground"
                  />
                </div>
              </div>
            ))}
            {menuEntries.length === 0 && (
              <p role="status" className="py-6 text-center text-sm text-muted-foreground">
                Halaman tidak ditemukan.
              </p>
            )}
          </nav>
        </DialogContent>
      </Dialog>
      {portal.error && (
        <div
          role="status"
          className="border-b bg-soft-red px-4 py-2 text-center text-sm text-accent-foreground"
        >
          {portal.error}
        </div>
      )}
      <div id="portal-content" tabIndex={-1}>
        {children}
      </div>

      <footer className="portal-footer campus-dark-section border-t-2 border-campus-gold text-campus-dark-foreground">
        <div
          className={`mx-auto grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-[1.1fr_1fr_1fr] sm:py-16 ${shellContainerClass}`}
        >
          <div>
            <Link
              to="/"
              aria-label={`${institutionName}, beranda`}
              className="block w-full max-w-60"
            >
              <PortalLogo />
            </Link>
            {socialLinks.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-2">
                {socialLinks.map((social, socialIndex) => (
                  <a
                    key={`${social.provider}-${socialIndex}`}
                    href={social.url ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    title={social.label || socialProviderLabels[social.provider]}
                    aria-label={`Buka ${social.label || socialProviderLabels[social.provider]} Fakultas Hukum di tab baru`}
                    className="inline-flex size-10 items-center justify-center rounded-full bg-campus-dark-foreground/5 text-campus-dark-foreground/70 transition-colors hover:bg-campus-red hover:text-campus-dark-foreground"
                  >
                    <SocialMark provider={social.provider} />
                  </a>
                ))}
              </div>
            )}
          </div>
          <div>
            <h2 className="border-b border-campus-dark-foreground/15 pb-3 text-sm font-bold text-campus-gold">
              Menu Akses Cepat
            </h2>
            <nav aria-label="Menu akses cepat footer" className="mt-5">
              <ul className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-sm text-campus-dark-foreground/75">
                <li>
                  <Link to="/" className="hover:text-campus-gold hover:underline">
                    Beranda
                  </Link>
                </li>
                <li>
                  <Link to="/berita" className="hover:text-campus-gold hover:underline">
                    Berita
                  </Link>
                </li>
                <li>
                  <Link to="/agenda" className="hover:text-campus-gold hover:underline">
                    Agenda Kegiatan
                  </Link>
                </li>
                <li>
                  <Link to="/dosen" className="hover:text-campus-gold hover:underline">
                    Direktori Dosen
                  </Link>
                </li>
                <li>
                  <Link to="/tendik" className="hover:text-campus-gold hover:underline">
                    Tenaga Kependidikan
                  </Link>
                </li>
                <li>
                  <Link to="/mitra" className="hover:text-campus-gold hover:underline">
                    Mitra Kerja Sama
                  </Link>
                </li>
                <li>
                  <Link to="/inventaris" className="hover:text-campus-gold hover:underline">
                    Inventaris Barang
                  </Link>
                </li>
                <li>
                  <Link
                    to="/layanan/$slug"
                    params={{ slug: "judul-skripsi" }}
                    onClick={(event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      openServicePopup("judul-skripsi");
                    }}
                    className="hover:text-campus-gold hover:underline"
                  >
                    Judul Tugas Akhir
                  </Link>
                </li>
                <li>
                  <Link
                    to="/layanan/$slug"
                    params={{ slug: "cek-plagiasi" }}
                    onClick={(event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      openServicePopup("cek-plagiasi");
                    }}
                    className="hover:text-campus-gold hover:underline"
                  >
                    Cek Plagiasi
                  </Link>
                </li>
                <li>
                  <Link
                    to="/layanan/$slug"
                    params={{ slug: "validasi-jurnal" }}
                    onClick={(event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      openServicePopup("validasi-jurnal");
                    }}
                    className="hover:text-campus-gold hover:underline"
                  >
                    Validasi Jurnal
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard" className="hover:text-campus-gold hover:underline">
                    Dashboard Akun
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
          <div className="lg:pl-4">
            <h2 className="border-b border-campus-dark-foreground/15 pb-3 text-sm font-bold text-campus-gold">
              Kontak
            </h2>
            <div className="mt-5 grid gap-4 text-sm text-campus-dark-foreground/65">
              <a
                className="flex items-start gap-3 hover:text-campus-dark-foreground"
                href={campusMapUrl}
                target="_blank"
                rel="noreferrer"
              >
                <MapPin
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-campus-red dark:text-campus-gold"
                />
                {campusAddress}
              </a>
              {phoneVisible && identity?.contact_phone && (
                <a
                  className="flex items-center gap-3 hover:text-campus-dark-foreground"
                  href={`tel:${identity.contact_phone.replace(/[^\d+]/g, "")}`}
                >
                  <Phone
                    aria-hidden="true"
                    className="size-4 shrink-0 text-campus-red dark:text-campus-gold"
                  />
                  {identity.contact_phone}
                </a>
              )}
              {emailVisible && identity?.contact_email && (
                <a
                  className="flex items-center gap-3 break-all hover:text-campus-dark-foreground"
                  href={`mailto:${identity.contact_email}`}
                >
                  <Mail
                    aria-hidden="true"
                    className="size-4 shrink-0 text-campus-red dark:text-campus-gold"
                  />
                  {identity.contact_email}
                </a>
              )}
            </div>
            {ctaVisible && identity?.cta_label && identity.cta_url && (
              <Button
                type="button"
                size="sm"
                className="mt-6 bg-campus-gold text-campus-dark hover:bg-campus-gold/85"
                onClick={() => void openContact(identity.cta_url ?? "")}
              >
                {identity.cta_label}
              </Button>
            )}
          </div>
        </div>
        <div className={`mx-auto pb-6 ${shellContainerClass}`}>
          <TrafficWidget />
        </div>
        <div className="border-t border-campus-dark-foreground/10">
          <div
            className={`mx-auto py-5 text-xs text-campus-dark-foreground/45 ${shellContainerClass}`}
          >
            © {new Date().getFullYear()} Fakultas Hukum UM Kendari. Hak cipta dilindungi.
          </div>
        </div>
      </footer>
    </div>
  );
}
