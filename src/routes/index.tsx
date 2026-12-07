import { createFileRoute } from "@tanstack/react-router";
import { HomeContent } from "@/components/home-content";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicHomeContent } from "@/lib/public-content.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [portal, content] = await Promise.all([getPublicPortal(), getPublicHomeContent()]);
    return { portal, content };
  },
  head: ({ loaderData }) => {
    const name =
      loaderData?.portal?.identity?.name || "Fakultas Hukum Universitas Muhammadiyah Kendari";
    const description =
      loaderData?.portal?.identity?.description ||
      "Portal resmi Fakultas Hukum Universitas Muhammadiyah Kendari: informasi akademik, program studi, berita, agenda, dan layanan mahasiswa.";
    return {
      meta: [
        { title: `${name} | Portal Resmi` },
        { name: "description", content: description },
        { property: "og:title", content: `${name} | Portal Resmi` },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: HomePage,
});

function HomePage() {
  const { portal, content } = Route.useLoaderData();
  return (
    <PortalShell portal={portal}>
      <HomeContent content={content} />
    </PortalShell>
  );
}
