import { useEffect, useState } from "react";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import type { PageOrientation, PaperSize } from "@/lib/letterhead";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { serviceReportPage } from "@/lib/services.functions";
import {
  serviceKeys,
  serviceConfig,
  statusLabels,
  type ServiceKey,
  type ServiceStatus,
} from "@/lib/service-config";
import { formatWitaDateTime, toWitaInputValue } from "@/lib/portal-dates";
import { groupReport, printHtml, reportCsv, type ReportRow } from "@/lib/service-report";
import { buildServiceReportPdf } from "@/lib/service-report-pdf";
import { getServiceReportPrintChrome } from "@/lib/service-report-pdf.functions";
import { workbook } from "@/lib/report-workbook";
import { printStudentLetterPdf } from "@/lib/student-letter-pdf";
import { useBuiltinServices } from "@/hooks/use-builtin-services";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

type Props =
  | { scope: "mine" }
  | {
      scope: "admin";
      service: ServiceKey | "all";
      status: ServiceStatus | "all";
      query: string;
      selectedRows?: ReportRow[];
      totalFilteredCount?: number;
      onSelectAll?: () => void;
      onClearSelection?: () => void;
    };

export function ServiceReportControls(props: Props) {
  const initial: ServiceKey =
    props.scope === "admin" && props.service !== "all" ? props.service : "judul_skripsi";
  const [own, setOwn] = useState<ServiceKey>(initial);
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [orientation, setOrientation] = useState<PageOrientation>("landscape");

  const adminService = props.scope === "admin" ? props.service : "all";
  useEffect(() => {
    if (adminService !== "all") {
      setOwn(adminService);
      if (adminService === "judul_skripsi") {
        setOrientation("landscape");
      }
    }
  }, [adminService]);

  const { config: configuredServices } = useBuiltinServices();
  const fetchKop = useServerFn(getPrintableLetterhead);
  const fetchPrintChrome = useServerFn(getServiceReportPrintChrome);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reportPreview, setReportPreview] = useState<{ title: string; html: string } | null>(null);
  const fetchPage = useServerFn(serviceReportPage);
  const selectedRows = props.scope === "admin" ? (props.selectedRows ?? []) : [];
  const selectedCount = selectedRows.length;
  const isBulkMode = props.scope === "admin" && selectedCount > 0;
  const totalFilteredCount =
    props.scope === "admin" ? (props.totalFilteredCount ?? selectedCount) : 0;
  const service: ServiceKey = isBulkMode && adminService !== "all" ? adminService : own;
  const effectiveOrientation: PageOrientation =
    service === "judul_skripsi" ? "landscape" : orientation;
  const status = props.scope === "mine" ? "all" : props.status;
  const query = props.scope === "mine" ? "" : props.query.trim();

  async function run(format: "xlsx" | "csv" | "pdf" | "print") {
    setBusy(true);
    setMessage(isBulkMode ? "Menyiapkan ekspor data terpilih…" : "Mengambil data laporan…");
    try {
      let rows: ReportRow[];
      if (isBulkMode) {
        rows = selectedRows;
      } else {
        rows = [];
        let total: number | undefined;
        do {
          const page = await fetchPage({
            data: { scope: props.scope, service, status, offset: rows.length },
          });
          if (
            (total !== undefined && page.count !== total) ||
            (!page.rows.length && rows.length < page.count)
          )
            throw Error("Data berubah. Silakan buat ulang laporan.");
          total = page.count;
          rows.push(...page.rows);
        } while (rows.length < total);
      }
      const groups = groupReport(rows, isBulkMode ? "" : query, {
        [service]: configuredServices[service].fields,
      });
      if (!groups.length) throw Error("Tidak ada pengajuan yang sesuai dengan filter laporan.");
      const count = groups.reduce((sum, g) => sum + g.rows.length, 0);
      const now = new Date().toISOString();
      const baseName = isBulkMode
        ? `rekap-terpilih-${service.replaceAll("_", "-")}-${toWitaInputValue(now).slice(0, 10)}`
        : "rekap-" +
          service.replaceAll("_", "-") +
          "-" +
          status +
          "-" +
          toWitaInputValue(now).slice(0, 10);
      const caption = isBulkMode
        ? `${count} pengajuan terpilih · Dicetak ${formatWitaDateTime(now)}`
        : [
            status === "all" ? "Semua status" : statusLabels[status],
            query && "Pencarian “" + query + "”",
            "Dicetak " + formatWitaDateTime(now),
          ]
            .filter(Boolean)
            .join(" · ");
      const orientLabel = effectiveOrientation === "landscape" ? "Landscape" : "Portrait";

      if (format === "print") {
        const [letterhead, serverChrome] = await Promise.all([
          fetchKop()
            .then((r) => r.letterhead)
            .catch(() => null),
          fetchPrintChrome({ data: { orientation: effectiveOrientation } }).catch(() => null),
        ]);
        setReportPreview({
          title: isBulkMode
            ? `Rekap Terpilih ${serviceConfig[service].label} (${paperSize} ${orientLabel})`
            : `Rekap ${serviceConfig[service].label} (${paperSize} ${orientLabel})`,
          html: printHtml(groups, caption, "", {
            paperSize,
            orientation: effectiveOrientation,
            letterhead,
            origin: window.location.origin,
            ...(serverChrome?.headHtml ? { customHeadHtml: serverChrome.headHtml } : {}),
            ...(serverChrome?.footerHtml ? { customFooterHtml: serverChrome.footerHtml } : {}),
          }),
        });
      } else if (format === "pdf") {
        const letterhead = await fetchKop()
          .then((r) => r.letterhead)
          .catch(() => null);
        const pdfBytes = await buildServiceReportPdf({
          groups,
          caption,
          letterhead,
          origin: window.location.origin,
          paperSize,
          orientation: effectiveOrientation,
        });
        const pdfArrayBuffer = new ArrayBuffer(pdfBytes.byteLength);
        new Uint8Array(pdfArrayBuffer).set(pdfBytes);
        downloadBlob(
          new Blob([pdfArrayBuffer], { type: "application/pdf" }),
          `${baseName}-${paperSize.toLowerCase()}-${effectiveOrientation}.pdf`,
        );
      } else {
        const blob =
          format === "xlsx"
            ? new Blob([workbook(groups)], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              })
            : new Blob([reportCsv(groups)], { type: "text/csv;charset=utf-8" });
        downloadBlob(blob, baseName + "." + format);
      }
      setMessage(
        isBulkMode
          ? `${count} pengajuan terpilih ${serviceConfig[service].label} siap.`
          : "Laporan siap. " + count + " pengajuan " + serviceConfig[service].label + ".",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Laporan belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      aria-label={isBulkMode ? "Aksi ekspor massal pengajuan terpilih" : undefined}
      className={`rounded-xl border p-4 transition-colors ${isBulkMode ? "border-primary/40 bg-primary/5" : "bg-card"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">
            {isBulkMode
              ? `${selectedCount} pengajuan dipilih — ${serviceConfig[service].label}`
              : `Rekap ${serviceConfig[service].label}${props.scope === "mine" ? " (pengajuan saya)" : ""}`}
          </h3>
          {isBulkMode && props.scope === "admin" ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {props.onSelectAll && totalFilteredCount > selectedCount && (
                <Button type="button" size="sm" variant="ghost" onClick={props.onSelectAll}>
                  Pilih semua ({totalFilteredCount})
                </Button>
              )}
              {props.onClearSelection && (
                <Button type="button" size="sm" variant="ghost" onClick={props.onClearSelection}>
                  Batal pilih
                </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {props.scope === "admin" ? "Mengikuti status dan pencarian di halaman. " : ""}
              Ekspor PDF & cetak selalu menyertakan kop (logo pada header) dan footer halaman.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Layanan untuk laporan"
            className="max-w-full rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-60"
            value={service}
            disabled={isBulkMode}
            onChange={(e) => {
              const nextService = e.target.value as ServiceKey;
              setOwn(nextService);
              if (nextService === "judul_skripsi") {
                setOrientation("landscape");
              }
              setMessage("");
            }}
          >
            {serviceKeys.map((k) => (
              <option key={k} value={k}>
                {serviceConfig[k].label}
              </option>
            ))}
          </select>
          <select
            aria-label="Ukuran kertas"
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as PaperSize)}
          >
            <option value="A4">Kertas A4</option>
            <option value="F4">Kertas F4</option>
          </select>
          <select
            aria-label="Orientasi kertas"
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={effectiveOrientation}
            disabled={service === "judul_skripsi"}
            title={
              service === "judul_skripsi"
                ? "Pendaftaran Judul Tugas Akhir otomatis menggunakan mode Landscape"
                : undefined
            }
            onChange={(e) => setOrientation(e.target.value as PageOrientation)}
          >
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void run("xlsx")}>
            <Download aria-hidden="true" />
            Ekspor Excel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run("csv")}
          >
            CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run("pdf")}
          >
            <FileText aria-hidden="true" />
            Ekspor PDF
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run("print")}
          >
            <Printer aria-hidden="true" />
            Cetak
          </Button>
        </div>
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {message}
        </p>
      )}
      <Dialog
        open={reportPreview !== null}
        onOpenChange={(open) => {
          if (!open) setReportPreview(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-4xl">
          {reportPreview && (
            <>
              <DialogHeader>
                <DialogTitle>Pratinjau Cetak — {reportPreview.title}</DialogTitle>
                <DialogDescription>
                  Periksa tata letak kop, tabel, dan footer sebelum mencetak.
                </DialogDescription>
              </DialogHeader>
              <iframe
                title={`Pratinjau ${reportPreview.title}`}
                srcDoc={reportPreview.html}
                sandbox="allow-same-origin"
                className="h-[60vh] w-full rounded-xl border bg-white"
              />
              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setReportPreview(null)}>
                  Tutup
                </Button>
                <Button
                  type="button"
                  onClick={() => void printStudentLetterPdf(reportPreview.html)}
                >
                  <Printer className="size-4" />
                  Cetak
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
