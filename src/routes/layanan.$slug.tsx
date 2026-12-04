import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, BookOpenCheck, FileCheck2, FileText, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";

const services = {
  "judul-skripsi": {
    title: "Pendaftaran Judul Tugas Akhir",
    description: "Pengajuan dan pendaftaran judul tugas akhir atau skripsi.",
    icon: "book",
  },
  "cek-plagiasi": {
    title: "Cek Plagiasi",
    description: "Layanan pengecekan plagiasi Fakultas Hukum.",
    icon: "check",
  },
  "validasi-jurnal": {
    title: "Validasi Jurnal",
    description: "Validasi dan verifikasi publikasi jurnal ilmiah.",
    icon: "journal",
  },
  "pendaftaran-ujian": {
    title: "Pendaftaran Ujian",
    description: "Pendaftaran ujian akhir bagi mahasiswa.",
    icon: "exam",
  },
} as const;

const serviceIcons = {
  book: BookOpenCheck,
  check: FileCheck2,
  journal: FileText,
  exam: GraduationCap,
};

type ServiceSlug = keyof typeof services;

function isServiceSlug(value: string): value is ServiceSlug {
  return value in services;
}

export const Route = createFileRoute("/layanan/$slug")({
  loader: async ({ params }) => {
    if (!isServiceSlug(params.slug)) throw notFound();
    const portal = await getPublicPortal();
    return { portal, service: services[params.slug] };
  },
  head: ({ loaderData }) => {
    const title = loaderData ? `${loaderData.service.title} | FH UM Kendari` : "Layanan Mahasiswa | FH UM Kendari";
    const description = loaderData?.service.description ?? "Layanan mahasiswa Fakultas Hukum UM Kendari.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: ServicePage,
});

function ServicePage() {
  const { portal, service } = Route.useLoaderData();
  const Icon = serviceIcons[service.icon];
  return (
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-16">
        <Button asChild variant="ghost" className="mb-8 px-0"><Link to="/"><ArrowLeft aria-hidden="true" /> Beranda</Link></Button>
        <div className="portal-card bg-card p-6 sm:p-10">
          <span className="portal-gradient flex size-14 items-center justify-center rounded-xl text-primary-foreground"><Icon aria-hidden="true" className="size-7" /></span>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-primary">Layanan Mahasiswa</p>
          <h1 className="mt-2 text-3xl font-bold text-foreground sm:text-4xl">{service.title}</h1>
          <p className="mt-4 text-lg leading-8 text-muted-foreground">{service.description}</p>
          <div className="mt-8 border-l-2 border-primary/30 bg-muted/50 px-5 py-4 text-sm leading-6 text-muted-foreground">
            Formulir pengajuan, unggahan dokumen, pemeriksaan, dan riwayat revisi sedang disiapkan. Masuk ke portal untuk membuka ruang kerja mahasiswa.
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild className="portal-gradient text-primary-foreground"><Link to="/auth">Masuk ke portal <ArrowRight aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline"><Link to="/dashboard">Buka dashboard</Link></Button>
          </div>
        </div>
      </main>
    </PortalShell>
  );
}
