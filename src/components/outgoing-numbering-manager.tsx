import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Hash,
  Pencil,
  Plus,
  RotateCcw,
  StepForward,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction, promptInput } from "@/components/confirm-dialog";
import { LetterNumberRegistry } from "@/components/letter-number-registry";
import type { LetterTemplate } from "@/components/letter-templates";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import type { Letterhead } from "@/lib/letterhead";
import {
  linkNumberingSchemeTemplates,
  saveOutgoingNumberingSchemes,
} from "@/lib/letters.functions";
import {
  applySchemeStartNumber,
  DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  effectiveNextNumber,
  previewNextOutgoingNumber,
  resolvePeriodKey,
  UMK_ECHELON_OPTIONS,
  UMK_PROBLEM_CODES,
  type OutgoingNumberingScheme,
  type OutgoingResetPeriod,
} from "@/lib/outgoing-letter-config";

const PATTERN_TOKENS = [
  { token: "{NO:3}", hint: "Urut 3 digit (001)" },
  { token: "{KODE}", hint: "Kode surat khusus (KEP, TGS, KET...)" },
  { token: "{UNIT}", hint: "Kode unit (II.3.AU-{ESELON}/FH)" },
  { token: "{ESELON}", hint: "Kode eselon (0, 1, 2, 3)" },
  { token: "{MASALAH}", hint: "Kode pokok masalah (A-O)" },
  { token: "{TAHUN}", hint: "Tahun takwim 4 digit" },
  { token: "{ROMAWI_BULAN}", hint: "Bulan Romawi (opsional)" },
  { token: "{BULAN}", hint: "Bulan angka (opsional)" },
];

const RESET_LABELS: Record<OutgoingResetPeriod, string> = {
  yearly: "Reset tiap tahun",
  monthly: "Reset tiap bulan",
  never: "Lanjut terus (tanpa reset)",
};

function makeBlankScheme(): OutgoingNumberingScheme {
  return {
    id: `skema-${crypto.randomUUID().slice(0, 8)}`,
    name: "",
    letter_type: "",
    code: "",
    unit_code: "II.3.AU-{ESELON}/FH",
    problem_code: "A",
    echelon_code: "1",
    pattern: "{NO:3}/{KODE}/{UNIT}/{MASALAH}/{TAHUN}",
    next_number: 1,
    start_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  };
}

