import { downloadPrivateFile } from "@/lib/private-files.functions";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Check,
  ExternalLink,
  FileUp,
  LoaderCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import type { getLecturerWorkspace } from "@/lib/lecturer.functions";
import {
  deleteAcademicEntry,
  reviewAcademicEntry,
  saveAcademicEntry,
} from "@/lib/lecturer.functions";
import {
  entryDetails,
  getLecturerCategory,
  lecturerCategories,
  reviewStatusLabels,
  type LecturerCategory,
  type ReviewStatus,
} from "@/lib/lecturer";
import { ActionMenu } from "@/components/action-menu";
import { PaginationBar, usePagination } from "@/components/paged-list";

type Workspace = Awaited<ReturnType<typeof getLecturerWorkspace>>;
type Profile = Workspace["profiles"][number];
type Entry = Workspace["entries"][number];
type EntryDraft = {
  id?: string;
  category: LecturerCategory;
  title: string;
  year: string;
  details: Record<string, string>;
  public_url: string;
  evidence_path: string | null;
};

function blankEntry(category: LecturerCategory): EntryDraft {
  return { category, title: "", year: "", details: {}, public_url: "", evidence_path: null };
}

function toDraft(entry: Entry): EntryDraft {
  return {
    id: entry.id,
    category: entry.category as LecturerCategory,
    title: entry.title,
    year: entry.year?.toString() ?? "",
    details: entryDetails(entry.details),
    public_url: entry.public_url ?? "",
    evidence_path: entry.evidence_path,
  };
}

function statusLabel(status: string) {
  return reviewStatusLabels[status as ReviewStatus] ?? status;
}

function safeFileName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(-120);
}

