import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Accessibility,
  Contrast,
  Eye,
  Link2,
  MessageCircle,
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
      className={className}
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

      {/* Desktop floating dock for WhatsApp (wa.me) and Accessibility */}
      <aside
        aria-label="Alat bantu cepat"
        className="fixed bottom-5 right-5 z-50 hidden flex-col items-end gap-3 lg:flex"
      >
        <button
          type="button"
          onClick={() => setOpenTool(openTool === "a11y" ? null : "a11y")}
          aria-label="Buka menu aksesibilitas"
          aria-expanded={openTool === "a11y"}
          title="Menu Aksesibilitas"
          className="flex size-12 items-center justify-center rounded-full border bg-card text-foreground shadow-lg transition-transform hover:-translate-y-0.5 hover:border-primary hover:text-primary focus-visible:outline-2"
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
            className="flex size-12 items-center justify-center rounded-full bg-[#15803d] text-white shadow-lg transition-transform hover:-translate-y-0.5 hover:bg-[#166534] focus-visible:outline-2"
          >
            <MessageCircle aria-hidden="true" className="size-5" />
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
              <MessageCircle aria-hidden="true" className="size-5 text-[#15803d]" />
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
              <Accessibility aria-hidden="true" className="size-5 text-primary" />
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
      <MessageCircle aria-hidden="true" className="size-4" />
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
          className="h-9 justify-center gap-1.5 bg-[#15803d] text-xs font-semibold text-white hover:bg-[#166534]"
          onClick={() => {
            onBeforeOpen?.();
            openWaDialog();
          }}
        >
          <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
          WhatsApp
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9 justify-center gap-1.5 text-xs font-semibold"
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
