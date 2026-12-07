import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listMyCustomSubmissions } from "@/lib/service-results.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import { statusLabels, type ServiceStatus } from "@/lib/service-config";
import { ServiceResultDownload } from "./service-result-download";
import { isActiveLetterService } from "@/lib/service-tab-groups";
export function CustomSubmissionHistory({
  refreshToken = 0,
  filterSlugs,
  title = "Pengajuan layanan tambahan",
  emptyText = "Belum ada pengajuan layanan tambahan.",
}: {
  refreshToken?: number;
  filterSlugs?: string[];
  title?: string;
  emptyText?: string;
} = {}) {
  const load = useServerFn(listMyCustomSubmissions);
  const [items, setItems] = useState<
      Awaited<ReturnType<typeof listMyCustomSubmissions>>["submissions"]
    >([]),
    [error, setError] = useState("");
  useEffect(() => {
    void load()
      .then((r) => setItems(r.submissions))
      .catch(() => setError("Pengajuan layanan tambahan belum dapat dimuat."));
  }, [load, refreshToken]);
  const visibleItems = filterSlugs
    ? items.filter((item) => item.service_slug && filterSlugs.includes(item.service_slug))
    : items;
  return (
    <section className="space-y-3 border-t pt-5">
      <h3 className="font-semibold">{title}</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {visibleItems.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-3 text-left">Kode</th>
                <th className="p-3 text-left">Layanan</th>
                <th className="p-3 text-left">Diajukan</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Hasil</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3 font-mono text-xs">{r.code}</td>
                  <td className="p-3">{r.service_title}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {formatWitaDateTime(r.created_at)}
                  </td>
                  <td className="p-3">
                    {r.status === "approved" &&
                    isActiveLetterService({ slug: r.service_slug ?? "", title: r.service_title })
                      ? "Terbit — Menunggu Tanda Tangan"
                      : (statusLabels[r.status as ServiceStatus] ?? r.status)}
                    {r.admin_note && (
                      <p className="text-xs text-muted-foreground">{r.admin_note}</p>
                    )}
                  </td>
                  <td className="p-3">
                    {r.result_file_path && r.status === "approved" ? (
                      <ServiceResultDownload id={r.id} kind="custom" />
                    ) : (
                      "Belum tersedia"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
    </section>
  );
}
