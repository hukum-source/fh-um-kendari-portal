import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lecturer-photo/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[a-f0-9-]{36}$/.test(params.id)) return new Response("Not found", { status: 404 });
        const { publishedLecturerPhoto } = await import("@/lib/media-access.server");
        const path = await publishedLecturerPhoto(params.id);
        if (!path) return new Response("Not found", { status: 404 });
        const { buildPublicMediaResponse, getCachedPublicMediaResponse } =
          await import("@/lib/public-media-response.server");
        const cacheKey = `lecturer-photo:${path}`;
        const cached = getCachedPublicMediaResponse(cacheKey, request);
        if (cached) return cached;
        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const file = await client.storage.from("lecturer-photos").download(path);
        if (file.error || !file.data) return new Response("Not found", { status: 404 });
        return buildPublicMediaResponse(
          cacheKey,
          file.data,
          file.data.type || "image/jpeg",
          request,
        );
      },
    },
  },
});
