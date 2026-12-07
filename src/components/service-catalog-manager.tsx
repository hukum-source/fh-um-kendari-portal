import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  Trash2,
  GripVertical,
  Save,
  LoaderCircle,
  Pencil,
  Eye,
  ExternalLink,
  ClipboardList,
  CircleCheck,
  CirclePause,
  FileUp,
  History,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ServiceDocumentLink } from "./service-document-link";
import { StudentLetters } from "./student-letters";
import { ServiceResultManager } from "./service-result-manager";
import { ServiceResultUploadDialog, type ResultUploadTarget } from "./service-result-upload-dialog";
import { canUploadServiceResult } from "@/lib/service-result-upload";
import { ServiceResultDownload } from "./service-result-download";
import { CustomServiceSubmissionTables } from "./custom-service-submission-tables";
import type { getStudentLetterWorkspace } from "@/lib/student-letters.functions";
import { readChoices } from "@/lib/custom-service-answers";
import { ActionMenu } from "@/components/action-menu";
import { serviceKeys, statusLabels, type ServiceKey } from "@/lib/service-config";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction } from "@/components/confirm-dialog";
import { BuiltinServiceEditor } from "./builtin-service-editor";
import { SubmissionEditDialog, type EditableSubmission } from "./submission-edit-dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import {
  builtinSlugs,
  configuredService,
  defaultBuiltinSettings,
  effectiveBuiltinFields,
  usesAutoTitle,
  type BuiltinSettings,
} from "@/lib/builtin-service-settings";
import { getBuiltinServices, saveBuiltinService } from "@/lib/builtin-services.functions";
import {
  editCustomServiceSubmission,
  deleteCustomServiceSubmission,
  deleteServiceCatalog,
  listServiceCatalog,
  listCustomServiceSubmissions,
  reviewCustomServiceSubmission,
  saveServiceCatalog,
} from "@/lib/service-catalog.functions";

type Submission = Awaited<ReturnType<typeof listCustomServiceSubmissions>>["submissions"][number];

