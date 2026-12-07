import { useEffect, useMemo, useState } from "react";
import { useLoaderData } from "@tanstack/react-router";
import QRCode from "qrcode";
import { CheckSquare, Printer, QrCode, Search, Square } from "lucide-react";
import fallbackLogoAsset from "@/assets/umkendari-fakultas-hukum-logo.png.asset.json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { printHtmlDocument } from "@/lib/ebimbingan-reports";
import type { InventoryItemRow, InventoryUnitRow } from "@/lib/inventory-database";
import { buildInventoryPublicUrl } from "@/lib/inventory-rules";
import { normalizePublicMediaText } from "@/lib/public-media-url";

type LabelSize = "small" | "medium" | "large";
type LabelColumns = 1 | 2 | 3;

const CREST_LOGO_SRC = "/assets/aistudio/logo__4__2bbbfe8e.png";
const GREEN_PATTERN_SRC = "/assets/aistudio/green_islamic_lattice_pattern.png";
const LOGO_GREEN = "#029241";
const LOGO_GREEN_DARK = "#016B2F";
const LOGO_GOLD = "#EAB308";

const LABEL_SIZE_CONFIG: Record<
  LabelSize,
  {
    label: string;
    widthMm: number;
    heightMm: number;
    qrPx: number;
    logoPx: number;
    titleFontPt: number;
    codeFontPt: number;
  }
> = {
  small: {
    label: "Kecil (40 × 25 mm)",
    widthMm: 40,
    heightMm: 25,
    qrPx: 44,
    logoPx: 32,
    titleFontPt: 6,
    codeFontPt: 5,
  },
  medium: {
    label: "Sedang (60 × 35 mm)",
    widthMm: 60,
    heightMm: 35,
    qrPx: 64,
    logoPx: 48,
    titleFontPt: 7.6,
    codeFontPt: 7.4,
  },
  large: {
    label: "Besar (85 × 55 mm)",
    widthMm: 85,
    heightMm: 55,
    qrPx: 108,
    logoPx: 72,
    titleFontPt: 9.8,
    codeFontPt: 9.4,
  },
};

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

type InventoryLabelPrinterProps = {
  items: InventoryItemRow[];
  units: InventoryUnitRow[];
  initialSelectedIds?: string[] | undefined;
};

