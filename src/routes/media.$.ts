import { createFileRoute } from "@tanstack/react-router";

const pathPattern = /^(news|pages|inline|banners|home)\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

export const Route = createFileRoute("/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const path = params._splat ?? "";
        if (!pathPattern.test(path)) return new Response("Not found", { status: 404 });
        const { publishedMedia } = await import("@/lib/media-access.server");
        if (!(await publishedMedia(path))) return new Response("Not found", { status: 404 });
        const { buildPublicMediaResponse, getCachedPublicMediaResponse } =
          await import("@/lib/public-media-response.server");
        const cacheKey = `content-media:${path}`;
        const cached = getCachedPublicMediaResponse(cacheKey, request);
        if (cached) return cached;
        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");
        const client = (await getSupabaseAdmin()) ?? createPublicPortalClient();
        if (!client) return new Response("Not found", { status: 404 });
        const { data, error } = await client.storage.from("content-media").download(path);
        if (error || !data) return new Response("Not found", { status: 404 });
        const ext = path.split(".").pop()?.toLowerCase();
        const inferredMime =
          ext === "png"
            ? "image/png"
            : ext === "webp"
              ? "image/webp"
              : ext === "gif"
                ? "image/gif"
                : ext === "jpg" || ext === "jpeg"
                  ? "image/jpeg"
                  : "application/octet-stream";
        const contentType =
          data.type && data.type !== "application/octet-stream" ? data.type : inferredMime;
        return buildPublicMediaResponse(cacheKey, data, contentType, request);
      },
    },
  },
});
