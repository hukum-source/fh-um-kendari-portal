import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Accessibility,
  Contrast,
  Eye,
  Link2,
  Moon,
  PauseCircle,
  RotateCcw,
  Send,
  Sun,
  Type,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { usePortalAccessibility, usePortalTheme } from "@/lib/portal-theme";
import {
  buildWaMeUrl,
  isWaEnabled,
  resolveWaDefaultMessage,
  type WaIdentitySource,
} from "@/lib/whatsapp";

type ToolsModalKind = "wa" | "a11y" | null;

const PortalToolsContext = createContext<{
  openTool: ToolsModalKind;
  setOpenTool: (kind: ToolsModalKind) => void;
  waEnabled: boolean;
  openWaDialog: (customMessage?: string) => void;
}>({
  openTool: null,
  setOpenTool: () => {},
  waEnabled: true,
  openWaDialog: () => {},
});

const waTopics = [
  "Informasi Layanan Mahasiswa",
  "Pendaftaran Mahasiswa Baru",
  "Konsultasi Akademik",
];

export function WhatsAppIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      data-icon="whatsapp-official"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.49 1.34 5.01L2 22l5.1-1.34a9.98 9.98 0 0 0 4.94 1.3c5.53 0 10.02-4.49 10.02-10.02C22.06 6.49 17.57 2 12.04 2Zm0 18.14a8.12 8.12 0 0 1-4.14-1.13l-.3-.18-3.02.79.81-2.95-.2-.31a8.1 8.1 0 0 1-1.25-4.34c0-4.48 3.64-8.12 8.1-8.12s8.1 3.64 8.1 8.12-3.64 8.12-8.1 8.12Z"
      />
      <path d="M16.48 14.07c-.24-.12-1.44-.71-1.66-.79-.22-.08-.39-.12-.55.12-.16.24-.63.79-.77.95-.14.16-.28.18-.52.06-.24-.12-1.02-.38-1.95-1.2-.72-.64-1.21-1.43-1.35-1.67-.14-.24-.01-.37.11-.49.11-.11.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.55-1.32-.75-1.81-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.42.06-.64.3-.22.24-.85.83-.85 2.02 0 1.19.87 2.34.99 2.5.12.16 1.71 2.61 4.14 3.66.58.25 1.03.4 1.38.51.58.18 1.11.16 1.53.1.47-.07 1.44-.59 1.64-1.16.2-.57.2-1.06.14-1.16-.06-.1-.22-.16-.46-.28Z" />
    </svg>
  );
}

