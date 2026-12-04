import { createFileRoute } from "@tanstack/react-router";
import { HomeContent } from "@/components/home-content";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";

export const Route = createFileRoute("/")({
  loader: () => getPublicPortal(),
  head: () => ({
    meta: [
      { title: "Portal Fakultas Hukum UM Kendari" },
      {
        name: "description",
        content: "Informasi Fakultas Hukum Universitas Muhammadiyah Kendari, program studi, agenda, dan layanan mahasiswa.",
      },
      { property: "og:title", content: "Portal Fakultas Hukum UM Kendari" },
      {
        property: "og:description",
        content: "Informasi fakultas, program studi, agenda, dan layanan mahasiswa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IndexPage,
});

function IndexPage() {
  const portal = Route.useLoaderData();
  return (
    <PortalShell portal={portal}>
      <HomeContent />
    </PortalShell>
  );
}