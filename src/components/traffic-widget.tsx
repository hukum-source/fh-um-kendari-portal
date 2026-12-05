import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Activity } from "lucide-react";
import { getTrafficSummary, recordPageView } from "@/lib/traffic.functions";

type Summary = Awaited<ReturnType<typeof getTrafficSummary>>;

export function TrafficWidget() {
  const pathname = useLocation({ select: (l) => l.pathname });
  const record = useServerFn(recordPageView);
  const load = useServerFn(getTrafficSummary);
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => { void record({ data: { path: pathname } }).then(() => load()).then(setSummary).catch(() => undefined); }, [pathname, record, load]);
  useEffect(() => {
    let alive = true;
    const tick = () => void load().then((s) => { if (alive) setSummary(s); }).catch(() => undefined);
    tick();
    const id = window.setInterval(tick, 30000);
    return () => { alive = false; window.clearInterval(id); };
  }, [load]);

  const fmt = (n: number) => n.toLocaleString("id-ID");
  const items: Array<[string, number | undefined]> = [["Online", summary?.online], ["Hari ini", summary?.today], ["Kunjungan hari ini", summary?.todayViews], ["Total pengunjung", summary?.total]];
  return (
    <div className="mt-6 rounded-xl border border-white/15 bg-white/5 p-4">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-campus-gold"><Activity aria-hidden="true" className="size-4" /> Statistik pengunjung</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label} className="min-w-0"><dt className="truncate text-[11px] opacity-75">{label}</dt><dd className="text-lg font-bold">{value === undefined ? "…" : fmt(value)}</dd></div>
        ))}
      </dl>
    </div>
  );
}
