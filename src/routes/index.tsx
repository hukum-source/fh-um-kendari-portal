import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { HomeContent } from "@/components/home-content";
import { PortalShell } from "@/components/portal-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicHomeContent } from "@/lib/public-content.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [portal, content] = await Promise.all([getPublicPortal(), getPublicHomeContent()]);
    return { portal, content };
  },
  head: ({ loaderData }) => {
    const heroUrl = loaderData?.content.home.hero.find((item) => item.media_url)?.media_url ?? null;
    const heroImage = heroUrl?.startsWith("https://") ? heroUrl : null;
    return {
      meta: [
        { title: "Portal Fakultas Hukum UM Kendari" },
        {
          name: "description",
          content:
            "Informasi Fakultas Hukum Universitas Muhammadiyah Kendari, program studi, agenda, dan layanan mahasiswa.",
        },
        { property: "og:title", content: "Portal Fakultas Hukum UM Kendari" },
        {
          property: "og:description",
          content: "Informasi fakultas, program studi, agenda, dan layanan mahasiswa.",
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: heroImage ? "summary_large_image" : "summary" },
        ...(heroImage
          ? [
              { property: "og:image", content: heroImage },
              { name: "twitter:image", content: heroImage },
            ]
          : []),
      ],
    };
  },
  component: IndexPage,
});

function IndexPage() {
  const { portal, content: initialContent } = Route.useLoaderData();
  const [content, setContent] = useState(initialContent);
  const fetchHomeContent = useServerFn(getPublicHomeContent);

  useEffect(() => {
    setContent(initialContent);
  }, [initialContent]);

  const refreshHome = useCallback(async () => {
    const next = await fetchHomeContent();
    setContent(next);
  }, [fetchHomeContent]);

  useRealtimePortalSync(refreshHome, {
    tables: ["news_posts", "home_content_items", "banners", "agendas", "service_catalog"],
    pollIntervalMs: 15_000,
  });

  return (
    <PortalShell portal={portal}>
      <HomeContent content={content} />
    </PortalShell>
  );
}
