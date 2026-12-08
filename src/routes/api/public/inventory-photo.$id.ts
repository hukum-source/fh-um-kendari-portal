import { createFileRoute } from "@tanstack/react-router";
import { inventoryClient } from "@/lib/inventory-database";
import { INVENTORY_BUCKET } from "@/lib/inventory-rules";

export const Route = createFileRoute("/api/public/inventory-photo/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^[a-f0-9-]{36}$/i.test(params.id)) {
          return new Response("Not found", { status: 404 });
        }
        const url = new URL(request.url);
        const token = (url.searchParams.get("token") ?? "").trim().toLowerCase();
        if (!/^[a-f0-9]{32}$/.test(token)) {
          return new Response("Not found", { status: 404 });
        }

        const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
        const { createPublicPortalClient } = await import("@/lib/portal-data.server");

        const admin = await getSupabaseAdmin();
        const client = admin ?? createPublicPortalClient();
        if (!client) {
          return new Response("Not found", { status: 404 });
        }

        const idb = inventoryClient(client);
        let storageKey: string | null = null;
        let mimeType = "image/jpeg";

        if (admin) {
          const { data: photo } = await idb
            .from("inventory_item_photos")
            .select("item_id,storage_key,mime_type")
            .eq("id", params.id)
            .maybeSingle();
          if (photo) {
            const { data: item } = await idb
              .from("inventory_items")
              .select("public_token")
              .eq("id", photo.item_id)
              .maybeSingle();
            if (item && item.public_token.toLowerCase() === token) {
              storageKey = photo.storage_key;
              mimeType = photo.mime_type;
            }
          }
        } else {
          const { data: rows } = await idb.rpc("get_public_inventory_photo", {
            _photo_id: params.id,
            _token: token,
          });
          const match = Array.isArray(rows) ? rows[0] : undefined;
          if (match?.storage_key) {
            storageKey = match.storage_key;
            mimeType = match.mime_type || "image/jpeg";
          }
        }

        if (!storageKey) {
          return new Response("Not found", { status: 404 });
        }

        const cacheKey = `inventory-photo:${params.id}:${token}:${storageKey}`;
        const cacheOptions = { cacheControl: "public, max-age=0, must-revalidate" };
        const { buildPublicMediaResponse, getCachedPublicMediaResponse, inferMediaContentType } =
          await import("@/lib/public-media-response.server");
        const cached = getCachedPublicMediaResponse(cacheKey, request, cacheOptions);
        if (cached) return cached;

        const file = await client.storage.from(INVENTORY_BUCKET).download(storageKey);
        if (file.error || !file.data) {
          return new Response("Not found", { status: 404 });
        }

        const contentType = inferMediaContentType(storageKey, file.data.type || mimeType);
        return buildPublicMediaResponse(cacheKey, file.data, contentType, request, cacheOptions);
      },
    },
  },
});
