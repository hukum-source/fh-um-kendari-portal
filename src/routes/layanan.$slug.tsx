import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuthSession } from "@/lib/auth-session";
import { getDashboardState } from "@/lib/dashboard.functions";
import { listMyServiceRequests, type ServiceRequestRow } from "@/lib/services.functions";
import { StudentServices } from "@/components/service-requests";
import { CustomServiceForm } from "@/components/custom-service-form";
import { getPublishedServiceBySlug } from "@/lib/service-catalog.functions";
import { getBuiltinServices } from "@/lib/builtin-services.functions";
import { builtinSlugs } from "@/lib/builtin-service-settings";
import type { ServiceKey } from "@/lib/service-config";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, BookOpenCheck, FileCheck2, FileText, LoaderCircle } from "lucide-react";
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
} as const;

const serviceIcons = {
  book: BookOpenCheck,
  check: FileCheck2,
  journal: FileText,
};

type ServiceSlug = keyof typeof services;

function isServiceSlug(value: string): value is ServiceSlug {
  return Object.prototype.hasOwnProperty.call(services, value);
}

export const Route = createFileRoute("/layanan/$slug")({
  loader: async ({ params }) => {
    const portal = await getPublicPortal();
    if (isServiceSlug(params.slug)) {
      const settings = (await getBuiltinServices()).services.find(
        (item) => builtinSlugs[item.service] === params.slug,
      );
      if (!settings) throw notFound();
      return {
        portal,
        service: {
          ...services[params.slug],
          title: settings.label,
          description: settings.description,
        },
        customService: null,
      };
    }
    const { service } = await getPublishedServiceBySlug({ data: { slug: params.slug } });
    if (!service) throw notFound();
    return {
      portal,
      service: { title: service.title, description: service.description, icon: "file" as const },
      customService: service,
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.service.title} | FH UM Kendari`
      : "Layanan Mahasiswa | FH UM Kendari";
    const description =
      loaderData?.service.description ?? "Layanan mahasiswa Fakultas Hukum UM Kendari.";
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
  pendingMs: 0,
  pendingComponent: ServicePagePending,
  component: ServicePage,
});

function ServicePagePending() {
  return (
    <main
      className="mx-auto flex min-h-[65vh] max-w-public-page items-center justify-center px-3 py-16 sm:px-5"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <LoaderCircle aria-hidden="true" className="size-9 animate-spin text-primary" />
        <p className="font-medium text-foreground">Membuka layanan…</p>
        <p className="text-sm text-muted-foreground">Mohon tunggu sebentar.</p>
      </div>
    </main>
  );
}

function ServicePage() {
  const { portal, service, customService } = Route.useLoaderData();
  const Icon = customService ? FileText : serviceIcons[service.icon as keyof typeof serviceIcons];
  const { slug } = Route.useParams();
  const keys: Partial<Record<string, ServiceKey>> = {
    "judul-skripsi": "judul_skripsi",
    "cek-plagiasi": "cek_plagiasi",
    "validasi-jurnal": "validasi_jurnal",
  };
  const serviceKey = keys[slug];
  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-public-page px-3 py-10 sm:px-5 sm:py-16">
        <Button asChild variant="ghost" className="mb-8 px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" /> Beranda
          </Link>
        </Button>
        <div className="portal-card bg-card p-6 sm:p-10">
          <span className="portal-gradient flex size-14 items-center justify-center rounded-xl text-primary-foreground">
            <Icon aria-hidden="true" className="size-7" />
          </span>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-primary">
            Layanan Mahasiswa
          </p>
          <h1 className="mt-2 text-3xl font-bold text-foreground sm:text-4xl">{service.title}</h1>
          <p className="mt-4 text-lg leading-8 text-muted-foreground">{service.description}</p>
          {customService ? (
            <CustomServiceForm service={customService} />
          ) : serviceKey ? (
            <PublicServiceAccess key={slug} slug={slug} serviceKey={serviceKey} />
          ) : (
            <p className="mt-8 text-muted-foreground">
              Pendaftaran ujian belum tersedia secara daring.
            </p>
          )}
          <div className="mt-8">
            <Button asChild variant="outline">
              <Link to="/dashboard">Buka dashboard</Link>
            </Button>
          </div>
        </div>
      </main>
    </PortalShell>
  );
}

function PublicServiceAccess({ slug, serviceKey }: { slug: string; serviceKey: ServiceKey }) {
  const { session, ready } = useAuthSession();
  const userId = session?.user.id;
  if (!ready)
    return (
      <div className="mt-8 flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" /> Memeriksa
        sesi akun…
      </div>
    );
  if (!userId)
    return (
      <div className="mt-8 space-y-3">
        <p>Masuk dengan akun mahasiswa untuk mengisi formulir dan melihat riwayat pengajuan.</p>
        <Button asChild>
          <Link to="/auth" search={{ service: slug }}>
            Masuk untuk mengajukan
          </Link>
        </Button>
      </div>
    );
  return <StudentAccess key={userId} userId={userId} serviceKey={serviceKey} />;
}

function StudentAccess({ userId, serviceKey }: { userId: string; serviceKey: ServiceKey }) {
  const getState = useServerFn(getDashboardState);
  const getRequests = useServerFn(listMyServiceRequests);
  const [state, setState] = useState<
    | { kind: "loading" | "denied" | "error" }
    | {
        kind: "ready";
        requests: ServiceRequestRow[];
        profile: { display_name: string | null; nim: string | null } | null;
      }
  >({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const account = await getState();
        if (!active) return;
        if (account.role !== "student" || account.userId !== userId) {
          setState({ kind: "denied" });
          return;
        }
        const result = await getRequests();
        if (active)
          setState({ kind: "ready", requests: result.requests, profile: account.profile });
      } catch {
        if (active) setState({ kind: "error" });
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, getState, getRequests, attempt]);
  return (
    <div data-local-translation="" className="mt-8">
      {state.kind === "loading" ? (
        <div
          className="flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-5 text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-primary" /> Memuat
          formulir dan riwayat layanan…
        </div>
      ) : state.kind === "denied" ? (
        <p>Layanan pengajuan hanya tersedia untuk akun mahasiswa.</p>
      ) : state.kind === "error" ? (
        <div role="alert">
          <p>Layanan belum dapat dimuat.</p>
          <Button
            onClick={() => {
              setState({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
          >
            Coba lagi
          </Button>
        </div>
      ) : state.kind === "ready" ? (
        <StudentServices
          userId={userId}
          initialRequests={state.requests}
          publicService={serviceKey}
          profile={state.profile}
        />
      ) : null}
    </div>
  );
}
