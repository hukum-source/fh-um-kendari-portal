import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { serviceReportPage } from "@/lib/services.functions";
import {
  serviceKeys,
  serviceConfig,
  statusLabels,
  type ServiceKey,
  type ServiceStatus,
} from "@/lib/service-config";
import { formatWitaDateTime, toWitaInputValue } from "@/lib/portal-dates";
import {
  groupReport,
  printHtml,
  reportCsv,
  type ReportRow,
} from "@/lib/service-report";
import { workbook } from "@/lib/report-workbook";

type Props =
  | { scope: "mine" }
  | {
      scope: "admin";
      service: ServiceKey | "all";
      status: ServiceStatus | "all";
      query: string;
    };
export function ServiceReportControls(props: Props) {
  const [own, setOwn] = useState<ServiceKey | "all">("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fetchPage = useServerFn(serviceReportPage);
  const service = props.scope === "mine" ? own : props.service;
  const status = props.scope === "mine" ? "all" : props.status;
  const query = props.scope === "mine" ? "" : props.query.trim();
  async function run(format: "xlsx" | "csv" | "print") {
    const preview = format === "print" ? window.open("", "_blank") : null;
    if (format === "print" && !preview) {
      setMessage("Izinkan jendela cetak pada browser, lalu coba lagi.");
      return;
    }
    if (preview) {
      preview.opener = null;
      preview.document.body.textContent = "Menyiapkan laporan…";
    }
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
      if (!groups.length)
        throw Error("Tidak ada pengajuan yang sesuai dengan filter laporan.");
      const count = groups.reduce((sum, g) => sum + g.rows.length, 0);
      const now = new Date().toISOString();
      const name =
        "rekap-" +
        (service === "all" ? "semua-layanan" : service.replaceAll("_", "-")) +
        "-" +
        status +
        "-" +
        toWitaInputValue(now).slice(0, 10);
      if (preview) {
        const caption = [
          status === "all" ? "Semua status" : statusLabels[status],
          query && "Pencarian “" + query + "”",
          "Dicetak " + formatWitaDateTime(now),
        ]
          .filter(Boolean)
          .join(" · ");
        preview.document.open();
        preview.document.write(printHtml(groups, caption));
        preview.document.close();
        preview.focus();
        preview.print();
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
      setMessage(
        "Laporan siap. " +
          count +
          " pengajuan dari " +
          groups.length +
          " jenis layanan.",
      );
    } catch (e) {
      preview?.close();
      setMessage(
        e instanceof Error ? e.message : "Laporan belum dapat dibuat.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">
            Rekap{" "}
            {props.scope === "mine"
              ? "pengajuan saya"
              : service === "all"
                ? "semua layanan"
                : serviceConfig[service].label}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {props.scope === "admin"
              ? "Mengikuti jenis layanan, status, dan pencarian di seluruh halaman. "
              : ""}
            Setiap layanan memiliki lembar Excel dan bagian cetak tersendiri.
          </p>
        </div>
        {props.scope === "mine" && (
          <select
            aria-label="Layanan untuk laporan"
            className="max-w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={own}
            onChange={(e) => {
              setOwn(e.target.value as ServiceKey | "all");
              setMessage("");
            }}
          >
            <option value="all">Semua layanan</option>
            {serviceKeys.map((k) => (
              <option key={k} value={k}>
                {serviceConfig[k].label}
              </option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void run("xlsx")}
          >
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
    </div>
  );
}
