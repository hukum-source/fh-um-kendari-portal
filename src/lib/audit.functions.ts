import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";

export const listAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        page: z.number().int().min(1).max(100000),
        entity: z.string().max(60),
        action: z.enum(["all", "insert", "update", "delete"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const size = 20;
    let q = context.supabase
      .from("audit_logs")
      .select("id,actor_id,action,entity,entity_id,summary,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range((data.page - 1) * size, data.page * size - 1);
    if (data.entity) q = q.eq("entity", data.entity);
    if (data.action !== "all") q = q.eq("action", data.action);
    const { data: rows, error, count } = await q;
    if (error) throw new Error("Log aktivitas belum dapat dimuat.");
    const ids = [
      ...new Set((rows ?? []).map((r) => r.actor_id).filter((v): v is string => Boolean(v))),
    ];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data: profiles } = await context.supabase
        .from("profiles")
        .select("user_id,display_name")
        .in("user_id", ids);
      for (const p of profiles ?? []) names.set(p.user_id, p.display_name || "");
    }
    return {
      rows: (rows ?? []).map((r) => ({
        ...r,
        actor_name: r.actor_id ? names.get(r.actor_id) || "Pengguna" : "Sistem",
      })),
      total: count ?? 0,
      size,
    };
  });
