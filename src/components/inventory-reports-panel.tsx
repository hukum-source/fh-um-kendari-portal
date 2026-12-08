import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { printHtmlDocument } from "@/lib/ebimbingan-reports";
import { deliverFile } from "@/lib/file-download";
import type {
  InventoryItemPhotoRow,
  InventoryItemRow,
  InventoryRoomRow,
  InventoryUnitRow,
} from "@/lib/inventory-database";
import {
  buildInventoryCsvContent,
  computeInventoryDashboardStats,
  INVENTORY_CONDITION_LABELS,
  INVENTORY_OWNERSHIP_LABELS,
  INVENTORY_STATUS_LABELS,
} from "@/lib/inventory-rules";
import {
  buildDocumentChrome,
  documentFooterCss,
  letterheadCss,
  pageSizeCss,
  reportLetterheadCss,
  pageMarginCss,
  type PageOrientation,
  type PaperSize,
} from "@/lib/letterhead";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";

function escHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[ch] ?? ch,
  );
}

type InventoryReportsPanelProps = {
  items: InventoryItemRow[];
  units: InventoryUnitRow[];
  rooms: InventoryRoomRow[];
  photos: InventoryItemPhotoRow[];
};

export function InventoryReportsPanel({ items, units, rooms, photos }: InventoryReportsPanelProps) {
  const loadLetterhead = useServerFn(getPrintableLetterhead);

  const [unitFilter, setUnitFilter] = useState("all");
  const [conditionFilter, setConditionFilter] = useState("all");
  const [ownershipFilter, setOwnershipFilter] = useState("all");
  const [photoFilter, setPhotoFilter] = useState<"all" | "complete" | "incomplete">("all");
  const [includeArchived, setIncludeArchived] = useState(true);
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [orientation, setOrientation] = useState<PageOrientation>("landscape");

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const photoCountByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) {
      map.set(p.item_id, (map.get(p.item_id) ?? 0) + 1);
    }
    return map;
  }, [photos]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (!includeArchived && item.is_archived) return false;
      if (unitFilter !== "all" && item.owner_unit_id !== unitFilter) return false;
      if (conditionFilter !== "all" && item.condition !== conditionFilter) return false;
      if (ownershipFilter !== "all" && item.ownership_type !== ownershipFilter) return false;
      const count = photoCountByItem.get(item.id) ?? 0;
      if (photoFilter === "complete" && count < 6) return false;
      if (photoFilter === "incomplete" && count >= 6) return false;
      return true;
    });
  }, [
    items,
    includeArchived,
    unitFilter,
    conditionFilter,
    ownershipFilter,
    photoFilter,
    photoCountByItem,
  ]);

  const stats = useMemo(
    () =>
      computeInventoryDashboardStats({
        items: filteredItems,
        units,
        rooms,
        photos,
      }),
    [filteredItems, units, rooms, photos],
  );

  async function handleExportCsv() {
    const csv = buildInventoryCsvContent({
      items: filteredItems,
      units,
      rooms,
      photos,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    await deliverFile(
      new Blob([csv], { type: "text/csv;charset=utf-8;" }),
      `Inventaris-Kampus-${stamp}.csv`,
    );
  }

  async function handlePrintPdfReport() {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://fh.umkendari.ac.id";
    let chrome = buildDocumentChrome(null, origin, orientation);
    try {
      const res = await loadLetterhead();
      chrome = buildDocumentChrome(res.letterhead, origin, orientation);
    } catch {
      chrome = buildDocumentChrome(null, origin, orientation);
    }

    const printedAt = new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(new Date());

    const rowsHtml = filteredItems
      .map((item, idx) => {
        const unit = unitMap.get(item.owner_unit_id);
        const room = item.room_id ? roomMap.get(item.room_id) : undefined;
        const loc = [
          room?.building ?? item.building_name,
          room?.floor ?? item.floor_name,
          room?.room_name ?? item.room_name,
        ]
          .filter(Boolean)
          .join(" · ");
        const pCount = photoCountByItem.get(item.id) ?? 0;
        return `<tr>
          <td style="text-align:center">${idx + 1}</td>
          <td class="mono">${escHtml(item.inventory_code)}</td>
          <td>${escHtml(item.name)}${item.brand ? `<br><small>${escHtml([item.brand, item.model].filter(Boolean).join(" "))}</small>` : ""}</td>
          <td>${escHtml(item.category)}</td>
          <td>${escHtml(INVENTORY_CONDITION_LABELS[item.condition])}</td>
          <td>${escHtml(INVENTORY_STATUS_LABELS[item.operational_status])}</td>
          <td>${escHtml(unit?.name ?? "-")}</td>
          <td>${escHtml(loc || "-")}</td>
          <td>${escHtml(item.responsible_name)}</td>
          <td style="text-align:center">${pCount}/6</td>
        </tr>`;
      })
      .join("");

    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Inventaris Barang Kampus</title>
<style>
  @page { size: ${pageSizeCss(paperSize, orientation)}; ${pageMarginCss}; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 9.5pt; margin: 0; }
  ${letterheadCss}
  ${documentFooterCss}
  ${reportLetterheadCss(orientation)}
  h1 { font-size: 13pt; margin: 10px 0 4px; text-align: center; text-transform: uppercase; }
  .subtitle { text-align: center; font-size: 8.5pt; color: #475569; margin: 0 0 12px; }
  .summary-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 12px; }
  .summary-box { border: 1px solid #cbd5e1; padding: 6px 8px; border-radius: 4px; }
  .summary-box .k { font-size: 7.5pt; color: #475569; }
  .summary-box .v { font-size: 11pt; font-weight: 700; margin-top: 2px; }
  table { border-collapse: collapse; width: 100%; }
  thead { display: table-header-group; }
  th, td { border: 1px solid #94a3b8; padding: 5px; vertical-align: top; text-align: left; }
  th { background: #f1f5f9; font-size: 8.5pt; }
  tr { break-inside: avoid; }
  .mono { font-family: "Courier New", monospace; font-size: 8.5pt; }
</style>
</head>
<body>
  ${chrome.headHtml}
  <h1>Laporan Rekapitulasi Inventaris Barang Kampus</h1>
  <p class="subtitle">Dicetak pada ${escHtml(printedAt)} WITA · Total ${filteredItems.length} barang</p>
  <div class="summary-grid">
    <div class="summary-box"><div class="k">Total Terdata</div><div class="v">${stats.total}</div></div>
    <div class="summary-box"><div class="k">Baru & Baik</div><div class="v">${stats.newCount + stats.goodCount}</div></div>
    <div class="summary-box"><div class="k">Rusak / Perbaikan</div><div class="v">${stats.minorDamageCount + stats.majorDamageCount + stats.inRepairCount}</div></div>
    <div class="summary-box"><div class="k">Hilang / Dihapuskan</div><div class="v">${stats.lostCount + stats.disposedCount}</div></div>
    <div class="summary-box"><div class="k">Foto Lengkap (6/6)</div><div class="v">${stats.completeSixPhotosCount}/${stats.total}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:32px;text-align:center">No</th>
        <th>Kode Inventaris</th>
        <th>Nama Barang</th>
        <th>Kategori</th>
        <th>Kondisi</th>
        <th>Status</th>
        <th>Fakultas / Unit</th>
        <th>Gedung &amp; Ruangan</th>
        <th>Penanggung Jawab</th>
        <th style="width:52px;text-align:center">Foto</th>
      </tr>
    </thead>
    <tbody>${rowsHtml || '<tr><td colspan="10" style="text-align:center">Tidak ada data inventaris pada filter terpilih.</td></tr>'}</tbody>
  </table>
  ${chrome.footerHtml}
</body>
</html>`;

    printHtmlDocument(html);
  }

  return (
    <div className="space-y-5">
      <section className="rounded-xl border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label htmlFor="rep-unit" className="text-xs font-semibold">
              Fakultas / Unit
            </Label>
            <select
              id="rep-unit"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Semua Unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="rep-condition" className="text-xs font-semibold">
              Kondisi Barang
            </Label>
            <select
              id="rep-condition"
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Semua Kondisi</option>
              {Object.entries(INVENTORY_CONDITION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="rep-ownership" className="text-xs font-semibold">
              Kepemilikan
            </Label>
            <select
              id="rep-ownership"
              value={ownershipFilter}
              onChange={(e) => setOwnershipFilter(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Semua Kepemilikan</option>
              {Object.entries(INVENTORY_OWNERSHIP_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="rep-photos" className="text-xs font-semibold">
              Kelengkapan Foto 6 Sisi
            </Label>
            <select
              id="rep-photos"
              value={photoFilter}
              onChange={(e) => setPhotoFilter(e.target.value as typeof photoFilter)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Semua Status Foto</option>
              <option value="complete">Lengkap (6/6 sisi)</option>
              <option value="incomplete">Belum Lengkap (&lt; 6 sisi)</option>
            </select>
          </div>

          <div className="flex items-end">
            <label className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>Sertakan barang arsip</span>
            </label>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground tabular-nums">
            Menampilkan <strong className="text-foreground">{filteredItems.length}</strong> barang ·{" "}
            <strong className="text-foreground">{stats.completeSixPhotosCount}</strong> foto lengkap
            (6/6) · <strong className="text-foreground">{stats.incompletePhotosCount}</strong> belum
            lengkap
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Ukuran kertas laporan inventaris"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value as PaperSize)}
              className="h-9 rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="A4">Kertas A4</option>
              <option value="F4">Kertas F4</option>
            </select>
            <select
              aria-label="Orientasi laporan inventaris"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as PageOrientation)}
              className="h-9 rounded-md border bg-background px-2.5 text-sm"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
            <Button
              type="button"
              variant="outline"
              disabled={filteredItems.length === 0}
              onClick={() => void handleExportCsv()}
              className="gap-2"
            >
              <FileSpreadsheet aria-hidden="true" className="size-4" />
              Ekspor CSV (Excel)
            </Button>
            <Button
              type="button"
              disabled={filteredItems.length === 0}
              onClick={() => void handlePrintPdfReport()}
              className="gap-2"
            >
              <Printer aria-hidden="true" className="size-4" />
              Cetak / PDF Kop Kampus
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-5">
        <h3 className="text-sm font-bold text-foreground">
          Rekap Kondisi &amp; Kelengkapan Dokumentasi per Fakultas / Unit
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-3">Fakultas / Unit</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Layak (Baru/Baik)</th>
                <th className="px-3 py-2 text-right">Rusak Ringan</th>
                <th className="px-3 py-2 text-right">Rusak Berat</th>
                <th className="px-3 py-2 text-right">Perbaikan</th>
                <th className="px-3 py-2 text-right">Hilang</th>
                <th className="px-3 py-2 text-right">Dihapuskan</th>
                <th className="pl-3 py-2 text-right">Foto 6/6</th>
              </tr>
            </thead>
            <tbody className="divide-y tabular-nums">
              {stats.byUnit.map((row) => (
                <tr key={row.unitId} className="hover:bg-muted/35">
                  <td className="py-2.5 pr-3 font-medium">
                    {row.unitName}{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      ({row.unitCode})
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">{row.total}</td>
                  <td className="px-3 py-2.5 text-right">{row.usableCount}</td>
                  <td className="px-3 py-2.5 text-right">{row.minorDamageCount}</td>
                  <td className="px-3 py-2.5 text-right">{row.majorDamageCount}</td>
                  <td className="px-3 py-2.5 text-right">{row.inRepairCount}</td>
                  <td className="px-3 py-2.5 text-right">{row.lostCount}</td>
                  <td className="px-3 py-2.5 text-right">{row.disposedCount}</td>
                  <td className="pl-3 py-2.5 text-right font-medium">
                    {row.completePhotosCount}/{row.total}
                  </td>
                </tr>
              ))}
              {stats.byUnit.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                    Belum ada data untuk direkap pada filter ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
