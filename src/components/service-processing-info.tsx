import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Clock3, Download, Info } from "lucide-react";
import { getServiceProcessingMode } from "@/lib/service-processing.functions";

export function ServiceProcessingInfo({ automatic }: { automatic: boolean }) {
  const Icon = automatic ? Download : Clock3;
  return (
    <aside className="flex items-start gap-3 border-l-4 border-primary bg-primary/5 px-4 py-3" aria-label="Informasi proses layanan">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">{automatic ? "Layanan otomatis" : "Diproses oleh Admin"}</h3>
        <p className="mt-1 text-sm leading-relaxed">
          {automatic
            ? "Pengajuan ini diproses secara otomatis. Setelah pengajuan berhasil, hasil langsung tersedia. Silakan ambil atau unduh hasil melalui tombol unduh yang tersedia atau riwayat pengajuan."
            : "Pengajuan ini tidak diproses secara otomatis. Admin akan memproses pengajuan sesuai waktu layanan yang berlaku. Pantau status pada riwayat pengajuan; hasil dapat diunduh setelah tersedia."}
        </p>
      </div>
    </aside>
  );
}

export function ConfiguredServiceProcessingInfo({ service }: { service: string }) {
  const read = useServerFn(getServiceProcessingMode);
  const [state, setState] = useState<{ service: string; automatic?: boolean; error?: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    void read({ data: service }).then((result) => {
      if (active) setState({ service, automatic: result.automatic });
    }).catch(() => {
      if (active) setState({ service, error: true });
    });
    return () => { active = false; };
  }, [read, service]);
  if (state?.service === service && typeof state.automatic === "boolean")
    return <ServiceProcessingInfo automatic={state.automatic} />;
  return (
    <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
      <Info className="size-4 shrink-0" aria-hidden="true" />
      {state?.service === service && state.error ? "Informasi proses layanan belum dapat dimuat. Silakan muat ulang halaman untuk memeriksa." : "Memeriksa informasi proses layanan…"}
    </p>
  );
}