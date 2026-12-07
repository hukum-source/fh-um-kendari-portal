import type { ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ServiceDocumentLink } from "./service-document-link";
import { ServiceResultDownload } from "./service-result-download";
import { readChoices } from "@/lib/custom-service-answers";
import { statusLabels } from "@/lib/service-config";
import { submissionColumns, type SubmissionColumn } from "@/lib/service-submission-columns";
import { isActiveLetterService } from "@/lib/service-tab-groups";
import type { listCustomServiceSubmissions } from "@/lib/service-catalog.functions";

type Submission = Awaited<ReturnType<typeof listCustomServiceSubmissions>>["submissions"][number];
type Service = { slug: string; title: string; fields: SubmissionColumn[] };

export function CustomServiceSubmissionTables({
  services,
  submissions,
  actions,
}: {
  services: Service[];
  submissions: Submission[];
  actions: (submission: Submission) => ReactNode;
}) {
  const groups = new Map(services.map((service) => [service.slug, service]));
  for (const row of submissions) {
    if (!groups.has(row.service_slug))
      groups.set(row.service_slug, {
        slug: row.service_slug,
        title: row.service_title,
        fields: [],
      });
  }
  if (!groups.size)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Belum ada pengajuan formulir tambahan.
      </p>
    );

  return (
    <div className="space-y-6">
      {[...groups.values()].map((service) => {
        const rows = submissions.filter((row) => row.service_slug === service.slug);
        const columns = submissionColumns(
          service.fields,
          rows.map((row) => row.fields_snapshot as unknown as SubmissionColumn[]),
        );
        const showStudentIdentity = !isActiveLetterService(service);
        return (
          <section key={service.slug} className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">{service.title}</h4>
              <span className="text-xs text-muted-foreground">{rows.length} pengajuan</span>
            </div>
            <div className="overflow-hidden rounded-lg border bg-card">
              <Table className="min-w-[720px]" aria-label={`Pengajuan ${service.title}`}>
                <TableHeader className="portal-gradient [&_th]:text-primary-foreground">
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Kode</TableHead>
                    {showStudentIdentity && (
                      <TableHead className="min-w-44">Mahasiswa / NIM</TableHead>
                    )}
                    {columns.map((field) => (
                      <TableHead key={field.id} className="min-w-40 whitespace-nowrap">
                        {field.label}
                      </TableHead>
                    ))}
                    <TableHead className="whitespace-nowrap">Tanggal (WITA)</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Hasil</TableHead>
                    <TableHead>Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.code}</TableCell>
                      {showStudentIdentity && (
                        <TableCell>
                          <p>{row.student_name}</p>
                          <p className="text-xs text-muted-foreground">{row.student_nim || "—"}</p>
                        </TableCell>
                      )}
                      {columns.map((field) => {
                        const snapshot = (
                          row.fields_snapshot as unknown as SubmissionColumn[]
                        ).find((item) => item.id === field.id);
                        const value = String(
                          (row.answers as Record<string, unknown>)[field.id] ?? "",
                        );
                        const type = snapshot?.type ?? field.type;
                        return (
                          <TableCell
                            key={field.id}
                            className="max-w-80 whitespace-pre-wrap break-words text-sm"
                          >
                            {type === "file" && value ? (
                              <ServiceDocumentLink value={value} />
                            ) : type === "checkboxes" ? (
                              readChoices(value).join("; ") || "—"
                            ) : (
                              value || "—"
                            )}
                          </TableCell>
                        );
                      })}
                      <TableCell className="whitespace-nowrap">
                        {new Date(row.created_at).toLocaleString("id-ID", {
                          timeZone: "Asia/Makassar",
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell>
                        {statusLabels[row.status as keyof typeof statusLabels] || row.status}
                      </TableCell>
                      <TableCell>
                        {row.result_file_path && row.status === "approved" ? (
                          <ServiceResultDownload id={row.id} kind="custom" />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>{actions(row)}</TableCell>
                    </TableRow>
                  ))}
                  {!rows.length && (
                    <TableRow>
                      <TableCell
                        colSpan={columns.length + (showStudentIdentity ? 6 : 5)}
                        className="py-8 text-center text-muted-foreground"
                      >
                        Belum ada pengajuan layanan ini.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
