import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lecturer-photo/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^[a-f0-9-]{36}$/.test(params.id)) return new Response("Not found", { status: 404 });
        const { publishedLecturerPhoto } = await import("@/lib/media-access.server");
        const path = await publishedLecturerPhoto(params.id);
        if (!path) return new Response("Not found", { status: 404 });
        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const file = await client.storage.from("lecturer-photos").download(path);
        if (file.error || !file.data) return new Response("Not found", { status: 404 });
        return new Response(file.data, {
          headers: {
            "Content-Type": file.data.type || "image/jpeg",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
