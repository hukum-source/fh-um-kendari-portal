import { newsSlideId, resolveNewsSlides } from "./news-slider";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";
import { homeSections, isBannerActive, selectHomeAgendas, type HomeSection } from "./home-content";
import { listPublicLecturers } from "./lecturer-public.functions";
import { getBuiltinServices } from "./builtin-services.functions";
import { defaultBuiltinSettings } from "./builtin-service-settings";
import { serviceKeys } from "./service-config";
import { catalogClient } from "./service-catalog-database";
import { listPublicPartners } from "./partners.functions";

const slugSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const newsListFields = "id,title,slug,summary,cover_image_url,published_at";
const agendaFields = "id,title,slug,description,location,starts_at,ends_at,published_at";

export const getPublicHomeContent = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  const emptyHome: Record<HomeSection, never[]> = {
    hero: [],
    statistics: [],
    quick_access: [],
    dean_welcome: [],
    program_leaders: [],
    about: [],
    partnerships: [],
    video: [],
  };
  if (!client)
    return {
      news: [],
      agendas: [],
      home: emptyHome,
      banners: [],
      customServices: [],
      builtinServices: [],
      error: "Konten beranda belum dapat dimuat.",
    };
  const now = new Date().toISOString();
  const [
    newsResult,
    upcomingAgendaResult,
    recentAgendaResult,
    homeResult,
    bannerResult,
    lecturerResult,
    serviceResult,
    builtinResult,
    partnersResult,
  ] = await Promise.all([
    client
      .from("news_posts")
      .select(newsListFields)
      .eq("status", "published")
      .lte("published_at", now)
      .order("published_at", { ascending: false })
      .limit(5),
    client
      .from("agendas")
      .select(agendaFields)
      .eq("status", "published")
      .lte("published_at", now)
      .gte("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(6),
    client
      .from("agendas")
      .select(agendaFields)
      .eq("status", "published")
      .lte("published_at", now)
      .lt("starts_at", now)
      .order("starts_at", { ascending: false })
      .limit(6),
    client
      .from("home_content_items")
      .select(
        "id,section,title,subtitle,body,value,media_url,link_url,link_label,sort_order,status,published_at",
      )
      .eq("status", "published")
      .lte("published_at", now)
      .order("sort_order")
      .limit(300),
    client
      .from("banners")
      .select(
        "id,title,image_url,link_url,placement,priority,frequency,starts_at,ends_at,status,published_at",
      )
      .eq("status", "published")
      .lte("published_at", now)
      .order("priority", { ascending: false })
      .limit(50),
    listPublicLecturers(),
    catalogClient(client)
      .from("service_catalog")
      .select("id,slug,title,description,is_published")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(100),
    getBuiltinServices().catch(() => ({
      services: serviceKeys.map(defaultBuiltinSettings),
    })),
    listPublicPartners(),
  ]);
  type HomeRow = NonNullable<typeof homeResult.data>[number] & { lecturer_slug?: string | null };
  const home: Record<HomeSection, HomeRow[]> = {
    hero: [],
    statistics: [],
    quick_access: [],
    dean_welcome: [],
    program_leaders: [],
    about: [],
    partnerships: [],
    video: [],
  };
  for (const item of homeResult.data ?? []) {
    if (homeSections.includes(item.section as HomeSection) && item.section !== "partnerships")
      home[item.section as HomeSection].push(item);
  }
  home.partnerships = (partnersResult.partners ?? []).map((p) => ({
    id: p.id,
    section: "partnerships" as const,
    title: p.name,
    subtitle: p.cooperation_type ?? "",
    body: "",
    value: "",
    media_url: p.logo_url ?? "",
    link_url: p.website_url ?? "",
    link_label: "",
    sort_order: 0,
    status: "published",
    published_at: null,
  }));
  const ids = [
    ...new Set(
      home.hero
        .map((item) => newsSlideId(item.value))
        .filter((id): id is string => !!id && /^[0-9a-f-]{36}$/i.test(id)),
    ),
  ];
  const linked = [...(newsResult.data ?? [])];
  let slideError = false;
  const missing = ids.filter((id) => !linked.some((article) => article.id === id));
  for (let offset = 0; offset < missing.length; offset += 40) {
    const result = await client
      .from("news_posts")
      .select(newsListFields)
      .in("id", missing.slice(offset, offset + 40))
      .eq("status", "published")
      .lte("published_at", now);
    if (result.error) slideError = true;
    linked.push(...(result.data ?? []));
  }
  home.hero = resolveNewsSlides(home.hero, linked);
  const normalizeName = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\\u0300-\\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const lecturerByName = new Map(
    lecturerResult.lecturers.map((lecturer) => [normalizeName(lecturer.full_name), lecturer.slug]),
  );
  home.dean_welcome = home.dean_welcome.map((item) => ({
    ...item,
    lecturer_slug: lecturerByName.get(normalizeName(item.title)) ?? null,
  }));
  home.program_leaders = home.program_leaders.map((item) => ({
    ...item,
    lecturer_slug: lecturerByName.get(normalizeName(item.title)) ?? null,
  }));
  const banners = (bannerResult.data ?? []).filter((banner) =>
    isBannerActive(banner, new Date(now)),
  );
  const agendas = selectHomeAgendas(
    [...(upcomingAgendaResult.data ?? []), ...(recentAgendaResult.data ?? [])],
    new Date(now),
    6,
  );
  return {
    news: newsResult.data ?? [],
    agendas,
    home,
    banners,
    customServices: serviceResult.data ?? [],
    builtinServices: builtinResult?.services ?? [],
    error:
      slideError ||
      newsResult.error ||
      upcomingAgendaResult.error ||
      recentAgendaResult.error ||
      homeResult.error ||
      bannerResult.error ||
      lecturerResult.error ||
      serviceResult.error
        ? "Sebagian konten beranda belum dapat dimuat."
        : null,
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
    .limit(1000);
  return { news: data ?? [], error: error ? "Arsip berita belum dapat dimuat." : null };
});

export const getPublishedNews = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { news: null, error: "Berita belum dapat dimuat." };
    const { data: news, error } = await client
      .from("news_posts")
      .select(
        "id,title,slug,summary,body,cover_image_url,published_at,author_name,category,tags,cover_caption",
      )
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
