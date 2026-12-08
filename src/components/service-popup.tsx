// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BookOpenCheck, FileCheck2, FileText, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuthSession } from "@/lib/auth-session";
import { getDashboardState } from "@/lib/dashboard.functions";
import { useBuiltinServices } from "@/hooks/use-builtin-services";
import {
  getPublishedServiceBySlug,
  type PublishedCustomService,
} from "@/lib/service-catalog.functions";
import { serviceConfig, type ServiceKey } from "@/lib/service-config";
import { BuiltinServicePopupForm } from "@/components/service-requests";
import { CustomServiceForm } from "@/components/custom-service-form";
import { ServiceWhatsAppButton } from "@/components/portal-floating-tools";

const slugToServiceKey: Partial<Record<string, ServiceKey>> = {
  "judul-skripsi": "judul_skripsi",
  "cek-plagiasi": "cek_plagiasi",
  "validasi-jurnal": "validasi_jurnal",
};

const builtinMeta: Record<
  ServiceKey,
  { title: string; description: string; icon: "book" | "check" | "journal" }
> = {
  judul_skripsi: {
    title: serviceConfig.judul_skripsi.label,
    description: "Pengajuan dan pendaftaran judul tugas akhir atau skripsi.",
    icon: "book",
  },
  cek_plagiasi: {
    title: serviceConfig.cek_plagiasi.label,
    description: "Layanan pengecekan plagiasi Fakultas Hukum.",
    icon: "check",
  },
  validasi_jurnal: {
    title: serviceConfig.validasi_jurnal.label,
    description: "Validasi dan verifikasi publikasi jurnal ilmiah.",
    icon: "journal",
  },
};

type ServicePopupContextValue = {
  hasProvider: boolean;
  openServicePopup: (slug: string) => void;
  closeServicePopup: () => void;
};

const ServicePopupContext = createContext<ServicePopupContextValue>({
  hasProvider: false,
  openServicePopup: () => undefined,
  closeServicePopup: () => undefined,
});

export function useServicePopup() {
  return useContext(ServicePopupContext);
}

export function ServicePopupProvider({ children }: { children: ReactNode }) {
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  return (
    <ServicePopupContext.Provider
      value={{
        hasProvider: true,
        openServicePopup: (slug) => setOpenSlug(slug.replace(/^\/+|\/+$/g, "")),
        closeServicePopup: () => setOpenSlug(null),
      }}
    >
      {children}
      {openSlug && <ServiceSubmissionDialog slug={openSlug} onClose={() => setOpenSlug(null)} />}
    </ServicePopupContext.Provider>
  );
}

