import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const path = params._splat ?? "";
        const cacheKey = `media:${path}`;
        const { buildPublicMediaResponse, getCachedPublicMediaResponse, inferMediaContentType } =
          await import("@/lib/public-media-response.server");
        const cached = getCachedPublicMediaResponse(cacheKey, request);
        if (cached) return cached;

        const { publishedMedia } = await import("@/lib/media-access.server");
        if (!(await publishedMedia(path))) return new Response("Not found", { status: 404 });
        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const { data, error } = await client.storage.from("content-media").download(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        const contentType = inferMediaContentType(path, data.type);
        return buildPublicMediaResponse(cacheKey, data, contentType, request);
      },
    },
  },
});