export function ThemeToggleButton({ className }: { className?: string }) {
  const { theme, toggleTheme } = usePortalTheme();
  const isDark = theme === "dark";
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggleTheme}
      aria-label={isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
      title={isDark ? "Mode terang" : "Mode gelap"}
      aria-pressed={isDark}
      className={cn(
        "dark:border-[#303441] dark:bg-[#171A26] dark:text-[#EAB83F] dark:hover:border-[#EAB83F]/60 dark:hover:bg-[#1D202C] dark:hover:text-[#F5F5F5]",
        className,
      )}
    >
      {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}

export function PortalToolsProvider({
  identity,
  children,
}: {
  identity: WaIdentitySource;
  children: ReactNode;
}) {
  const [openTool, setOpenTool] = useState<ToolsModalKind>(null);
  const waEnabled = isWaEnabled(identity);
  const defaultWaMessage = resolveWaDefaultMessage(identity);
  const [waMessage, setWaMessage] = useState(defaultWaMessage);
  const [waDirty, setWaDirty] = useState(false);

  useEffect(() => {
    if (!waDirty) {
      setWaMessage(defaultWaMessage);
    }
  }, [defaultWaMessage, waDirty]);

  const openWaDialog = useCallback(
    (customMessage?: string) => {
      if (!waEnabled) return;
      if (customMessage && customMessage.trim()) {
        setWaMessage(customMessage.trim());
        setWaDirty(true);
      } else if (!waDirty) {
        setWaMessage(defaultWaMessage);
      }
      setOpenTool("wa");
    },
    [waEnabled, waDirty, defaultWaMessage],
  );

  const { settings, updateSettings, resetSettings } = usePortalAccessibility();
  const waHref = buildWaMeUrl(identity, waMessage);

  return (
    <PortalToolsContext.Provider value={{ openTool, setOpenTool, waEnabled, openWaDialog }}>
      {children}

      {/* Desktop floating WhatsApp (wa.me) & Accessibility dock on bottom-left */}
      <aside
        aria-label="Alat bantu cepat"
        className="fixed bottom-5 left-5 z-50 hidden flex-col items-start gap-3 lg:flex"
      >
        <button
          type="button"
          onClick={() => setOpenTool(openTool === "a11y" ? null : "a11y")}
          aria-label="Buka menu aksesibilitas"
          aria-expanded={openTool === "a11y"}
          title="Menu Aksesibilitas"
          className="flex size-12 items-center justify-center rounded-full border-2 border-white bg-campus-red text-white shadow-lg transition-all duration-200 ease-out hover:-translate-y-1 hover:scale-105 hover:bg-primary hover:shadow-xl hover:ring-4 hover:ring-white/35 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-campus-red dark:border-[#EAB83F]/75 dark:hover:ring-[#EAB83F]/25"
        >
          <Accessibility aria-hidden="true" className="size-5" />
        </button>
        {waEnabled && (
          <button
            type="button"
            onClick={() => (openTool === "wa" ? setOpenTool(null) : openWaDialog())}
            aria-label="Chat WhatsApp (wa.me)"
            aria-expanded={openTool === "wa"}
            title="Chat WhatsApp (wa.me)"
            className="flex size-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-1 ring-black/10 transition-all duration-200 ease-out hover:-translate-y-1 hover:scale-105 hover:bg-[#1ebe5d] hover:shadow-xl hover:ring-4 hover:ring-[#25D366]/35 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#15803d]"
          >
            <WhatsAppIcon className="size-6" />
          </button>
        )}
      </aside>

      <Dialog
        open={waEnabled && openTool === "wa"}
        onOpenChange={(open) => {
          if (!open) setOpenTool(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <WhatsAppIcon className="size-5 text-[#15803d] dark:text-[#4ade80]" />
              Layanan WhatsApp (wa.me)
            </DialogTitle>
            <DialogDescription>
              Pilih topik atau tulis pesan Anda untuk langsung terhubung ke WhatsApp Fakultas Hukum
              UM Kendari.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {waTopics.map((topic) => (
                <Button
                  key={topic}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setWaDirty(true);
                    setWaMessage(
                      `Halo Admin Fakultas Hukum UM Kendari, saya ingin bertanya mengenai ${topic}.`,
                    );
                  }}
                >
                  {topic}
                </Button>
              ))}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="wa-message-input">Pesan Anda</Label>
              <Textarea
                id="wa-message-input"
                rows={3}
                maxLength={500}
                value={waMessage}
                onChange={(event) => {
                  setWaDirty(true);
                  setWaMessage(event.target.value);
                }}
              />
            </div>
            <Button asChild className="w-full bg-[#15803d] text-white hover:bg-[#166534]">
              <a href={waHref} target="_blank" rel="noreferrer">
                <Send aria-hidden="true" className="size-4" />
                Lanjutkan ke WhatsApp (wa.me)
              </a>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={openTool === "a11y"}
        onOpenChange={(open) => {
          if (!open) setOpenTool(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-full bg-campus-red text-white">
                <Accessibility aria-hidden="true" className="size-4" />
              </span>
              Menu Aksesibilitas
            </DialogTitle>
            <DialogDescription>
              Sesuaikan ukuran teks, kontras, dan kenyamanan tampilan sesuai kebutuhan Anda.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Ukuran teks
              </p>
              <div className="grid grid-cols-3 gap-2">
                {([100, 115, 130] as const).map((scale) => (
                  <Button
                    key={scale}
                    type="button"
                    size="sm"
                    variant={settings.textScale === scale ? "default" : "outline"}
                    aria-pressed={settings.textScale === scale}
                    onClick={() => updateSettings({ textScale: scale })}
                  >
                    {scale === 100 ? "Normal" : scale === 115 ? "Besar" : "Ekstra"}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={settings.highContrast ? "default" : "outline"}
                aria-pressed={settings.highContrast}
                className="justify-start"
                onClick={() => updateSettings({ highContrast: !settings.highContrast })}
              >
                <Contrast aria-hidden="true" className="size-4 shrink-0" />
                Kontras tinggi
              </Button>
              <Button
                type="button"
                variant={settings.grayscale ? "default" : "outline"}
                aria-pressed={settings.grayscale}
                className="justify-start"
                onClick={() => updateSettings({ grayscale: !settings.grayscale })}
              >
                <Eye aria-hidden="true" className="size-4 shrink-0" />
                Skala abu-abu
              </Button>
              <Button
                type="button"
                variant={settings.highlightLinks ? "default" : "outline"}
                aria-pressed={settings.highlightLinks}
                className="justify-start"
                onClick={() => updateSettings({ highlightLinks: !settings.highlightLinks })}
              >
                <Link2 aria-hidden="true" className="size-4 shrink-0" />
                Sorot tautan
              </Button>
              <Button
                type="button"
                variant={settings.readableFont ? "default" : "outline"}
                aria-pressed={settings.readableFont}
                className="justify-start"
                onClick={() => updateSettings({ readableFont: !settings.readableFont })}
              >
                <Type aria-hidden="true" className="size-4 shrink-0" />
                Spasi ramah baca
              </Button>
              <Button
                type="button"
                variant={settings.reduceMotion ? "default" : "outline"}
                aria-pressed={settings.reduceMotion}
                className="col-span-2 justify-start"
                onClick={() => updateSettings({ reduceMotion: !settings.reduceMotion })}
              >
                <PauseCircle aria-hidden="true" className="size-4 shrink-0" />
                Kurangi animasi
              </Button>
            </div>

            <div className="flex justify-end border-t pt-3">
              <Button type="button" size="sm" variant="ghost" onClick={resetSettings}>
                <RotateCcw aria-hidden="true" className="size-4" />
                Atur ulang aksesibilitas
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PortalToolsContext.Provider>
  );
}

export function ServiceWhatsAppButton({ serviceTitle }: { serviceTitle?: string }) {
  const { waEnabled, openWaDialog } = useContext(PortalToolsContext);
  if (!waEnabled) return null;
  const presetMessage = serviceTitle
    ? `Halo Admin Fakultas Hukum UM Kendari, saya membutuhkan bantuan terkait layanan "${serviceTitle}".`
    : undefined;
  return (
    <Button
      type="button"
      variant="outline"
      className="border-[#15803d]/40 text-[#15803d] hover:bg-[#15803d]/10 hover:text-[#166534] dark:border-[#4ade80]/40 dark:text-[#4ade80] dark:hover:bg-[#15803d]/20"
      onClick={() => openWaDialog(presetMessage)}
    >
      <WhatsAppIcon className="size-4" />
      Tanya Admin via WhatsApp (wa.me)
    </Button>
  );
}

export function SidebarUtilityButtons({ onBeforeOpen }: { onBeforeOpen?: () => void }) {
  const { setOpenTool, waEnabled, openWaDialog } = useContext(PortalToolsContext);
  return (
    <div
      className={`grid gap-2 ${waEnabled ? "grid-cols-2" : "grid-cols-1"}`}
      aria-label="Bantuan dan aksesibilitas"
    >
      {waEnabled && (
        <Button
          type="button"
          size="sm"
          className="h-9 justify-center gap-1.5 bg-[#15803d] text-xs font-semibold text-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[#166534] hover:shadow-md active:scale-95"
          onClick={() => {
            onBeforeOpen?.();
            openWaDialog();
          }}
        >
          <WhatsAppIcon className="size-4 shrink-0" />
          WhatsApp
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        className="h-9 justify-center gap-1.5 border-2 border-white bg-campus-red text-xs font-semibold text-white shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-primary hover:shadow-md active:scale-95"
        onClick={() => {
          onBeforeOpen?.();
          setOpenTool("a11y");
        }}
      >
        <Accessibility aria-hidden="true" className="size-4 shrink-0" />
        Aksesibilitas
      </Button>
    </div>
  );
}