function ServiceSubmissionDialog({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const serviceKey = slug ? slugToServiceKey[slug] : undefined;
  const { config: builtinConfig, ready: builtinReady } = useBuiltinServices();
  const { session, ready: authReady } = useAuthSession();
  const userId = session?.user.id ?? null;

  const getCustom = useServerFn(getPublishedServiceBySlug);
  const getState = useServerFn(getDashboardState);

  const [customService, setCustomService] = useState<PublishedCustomService | null>(null);
  const [loadingCustom, setLoadingCustom] = useState(false);
  const [customError, setCustomError] = useState("");

  const [studentState, setStudentState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "denied" }
    | { kind: "error" }
    | {
        kind: "ready";
        profile: { display_name: string | null; nim: string | null } | null;
      }
  >({ kind: "idle" });

  useEffect(() => {
    if (!slug || serviceKey) {
      setCustomService(null);
      setCustomError("");
      setLoadingCustom(false);
      return;
    }
    let active = true;
    setLoadingCustom(true);
    setCustomError("");
    void getCustom({ data: { slug } })
      .then((res) => {
        if (!active) return;
        if (!res.service) {
          setCustomService(null);
          setCustomError("Layanan tidak ditemukan atau belum tersedia.");
        } else {
          setCustomService({
            ...res.service,
            icon:
              res.service.icon === "book-open" || res.service.icon === "clipboard-list"
                ? res.service.icon
                : "file-text",
          });
        }
      })
      .catch(() => {
        if (active) setCustomError("Formulir layanan belum dapat dimuat.");
      })
      .finally(() => {
        if (active) setLoadingCustom(false);
      });
    return () => {
      active = false;
    };
  }, [getCustom, serviceKey, slug]);

  useEffect(() => {
    if (!slug || !serviceKey || !userId) {
      setStudentState({ kind: "idle" });
      return;
    }
    let active = true;
    setStudentState({ kind: "loading" });
    void getState()
      .then((account) => {
        if (!active) return;
        if (account.role !== "student" || account.userId !== userId) {
          setStudentState({ kind: "denied" });
          return;
        }
        setStudentState({ kind: "ready", profile: account.profile });
      })
      .catch(() => {
        if (active) setStudentState({ kind: "error" });
      });
    return () => {
      active = false;
    };
  }, [getState, serviceKey, slug, userId]);

  const title = serviceKey
    ? builtinReady
      ? builtinConfig[serviceKey].label
      : builtinMeta[serviceKey].title
    : (customService?.title ?? "Pengajuan Layanan");
  const description = serviceKey
    ? builtinMeta[serviceKey].description
    : (customService?.description ?? "Isi formulir pengajuan layanan mahasiswa.");
  const Icon =
    serviceKey === "judul_skripsi"
      ? BookOpenCheck
      : serviceKey === "cek_plagiasi"
        ? FileCheck2
        : FileText;

  return (
    <Dialog
      open={slug !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="portal-dialog max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="portal-gradient flex size-10 shrink-0 items-center justify-center rounded-xl text-primary-foreground">
              <Icon aria-hidden="true" className="size-5 text-campus-gold" />
            </span>
            <div className="min-w-0">
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {!slug ? null : !serviceKey ? (
          loadingCustom ? (
            <div
              className="flex items-center gap-2 py-6 text-sm text-muted-foreground"
              role="status"
            >
              <LoaderCircle className="size-4 animate-spin text-primary" /> Memuat formulir layanan…
            </div>
          ) : customError || !customService ? (
            <div className="space-y-3 py-2">
              <p role="alert" className="text-sm text-destructive">
                {customError || "Layanan belum tersedia."}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Tutup
              </Button>
            </div>
          ) : (
            <CustomServiceForm key={customService.id} service={customService} embedded />
          )
        ) : !authReady ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <LoaderCircle className="size-4 animate-spin text-primary" /> Memeriksa sesi akun…
          </div>
        ) : !userId ? (
          <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
            <p className="text-sm text-foreground">
              Masuk dengan akun mahasiswa untuk mengisi formulir pengajuan layanan ini.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild className="portal-gradient">
                <Link to="/auth" search={{ service: slug }} onClick={onClose}>
                  Masuk untuk mengajukan
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/layanan/$slug" params={{ slug }} onClick={onClose}>
                  Lihat riwayat layanan
                </Link>
              </Button>
              <ServiceWhatsAppButton serviceTitle={title} />
            </div>
          </div>
        ) : studentState.kind === "loading" || studentState.kind === "idle" ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <LoaderCircle className="size-4 animate-spin text-primary" /> Memuat formulir layanan…
          </div>
        ) : studentState.kind === "denied" ? (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <p className="text-sm text-foreground">
              Formulir pengajuan hanya tersedia untuk akun mahasiswa.
            </p>
            <Button asChild size="sm" variant="outline" onClick={onClose}>
              <Link to="/dashboard">Buka dashboard</Link>
            </Button>
          </div>
        ) : studentState.kind === "ready" ? (
          <BuiltinServicePopupForm
            key={`${serviceKey}-${userId}`}
            userId={userId}
            serviceKey={serviceKey}
            profile={studentState.profile}
            onClose={onClose}
          />
        ) : (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              Formulir layanan belum dapat dimuat.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Tutup
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
