import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";

const opinionListFields = "id,title,slug,summary,author_name,author_role,cover_image_url,published_at";
const slugSchema = z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const listPublishedOpinions = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { opinions: [], error: "Arsip opini belum dapat dimuat." };
  const { data, error } = await client
    .from("opinion_posts")
    .select(opinionListFields)
    .eq("status", "published")
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false })
    .limit(60);
  return { opinions: data ?? [], error: error ? "Arsip opini belum dapat dimuat." : null };
});

export const getPublishedOpinion = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { opinion: null, error: "Artikel belum dapat dimuat." };
    const { data: opinion, error } = await client
      .from("opinion_posts")
      .select("id,title,slug,summary,body,author_name,author_role,cover_image_url,published_at")
      .eq("slug", data.slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    return { opinion, error: error ? "Artikel belum dapat dimuat." : null };
  });
