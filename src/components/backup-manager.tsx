import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { DatabaseBackup, Download, LoaderCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/confirm-dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { exportBackup, restoreBackup } from "@/lib/backup.functions";

export function BackupManager() {
  const doExport = useServerFn(exportBackup);
  const doRestore = useSavingServerFn(restoreBackup);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"" | "export" | "restore">("");
  const [message, setMessage] = useState("");
  const [report, setReport] = useState<Array<{ table: string; restored: number; failed: number }>>(
    [],
  );

  async function download() {
    setBusy("export");
    setMessage("");
    setReport([]);
    try {
      const backup = await doExport();
      const blob = new Blob([backup.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cadangan-portal-fh-umk-${backup.created_at.slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setMessage(`Cadangan berhasil diunduh (${backup.total} baris data).`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Cadangan belum dapat dibuat.");
    } finally {
      setBusy("");
    }
  }

  async function restore(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const ok = await confirmAction("Pulihkan data dari cadangan?", {
      description: `Data dengan ID yang sama akan ditimpa oleh isi berkas "${file.name}". Data baru yang tidak ada di cadangan tetap dipertahankan.`,
      confirmLabel: "Pulihkan",
      destructive: true,
    });
    if (!ok) return;
    setBusy("restore");
    setMessage("");
    setReport([]);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const result = await doRestore({ data: parsed as never });
      setReport(result.report);
      const failed = result.report.reduce((n, r) => n + r.failed, 0);
      setMessage(
        failed
          ? `Pemulihan selesai, ${failed} baris tidak dapat dipulihkan (misalnya milik akun yang sudah dihapus).`
          : "Pemulihan selesai. Semua data berhasil dipulihkan.",
      );
    } catch (e) {
      setMessage(
        e instanceof SyntaxError
          ? "Berkas bukan cadangan portal yang valid."
          : e instanceof Error && !e.message.startsWith("[")
            ? e.message
            : "Berkas bukan cadangan portal yang valid.",
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-soft-red text-primary">
          <DatabaseBackup className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-bold">Cadangan & Pemulihan</h2>
          <p className="text-sm text-muted-foreground">
            Unduh seluruh data web (berita, laman, menu, banner, dosen, layanan, surat, pengaturan,
            dan lainnya) dalam satu berkas, lalu pulihkan kapan saja.
          </p>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border p-4">
          <h3 className="font-semibold">1. Buat cadangan</h3>
          <p className="mb-3 text-sm text-muted-foreground">Simpan berkas .json di tempat aman.</p>
          <Button
            className="portal-gradient w-full sm:w-auto"
            disabled={!!busy}
            onClick={() => void download()}
          >
            {busy === "export" ? <LoaderCircle className="animate-spin" /> : <Download />} Unduh
            cadangan
          </Button>
        </div>
        <div className="rounded-xl border p-4">
          <h3 className="font-semibold">2. Pulihkan data</h3>
          <p className="mb-3 text-sm text-muted-foreground">
            Pilih berkas cadangan yang pernah diunduh.
          </p>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            id="backup-file"
            onChange={(e) => void restore(e.target.files?.[0])}
          />
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            disabled={!!busy}
            onClick={() => input.current?.click()}
          >
            {busy === "restore" ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Upload className="text-campus-gold" />
            )}{" "}
            Pilih berkas & pulihkan
          </Button>
        </div>
      </div>
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        Catatan: berkas gambar/dokumen unggahan dan kata sandi akun tidak ikut dalam cadangan ini;
        yang dicadangkan adalah seluruh data isian web.
      </p>
      {message && (
        <p role="status" className="text-sm font-medium">
          {message}
        </p>
      )}
      {report.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Data</th>
                <th className="px-3 py-2 text-right">Dipulihkan</th>
                <th className="px-3 py-2 text-right">Gagal</th>
              </tr>
            </thead>
            <tbody>
              {report.map((r) => (
                <tr key={r.table} className="border-t">
                  <td className="px-3 py-1.5">{r.table}</td>
                  <td className="px-3 py-1.5 text-right">{r.restored}</td>
                  <td className="px-3 py-1.5 text-right">{r.failed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
