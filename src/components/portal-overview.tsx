import { ClipboardList, GraduationCap, Users, type LucideIcon } from "lucide-react";
import {
  serviceConfig,
  statusLabels,
  type ServiceKey,
  type ServiceStatus,
} from "@/lib/service-config";
import type { getPortalOverviewStats } from "@/lib/dashboard.functions";

type PortalOverviewStats = Awaited<ReturnType<typeof getPortalOverviewStats>>;

const statusColors: Record<ServiceStatus, string> = {
  submitted: "bg-status-pending",
  in_review: "bg-status-review",
  revision: "bg-status-revision",
  approved: "bg-status-success",
  rejected: "bg-status-rejected",
};

const serviceOrder: ServiceKey[] = ["judul_skripsi", "cek_plagiasi", "validasi_jurnal"];

function MetricCard({
  label,
  value,
  icon: Icon,
  description,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  description: string;
}) {
  return (
    <article className="rounded-lg border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-3xl font-bold  text-foreground">
            {value.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon aria-hidden="true" className="size-6" />
        </span>
      </div>
    </article>
  );
}

export function PortalOverview({ stats }: { stats: PortalOverviewStats }) {
  const maxService = Math.max(1, ...stats.serviceTotals.map((item) => item.total));
  const maxStatus = Math.max(1, ...stats.statusTotals.map((item) => item.total));

  return (
    <section aria-labelledby="portal-overview-title" className="space-y-6">
      <div>
        <h2 id="portal-overview-title" className="text-xl font-bold text-foreground">
          Ringkasan Portal Fakultas
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Statistik akun akademik dan aktivitas layanan mahasiswa berdasarkan data portal.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          label="Dosen"
          value={stats.lecturers}
          icon={GraduationCap}
          description="Akun dengan peran dosen"
        />
        <MetricCard
          label="Mahasiswa aktif"
          value={stats.students}
          icon={Users}
          description="Akun dengan peran mahasiswa"
        />
        <MetricCard
          label="Total pengajuan layanan"
          value={stats.totalRequests}
          icon={ClipboardList}
          description="Seluruh pengajuan yang tercatat"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <article className="rounded-lg border bg-card p-5 shadow-sm">
          <div className="mb-5">
            <h3 className="font-bold text-foreground">Pengajuan berdasarkan layanan</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Jumlah pengajuan untuk setiap jenis layanan.
            </p>
          </div>
          <div className="space-y-5">
            {serviceOrder.map((service) => {
              const total =
                stats.serviceTotals.find((item) => item.service === service)?.total ?? 0;
              return (
                <div key={service}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-foreground">
                      {serviceConfig[service].label}
                    </span>
                    <span className="font-bold tabular-nums text-foreground">
                      {total.toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${(total / maxService) * 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </article>

        <article className="rounded-lg border bg-card p-5 shadow-sm">
          <div className="mb-5">
            <h3 className="font-bold text-foreground">Status pengajuan layanan</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Rekap seluruh pengajuan menurut status terakhir.
            </p>
          </div>
          <div className="space-y-4">
            {stats.statusTotals.map(({ status, total }) => (
              <div key={status}>
                <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-foreground">
                    {statusLabels[status as ServiceStatus]}
                  </span>
                  <span className="font-bold tabular-nums text-foreground">
                    {total.toLocaleString("id-ID")}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${statusColors[status as ServiceStatus]} transition-all`}
                    style={{ width: `${(total / maxStatus) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>
      <p className="text-xs text-muted-foreground">
        Angka dosen dan mahasiswa dihitung dari akun yang memiliki peran terkait. Statistik layanan
        dihitung langsung dari seluruh data pengajuan.
      </p>
    </section>
  );
}
