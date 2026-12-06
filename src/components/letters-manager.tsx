import { useMemo, useState } from "react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { ArrowDownToLine, FilePlus2, Pencil, QrCode, Search, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  listLetters,
  saveLetter,
  deleteLetter,
  listLetterTemplates,
} from "@/lib/letters.functions";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileDown } from "lucide-react";
import { confirmAction } from "@/components/confirm-dialog";
import { supabase } from "@/integrations/supabase/client";
import { LetterTemplates, type LetterTemplate } from "@/components/letter-templates";
import { fillTemplate } from "@/lib/letter-template";

type Letter = {
  id: string;
  code: string;
  letter_number: string;
  letter_type: string;
  subject: string;
  direction: "incoming" | "outgoing";
  recipient_name: string;
  recipient_identifier: string;
  body: string;
  signer_name: string;
  signer_title: string;
  document_url: string;
  disposition_note: string;
  template_id: string | null;
  template_data: Record<string, string>;
  status:
    | "draft"
    | "received"
    | "processed"
    | "dispositioned"
    | "approved"
    | "rejected"
    | "completed"
    | "issued"
    | "revoked";
  issued_at: string | null;
  created_at: string;
};
type LetterEvent = {
  id: string;
  letter_id: string;
  event_type: string;
  note: string;
  created_at: string;
};
type InitialData = Awaited<ReturnType<typeof listLetters>>;
type LetterForm = Omit<Letter, "id" | "code" | "issued_at" | "created_at">;

const blankForm: LetterForm = {
  letter_number: "",
  letter_type: "",
  subject: "",
  direction: "incoming",
  recipient_name: "",
  recipient_identifier: "",
  body: "",
  signer_name: "",
  signer_title: "",
  document_url: "",
  disposition_note: "",
  status: "received",
  template_id: null,
  template_data: {},
};
const statusLabels: Record<string, string> = {
  draft: "Draf",
  received: "Diterima",
  processed: "Diproses",
  dispositioned: "Didisposisikan",
  approved: "Disetujui",
  rejected: "Ditolak",
  completed: "Selesai",
  issued: "Diterbitkan",
  revoked: "Dibatalkan",
};

const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

async function printQr(letter: Letter) {
  const url = `${window.location.origin}/verifikasi-surat/${letter.code}`;
  const svg = await QRCode.toString(url, {
    type: "svg",
    margin: 1,
    width: 220,
    color: { dark: "#5c0000" },
  });
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(
    `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>QR Validasi ${esc(letter.letter_number)}</title><style>body{font:11pt Arial,sans-serif;text-align:center;padding:24px;color:#222}h1{color:#8b0000;font-size:14pt}svg{width:220px;height:220px}small{word-break:break-all;color:#555}</style></head><body><h1>Fakultas Hukum Universitas Muhammadiyah Kendari</h1><p><b>${esc(letter.letter_number)}</b><br>${esc(letter.subject)}</p>${svg}<p>Pindai untuk memverifikasi keaslian surat</p><small>${esc(url)}</small><p><button onclick="window.print()">Cetak</button></p></body></html>`,
  );
  w.document.close();
}

