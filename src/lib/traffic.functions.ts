import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";
import { getSupabaseAdmin } from "./supabase-admin.server";
import { startingTotal, visitorTotal } from "./visitor-total.server";
const INDONESIA_BASELINE = 9200;

export const recordPageView = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ path: z.string().min(1).max(300).startsWith("/") }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getRequestHeader, getRequestIP } = await import("@tanstack/react-start/server");
    const ip = getRequestIP({ xForwardedFor: true }) ?? "";
    const ua = getRequestHeader("user-agent") ?? "";
    const rawCountry =
      getRequestHeader("cf-ipcountry") ??
      getRequestHeader("x-vercel-ip-country") ??
      getRequestHeader("x-country-code") ??
      "";
    const country = rawCountry.trim().slice(0, 2).toUpperCase();
    const normalizedCountry = /^[A-Z]{2}$/.test(country) && country !== "XX" ? country : "";
    const day = new Date().toISOString().slice(0, 10);
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${ip}|${ua}|${day}`),
    );
    const visitorHash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 40);
    if (data.path.startsWith("/dashboard") || data.path.startsWith("/media")) return { ok: true };
    const supabaseAdmin = await getSupabaseAdmin();
    if (!supabaseAdmin) return { ok: false };
    await supabaseAdmin.from("page_views").insert({
      path: data.path,
      visitor_hash: visitorHash,
      country: normalizedCountry,
    });
    return { ok: true };
  });

export const getTrafficSummary = createServerFn({ method: "GET" }).handler(async () => {
  const supabaseAdmin = await getSupabaseAdmin();
  if (!supabaseAdmin) {
    const publicClient = createPublicPortalClient();
    const { data, error } = publicClient
      ? await publicClient.rpc("traffic_summary")
      : { data: null, error: new Error("Missing client") };
    const row = data?.[0];
    if (error || !row) {
      return {
        online: 0,
        today: 0,
        total: 0,
        startingTotal,
        todayViews: 0,
        countries: [] as Array<{ code: string; visitors: number }>,
        available: false,
      };
    }
    return {
      countries: [{ code: "ID", visitors: INDONESIA_BASELINE }],
      online: Number(row.online),
      today: Number(row.today),
      total: startingTotal + Number(row.total),
      startingTotal,
      todayViews: Number(row.today_views),
      available: true,
    };
  }
  const { data, error } = await supabaseAdmin.rpc("traffic_summary");
  const row = data?.[0];
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: rows } = await supabaseAdmin
    .from("page_views")
    .select("country,visitor_hash")
    .gte("created_at", since)
    .neq("country", "")
    .limit(20000);
  const sets = new Map<string, Set<string>>();
  for (const r of rows ?? []) {
    const set = sets.get(r.country) ?? new Set<string>();
    set.add(r.visitor_hash);
    sets.set(r.country, set);
  }
  const countries = [...sets]
    .map(([code, set]) => ({ code, visitors: set.size }))
    .sort((a, b) => b.visitors - a.visitors);
  if (error || !row)
    return {
      online: 0,
      today: 0,
      total: 0,
      startingTotal,
      todayViews: 0,
      countries,
      available: false,
    };
  const total = await visitorTotal(supabaseAdmin, Number(row.total));
  const id = countries.find((c) => c.code === "ID");
  if (id) id.visitors += INDONESIA_BASELINE;
  else countries.push({ code: "ID", visitors: INDONESIA_BASELINE });
  countries.sort((a, b) => b.visitors - a.visitors);
  return {
    countries,
    online: Number(row.online),
    today: Number(row.today),
    total,
    startingTotal,
    todayViews: Number(row.today_views),
    available: true,
  };
});

import { requireAuth } from "@/lib/auth-mfa-middleware";

export const getVisitorAnalytics = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data: isSuperAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "super_admin",
    });
    if (roleError || !isSuperAdmin)
      throw new Error("Akses statistik pengunjung hanya untuk Super Admin.");

    const supabaseAdmin = await getSupabaseAdmin();
    if (!supabaseAdmin)
      throw new Error("Kunci layanan server (SUPABASE_SERVICE_ROLE_KEY) belum dikonfigurasi.");
    const sinceDate = new Date(Date.now() - 29 * 86400000);
    sinceDate.setUTCHours(0, 0, 0, 0);
    const since = sinceDate.toISOString();
    const [{ data: rows, error }, { data: summaryRows }, { count: totalViews, error: countError }] =
      await Promise.all([
        supabaseAdmin
          .from("page_views")
          .select("path,visitor_hash,country,created_at")
          .gte("created_at", since)
          .order("created_at", { ascending: true })
          .limit(20000),
        supabaseAdmin.rpc("traffic_summary"),
        supabaseAdmin.from("page_views").select("id", { count: "exact", head: true }),
      ]);
    if (error || countError)
      throw new Error("Data kunjungan belum dapat dibaca. Periksa migrasi database 0018.");

    const daily = new Map<string, { views: number; visitors: Set<string> }>();
    const pages = new Map<string, number>();
    const countries = new Map<string, Set<string>>();

    for (let i = 0; i < 30; i++) {
      const day = new Date(sinceDate);
      day.setUTCDate(day.getUTCDate() + i);
      daily.set(day.toISOString().slice(0, 10), { views: 0, visitors: new Set() });
    }
    for (const row of rows ?? []) {
      const dayKey = row.created_at.slice(0, 10);
      const day = daily.get(dayKey);
      if (day) {
        day.views += 1;
        day.visitors.add(row.visitor_hash);
      }

      pages.set(row.path, (pages.get(row.path) ?? 0) + 1);
      if (row.country) {
        const visitors = countries.get(row.country) ?? new Set<string>();
        visitors.add(row.visitor_hash);
        countries.set(row.country, visitors);
      }
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const today = daily.get(todayKey);
    const rpc = summaryRows?.[0];
    if (!rpc) throw Error("Total pengunjung belum dapat dibaca.");
    const measuredVisitors = Number(rpc.total);
    return {
      available: true,
      totalViews: totalViews ?? 0,
      totalVisitors: await visitorTotal(supabaseAdmin, measuredVisitors),
      measuredVisitors,
      startingTotal,
      todayViews: today?.views ?? 0,
      todayVisitors: today?.visitors.size ?? 0,
      online: Number(rpc?.online ?? 0),
      daily: [...daily].map(([date, value]) => ({
        date,
        label: new Intl.DateTimeFormat("id-ID", {
          day: "2-digit",
          month: "short",
          timeZone: "UTC",
        }).format(new Date(date + "T12:00:00Z")),
        views: value.views,
        visitors: value.visitors.size,
      })),
      topPages: [...pages]
        .map(([path, views]) => ({ path, views }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 10),
      countries: [...countries]
        .map(([code, visitors]) => ({ code, visitors: visitors.size }))
        .sort((a, b) => b.visitors - a.visitors),
      truncated: (rows?.length ?? 0) >= 20000,
    };
  });
