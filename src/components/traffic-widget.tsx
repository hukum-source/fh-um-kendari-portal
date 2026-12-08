import { CountUp } from "@/components/count-up";
import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Activity } from "lucide-react";
import { getCountryFullName, getCountryShortName } from "@/lib/country-label";
import { getTrafficSummary, recordPageView } from "@/lib/traffic.functions";

type Summary = Awaited<ReturnType<typeof getTrafficSummary>>;

export function TrafficWidget() {
  const pathname = useLocation({ select: (l) => l.pathname });
  const record = useServerFn(recordPageView);
  const load = useServerFn(getTrafficSummary);
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const tick = () => {
      if (inFlight) return;
      inFlight = true;
      void load()
        .then((s) => {
          if (alive && s && typeof s === "object") setSummary(s);
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    void record({ data: { path: pathname } }).then(tick, tick);
    const id = window.setInterval(tick, 10_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pathname, record, load]);

  const fmt = (n: number | null | undefined) =>
    typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("id-ID") : "0";
  const countries = Array.isArray(summary?.countries) ? summary.countries : [];
  const visibleCountries = countries.slice(0, 6);
  const items: Array<[string, number | undefined]> = [
    ["Online", typeof summary?.online === "number" ? summary.online : undefined],
    ["Hari ini", typeof summary?.today === "number" ? summary.today : undefined],
    [
      "Kunjungan hari ini",
      typeof summary?.todayViews === "number" ? summary.todayViews : undefined,
    ],
    [
      "Total pengunjung",
      summary?.available && typeof summary?.total === "number" ? summary.total : undefined,
    ],
  ];
  return (
    <div className="mt-6 rounded-xl border border-white/15 bg-white/5 p-4">
      <p className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-campus-gold">
        <Activity aria-hidden="true" className="size-4" /> Statistik pengunjung
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-red-600/90 px-2 py-0.5 text-[10px] font-bold text-white normal-case">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-white" />
          </span>
          LIVE · {typeof summary?.online === "number" ? fmt(summary.online) : "…"} online
        </span>
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-[11px] opacity-75">{label}</dt>
            <dd className="text-lg font-bold">
              {value === undefined ? "…" : <CountUp value={fmt(value)} />}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 border-t border-white/10 pt-3">
        <p className="text-[11px] opacity-75">
          Negara pengunjung teratas (30 hari terakhir
          {countries.length > 6
            ? ` · ${visibleCountries.length} dari ${countries.length} negara`
            : countries.length
              ? ` · ${countries.length} negara`
              : ""}
          )
        </p>
        {summary && visibleCountries.length === 0 ? (
          <p className="mt-1 text-xs opacity-60">Belum ada data negara.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2 pr-1">
            {visibleCountries.map((c) => {
              const code = typeof c?.code === "string" ? c.code : "";
              const fullName = getCountryFullName(code);
              const shortName = getCountryShortName(code);
              return (
                <li
                  key={code || String(c?.visitors ?? "")}
                  title={fullName}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs"
                >
                  {/^[A-Z]{2}$/.test(code) ? (
                    <img
                      src={`https://flagcdn.com/w40/${code.toLowerCase()}.png`}
                      alt=""
                      width={20}
                      height={15}
                      loading="lazy"
                      decoding="async"
                      className="h-[15px] w-5 rounded-[2px] object-cover"
                    />
                  ) : (
                    <span aria-hidden="true">🌐</span>
                  )}
                  <span className="font-semibold tracking-wide">{shortName}</span>
                  <b>{fmt(c?.visitors)}</b>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
