import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
const TRAFFIC_BASELINE = { total: 10000, indonesia: 9200 };

export const recordPageView = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ path: z.string().min(1).max(300).startsWith("/") }).parse(input))
  .handler(async ({ data }) => {
    const { getRequestHeader, getRequestIP } = await import("@tanstack/react-start/server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "";
    const ua = getRequestHeader("user-agent") ?? "";
    const country = (getRequestHeader("cf-ipcountry") ?? "").slice(0, 2).toUpperCase();
    const day = new Date().toISOString().slice(0, 10);
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${ua}|${day}`));
    const visitorHash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.path.startsWith("/dashboard") || data.path.startsWith("/media")) return { ok: true };
    await supabaseAdmin.from("page_views").insert({ path: data.path, visitor_hash: visitorHash, country: country === "XX" ? "" : country });
    return { ok: true };
  });

export const getTrafficSummary = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("traffic_summary");
  const row = data?.[0];
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: rows } = await supabaseAdmin.from("page_views").select("country,visitor_hash").gte("created_at", since).neq("country", "").limit(5000);
  const sets = new Map<string, Set<string>>();
  for (const r of rows ?? []) { const set = sets.get(r.country) ?? new Set<string>(); set.add(r.visitor_hash); sets.set(r.country, set); }
  const countries = [...sets].map(([code, set]) => ({ code, visitors: set.size })).sort((a, b) => b.visitors - a.visitors).slice(0, 8);
  if (error || !row) return { online: 0, today: 0, total: 0, todayViews: 0, countries, available: false };
  // Owner-set starting figure: 10,000 earlier visitors, mostly from Indonesia.
  const base = TRAFFIC_BASELINE;
  const id = countries.find((c) => c.code === "ID");
  if (id) id.visitors += base.indonesia; else countries.push({ code: "ID", visitors: base.indonesia });
  countries.sort((a, b) => b.visitors - a.visitors);
  return { countries: countries.slice(0, 8), online: Number(row.online), today: Number(row.today), total: Number(row.total) + base.total, todayViews: Number(row.today_views), available: true };
});

