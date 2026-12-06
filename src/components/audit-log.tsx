import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { listAuditLogs } from "@/lib/audit.functions";

type Result = Awaited<ReturnType<typeof listAuditLogs>>;
const entities: Record<string, string> = {
  news_posts: "Berita",
  pages: "Laman",
  agendas: "Agenda",
  banners: "Banner",
  navigation_items: "Menu",
  home_content_items: "Konten beranda",
  portal_settings: "Identitas portal",
  user_roles: "Peran akun",
  letters: "Surat",
  service_requests: "Layanan mahasiswa",
  lecturer_profiles: "Dosen",
  announcements: "Pengumuman",
};
const actions: Record<string, [string, string]> = {
  insert: [
    "Tambah",
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  ],
  update: [
    "Ubah",
    "bg-campus-gold/25 text-campus-dark dark:bg-campus-gold/20 dark:text-campus-gold",
  ],
  delete: ["Hapus", "bg-destructive/10 text-destructive"],
};
const fmt = (v: string) =>
  new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Makassar",
  }).format(new Date(v)) + " WITA";

export function AuditLog() {
  const load = useServerFn(listAuditLogs);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");
  const [action, setAction] = useState<"all" | "insert" | "update" | "delete">("all");
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    load({ data: { page, entity, action } })
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat."));
  }, [load, page, entity, action]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
      <div>
        <h2 className="text-xl font-bold">Log Aktivitas</h2>
        <p className="text-sm text-muted-foreground">
          Riwayat perubahan data portal. Hanya terlihat oleh Super Admin.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Filter modul"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={entity}
          onChange={(e) => {
            setEntity(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua modul</option>
          {Object.entries(entities).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter aksi"
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as typeof action);
            setPage(1);
          }}
        >
          <option value="all">Semua aksi</option>
          <option value="insert">Tambah</option>
          <option value="update">Ubah</option>
          <option value="delete">Hapus</option>
        </select>
      </div>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Memuat…</p>
      ) : data.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Belum ada aktivitas.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="portal-gradient text-left text-primary-foreground">
              <tr>
                <th className="p-3">Waktu</th>
                <th className="p-3">Pengguna</th>
                <th className="p-3">Aksi</th>
                <th className="p-3">Modul</th>
                <th className="p-3">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={r.id} className={i % 2 ? "bg-muted/40" : ""}>
                  <td className="whitespace-nowrap p-3 text-xs">{fmt(r.created_at)}</td>
                  <td className="p-3">{r.actor_name}</td>
                  <td className="p-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${actions[r.action]?.[1] ?? "bg-muted"}`}
                    >
                      {actions[r.action]?.[0] ?? r.action}
                    </span>
                  </td>
                  <td className="p-3">{entities[r.entity] ?? r.entity}</td>
                  <td className="max-w-xs truncate p-3 text-muted-foreground" title={r.summary}>
                    {r.summary || "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          {data
            ? `${data.total.toLocaleString("id-ID")} aktivitas · Halaman ${page} dari ${pages}`
            : ""}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Sebelumnya
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Berikutnya
          </Button>
        </div>
      </div>
    </section>
  );
}