export function LettersManager({ initialData }: { initialData: InitialData }) {
  const [letters, setLetters] = useState(initialData.letters as Letter[]);
  const [events, setEvents] = useState(initialData.events as LetterEvent[]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<LetterForm>(blankForm);
  const [search, setSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const filtered = useMemo(
    () =>
      letters.filter((letter) => {
        const term = search.trim().toLocaleLowerCase("id-ID");
        const matchesSearch =
          !term ||
          [letter.letter_number, letter.subject, letter.letter_type, letter.recipient_name].some(
            (value) => value.toLocaleLowerCase("id-ID").includes(term),
          );
        return (
          matchesSearch &&
          (directionFilter === "all" || letter.direction === directionFilter) &&
          (statusFilter === "all" || letter.status === statusFilter)
        );
      }),
    [letters, search, directionFilter, statusFilter],
  );

  const pager = usePagination(filtered, 10);
  const loadTemplates = useServerFn(listLetterTemplates);
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  useEffect(() => {
    loadTemplates()
      .then((r) => setTemplates(r.templates))
      .catch(() => undefined);
  }, [loadTemplates]);
  const activeTemplate = templates.find((t) => t.id === form.template_id) ?? null;

  async function downloadDocx(letter: Letter) {
    const t = templates.find((x) => x.id === letter.template_id);
    if (!t) {
      setMessage("Template surat ini sudah tidak tersedia.");
      return;
    }
    try {
      const { data, error } = await supabase.storage.from("letter-templates").download(t.file_path);
      if (error || !data) throw new Error();
      const date = letter.issued_at ?? letter.created_at;
      const blob = fillTemplate(await data.arrayBuffer(), {
        ...(letter.template_data ?? {}),
        nomor_surat: letter.letter_number,
        perihal: letter.subject,
        jenis_surat: letter.letter_type,
        tanggal: new Intl.DateTimeFormat("id-ID", {
          dateStyle: "long",
          timeZone: "Asia/Makassar",
        }).format(new Date(date)),
        penerima: letter.recipient_name,
        penandatangan: letter.signer_name,
        jabatan_penandatangan: letter.signer_title,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(letter.letter_number || "surat").replace(/[^\w.-]+/g, "-")}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setMessage(
        "Surat belum dapat dibuat dari template. Periksa penulisan isian {{...}} di file Word.",
      );
    }
  }

  function resetForm() {
    setEditingId(null);
    setForm(blankForm);
  }
  function edit(letter: Letter) {
    setEditingId(letter.id);
    setForm({
      letter_number: letter.letter_number,
      letter_type: letter.letter_type,
      subject: letter.subject,
      direction: letter.direction,
      recipient_name: letter.recipient_name,
      recipient_identifier: letter.recipient_identifier,
      body: letter.body,
      signer_name: letter.signer_name,
      signer_title: letter.signer_title,
      document_url: letter.document_url ?? "",
      disposition_note: letter.disposition_note ?? "",
      status: letter.status,
      template_id: letter.template_id ?? null,
      template_data: (letter.template_data ?? {}) as Record<string, string>,
    });
    setMessage("");
  }
  function update<K extends keyof LetterForm>(key: K, value: LetterForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result = await saveLetter({
        data: { ...(editingId ? { id: editingId } : {}), ...form },
      });
      setLetters((current) =>
        editingId
          ? current.map((item) => (item.id === editingId ? (result.letter as Letter) : item))
          : [result.letter as Letter, ...current],
      );
      setEvents((current) => [result.event as LetterEvent, ...current]);
      setMessage(
        "Data surat dan riwayat aktivitas berhasil disimpan. Notifikasi telah dikirim kepada petugas persuratan.",
      );
      resetForm();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Surat belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!(await confirmAction("Hapus surat ini beserta riwayat aktivitasnya?"))) return;
    try {
      await deleteLetter({ data: { id } });
      setLetters((current) => current.filter((item) => item.id !== id));
      setEvents((current) => current.filter((item) => item.letter_id !== id));
    } catch {
      setMessage("Surat belum dapat dihapus.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Persuratan Internal</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pencatatan surat masuk dan keluar, disposisi, status tindak lanjut, serta riwayat
            aktivitas petugas.
          </p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          {letters.length} surat
        </span>
      </div>
      <LetterTemplates templates={templates} onChange={setTemplates} />
      <section className="rounded-2xl border bg-card p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <FilePlus2 className="size-5 text-primary" />
          <h3 className="font-semibold">{editingId ? "Ubah data surat" : "Catat surat baru"}</h3>
        </div>
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Arah surat
              <select
                value={form.direction}
                onChange={(event) =>
                  update("direction", event.target.value as LetterForm["direction"])
                }
                className="h-10 rounded-md border bg-background px-3 font-normal"
              >
                <option value="incoming">Surat masuk</option>
                <option value="outgoing">Surat keluar</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Status
              <select
                value={form.status}
                onChange={(event) => update("status", event.target.value as LetterForm["status"])}
                className="h-10 rounded-md border bg-background px-3 font-normal"
              >
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Nomor surat
              <input
                value={form.letter_number}
                onChange={(event) => update("letter_number", event.target.value)}
                maxLength={120}
                className="h-10 rounded-md border bg-background px-3 font-normal"
                placeholder="Nomor surat"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Jenis surat
              <input
                value={form.letter_type}
                onChange={(event) => update("letter_type", event.target.value)}
                maxLength={120}
                className="h-10 rounded-md border bg-background px-3 font-normal"
                placeholder="Undangan, tugas, keputusan…"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
              Perihal
              <input
                value={form.subject}
                onChange={(event) => update("subject", event.target.value)}
                maxLength={300}
                className="h-10 rounded-md border bg-background px-3 font-normal"
                placeholder="Perihal surat"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              {form.direction === "incoming" ? "Pengirim" : "Penerima"}
              <input
                value={form.recipient_name}
                onChange={(event) => update("recipient_name", event.target.value)}
                maxLength={200}
                className="h-10 rounded-md border bg-background px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Identitas / instansi
              <input
                value={form.recipient_identifier}
                onChange={(event) => update("recipient_identifier", event.target.value)}
                maxLength={60}
                className="h-10 rounded-md border bg-background px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Nama penandatangan
              <input
                value={form.signer_name}
                onChange={(event) => update("signer_name", event.target.value)}
                maxLength={200}
                className="h-10 rounded-md border bg-background px-3 font-normal"
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Jabatan penandatangan
              <input
                value={form.signer_title}
                onChange={(event) => update("signer_title", event.target.value)}
                maxLength={200}
                className="h-10 rounded-md border bg-background px-3 font-normal"
              />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm font-medium">
            Template surat
            <select
              value={form.template_id ?? ""}
              onChange={(event) => update("template_id", event.target.value || null)}
              className="h-10 rounded-md border bg-background px-3 font-normal"
            >
              <option value="">Tanpa template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {activeTemplate && activeTemplate.fields.length > 0 && (
            <fieldset className="grid gap-3 rounded-xl border border-campus-gold/40 bg-campus-gold/5 p-3 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">
                Isian template: {activeTemplate.name}
              </legend>
              {activeTemplate.fields.map((f) => (
                <label key={f.key} className="grid gap-1.5 text-sm font-medium">
                  {f.label}
                  <input
                    value={form.template_data[f.key] ?? ""}
                    maxLength={5000}
                    onChange={(event) =>
                      update("template_data", {
                        ...form.template_data,
                        [f.key]: event.target.value,
                      })
                    }
                    className="h-10 rounded-md border bg-background px-3 font-normal"
                  />
                </label>
              ))}
            </fieldset>
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            Ringkasan / isi surat
            <Textarea
              value={form.body}
              onChange={(event) => update("body", event.target.value)}
              rows={4}
              maxLength={20000}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Catatan disposisi / tindak lanjut
            <Textarea
              value={form.disposition_note}
              onChange={(event) => update("disposition_note", event.target.value)}
              rows={3}
              maxLength={5000}
              placeholder="Arahan tindak lanjut, unit tujuan, atau catatan petugas…"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Tautan dokumen (opsional)
            <input
              type="url"
              value={form.document_url}
              onChange={(event) => update("document_url", event.target.value)}
              className="h-10 rounded-md border bg-background px-3 font-normal"
              placeholder="https://…"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={
                busy ||
                !form.letter_number.trim() ||
                !form.letter_type.trim() ||
                !form.subject.trim()
              }
              onClick={() => void save()}
            >
              {busy ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan surat"}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Batal
              </Button>
            )}
          </div>
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          )}
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-48 flex-1">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-2.5 size-4 text-muted-foreground"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-9 w-full rounded-md border bg-background pl-9 pr-3 text-sm"
              placeholder="Cari nomor, perihal, pengirim/penerima…"
            />
          </label>
          <select
            value={directionFilter}
            onChange={(event) => setDirectionFilter(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">Semua arah</option>
            <option value="incoming">Surat masuk</option>
            <option value="outgoing">Surat keluar</option>
          </select>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="all">Semua status</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Belum ada surat yang sesuai.
          </p>
        ) : (
          pager.pageItems.map((letter) => {
            const history = events.filter((event) => event.letter_id === letter.id);
            return (
              <article key={letter.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                        {letter.direction === "incoming" ? "Masuk" : "Keluar"}
                      </span>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                        {statusLabels[letter.status] ?? letter.status}
                      </span>
                    </div>
                    <h4 className="mt-2 font-semibold">{letter.subject}</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {letter.letter_number} · {letter.letter_type} · {letter.recipient_name || "—"}
                    </p>
                    {letter.disposition_note && (
                      <p className="mt-2 text-sm text-muted-foreground">
                        Disposisi: {letter.disposition_note}
                      </p>
                    )}
                    {letter.document_url && (
                      <a
                        href={letter.document_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-sm text-primary underline"
                      >
                        <ArrowDownToLine className="size-4" />
                        Buka dokumen
                      </a>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {letter.template_id && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Unduh surat Word"
                        title="Unduh surat dari template (.docx)"
                        onClick={() => void downloadDocx(letter)}
                      >
                        <FileDown className="size-4" />
                      </Button>
                    )}
                    {letter.direction === "outgoing" &&
                      letter.status === "issued" &&
                      letter.code && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Cetak QR validasi"
                          title="Cetak QR validasi"
                          onClick={() => void printQr(letter)}
                        >
                          <QrCode className="size-4" />
                        </Button>
                      )}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Ubah surat"
                      onClick={() => edit(letter)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Hapus surat"
                      onClick={() => void remove(letter.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <details className="mt-3 border-t pt-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Riwayat aktivitas ({history.length})
                  </summary>
                  <ol className="mt-3 space-y-2">
                    {history.map((event) => (
                      <li key={event.id} className="border-l-2 border-primary/30 pl-3">
                        <p className="text-sm">{event.note}</p>
                        <time className="text-xs text-muted-foreground">
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: "Asia/Makassar",
                          }).format(new Date(event.created_at))}
                        </time>
                      </li>
                    ))}
                  </ol>
                </details>
              </article>
            );
          })
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="surat" />
      </section>
    </div>
  );
}
