import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listMyCustomSubmissions } from "@/lib/service-results.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import { statusLabels, type ServiceStatus } from "@/lib/service-config";
import { ServiceResultDownload } from "./service-result-download";
export function CustomSubmissionHistory() {
  const load = useServerFn(listMyCustomSubmissions);
  const [items, setItems] = useState<
      Awaited<ReturnType<typeof listMyCustomSubmissions>>["submissions"]
    >([]),
    [error, setError] = useState("");
  useEffect(() => {
    void load()
      .then((r) => setItems(r.submissions))
      .catch(() => setError("Pengajuan layanan tambahan belum dapat dimuat."));
  }, [load]);
  return (
    <section className="space-y-3 border-t pt-5">
      <h3 className="font-semibold">Pengajuan layanan tambahan</h3>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {items.length ? (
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
              {items.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-3 font-mono text-xs">{r.code}</td>
                  <td className="p-3">{r.service_title}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {formatWitaDateTime(r.created_at)}
                  </td>
                  <td className="p-3">
                    {statusLabels[r.status as ServiceStatus] ?? r.status}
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
        <p className="text-sm text-muted-foreground">Belum ada pengajuan layanan tambahan.</p>
      )}
    </section>
  );
}
