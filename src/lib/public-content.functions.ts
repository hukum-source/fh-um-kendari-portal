import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";
import { homeSections, isBannerActive, type HomeSection } from "./home-content";

const slugSchema = z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const newsListFields = "id,title,slug,summary,cover_image_url,published_at";
const agendaFields = "id,title,slug,description,location,starts_at,ends_at,published_at";
const opinionListFields = "id,title,slug,summary,author_name,author_role,cover_image_url,published_at";

export const getPublicHomeContent = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  const emptyHome: Record<HomeSection, never[]> = {
    hero: [], statistics: [], quick_access: [], dean_welcome: [], program_leaders: [], about: [], partnerships: [], video: [],
  };
  if (!client) return { news: [], agendas: [], opinions: [], home: emptyHome, banners: [], error: "Konten beranda belum dapat dimuat." };
  const now = new Date().toISOString();
  const [newsResult, agendaResult, homeResult, bannerResult, opinionResult] = await Promise.all([
    client.from("news_posts").select(newsListFields).eq("status", "published").lte("published_at", now).order("published_at", { ascending: false }).limit(5),
    client.from("agendas").select(agendaFields).eq("status", "published").lte("published_at", now).gte("starts_at", now).order("starts_at", { ascending: true }).limit(6),
    client.from("home_content_items").select("id,section,title,subtitle,body,value,media_url,link_url,link_label,sort_order,status,published_at").eq("status", "published").lte("published_at", now).order("sort_order").limit(300),
    client.from("banners").select("id,title,image_url,link_url,placement,priority,frequency,starts_at,ends_at,status,published_at").eq("status", "published").lte("published_at", now).order("priority", { ascending: false }).limit(50),
    client.from("opinion_posts").select(opinionListFields).eq("status", "published").lte("published_at", now).order("published_at", { ascending: false }).limit(3),
  ]);
  const home: Record<HomeSection, NonNullable<typeof homeResult.data>> = {
    hero: [], statistics: [], quick_access: [], dean_welcome: [], program_leaders: [], about: [], partnerships: [], video: [],
  };
  for (const item of homeResult.data ?? []) {
    if (homeSections.includes(item.section as HomeSection)) home[item.section as HomeSection].push(item);
  }
  const banners = (bannerResult.data ?? []).filter((banner) => isBannerActive(banner, new Date(now)));
  return {
    news: newsResult.data ?? [],
    agendas: agendaResult.data ?? [],
    opinions: opinionResult.data ?? [],
    home,
    banners,
    error: newsResult.error || agendaResult.error || homeResult.error || bannerResult.error || opinionResult.error ? "Sebagian konten beranda belum dapat dimuat." : null,
  };
});

export const listPublishedNews = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { news: [], error: "Arsip berita belum dapat dimuat." };
  const now = new Date().toISOString();
  const { data, error } = await client
    .from("news_posts")
    .select(newsListFields)
    .eq("status", "published")
    .lte("published_at", now)
    .order("published_at", { ascending: false })
    .limit(60);
  return { news: data ?? [], error: error ? "Arsip berita belum dapat dimuat." : null };
});

export const getPublishedNews = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { news: null, error: "Berita belum dapat dimuat." };
    const { data: news, error } = await client
      .from("news_posts")
      .select("id,title,slug,summary,body,cover_image_url,published_at")
      .eq("slug", data.slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    return { news, error: error ? "Berita belum dapat dimuat." : null };
  });

export const listPublishedAgendas = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { agendas: [], error: "Daftar agenda belum dapat dimuat." };
  const now = new Date().toISOString();
  const { data, error } = await client
    .from("agendas")
    .select(agendaFields)
    .eq("status", "published")
    .lte("published_at", now)
    .order("starts_at", { ascending: true })
    .limit(100);
  return { agendas: data ?? [], error: error ? "Daftar agenda belum dapat dimuat." : null };
});

export const getPublishedAgenda = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { agenda: null, error: "Agenda belum dapat dimuat." };
    const { data: agenda, error } = await client
      .from("agendas")
      .select(agendaFields)
      .eq("slug", data.slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    return { agenda, error: error ? "Agenda belum dapat dimuat." : null };
  });
