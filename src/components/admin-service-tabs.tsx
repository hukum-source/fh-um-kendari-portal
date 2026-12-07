import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BookOpenCheck, FileCheck2, FileText, ClipboardList } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { AdminServices } from "./service-requests";
import { StudentLetters } from "./student-letters";
import { ServiceCatalogManager } from "./service-catalog-manager";
import { useBuiltinServices } from "@/hooks/use-builtin-services";
import { serviceKeys } from "@/lib/service-config";
import { groupCustomServiceTabs, showNativeLetterHistory } from "@/lib/service-tab-groups";
import type { ServiceRequestRow } from "@/lib/services.functions";
import type { getStudentLetterWorkspace } from "@/lib/student-letters.functions";
import { listServiceCatalog, listCustomServiceSubmissions } from "@/lib/service-catalog.functions";

const icons = { judul_skripsi: BookOpenCheck, cek_plagiasi: FileCheck2, validasi_jurnal: FileText };
export function AdminServiceTabs({
  requests,
  letters,
}: {
  requests: ServiceRequestRow[];
  letters: Awaited<ReturnType<typeof getStudentLetterWorkspace>> | null;
}) {
  const { config } = useBuiltinServices();
  const [active, setActive] = useState("judul_skripsi");
  const [custom, setCustom] = useState<{ slug: string; title: string }[]>([]);
  const [error, setError] = useState("");
  const list = useServerFn(listServiceCatalog);
  const submissions = useServerFn(listCustomServiceSubmissions);
  useEffect(() => {
    let live = true;
    void Promise.all([list(), submissions()])
      .then(([catalog, history]) => {
        const services = new Map(
          catalog.services.map((service) => [
            service.slug,
            { slug: service.slug, title: service.title },
          ]),
        );
        for (const row of history.submissions)
          if (!services.has(row.service_slug))
            services.set(row.service_slug, { slug: row.service_slug, title: row.service_title });
        if (live) setCustom([...services.values()]);
      })
      .catch(() => {
        if (live) setError("Daftar formulir tambahan belum dapat dimuat.");
      });
    return () => {
      live = false;
    };
  }, [list, submissions]);
  const { activeLetters, otherServices } = groupCustomServiceTabs(custom);
  return (
    <section className="min-w-0 space-y-4">
      <h2 className="sr-only">Jenis layanan mahasiswa</h2>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Tabs value={active} onValueChange={setActive} className="min-w-0">
        <div className="max-w-full overflow-x-auto border-b pb-2">
          <TabsList
            aria-label="Jenis layanan mahasiswa"
            className="h-auto w-max justify-start gap-1"
          >
            {serviceKeys.map((key) => {
              const Icon = icons[key];
              return (
                <TabsTrigger key={key} value={key} className="gap-2 px-4 py-2">
                  <Icon className="size-4 shrink-0" />
                  {config[key].label.replace("Pengajuan ", "")}
                </TabsTrigger>
              );
            })}
            <TabsTrigger value="active-letter" className="gap-2 px-4 py-2">
              <FileText className="size-4 shrink-0" />
              Suket Aktif Kuliah
            </TabsTrigger>
            {otherServices.map((service) => (
              <TabsTrigger
                key={service.slug}
                value={`custom:${service.slug}`}
                className="gap-2 px-4 py-2"
              >
                <ClipboardList className="size-4 shrink-0" />
                {service.title}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {serviceKeys.map((key) => (
          <TabsContent key={key} value={key} className="mt-5">
            <AdminServices initialRequests={requests} selectedService={key} />
          </TabsContent>
        ))}
        <TabsContent value="active-letter" className="mt-5 space-y-5">
          {(showNativeLetterHistory(activeLetters.length, letters?.letters.length ?? 0) ||
            Boolean(letters?.available)) &&
            (letters ? (
              <StudentLetters initialData={letters} view="submissions" />
            ) : (
              <p role="alert">
                Pengajuan surat aktif kuliah belum dapat dimuat. Muat ulang halaman.
              </p>
            ))}
          {activeLetters.map((service) => (
            <ServiceCatalogManager key={service.slug} submissionsOnly selectedSlug={service.slug} />
          ))}
        </TabsContent>
        {otherServices.map((service) => (
          <TabsContent key={service.slug} value={`custom:${service.slug}`} className="mt-5">
            <ServiceCatalogManager submissionsOnly selectedSlug={service.slug} />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
