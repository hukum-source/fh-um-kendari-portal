import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lecturer-photo/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[a-f0-9-]{36}$/.test(params.id)) return new Response("Not found", { status: 404 });
        const { publishedLecturerPhoto } = await import("@/lib/media-access.server");
        const path = await publishedLecturerPhoto(params.id);
        if (!path) return new Response("Not found", { status: 404 });

        const cacheKey = `lecturer-photo:${params.id}:${path}`;
        const cacheOptions = { cacheControl: "public, max-age=0, must-revalidate" };
        const { buildPublicMediaResponse, getCachedPublicMediaResponse, inferMediaContentType } =
          await import("@/lib/public-media-response.server");
        const cached = getCachedPublicMediaResponse(cacheKey, request, cacheOptions);
        if (cached) return cached;

        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const file = await client.storage.from("lecturer-photos").download(path);
        if (file.error || !file.data) return new Response("Not found", { status: 404 });
        const contentType = inferMediaContentType(path, file.data.type);
        return buildPublicMediaResponse(cacheKey, file.data, contentType, request, cacheOptions);
      },
    },
  },
});