type Field = {
  id: string;
  label: string;
  type:
    | "short_text"
    | "paragraph"
    | "multiple_choice"
    | "checkboxes"
    | "dropdown"
    | "date"
    | "number"
    | "file";
  required: boolean;
  options: string[];
  helpText: string;
};
type Service = {
  id?: string;
  slug: string;
  title: string;
  description: string;
  icon: "file-text" | "book-open" | "clipboard-list";
  fields: Field[];
  is_published: boolean;
};
const empty = (): Service => ({
  slug: "",
  title: "",
  description: "",
  icon: "file-text",
  is_published: false,
  fields: [
    {
      id: crypto.randomUUID(),
      label: "Pertanyaan tanpa judul",
      type: "short_text",
      required: false,
      options: [],
      helpText: "",
    },
  ],
});
const types: [Field["type"], string][] = [
  ["short_text", "Jawaban singkat"],
  ["paragraph", "Paragraf"],
  ["multiple_choice", "Pilihan ganda"],
  ["checkboxes", "Kotak centang"],
  ["dropdown", "Dropdown"],
  ["date", "Tanggal"],
  ["number", "Angka"],
  ["file", "Unggah dokumen (maks. 20 MB)"],
];
export function ServiceCatalogManager({
  onOpenRequests,
  studentLetters,
  submissionsOnly = false,
  selectedSlug,
}: {
  onOpenRequests?: () => void;
  studentLetters?: Awaited<ReturnType<typeof getStudentLetterWorkspace>> | null;
  submissionsOnly?: boolean;
  selectedSlug?: string;
}) {
  const [uploadTarget, setUploadTarget] = useState<ResultUploadTarget | null>(null);
  const [showResultTemplates, setShowResultTemplates] = useState(false);
  const navigate = useNavigate();
  const [builtIn, setBuiltIn] = useState<ServiceKey | null>(null),
    [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null);
  const list = useServerFn(listServiceCatalog),
    getSubmissions = useServerFn(listCustomServiceSubmissions),
    save = useSavingServerFn(saveServiceCatalog),
    remove = useSavingServerFn(deleteServiceCatalog);
  const readBuiltins = useServerFn(getBuiltinServices),
    saveBuiltin = useSavingServerFn(saveBuiltinService),
    reviewSubmission = useSavingServerFn(reviewCustomServiceSubmission),
    editSubmission = useSavingServerFn(editCustomServiceSubmission),
    deleteSubmission = useSavingServerFn(deleteCustomServiceSubmission);
  const [builtinSettings, setBuiltinSettings] = useState(serviceKeys.map(defaultBuiltinSettings)),
    [builtinEdit, setBuiltinEdit] = useState<BuiltinSettings | null>(null),
    [submissionEdit, setSubmissionEdit] = useState<EditableSubmission | null>(null),
    [submissionReview, setSubmissionReview] = useState<{
      item: Submission;
      status: "in_review" | "approved" | "rejected";
      note: string;
    } | null>(null),
    [editFields, setEditFields] = useState<Field[]>([]),
    [builtinReady, setBuiltinReady] = useState(false),
    [loaded, setLoaded] = useState(false);
  const serviceConfig = Object.fromEntries(
    builtinSettings.map((item) => [item.service, configuredService(item)]),
  ) as Record<ServiceKey, ReturnType<typeof configuredService>>;
  const [items, setItems] = useState<Service[]>([]),
    [submissions, setSubmissions] = useState<Submission[]>([]),
    [form, setForm] = useState<Service | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function refresh() {
    const results = await Promise.allSettled([list(), getSubmissions(), readBuiltins()]);
    const catalog = results[0],
      requests = results[1],
      builtins = results[2];
    if (builtins?.status === "fulfilled") {
      setBuiltinSettings(builtins.value.services);
      setBuiltinReady(true);
    }
    if (catalog?.status === "fulfilled") setItems(catalog.value.services as Service[]);
    if (requests?.status === "fulfilled") setSubmissions(requests.value.submissions);
    if (results.some((r) => r.status === "rejected"))
      setError("Layanan tambahan belum dapat dimuat. Layanan bawaan tetap tersedia.");
    setLoaded(true);
  }
  useEffect(() => {
    void refresh().catch((e) => {
      setError(e instanceof Error ? e.message : "Data layanan gagal dimuat.");
      setLoaded(true);
    });
  }, []);
  function patch(p: Partial<Service>) {
    setForm((v) => (v ? { ...v, ...p } : v));
  }
  function patchField(id: string, p: Partial<Field>) {
    setForm((v) =>
      v ? { ...v, fields: v.fields.map((f) => (f.id === id ? { ...f, ...p } : f)) } : v,
    );
  }
  async function persist() {
    if (!form) return;
    setBusy(true);
    setError("");
    try {
      await save({ data: form });
      setForm(null);
      setNotice("Layanan berhasil disimpan.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Layanan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function erase(s: Service) {
    if (
      !s.id ||
      !(await confirmAction(`Hapus layanan "${s.title}"?`, {
        description: "Layanan yang memiliki riwayat pengajuan tidak dapat dihapus.",
      }))
    )
      return;
    try {
      await remove({ data: { id: s.id } });
      await refresh();
      setNotice("Layanan dihapus.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Layanan gagal dihapus.");
    }
  }
  async function persistBuiltin() {
    if (!builtinEdit) return;
    setBusy(true);
    setError("");
    try {
      await saveBuiltin({ data: builtinEdit });
      setBuiltinEdit(null);
      await refresh();
      setNotice("Formulir berhasil disimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Formulir gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function toggleBuiltin(item: BuiltinSettings) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await saveBuiltin({ data: { ...item, enabled: !item.enabled } });
      await refresh();
      setNotice(
        item.enabled
          ? "Formulir dinonaktifkan; riwayat pengajuan tetap tersimpan."
          : "Formulir diaktifkan dan dapat menerima pengajuan.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status formulir gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }
  async function toggleCustom(item: Service) {
    if (!item.id) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save({ data: { ...item, is_published: !item.is_published } });
      await refresh();
      setNotice(
        item.is_published
          ? "Formulir dinonaktifkan; riwayat pengajuan tetap tersimpan."
          : "Formulir diaktifkan dan dapat menerima pengajuan.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status formulir gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }
  async function eraseBuiltin(item: BuiltinSettings) {
    if (
      !(await confirmAction(`Hapus formulir "${item.label}"?`, {
        description:
          "Formulir tidak lagi menerima pengajuan baru. Riwayat mahasiswa tetap tersimpan dan layanan dapat diaktifkan kembali melalui Edit.",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await saveBuiltin({ data: { ...item, enabled: false } });
      await refresh();
      setNotice("Formulir dinonaktifkan; riwayat pengajuan tetap tersimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Formulir gagal dihapus.");
    } finally {
      setBusy(false);
    }
  }
  async function persistSubmission() {
    if (!submissionEdit) return;
    setBusy(true);
    setError("");
    try {
      await editSubmission({ data: { id: submissionEdit.id, answers: submissionEdit.details } });
      setSubmissionEdit(null);
      await refresh();
      setNotice("Pengajuan berhasil disimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pengajuan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function persistReview() {
    if (!submissionReview) return;
    setBusy(true);
    setError("");
    try {
      await reviewSubmission({
        data: {
          id: submissionReview.item.id,
          status: submissionReview.status,
          note: submissionReview.note,
        },
      });
      setSubmissionReview(null);
      await refresh();
      setNotice(
        `Status ${submissionReview.item.code} menjadi ${statusLabels[submissionReview.status]}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status pengajuan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function eraseSubmission(item: Submission) {
    if (
      !(await confirmAction(`Hapus pengajuan ${item.code}?`, {
        description: "Data pengajuan ini akan dihapus permanen.",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await deleteSubmission({ data: { id: item.id } });
      await refresh();
      setNotice("Pengajuan dihapus.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pengajuan gagal dihapus.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5">
      {!submissionsOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Manajemen Form Layanan</h2>
          </div>
          <Button
            onClick={() => {
              setError("");
              setBuiltinEdit(null);
              setForm(empty());
            }}
          >
            <Plus className="mr-2 size-4" />
            Tambah layanan
          </Button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm text-primary">
          {notice}
        </p>
      )}
      {error && !form && !builtinEdit && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {!submissionsOnly && (
        <>
          <div className="overflow-hidden rounded-lg border bg-card">
            <Table className="min-w-[700px]">
              <TableHeader className="portal-gradient [&_th]:text-primary-foreground">
                <TableRow className="hover:bg-transparent">
                  <TableHead>No.</TableHead>
                  <TableHead>Layanan Mahasiswa</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Isian</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {builtinSettings.map((item, index) => {
                  const key = item.service;
                  return (
                    <TableRow key={key} className="odd:bg-muted/30">
                      <TableCell>{index + 1}</TableCell>
                      <TableCell className="font-semibold">{serviceConfig[key].label}</TableCell>
                      <TableCell>Bawaan</TableCell>
                      <TableCell>{serviceConfig[key].fields.length} isian</TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center gap-1.5 text-sm font-medium ${item.enabled ? "text-primary" : "text-muted-foreground"}`}
                        >
                          {item.enabled ? (
                            <CircleCheck className="size-4" />
                          ) : (
                            <CirclePause className="size-4" />
                          )}
                          {item.enabled ? "Aktif" : "Tidak Aktif"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <ActionMenu
                          label={item.label}
                          disabled={busy}
                          items={[
                            {
                              label: item.enabled ? "Nonaktifkan" : "Aktifkan",
                              icon: item.enabled ? CirclePause : CircleCheck,
                              disabled: !builtinReady,
                              onSelect: () => void toggleBuiltin(item),
                            },
                            {
                              label: "Edit",
                              icon: Pencil,
                              disabled: !builtinReady,
                              onSelect: () => {
                                setError("");
                                setForm(null);
                                const resolvedFields = effectiveBuiltinFields(item);
                                setBuiltinEdit({
                                  ...item,
                                  fileRequired:
                                    item.fileRequired ?? serviceConfig[key].fileRequired,
                                  fields: resolvedFields.map((field) => ({
                                    ...field,
                                    ...(field.options ? { options: [...field.options] } : {}),
                                  })),
                                  fieldLabels: { ...item.fieldLabels },
                                });
                              },
                            },
                            { label: "Rincian", icon: Eye, onSelect: () => setBuiltIn(key) },
                            {
                              label: "Buka formulir",
                              icon: ExternalLink,
                              onSelect: () => {
                                void navigate({
                                  to: "/layanan/$slug",
                                  params: { slug: builtinSlugs[key] },
                                });
                              },
                            },
                            {
                              label: "Hapus",
                              icon: Trash2,
                              destructive: true,
                              disabled: !builtinReady || !item.enabled,
                              onSelect: () => void eraseBuiltin(item),
                            },
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {items.map((s, index) => (
                  <TableRow key={s.id} className="odd:bg-muted/30">
                    <TableCell>{serviceKeys.length + index + 1}</TableCell>
                    <TableCell>
                      <p className="font-semibold">{s.title}</p>
                      <p className="text-xs text-muted-foreground">/layanan/{s.slug}</p>
                    </TableCell>
                    <TableCell>Tambahan</TableCell>
                    <TableCell>{s.fields.length} isian</TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-medium ${s.is_published ? "text-primary" : "text-muted-foreground"}`}
                      >
                        {s.is_published ? (
                          <CircleCheck className="size-4" />
                        ) : (
                          <CirclePause className="size-4" />
                        )}
                        {s.is_published ? "Aktif" : "Tidak Aktif"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <ActionMenu
                        label={s.title}
                        disabled={busy}
                        items={[
                          {
                            label: s.is_published ? "Nonaktifkan" : "Aktifkan",
                            icon: s.is_published ? CirclePause : CircleCheck,
                            onSelect: () => void toggleCustom(s),
                          },
                          {
                            label: "Edit",
                            icon: Pencil,
                            onSelect: () => {
                              setError("");
                              setBuiltinEdit(null);
                              setForm({ ...s });
                            },
                          },
                          {
                            label: "Buka formulir",
                            icon: ExternalLink,
                            hidden: !s.is_published,
                            onSelect: () => {
                              void navigate({
                                to: "/layanan/$slug",
                                params: { slug: s.slug },
                              });
                            },
                          },
                          {
                            label: "Hapus",
                            icon: Trash2,
                            destructive: true,
                            onSelect: () => void erase(s),
                          },
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <section className="space-y-4 border-t pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold">Template Hasil Layanan</h3>
              <Button
                variant="outline"
                onClick={() => setShowResultTemplates(!showResultTemplates)}
              >
                <Pencil className="size-4" />
                {showResultTemplates ? "Tutup pengaturan" : "Kelola template hasil"}
              </Button>
            </div>
            {showResultTemplates && (
              <>
                <ServiceResultManager />
                {studentLetters ? (
                  studentLetters.isSuperAdmin ? (
                    <StudentLetters initialData={studentLetters} view="settings" />
                  ) : (
                    <p
                      role="status"
                      className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground"
                    >
                      Pengaturan template dan mekanisme penerbitan Suket Aktif dikelola khusus oleh
                      Super Admin pada menu Pengaturan Template Surat.
                    </p>
                  )
                ) : (
                  <p role="alert" className="text-sm text-destructive">
                    Pengaturan surat aktif kuliah belum dapat dimuat. Muat ulang halaman.
                  </p>
                )}
              </>
            )}
          </section>
          {onOpenRequests && (
            <Button variant="outline" onClick={onOpenRequests}>
              <ClipboardList className="size-4" />
              Layanan Mahasiswa
            </Button>
          )}
        </>
      )}
      {submissionsOnly && (
        <section className="space-y-3">
          {!loaded ? (
            <div
              className="flex items-center gap-2 py-8 text-sm text-muted-foreground"
              role="status"
            >
              <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
              Memuat pengajuan layanan tambahan…
            </div>
          ) : (
            <CustomServiceSubmissionTables
              services={selectedSlug ? items.filter((s) => s.slug === selectedSlug) : items}
              submissions={
                selectedSlug
                  ? submissions.filter((s) => s.service_slug === selectedSlug)
                  : submissions
              }
              actions={(s) => (
                <ActionMenu
                  label={s.code}
                  disabled={busy}
                  items={[
                    { label: "Rincian", icon: Eye, onSelect: () => setSelectedSubmission(s) },
                    {
                      label: "Tinjau",
                      icon: History,
                      hidden: ["approved", "rejected"].includes(s.status),
                      onSelect: () => {
                        setError("");
                        setSubmissionReview({
                          item: s,
                          status: s.status === "submitted" ? "in_review" : "approved",
                          note: s.admin_note ?? "",
                        });
                      },
                    },
                    {
                      label: "Unggah hasil layanan",
                      icon: FileUp,
                      hidden: !canUploadServiceResult(s.status, s.result_file_path ?? null),
                      onSelect: () =>
                        setUploadTarget({ id: s.id, kind: "custom", label: s.service_title }),
                    },
                    {
                      label: "Edit",
                      icon: Pencil,
                      onSelect: () => {
                        setError("");
                        setEditFields(s.fields_snapshot as unknown as Field[]);
                        setSubmissionEdit({
                          id: s.id,
                          code: s.code,
                          title: s.service_title,
                          details: Object.fromEntries(
                            Object.entries(s.answers as Record<string, unknown>).map(
                              ([key, value]) => [key, String(value ?? "")],
                            ),
                          ),
                        });
                      },
                    },
                    {
                      label: "Hapus",
                      icon: Trash2,
                      destructive: true,
                      onSelect: () => void eraseSubmission(s),
                    },
                  ]}
                />
              )}
            />
          )}
        </section>
      )}
      <Dialog
        open={builtIn !== null}
        onOpenChange={(open) => {
          if (!open) setBuiltIn(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{builtIn ? serviceConfig[builtIn].label : ""}</DialogTitle>
            <DialogDescription>Formulir layanan bawaan</DialogDescription>
          </DialogHeader>
          {builtIn && (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Isian</TableHead>
                    <TableHead>Kewajiban</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!usesAutoTitle(builtIn, serviceConfig[builtIn].fields) && (
                    <TableRow>
                      <TableCell>{serviceConfig[builtIn].titleLabel}</TableCell>
                      <TableCell>Wajib</TableCell>
                    </TableRow>
                  )}
                  {serviceConfig[builtIn].fields.map((field) => (
                    <TableRow key={field.key}>
                      <TableCell>{field.label}</TableCell>
                      <TableCell>{field.required ? "Wajib" : "Opsional"}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell>{serviceConfig[builtIn].fileLabel}</TableCell>
                    <TableCell>
                      {serviceConfig[builtIn].fileRequired ? "Wajib" : "Opsional"}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
              <Button asChild>
                <Link to="/layanan/$slug" params={{ slug: builtinSlugs[builtIn] }}>
                  <ExternalLink className="size-4" />
                  Buka formulir
                </Link>
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={selectedSubmission !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedSubmission(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedSubmission?.service_title}</DialogTitle>
            <DialogDescription>
              {selectedSubmission?.student_name} · {selectedSubmission?.code}
            </DialogDescription>
          </DialogHeader>
          {selectedSubmission && (
            <>
              <div className="rounded-lg bg-muted/40 p-3 text-sm">
                <p>
                  <strong>Status:</strong>{" "}
                  {statusLabels[selectedSubmission.status as keyof typeof statusLabels] ||
                    selectedSubmission.status}
                </p>
                {selectedSubmission.admin_note && (
                  <p className="mt-1 text-muted-foreground">
                    <strong>Catatan petugas:</strong> {selectedSubmission.admin_note}
                  </p>
                )}
              </div>
              <dl className="space-y-4">
                {(selectedSubmission.fields_snapshot as unknown as Field[]).map((field) => (
                  <div key={field.id}>
                    <dt className="text-xs text-muted-foreground">{field.label}</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-sm">
                      {field.type === "file" ? (
                        <ServiceDocumentLink
                          value={String(
                            (selectedSubmission.answers as Record<string, unknown>)[field.id] ?? "",
                          )}
                        />
                      ) : field.type === "checkboxes" ? (
                        readChoices(
                          String(
                            (selectedSubmission.answers as Record<string, unknown>)[field.id] ?? "",
                          ),
                        ).join("; ") || "—"
                      ) : (
                        String(
                          (selectedSubmission.answers as Record<string, unknown>)[field.id] ?? "—",
                        )
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              {selectedSubmission.result_file_path && selectedSubmission.status === "approved" && (
                <ServiceResultDownload id={selectedSubmission.id} kind="custom" />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={submissionReview !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setSubmissionReview(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {submissionReview && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void persistReview();
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Tinjau Pengajuan {submissionReview.item.code}</DialogTitle>
                <DialogDescription>
                  {submissionReview.item.service_title} · {submissionReview.item.student_name}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="custom-rv-status">Ubah status</Label>
                <select
                  id="custom-rv-status"
                  value={submissionReview.status}
                  onChange={(event) =>
                    setSubmissionReview({
                      ...submissionReview,
                      status: event.target.value as "in_review" | "approved" | "rejected",
                    })
                  }
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                >
                  {(submissionReview.item.status === "submitted"
                    ? (["in_review", "approved", "rejected"] as const)
                    : (["approved", "rejected"] as const)
                  ).map((statusOption) => (
                    <option key={statusOption} value={statusOption}>
                      {statusLabels[statusOption]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="custom-rv-note">
                  Catatan untuk mahasiswa{submissionReview.status === "rejected" ? " *" : ""}
                </Label>
                <Textarea
                  id="custom-rv-note"
                  rows={3}
                  maxLength={3000}
                  value={submissionReview.note}
                  onChange={(event) =>
                    setSubmissionReview({ ...submissionReview, note: event.target.value })
                  }
                />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setSubmissionReview(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <LoaderCircle className="mr-2 size-4 animate-spin" />}
                  Simpan status
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ServiceResultUploadDialog
        target={uploadTarget}
        onClose={() => setUploadTarget(null)}
        onSaved={() => {
          setNotice("Hasil layanan sudah tersedia bagi mahasiswa.");
          void refresh();
        }}
      />
      <SubmissionEditDialog
        value={submissionEdit}
        fields={editFields.map((f) => ({
          key: f.id,
          label: f.label,
          type: f.type,
          required: f.required,
          options: f.options,
        }))}
        onChange={setSubmissionEdit}
        onSave={() => void persistSubmission()}
        busy={busy}
        error={error}
      />
      {!submissionsOnly && (
        <BuiltinServiceEditor
          value={builtinEdit}
          onChange={setBuiltinEdit}
          onSave={() => void persistBuiltin()}
          busy={busy}
          error={error}
        />
      )}
      {form && (
        <div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">{form.id ? "Edit layanan" : "Layanan baru"}</h3>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Tutup
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Nama layanan</Label>
              <Input value={form.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>Slug / alamat URL</Label>
              <Input
                value={form.slug}
                onChange={(e) =>
                  patch({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })
                }
                placeholder="contoh: surat-keterangan"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Deskripsi</Label>
            <Textarea
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="service-published"
              type="checkbox"
              checked={form.is_published}
              onChange={(e) => patch({ is_published: e.target.checked })}
            />
            <Label htmlFor="service-published">Publikasikan layanan</Label>
          </div>
          <div className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold">Pertanyaan formulir</h4>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  patch({
                    fields: [
                      ...form.fields,
                      {
                        id: crypto.randomUUID(),
                        label: "Pertanyaan baru",
                        type: "short_text",
                        required: false,
                        options: [],
                        helpText: "",
                      },
                    ],
                  })
                }
              >
                <Plus className="mr-1 size-4" />
                Tambah pertanyaan
              </Button>
            </div>
            {form.fields.map((f, i) => (
              <div key={f.id} className="space-y-3 rounded-xl border bg-muted/20 p-4">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <GripVertical className="size-4" />
                  Pertanyaan {i + 1}
                  <span className="flex-1" />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={form.fields.length === 1}
                    onClick={() => patch({ fields: form.fields.filter((x) => x.id !== f.id) })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <Input
                  aria-label="Judul pertanyaan"
                  value={f.label}
                  onChange={(e) => patchField(f.id, { label: e.target.value })}
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Jenis jawaban"
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                    value={f.type}
                    onChange={(e) => patchField(f.id, { type: e.target.value as Field["type"] })}
                  >
                    {types.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <Input
                    aria-label="Petunjuk pertanyaan"
                    placeholder="Deskripsi/petunjuk (opsional)"
                    value={f.helpText}
                    onChange={(e) => patchField(f.id, { helpText: e.target.value })}
                  />
                </div>
                {["multiple_choice", "checkboxes", "dropdown"].includes(f.type) && (
                  <div className="space-y-2">
                    <Label>Item pilihan</Label>
                    {f.options.map((option, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{index + 1}.</span>
                        <Input
                          aria-label={`Item ${index + 1} — ${f.label}`}
                          value={option}
                          onChange={(e) =>
                            patchField(f.id, {
                              options: f.options.map((value, i) =>
                                i === index ? e.target.value : value,
                              ),
                            })
                          }
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Hapus item"
                          aria-label={`Hapus item ${index + 1} — ${f.label}`}
                          onClick={() =>
                            patchField(f.id, { options: f.options.filter((_, i) => i !== index) })
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={f.options.length >= 30}
                      onClick={() => patchField(f.id, { options: [...f.options, ""] })}
                    >
                      <Plus className="size-4" />
                      Tambah item
                    </Button>
                  </div>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => patchField(f.id, { required: e.target.checked })}
                  />
                  Wajib diisi
                </label>
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setForm(null)}>
              Batal
            </Button>
            <Button disabled={busy} onClick={() => void persist()}>
              {busy ? (
                <LoaderCircle className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Simpan layanan
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
