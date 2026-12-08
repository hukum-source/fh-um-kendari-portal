import { useEffect, useState } from "react";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import { letterheadHtml } from "@/lib/letterhead";
import { useServerFn } from "@tanstack/react-start";
import { Download, Printer } from "lucide-react";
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
import { workbook } from "@/lib/report-workbook";
import { printStudentLetterPdf } from "@/lib/student-letter-pdf";

type Props =
  | { scope: "mine" }
  | {
      scope: "admin";
      service: ServiceKey | "all";
      status: ServiceStatus | "all";
      query: string;
    };
export function ServiceReportControls(props: Props) {
  const initial: ServiceKey =
    props.scope === "admin" && props.service !== "all" ? props.service : "judul_skripsi";
  const [own, setOwn] = useState<ServiceKey>(initial);
  const adminService = props.scope === "admin" ? props.service : "all";
  useEffect(() => {
    if (adminService !== "all") setOwn(adminService);
  }, [adminService]);
  const fetchKop = useServerFn(getPrintableLetterhead);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reportPreview, setReportPreview] = useState<{ title: string; html: string } | null>(null);
  const fetchPage = useServerFn(serviceReportPage);
  const service: ServiceKey = own;
  const status = props.scope === "mine" ? "all" : props.status;
  const query = props.scope === "mine" ? "" : props.query.trim();
  async function run(format: "xlsx" | "csv" | "print") {
    setBusy(true);
    setMessage("Mengambil data laporan…");
    try {
      const rows: ReportRow[] = [];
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
      const groups = groupReport(rows, query);
      if (!groups.length) throw Error("Tidak ada pengajuan yang sesuai dengan filter laporan.");
      const count = groups.reduce((sum, g) => sum + g.rows.length, 0);
      const now = new Date().toISOString();
      const name =
        "rekap-" +
        service.replaceAll("_", "-") +
        "-" +
        status +
        "-" +
        toWitaInputValue(now).slice(0, 10);
      if (format === "print") {
        const caption = [
          status === "all" ? "Semua status" : statusLabels[status],
          query && "Pencarian “" + query + "”",
          "Dicetak " + formatWitaDateTime(now),
        ]
          .filter(Boolean)
          .join(" · ");
        const kop = await fetchKop()
          .then((r) => letterheadHtml(r.letterhead, window.location.origin))
          .catch(() => letterheadHtml(null));
        setReportPreview({
          title: `Rekap ${serviceConfig[service].label}`,
          html: printHtml(groups, caption, kop),
        });
      } else {
        const blob =
          format === "xlsx"
            ? new Blob([workbook(groups)], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              })
            : new Blob([reportCsv(groups)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = name + "." + format;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
      setMessage("Laporan siap. " + count + " pengajuan " + serviceConfig[service].label + ".");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Laporan belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">
            Rekap {serviceConfig[service].label}
            {props.scope === "mine" ? " (pengajuan saya)" : ""}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {props.scope === "admin" ? "Mengikuti status dan pencarian di halaman. " : ""}
            Ekspor dilakukan per layanan; kolom mengikuti isian formulir layanan.
          </p>
        </div>
        {
          <select
            aria-label="Layanan untuk laporan"
            className="max-w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={own}
            onChange={(e) => {
              setOwn(e.target.value as ServiceKey);
              setMessage("");
            }}
          >
            {serviceKeys.map((k) => (
              <option key={k} value={k}>
                {serviceConfig[k].label}
              </option>
            ))}
          </select>
        }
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
            onClick={() => void run("print")}
          >
            <Printer aria-hidden="true" />
            Cetak / PDF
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
                <DialogTitle>Pratinjau — {reportPreview.title}</DialogTitle>
                <DialogDescription>
                  Periksa tata letak kop, tabel, dan footer sebelum mencetak atau menyimpan PDF.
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
                  Cetak / Simpan PDF
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