export function AcademicEntryManager({
  profile,
  entries,
  reviewer,
  currentUserId,
  onEntriesChange,
}: {
  profile: Profile;
  entries: Entry[];
  reviewer: boolean;
  currentUserId: string;
  onEntriesChange: (entries: Entry[]) => void;
}) {
  const [category, setCategory] = useState<LecturerCategory>("research");
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const getFile = useServerFn(downloadPrivateFile);
  const save = useSavingServerFn(saveAcademicEntry);
  const review = useSavingServerFn(reviewAcademicEntry);
  const remove = useSavingServerFn(deleteAcademicEntry);
  const definition = getLecturerCategory(category);
  const visibleEntries = entries.filter((entry) => entry.category === category);
  const entryPager = usePagination(visibleEntries, 8);

  function editEntry(entry: Entry) {
    setDraft(toDraft(entry));
    setFile(null);
    setMessage(null);
  }

  async function openEvidence(path: string) {
    try {
      const data = await getFile({ data: { bucket: "lecturer-evidence", path } });
      await deliverFile(payloadBlob(data), data.filename);
    } catch {
      setMessage("Berkas bukti tidak tersedia atau akses ditolak.");
    }
  }

  async function submit(action: "draft" | "publish") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    let uploadedPath: string | null = null;
    try {
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran bukti maksimal 10 MB.");
        if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type))
          throw new Error("Bukti harus berupa PDF, JPG, PNG, atau WebP.");
        uploadedPath = `${currentUserId}/${crypto.randomUUID()}/${safeFileName(file.name)}`;
        const upload = await supabase.storage.from("lecturer-evidence").upload(uploadedPath, file);
        if (upload.error) throw new Error("Berkas bukti belum dapat diunggah.");
      }
      const previousPath = draft.evidence_path;
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          lecturer_id: profile.id,
          category: draft.category,
          title: draft.title,
          year: draft.year ? Number(draft.year) : null,
          details: draft.details,
          public_url: draft.public_url || null,
          evidence_path: uploadedPath ?? previousPath,
          action,
        },
      });
      if (previousPath && uploadedPath && previousPath !== uploadedPath)
        await supabase.storage.from("lecturer-evidence").remove([previousPath]);
      onEntriesChange([saved, ...entries.filter((entry) => entry.id !== saved.id)]);
      setDraft(toDraft(saved));
      setFile(null);
      setMessage(
        action === "publish"
          ? "Entri akademik berhasil disimpan dan langsung diterbitkan ke profil publik."
          : "Draf entri tersimpan.",
      );
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("lecturer-evidence").remove([uploadedPath]);
      setMessage(error instanceof Error ? error.message : "Entri akademik belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function submitReview(entry: Entry, action: "publish" | "revise") {
    setSaving(true);
    setMessage(null);
    try {
      const note = reviewNotes[entry.id] ?? entry.review_note;
      const saved = await review({ data: { id: entry.id, action, note } });
      onEntriesChange(entries.map((item) => (item.id === saved.id ? saved : item)));
      setReviewNotes((current) => ({ ...current, [entry.id]: saved.review_note }));
      setMessage(
        action === "publish" ? "Entri akademik diterbitkan." : "Catatan revisi dikirim ke dosen.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peninjauan belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(entry: Entry) {
    if (!(await confirmAction(`Hapus entri ${entry.title}?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: entry.id } });
      if (entry.evidence_path)
        await supabase.storage.from("lecturer-evidence").remove([entry.evidence_path]);
      onEntriesChange(entries.filter((item) => item.id !== entry.id));
      if (draft?.id === entry.id) setDraft(null);
      setMessage("Entri akademik dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Entri akademik belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-10 border-t pt-8" aria-labelledby="academic-entries-title">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="academic-entries-title" className="text-lg font-semibold">
            Delapan tab akademik
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {reviewer
              ? `Mengelola entri milik ${profile.full_name}.`
              : "Kelola entri akademik Anda. Perubahan yang disimpan langsung diterbitkan tanpa persetujuan admin."}
          </p>
        </div>
        {!reviewer && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setDraft(blankEntry(category));
              setFile(null);
              setMessage(null);
            }}
          >
            <Plus aria-hidden="true" /> Tambah entri
          </Button>
        )}
      </div>
      <div
        className="flex gap-1 overflow-x-auto border-b pb-px"
        role="tablist"
        aria-label="Kategori akademik"
      >
        {lecturerCategories.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={category === item.key}
            onClick={() => {
              setCategory(item.key);
              setDraft(null);
              setMessage(null);
            }}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${category === item.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {message && (
        <p
          role="status"
          className="mt-4 border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
        >
          {message}
        </p>
      )}
      <div
        className={`mt-6 grid gap-8 ${draft ? "2xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]" : ""}`}
      >
        <div>
          {visibleEntries.length === 0 ? (
            <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
              Belum ada entri pada tab {definition.label}.
            </p>
          ) : (
            <div className="divide-y border-y">
              {entryPager.pageItems.map((entry) => {
                const details = entryDetails(entry.details);
                const entryDefinition = getLecturerCategory(entry.category);
                return (
                  <article key={entry.id} className="py-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-foreground">{entry.title}</h4>
                          <Badge variant={entry.status === "published" ? "default" : "outline"}>
                            {statusLabel(entry.status)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {entry.year ?? "Tahun belum diisi"}
                        </p>
                      </div>
                      {!reviewer && (
                        <ActionMenu
                          label={entry.title}
                          disabled={saving}
                          items={[
                            { label: "Edit", icon: Pencil, onSelect: () => editEntry(entry) },
                            {
                              label: "Hapus",
                              icon: Trash2,
                              destructive: true,
                              onSelect: () => void deleteEntry(entry),
                            },
                          ]}
                        />
                      )}
                    </div>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      {entryDefinition.fields
                        .filter((field) => details[field.key])
                        .map((field) => (
                          <div key={field.key}>
                            <dt className="text-xs text-muted-foreground">{field.label}</dt>
                            <dd>{details[field.key]}</dd>
                          </div>
                        ))}
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {entry.public_url && (
                        <Button asChild type="button" size="sm" variant="link" className="px-0">
                          <a href={entry.public_url} target="_blank" rel="noreferrer">
                            Buka tautan <ExternalLink aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                      {entry.evidence_path && (
                        <Button
                          type="button"
                          size="sm"
                          variant="link"
                          className="px-0"
                          onClick={() => void openEvidence(entry.evidence_path ?? "")}
                        >
                          Buka bukti privat <FileUp aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    {entry.review_note && (
                      <p className="mt-3 border-l-2 border-primary/30 bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                        Catatan peninjau: {entry.review_note}
                      </p>
                    )}
                    {reviewer && (
                      <div className="mt-4 grid gap-2 border-t pt-4">
                        <Label htmlFor={`entry-note-${entry.id}`}>Catatan peninjau</Label>
                        <Textarea
                          id={`entry-note-${entry.id}`}
                          rows={2}
                          maxLength={2000}
                          value={reviewNotes[entry.id] ?? entry.review_note}
                          onChange={(event) =>
                            setReviewNotes((current) => ({
                              ...current,
                              [entry.id]: event.target.value,
                            }))
                          }
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving}
                            onClick={() => void submitReview(entry, "publish")}
                          >
                            <Check aria-hidden="true" /> Terbitkan
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              saving || !(reviewNotes[entry.id] ?? entry.review_note).trim()
                            }
                            onClick={() => void submitReview(entry, "revise")}
                          >
                            Perlu revisi
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() => void deleteEntry(entry)}
                          >
                            <Trash2 aria-hidden="true" /> Hapus
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          <PaginationBar {...entryPager} onPage={entryPager.setPage} label="entri akademik" />
        </div>

        {draft && !reviewer && (
          <div className="border-t pt-5 2xl:border-l 2xl:border-t-0 2xl:pl-6 2xl:pt-0">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="font-semibold">
                {draft.id ? "Edit entri" : `Entri ${definition.label}`}
              </h4>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Batal
              </Button>
            </div>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="academic-title">{definition.titleLabel}</Label>
                <Textarea
                  id="academic-title"
                  rows={2}
                  maxLength={500}
                  value={draft.title}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, title: event.target.value } : current,
                    )
                  }
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="academic-year">Tahun</Label>
                <Input
                  id="academic-year"
                  type="number"
                  min={1000}
                  max={9999}
                  value={draft.year}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, year: event.target.value } : current,
                    )
                  }
                />
              </div>
              {definition.fields.map((field) => (
                <div className="grid gap-2" key={field.key}>
                  <Label htmlFor={`academic-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`academic-${field.key}`}
                    maxLength={2000}
                    value={draft.details[field.key] ?? ""}
                    onChange={(event) =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              details: { ...current.details, [field.key]: event.target.value },
                            }
                          : current,
                      )
                    }
                  />
                </div>
              ))}
              <div className="grid gap-2">
                <Label htmlFor="academic-url">{definition.urlLabel} (HTTPS)</Label>
                <Input
                  id="academic-url"
                  type="url"
                  value={draft.public_url}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, public_url: event.target.value } : current,
                    )
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="academic-evidence">
                  Bukti privat (PDF/JPG/PNG/WebP, maksimal 10 MB)
                </Label>
                <Input
                  id="academic-evidence"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                {draft.evidence_path && !file && (
                  <p className="text-xs text-muted-foreground">
                    Bukti sudah tersimpan. Pilih berkas baru untuk menggantinya.
                  </p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Menyimpan &amp; menerbitkan perubahan akan langsung memperbarui data di profil
                publik Anda.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={saving || !draft.title.trim()}
                  onClick={() => void submit("publish")}
                >
                  {saving ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Send aria-hidden="true" />
                  )}{" "}
                  Simpan &amp; Terbitkan
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || !draft.title.trim()}
                  onClick={() => void submit("draft")}
                >
                  <Check aria-hidden="true" /> Simpan draf
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
