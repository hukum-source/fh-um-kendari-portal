import { useEffect, useState } from "react";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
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
import { groupReport, printHtml, reportCsv, reportLetterhead, titleReportKeys, type TitleReportKey, type ReportPaper, type ReportOrientation, type ReportRow } from "@/lib/service-report";
import { Checkbox } from "@/components/ui/checkbox";
import { workbook } from "@/lib/report-workbook";

type Props =
  | { scope: "mine" }
  | {
      scope: "admin";
      service: ServiceKey | "all";
      status: ServiceStatus | "all";
      query: string;
      selectedCodes?: readonly string[];
      visibleCodes?: readonly string[];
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
  const [paper, setPaper] = useState<ReportPaper>("A4");
  const [orientation, setOrientation] = useState<ReportOrientation>("landscape");
  const [titles, setTitles] = useState<TitleReportKey[]>([...titleReportKeys]);
  const fetchPage = useServerFn(serviceReportPage);
  const service: ServiceKey = own;
  const status = props.scope === "mine" ? "all" : props.status;
  const query = props.scope === "mine" ? "" : props.query.trim();
  async function run(format: "xlsx" | "csv" | "print", selectedOnly = false) {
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
      const allowed = props.scope === "admin" ? (selectedOnly ? props.selectedCodes : props.visibleCodes) : undefined;
      const scoped = allowed ? rows.filter((r) => allowed.includes(r.code)) : rows;
      const groups = groupReport(scoped, query, titles);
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
      if (preview) {
        const caption = [
          status === "all" ? "Semua status" : statusLabels[status],
          query && "Pencarian “" + query + "”",
          "Dicetak " + formatWitaDateTime(now),
        ]
          .filter(Boolean)
          .join(" · ");
        preview.document.open();
        const result = await fetchKop();
        const kop = reportLetterhead(result.letterhead, window.location.origin);
        preview.document.write(printHtml(groups, caption, kop, paper, orientation));
        preview.document.close();
        await Promise.all(Array.from(preview.document.images).map((image) => image.decode().catch(() => {
          throw Error("Gambar kop/footer belum dapat dimuat. Coba ekspor kembali.");
        })));
        await preview.document.fonts.ready;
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
      setMessage("Laporan siap. " + count + " pengajuan " + serviceConfig[service].label + ".");
    } catch (e) {
      preview?.close();
      setMessage(e instanceof Error ? e.message : "Laporan belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3 border-y py-4">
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
        {(props.scope === "mine" || props.service === "all") &&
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
        <select aria-label="Ukuran kertas PDF" className="rounded-md border bg-background px-3 py-2 text-sm" value={paper} onChange={(e) => setPaper(e.target.value as ReportPaper)}>
          <option value="A4">A4</option>
          <option value="F4">F4</option>
        </select>
        <select aria-label="Orientasi PDF" className="rounded-md border bg-background px-3 py-2 text-sm" value={orientation} onChange={(e) => setOrientation(e.target.value as ReportOrientation)}><option value="portrait">Potret</option><option value="landscape">Landscape</option></select>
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
            disabled={busy || (service === "judul_skripsi" && !titles.length)}
            onClick={() => void run("print")}
          >
            <Printer aria-hidden="true" />
            {service === "judul_skripsi" ? "PDF semua pengajuan" : "Cetak / PDF"}
          </Button>
          {props.scope === "admin" && service === "judul_skripsi" && <Button type="button" size="sm" variant="outline" disabled={busy || !titles.length || !props.selectedCodes?.length} onClick={() => void run("print", true)}><Printer aria-hidden="true" />PDF pilihan ({props.selectedCodes?.length ?? 0})</Button>}
        </div>
      </div>
      {service === "judul_skripsi" && <div className="flex flex-wrap items-center gap-4"><span className="text-sm font-medium">Judul yang diekspor:</span>{titleReportKeys.map((key, index) => <label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={titles.includes(key)} onCheckedChange={(checked) => setTitles((current) => checked === true ? [...current, key] : current.filter((k) => k !== key))} />Judul {index + 1}</label>)}</div>}
      {message && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
