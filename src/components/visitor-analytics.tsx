import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getCountryFullName, getCountryShortName } from "@/lib/country-label";
import { getVisitorAnalytics } from "@/lib/traffic.functions";

type Analytics = Awaited<ReturnType<typeof getVisitorAnalytics>>;

function Metric({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <article className="rounded-2xl border bg-card p-5 shadow-sm">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">
        {value.toLocaleString("id-ID")}
      </p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </article>
  );
}

export function VisitorAnalytics({ data }: { data: Analytics }) {
  const load = useServerFn(getVisitorAnalytics);
  const [liveData, setLiveData] = useState<Analytics>(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const tick = () => {
      if (inFlight) return;
      inFlight = true;
      void load()
        .then((next) => {
          if (alive) setLiveData(next);
        })
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };
    const id = window.setInterval(tick, 10_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [load]);

  return (
    <section aria-labelledby="visitor-analytics-title" className="space-y-6">
      <header>
        <h2 id="visitor-analytics-title" className="text-xl font-bold">
          Statistik Pengunjung
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Ringkasan aktivitas pengunjung portal berdasarkan catatan aktual selama 30 hari terakhir.
        </p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total pengunjung" value={liveData.totalVisitors} />
        <Metric
          label="Total kunjungan"
          value={liveData.totalViews}
          note="Akumulasi halaman yang dibuka"
        />
        <Metric
          label="Pengunjung hari ini"
          value={liveData.todayVisitors}
          note="Pengunjung unik hari ini"
        />
        <Metric label="Sedang online" value={liveData.online} note="Aktif dalam 5 menit terakhir" />
      </div>
      <article className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="mb-5">
          <h3 className="font-bold">Pertumbuhan kunjungan laman</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Jumlah halaman yang dibuka per hari selama 30 hari terakhir.
          </p>
        </div>
        <div className="h-72 w-full min-w-0 overflow-hidden">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={liveData.daily} margin={{ top: 8, right: 8, left: -16, bottom: 4 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                interval={4}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                formatter={(value) => [Number(value).toLocaleString("id-ID"), "Kunjungan"]}
              />
              <Bar dataKey="views" name="Kunjungan" fill="var(--primary)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </article>
      <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
        <article className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm">
          <h3 className="font-bold">Laman paling sering dikunjungi</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Peringkat 10 URL dengan kunjungan terbanyak.
          </p>
          {liveData.topPages.length ? (
            <ol className="mt-4 space-y-3">
              {liveData.topPages.map((page, index) => (
                <li
                  key={page.path}
                  className="flex items-center justify-between gap-3 border-b pb-2 last:border-0"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                    <span className="w-5 shrink-0 text-xs font-bold text-muted-foreground">
                      {index + 1}.
                    </span>
                    <span className="truncate" title={page.path}>
                      {page.path}
                    </span>
                  </span>
                  <strong className="shrink-0 tabular-nums">
                    {page.views.toLocaleString("id-ID")}
                  </strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">Belum ada data kunjungan.</p>
          )}
        </article>
        <article className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">Semua negara asal pengunjung</h3>
            {liveData.countries.length > 0 && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                {liveData.countries.length} negara
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Berdasarkan lokasi negara yang dikirim oleh penyedia jaringan.
          </p>
          {liveData.countries.length ? (
            <ol className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
              {liveData.countries.map((country, index) => (
                <li
                  key={country.code}
                  className="flex items-center justify-between gap-3 border-b pb-2 last:border-0"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2.5 text-sm">
                    <span className="w-6 shrink-0 text-xs font-bold text-muted-foreground">
                      {index + 1}.
                    </span>
                    {/^[A-Z]{2}$/.test(country.code) ? (
                      <img
                        src={`https://flagcdn.com/w40/${country.code.toLowerCase()}.png`}
                        alt=""
                        width={20}
                        height={15}
                        loading="lazy"
                        decoding="async"
                        className="h-[15px] w-5 shrink-0 rounded-[2px] object-cover"
                      />
                    ) : (
                      <span aria-hidden="true">🌐</span>
                    )}
                    <span
                      className="truncate font-semibold tracking-wide"
                      title={getCountryFullName(country.code)}
                    >
                      {getCountryShortName(country.code)}
                    </span>
                    <span className="text-xs text-muted-foreground">({country.code})</span>
                  </span>
                  <strong className="shrink-0 tabular-nums">
                    {country.visitors.toLocaleString("id-ID")}
                  </strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              Belum ada data negara. Pastikan portal berada di belakang Cloudflare agar kode negara
              dapat dibaca.
            </p>
          )}
        </article>
      </div>
      {liveData.truncated && (
        <p
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-muted-foreground"
        >
          Data 30 hari dibatasi hingga 20.000 catatan terbaru. Grafik dan peringkat mungkin belum
          mencakup seluruh kunjungan pada periode ini.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Catatan: kunjungan dashboard dan berkas media tidak dihitung. Data negara hanya tersedia
        jika header negara diteruskan oleh Cloudflare. Angka historis sebelum pencatatan aktif tidak
        dapat direkonstruksi.
      </p>
    </section>
  );
}
