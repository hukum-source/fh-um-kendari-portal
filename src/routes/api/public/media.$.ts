import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        const { publishedMedia } = await import("@/lib/media-access.server");
        if (!(await publishedMedia(path))) return new Response("Not found", { status: 404 });
        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const { data, error } = await client.storage.from("content-media").download(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(data, {
          headers: {
            "Content-Type": data.type || "application/octet-stream",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