export function InventoryLabelPrinter({
  items,
  units,
  initialSelectedIds,
}: InventoryLabelPrinterProps) {
  const { portal } = useLoaderData({ from: "__root__" });
  const configuredLogo = portal.identity?.logo_url
    ? normalizePublicMediaText(portal.identity.logo_url)
    : "";
  const logoSrc =
    configuredLogo && !configuredLogo.includes("logo-fh-umkendari")
      ? configuredLogo
      : CREST_LOGO_SRC;

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedIds && initialSelectedIds.length > 0
      ? initialSelectedIds
      : items.slice(0, 1).map((i) => i.id),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [labelSize, setLabelSize] = useState<LabelSize>("medium");
  const [columns, setColumns] = useState<LabelColumns>(3);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      setSelectedIds(initialSelectedIds);
    }
  }, [initialSelectedIds]);

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (unitFilter !== "all" && item.owner_unit_id !== unitFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.inventory_code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, unitFilter]);

  const selectedItems = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return items.filter((item) => selectedSet.has(item.id));
  }, [items, selectedIds]);

  useEffect(() => {
    let cancelled = false;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://fh.umkendari.ac.id";
    async function renderQrs() {
      const updates: Record<string, string> = {};
      for (const item of selectedItems) {
        if (qrDataUrls[item.id]) continue;
        const url = buildInventoryPublicUrl(origin, item.public_token);
        const dataUrl = await QRCode.toDataURL(url, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: "M",
        });
        updates[item.id] = dataUrl;
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setQrDataUrls((prev) => ({ ...prev, ...updates }));
      }
    }
    void renderQrs();
    return () => {
      cancelled = true;
    };
  }, [selectedItems, qrDataUrls]);

  function toggleItem(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAllFiltered() {
    const ids = Array.from(new Set([...selectedIds, ...filteredItems.map((i) => i.id)]));
    setSelectedIds(ids);
  }

  function clearSelection() {
    setSelectedIds([]);
  }

  async function handlePrintLabels() {
    if (selectedItems.length === 0) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://fh.umkendari.ac.id";
    const resolvedLogo =
      logoSrc.startsWith("/") && typeof window !== "undefined"
        ? `${window.location.origin}${logoSrc}`
        : logoSrc;
    const resolvedPattern =
      GREEN_PATTERN_SRC.startsWith("/") && typeof window !== "undefined"
        ? `${window.location.origin}${GREEN_PATTERN_SRC}`
        : GREEN_PATTERN_SRC;

    const qrMap: Record<string, string> = { ...qrDataUrls };
    for (const item of selectedItems) {
      if (!qrMap[item.id]) {
        qrMap[item.id] = await QRCode.toDataURL(
          buildInventoryPublicUrl(origin, item.public_token),
          {
            width: 240,
            margin: 1,
            errorCorrectionLevel: "M",
          },
        );
      }
    }

    const cfg = LABEL_SIZE_CONFIG[labelSize];
    const cardsHtml = selectedItems
      .map((item) => {
        const unit = unitMap.get(item.owner_unit_id);
        return `<article class="sticker">
          <div class="sticker-head">
            <img src="${escHtml(resolvedLogo)}" alt="Logo" class="sticker-logo" />
            <div class="sticker-brand">
              <div class="sticker-line-1">INVENTARIS</div>
              <div class="sticker-line-2">FAKULTAS HUKUM</div>
              <div class="sticker-line-3">Universitas Muhammadiyah Kendari</div>
            </div>
          </div>
          <div class="sticker-body">
            <div class="sticker-qr-wrap">
              <img src="${qrMap[item.id]}" alt="QR ${escHtml(item.inventory_code)}" class="sticker-qr" />
            </div>
            <div class="sticker-info">
              <div class="sticker-name">${escHtml(item.name)}</div>
              <div class="sticker-code">${escHtml(item.inventory_code)}</div>
              ${labelSize !== "small" ? `<div class="sticker-hint">${escHtml(unit?.code ?? "FH")} · Pindai QR untuk verifikasi aset</div>` : ""}
            </div>
          </div>
        </article>`;
      })
      .join("");

    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Cetak Label QR Inventaris Kampus</title>
<style>
  @page { size: A4; margin: 10mm; }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; }
  .sheet {
    display: grid;
    grid-template-columns: repeat(${columns}, ${cfg.widthMm}mm);
    gap: 5mm;
    align-content: start;
  }
  .sticker {
    width: ${cfg.widthMm}mm;
    height: ${cfg.heightMm}mm;
    border: 0.45mm solid ${LOGO_GREEN};
    border-radius: 2mm;
    background-color: #ffffff;
    background-image: url("${escHtml(resolvedPattern)}");
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .sticker-head {
    display: flex;
    align-items: center;
    gap: 1.8mm;
    padding: 0.8mm 1.3mm;
    background: transparent;
    border-bottom: 0.45mm solid ${LOGO_GREEN};
    box-shadow: inset 0 -0.35mm 0 ${LOGO_GOLD};
  }
  .sticker-logo {
    width: ${cfg.logoPx}px;
    height: ${cfg.logoPx}px;
    object-fit: contain;
    display: block;
    flex-shrink: 0;
    background: transparent;
  }
  .sticker-brand { min-width: 0; flex: 1; line-height: 1.15; }
  .sticker-line-1 {
    font-size: ${Math.max(5.2, cfg.titleFontPt - 0.5)}pt;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: ${LOGO_GREEN_DARK};
  }
  .sticker-line-2 {
    font-size: ${Math.max(4.8, cfg.titleFontPt - 1)}pt;
    font-weight: 800;
    letter-spacing: 0.03em;
    color: ${LOGO_GREEN};
    margin-top: 0.15mm;
  }
  .sticker-line-3 {
    font-size: ${Math.max(4.1, cfg.titleFontPt - 2.3)}pt;
    font-weight: 700;
    color: #1e293b;
    margin-top: 0.2mm;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sticker-body {
    display: flex;
    align-items: center;
    gap: 1.8mm;
    padding: 0.9mm 1.3mm;
    flex: 1;
    min-height: 0;
  }
  .sticker-qr-wrap {
    background: #ffffff;
    border: 0.35mm solid ${LOGO_GREEN};
    border-radius: 1.2mm;
    padding: 0.5mm;
    flex-shrink: 0;
  }
  .sticker-qr {
    width: ${cfg.qrPx}px;
    height: ${cfg.qrPx}px;
    display: block;
  }
  .sticker-info { min-width: 0; flex: 1; }
  .sticker-name {
    font-size: ${cfg.titleFontPt}pt;
    font-weight: 700;
    line-height: 1.15;
    color: #0f172a;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sticker-code {
    display: inline-block;
    margin-top: 0.8mm;
    padding: 0.3mm 0.9mm;
    border-radius: 0.8mm;
    border: 0.25mm solid ${LOGO_GREEN};
    background: #ffffff;
    color: ${LOGO_GREEN_DARK};
    font-family: "Courier New", monospace;
    font-size: ${cfg.codeFontPt}pt;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .sticker-hint {
    margin-top: 0.6mm;
    font-size: ${Math.max(4.7, cfg.codeFontPt - 2)}pt;
    font-weight: 600;
    color: ${LOGO_GREEN_DARK};
  }
</style>
</head>
<body>
  <main class="sheet">${cardsHtml}</main>
</body>
</html>`;

    printHtmlDocument(html);
  }

  const sizeCfg = LABEL_SIZE_CONFIG[labelSize];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 rounded-xl border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_auto] print:hidden">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="inv-label-size" className="text-xs font-semibold">
              Ukuran Label
            </Label>
            <select
              id="inv-label-size"
              value={labelSize}
              onChange={(e) => setLabelSize(e.target.value as LabelSize)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              {Object.entries(LABEL_SIZE_CONFIG).map(([key, val]) => (
                <option key={key} value={key}>
                  {val.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label htmlFor="inv-label-cols" className="text-xs font-semibold">
              Tata Letak Kolom Cetak
            </Label>
            <select
              id="inv-label-cols"
              value={columns}
              onChange={(e) => setColumns(Number(e.target.value) as LabelColumns)}
              className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value={1}>1 kolom per baris</option>
              <option value={2}>2 kolom per baris</option>
              <option value={3}>3 kolom per baris</option>
            </select>
          </div>

          <div>
            <Label htmlFor="inv-label-unit" className="text-xs font-semibold">
              Filter Fakultas / Unit
            </Label>
            <select
              id="inv-label-unit"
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
            <Label htmlFor="inv-label-search" className="text-xs font-semibold">
              Cari Barang / Kode
            </Label>
            <div className="relative mt-1.5">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
              />
              <Input
                id="inv-label-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama atau kode inventaris"
                className="h-10 pl-9"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <Button
            type="button"
            variant="default"
            disabled={selectedItems.length === 0}
            onClick={() => void handlePrintLabels()}
            className="h-10 gap-2"
          >
            <Printer aria-hidden="true" className="size-4" />
            Cetak {selectedItems.length} Label QR
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section className="rounded-xl border bg-card p-4 print:hidden">
          <div className="flex items-center justify-between gap-2 border-b pb-3">
            <h3 className="text-sm font-bold text-foreground">
              Pilih Barang ({selectedItems.length} dipilih)
            </h3>
            <div className="flex gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={selectAllFiltered}>
                Pilih Tampil
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={clearSelection}>
                Kosongkan
              </Button>
            </div>
          </div>

          <div className="mt-3 max-h-[26rem] space-y-1.5 overflow-y-auto pr-1">
            {filteredItems.map((item) => {
              const checked = selectedIds.includes(item.id);
              const unit = unitMap.get(item.owner_unit_id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                    checked
                      ? "border-primary bg-primary/5 text-foreground"
                      : "border-transparent bg-muted/35 text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  {checked ? (
                    <CheckSquare
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                  ) : (
                    <Square aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-foreground">
                      {item.name}
                    </span>
                    <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
                      {item.inventory_code} · {unit?.code ?? "-"}
                    </span>
                  </span>
                </button>
              );
            })}
            {filteredItems.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Tidak ada barang yang sesuai pencarian.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3 print:hidden">
            <div className="flex items-center gap-2">
              <QrCode aria-hidden="true" className="size-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">Pratinjau Stiker QR Siap Cetak</h3>
            </div>
            <span className="text-xs text-muted-foreground">
              {sizeCfg.label} · {columns} kolom
            </span>
          </div>

          {selectedItems.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              Pilih minimal satu barang di panel sebelah kiri untuk membuat stiker QR Code.
            </div>
          ) : (
            <div
              data-testid="inventory-label-preview-grid"
              className={`grid gap-4 ${
                columns === 1
                  ? "grid-cols-1"
                  : columns === 2
                    ? "grid-cols-1 sm:grid-cols-2"
                    : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
              }`}
            >
              {selectedItems.map((item) => {
                const unit = unitMap.get(item.owner_unit_id);
                const qrUrl = qrDataUrls[item.id];
                return (
                  <article
                    key={item.id}
                    data-testid="inventory-qr-card"
                    style={{
                      borderColor: LOGO_GREEN,
                      backgroundColor: "#ffffff",
                      backgroundImage: `url("${GREEN_PATTERN_SRC}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      backgroundRepeat: "no-repeat",
                    }}
                    className="flex flex-col justify-between overflow-hidden rounded-xl border-2 text-slate-900 shadow-sm"
                  >
                    <div
                      style={{
                        borderBottomColor: LOGO_GREEN,
                        boxShadow: `inset 0 -2px 0 ${LOGO_GOLD}`,
                      }}
                      className="flex items-center gap-2.5 border-b px-3 py-2"
                    >
                      <img
                        src={logoSrc}
                        alt="Logo Portal UM Kendari"
                        onError={(e) => {
                          if (!e.currentTarget.dataset["fb"]) {
                            e.currentTarget.dataset["fb"] = "1";
                            e.currentTarget.src = fallbackLogoAsset.url;
                          }
                        }}
                        style={{ width: sizeCfg.logoPx, height: sizeCfg.logoPx }}
                        className="block shrink-0 bg-transparent object-contain"
                      />
                      <div className="min-w-0 flex-1 leading-tight">
                        <p
                          style={{ color: LOGO_GREEN_DARK }}
                          className="text-[11px] font-extrabold tracking-wider"
                        >
                          INVENTARIS
                        </p>
                        <p
                          style={{ color: LOGO_GREEN }}
                          className="text-[10px] font-extrabold tracking-wide"
                        >
                          FAKULTAS HUKUM
                        </p>
                        <p className="truncate text-[9px] font-bold text-slate-800">
                          Universitas Muhammadiyah Kendari
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 p-3">
                      {qrUrl ? (
                        <div
                          style={{ borderColor: LOGO_GREEN }}
                          className="shrink-0 rounded-lg border bg-white p-1"
                        >
                          <img
                            src={qrUrl}
                            alt={`QR ${item.inventory_code}`}
                            className={`block shrink-0 ${
                              labelSize === "small"
                                ? "size-14"
                                : labelSize === "medium"
                                  ? "size-20"
                                  : "size-24"
                            }`}
                          />
                        </div>
                      ) : (
                        <div className="flex size-20 shrink-0 items-center justify-center rounded-lg border bg-white text-[10px] text-slate-500">
                          QR…
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-bold leading-snug text-slate-950">
                          {item.name}
                        </p>
                        <p
                          style={{ borderColor: LOGO_GREEN, color: LOGO_GREEN_DARK }}
                          className="mt-1.5 inline-block break-all rounded border bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold"
                        >
                          {item.inventory_code}
                        </p>
                        <p
                          style={{ color: LOGO_GREEN_DARK }}
                          className="mt-1 text-[10px] font-semibold"
                        >
                          Pindai QR untuk verifikasi aset
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