export function OutgoingNumberingManager({
  schemes,
  onChange,
  templates = [],
  onTemplatesChange,
  letterhead = null,
  registryRefresh = 0,
  onLettersChanged,
  defaultExpanded = false,
}: {
  schemes: OutgoingNumberingScheme[];
  onChange: (next: OutgoingNumberingScheme[]) => void;
  templates?: LetterTemplate[] | undefined;
  onTemplatesChange?: ((next: LetterTemplate[]) => void) | undefined;
  letterhead?: Letterhead | null | undefined;
  registryRefresh?: number | undefined;
  onLettersChanged?: (() => void) | undefined;
  defaultExpanded?: boolean | undefined;
}) {
  const saveFn = useSavingServerFn(saveOutgoingNumberingSchemes);
  const linkTemplatesFn = useSavingServerFn(linkNumberingSchemeTemplates);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [editing, setEditing] = useState<OutgoingNumberingScheme | null>(null);
  const [linkedTemplateIds, setLinkedTemplateIds] = useState<string[]>([]);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function persist(next: OutgoingNumberingScheme[], okText: string) {
    setBusy(true);
    setMessage("");
    try {
      const res = await saveFn({ data: next });
      onChange(res.schemes);
      setMessage(okText);
      return true;
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Pengaturan penomoran belum dapat disimpan.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startNew() {
    setExpanded(true);
    setIsNew(true);
    setEditing(makeBlankScheme());
    setLinkedTemplateIds([]);
    setMessage("");
  }

  function startEdit(scheme: OutgoingNumberingScheme) {
    setExpanded(true);
    setIsNew(false);
    setEditing({ ...scheme });
    setLinkedTemplateIds(
      templates.filter((t) => t.meta?.numbering_scheme_id === scheme.id).map((t) => t.id),
    );
    setMessage("");
  }

  function toggleLinkedTemplate(templateId: string) {
    setLinkedTemplateIds((prev) =>
      prev.includes(templateId) ? prev.filter((id) => id !== templateId) : [...prev, templateId],
    );
  }

  async function submitEdit() {
    if (!editing) return;
    if (!editing.name.trim() || !editing.letter_type.trim() || !editing.code.trim()) {
      setMessage("Nama penomoran, jenis surat, dan kode klasifikasi wajib diisi.");
      return;
    }
    const originalScheme = schemes.find((s) => s.id === editing.id);
    const nextSeq = Math.max(1, Number(editing.next_number) || 1);
    const sequenceChanged = isNew ? nextSeq > 1 : originalScheme?.next_number !== nextSeq;
    const cleaned: OutgoingNumberingScheme = {
      ...editing,
      id: editing.id.trim() || `skema-${crypto.randomUUID().slice(0, 8)}`,
      name: editing.name.trim(),
      letter_type: editing.letter_type.trim(),
      code: editing.code.trim(),
      unit_code: editing.unit_code.trim() || "II.3.AU-{ESELON}/FH",
      problem_code: (editing.problem_code ?? "A").trim() || "A",
      echelon_code: (editing.echelon_code ?? "1").trim() || "1",
      pattern: editing.pattern.trim(),
      next_number: nextSeq,
      start_number: sequenceChanged
        ? nextSeq
        : Math.max(1, Number(editing.start_number ?? nextSeq) || 1),
      last_period_key: sequenceChanged
        ? resolvePeriodKey(editing.reset_period)
        : editing.last_period_key,
    };
    const next = isNew
      ? [...schemes, cleaned]
      : schemes.map((s) => (s.id === cleaned.id ? cleaned : s));
    const saved = await persist(
      next,
      isNew
        ? `Jenis penomoran "${cleaned.name}" ditambahkan.`
        : `Jenis penomoran "${cleaned.name}" diperbarui.`,
    );
    if (saved) {
      const hasLinkedChanges = templates.some((t) => {
        const shouldLink = linkedTemplateIds.includes(t.id);
        const wasLinked = t.meta?.numbering_scheme_id === cleaned.id;
        return shouldLink !== wasLinked;
      });
      if (hasLinkedChanges) {
        try {
          const linkRes = await linkTemplatesFn({
            data: { scheme_id: cleaned.id, template_ids: linkedTemplateIds },
          });
          if (onTemplatesChange) {
            const nextMetaMap = linkRes?.metaMap;
            onTemplatesChange(
              templates.map((t) => {
                const updatedMeta = nextMetaMap?.[t.id];
                if (updatedMeta) {
                  return { ...t, meta: updatedMeta };
                }
                const prevMeta = t.meta ?? {
                  letter_type: "",
                  numbering_scheme_id: null,
                  default_subject: "",
                  default_signer_name: "",
                  default_signer_title: "",
                };
                if (linkedTemplateIds.includes(t.id)) {
                  return {
                    ...t,
                    meta: {
                      ...prevMeta,
                      numbering_scheme_id: cleaned.id,
                      letter_type: prevMeta.letter_type || cleaned.letter_type,
                    },
                  };
                }
                if (prevMeta.numbering_scheme_id === cleaned.id) {
                  return {
                    ...t,
                    meta: { ...prevMeta, numbering_scheme_id: null },
                  };
                }
                return t;
              }),
            );
          }
        } catch (err) {
          setMessage(
            err instanceof Error
              ? err.message
              : "Skema tersimpan, tetapi koneksi ke template belum dapat diperbarui.",
          );
        }
      }
      setEditing(null);
      setIsNew(false);
    }
  }

  async function removeScheme(scheme: OutgoingNumberingScheme) {
    if (
      !(await confirmAction(`Hapus jenis penomoran "${scheme.name}"?`, {
        description: "Surat keluar yang sudah terbit tetap menyimpan nomor lamanya.",
      }))
    ) {
      return;
    }
    const next = schemes.filter((s) => s.id !== scheme.id);
    const removed = await persist(next, `Jenis penomoran "${scheme.name}" dihapus.`);
    if (removed && onTemplatesChange) {
      onTemplatesChange(
        templates.map((t) =>
          t.meta?.numbering_scheme_id === scheme.id
            ? { ...t, meta: { ...t.meta, numbering_scheme_id: null } }
            : t,
        ),
      );
    }
    if (editing?.id === scheme.id) setEditing(null);
  }

  async function resetCounter(scheme: OutgoingNumberingScheme) {
    if (
      !(await confirmAction(`Reset nomor urut "${scheme.name}" ke 1?`, {
        description: "Nomor berikutnya akan dimulai kembali dari 001.",
      }))
    ) {
      return;
    }
    const next = schemes.map((s) =>
      s.id === scheme.id ? { ...s, next_number: 1, start_number: 1, last_period_key: "" } : s,
    );
    await persist(next, `Nomor urut "${scheme.name}" direset ke 1.`);
  }

  async function setStartNumber(scheme: OutgoingNumberingScheme) {
    const raw = await promptInput(`Start Nomor Surat "${scheme.name}"`, {
      description:
        "Masukkan nomor urut mulai (contoh: 45 jika surat fisik nomor 001–044 sudah terbit sebelum fitur ini).",
      defaultValue: String(effectiveNextNumber(scheme)),
      placeholder: "Contoh: 45",
    });
    if (raw === null) return;
    const parsed = Math.trunc(Number(raw.trim()));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 999999) {
      setMessage("Start nomor surat harus berupa angka antara 1 sampai 999999.");
      return;
    }
    const updatedScheme = applySchemeStartNumber(scheme, parsed);
    const next = schemes.map((s) => (s.id === scheme.id ? updatedScheme : s));
    await persist(
      next,
      `Start nomor "${scheme.name}" diatur mulai dari ${String(parsed).padStart(3, "0")} (${previewNextOutgoingNumber(updatedScheme)}).`,
    );
  }

  async function applyUmkStandards() {
    if (
      !(await confirmAction(
        "Terapkan 23 jenis penomoran resmi Kode Persuratan UM Kendari (8 Surat Khusus + 15 Pokok Masalah A–O)?",
        {
          description:
            "Skema dengan ID yang sama akan mempertahankan nomor urut berjalannya, sedangkan skema standar yang belum ada akan ditambahkan.",
        },
      ))
    ) {
      return;
    }
    const existingById = new Map(schemes.map((s) => [s.id, s]));
    const standardIds = new Set(DEFAULT_OUTGOING_NUMBERING_SCHEMES.map((s) => s.id));
    const mergedStandards = DEFAULT_OUTGOING_NUMBERING_SCHEMES.map((std) => {
      const prev = existingById.get(std.id);
      if (!prev) return std;
      return {
        ...std,
        next_number: prev.next_number,
        last_period_key: prev.last_period_key,
        is_active: prev.is_active,
      };
    });
    const customExtras = schemes.filter(
      (s) => !standardIds.has(s.id) && !["surat-undangan", "surat-permohonan"].includes(s.id),
    );
    await persist(
      [...mergedStandards, ...customExtras],
      "23 jenis penomoran resmi Kode Persuratan UM Kendari berhasil diterapkan.",
    );
    setExpanded(true);
  }

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Hash className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h3 className="font-semibold">Manajemen Penomoran Surat Keluar</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Atur pola dan kode penomoran otomatis per jenis surat keluar ({schemes.length} skema).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={startNew}>
            <Plus className="size-4" />
            Tambah jenis penomoran
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void applyUmkStandards()}
          >
            Standar UM Kendari (23)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            {expanded ? (
              <>
                Tutup daftar <ChevronUp className="size-4" />
              </>
            ) : (
              <>
                Kelola ({schemes.length}) <ChevronDown className="size-4" />
              </>
            )}
          </Button>
        </div>
      </div>

      {message && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {message}
        </p>
      )}

      {editing && (
        <div className="mt-4 space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold">
              {isNew ? "Tambah Skema Penomoran Baru" : `Ubah Skema: ${editing.name}`}
            </h4>
            <span className="rounded-md bg-background px-2.5 py-1 text-xs font-medium text-primary shadow-xs">
              Pratinjau:{" "}
              {/{NO(?::\d+)?}/.test(editing.pattern)
                ? previewNextOutgoingNumber(editing)
                : "Pola harus memuat {NO:3}"}
            </span>
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Nama jenis penomoran
              <Input
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="Mis. Penomoran Surat Tugas"
                maxLength={120}
                className="w-full min-w-0"
              />
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Jenis surat terkait
              <Input
                value={editing.letter_type}
                onChange={(e) => setEditing({ ...editing, letter_type: e.target.value })}
                placeholder="Mis. Surat Tugas"
                maxLength={120}
                className="w-full min-w-0"
              />
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Kode klasifikasi
              <Input
                value={editing.code}
                onChange={(e) => setEditing({ ...editing, code: e.target.value })}
                placeholder="Mis. ST, SK, Kep, UND"
                maxLength={32}
                className="w-full min-w-0"
              />
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Kode unit / fakultas
              <Input
                value={editing.unit_code}
                onChange={(e) => setEditing({ ...editing, unit_code: e.target.value })}
                placeholder="II.3.AU-{ESELON}/FH"
                maxLength={40}
                className="w-full min-w-0"
              />
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Kode eselon pimpinan (bawaan)
              <select
                value={editing.echelon_code ?? "1"}
                onChange={(e) => setEditing({ ...editing, echelon_code: e.target.value })}
                className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm font-normal"
              >
                {UMK_ECHELON_OPTIONS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} — {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Kode pokok masalah (bawaan)
              <select
                value={editing.problem_code ?? "A"}
                onChange={(e) => setEditing({ ...editing, problem_code: e.target.value })}
                className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm font-normal"
              >
                {UMK_PROBLEM_CODES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} — {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Start nomor / urutan berikutnya
              <Input
                type="number"
                min={1}
                max={999999}
                value={editing.next_number}
                onChange={(e) =>
                  setEditing({ ...editing, next_number: Math.max(1, Number(e.target.value) || 1) })
                }
                className="w-full min-w-0 tabular-nums"
              />
              <span className="text-[11px] font-normal text-muted-foreground">
                Isi &gt; 1 jika melanjutkan nomor surat fisik yang sudah terbit.
              </span>
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium">
              Periode reset nomor urut
              <select
                value={editing.reset_period}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    reset_period: e.target.value as OutgoingResetPeriod,
                  })
                }
                className="h-9 w-full min-w-0 rounded-md border bg-background px-3 text-sm font-normal"
              >
                {Object.entries(RESET_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 content-start gap-1 text-xs font-medium sm:col-span-2">
              Pola format nomor surat
              <Input
                value={editing.pattern}
                onChange={(e) => setEditing({ ...editing, pattern: e.target.value })}
                placeholder="{NO:3}/{KODE}/{UNIT}/{MASALAH}/{TAHUN}"
                maxLength={120}
                className="w-full min-w-0"
              />
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={editing.is_active}
                onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })}
                className="size-4 rounded border"
              />
              Aktif digunakan saat buat surat keluar
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>Sisipkan token:</span>
            {PATTERN_TOKENS.map((item) => (
              <button
                key={item.token}
                type="button"
                onClick={() =>
                  setEditing((prev) =>
                    prev ? { ...prev, pattern: `${prev.pattern}${item.token}` } : prev,
                  )
                }
                title={item.hint}
                className="rounded border bg-background px-2 py-0.5 font-mono text-[11px] hover:bg-muted"
              >
                {item.token}
              </button>
            ))}
          </div>
          <div className="space-y-2 rounded-lg border bg-background/80 p-3">
            <p className="text-xs font-semibold">Template Surat Keluar Terhubung</p>
            <p className="text-xs text-muted-foreground">
              Pilih template .docx yang menggunakan jenis penomoran ini agar saat membuat surat
              keluar, jenis nomor langsung mengikuti template.
            </p>
            {templates.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Belum ada template .docx. Unggah template di bagian Template Surat di bawah untuk
                menghubungkannya.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {templates.map((tpl) => {
                  const checked = linkedTemplateIds.includes(tpl.id);
                  const otherScheme =
                    tpl.meta?.numbering_scheme_id && tpl.meta.numbering_scheme_id !== editing.id
                      ? schemes.find((s) => s.id === tpl.meta?.numbering_scheme_id)
                      : null;
                  return (
                    <label
                      key={tpl.id}
                      className="flex cursor-pointer items-start gap-2 rounded-md border bg-background px-2.5 py-2 text-xs hover:bg-muted/40"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleLinkedTemplate(tpl.id)}
                        className="mt-0.5 size-4 rounded border"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{tpl.name}</span>
                        {otherScheme && !checked && (
                          <span className="block text-[11px] text-muted-foreground">
                            Saat ini terhubung ke: {otherScheme.name}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => void submitEdit()}>
              {busy ? "Menyimpan…" : "Simpan penomoran"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setEditing(null);
                setIsNew(false);
              }}
            >
              Batal
            </Button>
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Jenis Penomoran</th>
                <th className="px-3 py-2 font-medium">Pola</th>
                <th className="px-3 py-2 font-medium">Nomor Berikutnya</th>
                <th className="px-3 py-2 font-medium">Template Terhubung</th>
                <th className="px-3 py-2 font-medium">Reset &amp; Status</th>
                <th className="px-3 py-2 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {schemes.map((scheme) => {
                const connectedTemplates = templates.filter(
                  (t) => t.meta?.numbering_scheme_id === scheme.id,
                );
                return (
                  <tr key={scheme.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <p className="font-medium">{scheme.name}</p>
                      <p className="text-xs text-muted-foreground">{scheme.letter_type}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{scheme.pattern}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                        {previewNextOutgoingNumber(scheme)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {connectedTemplates.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Belum terhubung</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {connectedTemplates.map((tpl) => (
                            <span
                              key={tpl.id}
                              className="rounded-full bg-campus-gold/20 px-2 py-0.5 text-[11px] font-medium text-foreground"
                            >
                              {tpl.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      <div>{RESET_LABELS[scheme.reset_period]}</div>
                      <div>{scheme.is_active ? "Aktif" : "Nonaktif"}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Atur Start Nomor Surat (lanjutkan surat fisik)"
                          aria-label={`Atur Start Nomor ${scheme.name}`}
                          disabled={busy}
                          onClick={() => void setStartNumber(scheme)}
                        >
                          <StepForward className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Reset nomor ke 1"
                          aria-label={`Reset nomor ${scheme.name}`}
                          disabled={busy}
                          onClick={() => void resetCounter(scheme)}
                        >
                          <RotateCcw className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Ubah skema penomoran"
                          aria-label={`Ubah ${scheme.name}`}
                          disabled={busy}
                          onClick={() => startEdit(scheme)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Hapus skema penomoran"
                          aria-label={`Hapus ${scheme.name}`}
                          disabled={busy}
                          onClick={() => void removeScheme(scheme)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <LetterNumberRegistry
        schemes={schemes}
        templates={templates}
        letterhead={letterhead}
        refreshTrigger={registryRefresh}
        onChanged={onLettersChanged}
      />
    </section>
  );
}
