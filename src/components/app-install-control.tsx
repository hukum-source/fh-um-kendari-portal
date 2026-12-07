import { useEffect, useState } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function AppInstallControl() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [instructions, setInstructions] = useState(false);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const iosNavigator = navigator as Navigator & { standalone?: boolean };
    const sync = () => setInstalled(standalone.matches || iosNavigator.standalone === true);
    sync();
    setIos(
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    );
    const offer = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const accepted = () => {
      setInstalled(true);
      setPrompt(null);
    };
    standalone.addEventListener("change", sync);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", accepted);
    return () => {
      standalone.removeEventListener("change", sync);
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", accepted);
    };
  }, []);

  async function install() {
    if (!prompt) {
      setInstructions(true);
      return;
    }
    setWorking(true);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "accepted") setInstalled(true);
    } catch {
      setInstructions(true);
    } finally {
      setWorking(false);
      setPrompt(null);
    }
  }
  if (installed || (!ios && !prompt)) return null;
  return (
    <>
      <Button
        size="icon"
        variant="outline"
        className="fixed bottom-4 left-4 z-40 size-11 bg-card shadow-md lg:left-24"
        aria-label="Pasang aplikasi FH UM Kendari"
        title="Pasang aplikasi"
        disabled={working}
        onClick={() => void install()}
      >
        <Download className="size-5" />
      </Button>
      <Dialog open={instructions} onOpenChange={setInstructions}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pasang FH UM Kendari</DialogTitle>
            <DialogDescription>
              Buka portal di Safari, lalu tambahkan ke layar utama.
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm">
            <li className="flex items-center gap-3">
              <Share className="size-5 shrink-0 text-primary" />
              Buka menu Bagikan.
            </li>
            <li className="flex items-center gap-3">
              <SquarePlus className="size-5 shrink-0 text-primary" />
              Pilih Tambahkan ke Layar Utama, lalu Tambah.
            </li>
          </ol>
        </DialogContent>
      </Dialog>
    </>
  );
}
