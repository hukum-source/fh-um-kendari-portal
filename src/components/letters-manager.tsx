import { useEffect, useMemo, useState } from "react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  FilePlus2,
  Hash,
  Pencil,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction } from "@/components/confirm-dialog";
import { LetterTemplates, type LetterTemplate } from "@/components/letter-templates";
import { OutgoingNumberingManager } from "@/components/outgoing-numbering-manager";
import { supabase } from "@/integrations/supabase/client";
import { fillTemplate } from "@/lib/letter-template";
import {
  buildDocumentChrome,
  detectDocxOrientation,
  documentFooterCss,
  letterheadCss,
  pageMarginCss,
  pageSizeCss,
  reportLetterheadCss,
  resolveLetterheadForOrientation,
  type Letterhead,
  type PageOrientation,
} from "@/lib/letterhead";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import {
  deleteLetter,
  listLetterTemplates,
  listLetters,
  listOutgoingNumberingSchemes,
  listRegisteredLetterNumbers,
  saveLetter,
  setOutgoingSchemeStartNumber,
  type RegisteredLetterNumberRow,
} from "@/lib/letters.functions";
import {
  DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  effectiveNextNumber,
  previewNextOutgoingNumber,
  UMK_ECHELON_OPTIONS,
  UMK_PROBLEM_CODES,
  type ConfiguredTemplateField,
  type OutgoingNumberingScheme,
} from "@/lib/outgoing-letter-config";
import {
  buildPrintableOutgoingLetterHtml,
  buildTemplateFillContext,
  buildVerificationUrl,
  generateQrDataUrl,
  generateQrSvg,
  printHtmlDocument,
} from "@/lib/outgoing-letter-document";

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

type LetterForm = Omit<Letter, "id" | "code" | "issued_at" | "created_at"> & {
  numbering_mode: "manual" | "automatic";
  letter_number_edited: boolean;
  numbering_scheme_id: string | null;
  numbering_problem_code: string;
  numbering_echelon_code: string;
};

const blankForm: LetterForm = {
  letter_number: "",
  letter_type: "",
  subject: "",
  direction: "incoming",
  numbering_mode: "manual",
  letter_number_edited: false,
  numbering_scheme_id: null,
  numbering_problem_code: "A",
  numbering_echelon_code: "1",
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

const normalizeCompare = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");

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

export function LettersManager({
  initialData,
  mode = "all",
  onNavigateSection,
}: {
  initialData: InitialData;
  mode?: "all" | "compose" | "numbering" | undefined;
  onNavigateSection?: ((section: "letters" | "letter-numbering") => void) | undefined;
}) {
  const [letters, setLetters] = useState(initialData.letters as Letter[]);
  const [events, setEvents] = useState(initialData.events as LetterEvent[]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<LetterForm>(blankForm);
  const [search, setSearch] = useState("");
  const [directionFilter, setDirectionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [lastSavedOutgoing, setLastSavedOutgoing] = useState<Letter | null>(null);

  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [numberingSchemes, setNumberingSchemes] = useState<OutgoingNumberingScheme[]>(
    DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  );
  const [registeredNumbers, setRegisteredNumbers] = useState<RegisteredLetterNumberRow[]>([]);
  const [startNumberInput, setStartNumberInput] = useState("1");
  const [applyingStartNumber, setApplyingStartNumber] = useState(false);
  const [startNumberMessage, setStartNumberMessage] = useState("");
  const [letterhead, setLetterhead] = useState<Letterhead | null>(null);
  const [registryVersion, setRegistryVersion] = useState(0);

  const [previewState, setPreviewState] = useState<{
    letter: Letter;
    html: string;
    orientation: PageOrientation;
    templateFields: ConfiguredTemplateField[];
    qrSvg: string;
    origin: string;
    letterhead: Letterhead | null;
  } | null>(null);
  const [qrDialogState, setQrDialogState] = useState<{
    letter: Letter;
    url: string;
    svg: string;
    dataUrl: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const reloadLetters = useServerFn(listLetters);
  const loadTemplates = useServerFn(listLetterTemplates);
  const loadSchemes = useServerFn(listOutgoingNumberingSchemes);
  const loadRegisteredNumbers = useServerFn(listRegisteredLetterNumbers);
  const loadKop = useServerFn(getPrintableLetterhead);

  function refreshRegisteredNumbers() {
    void loadRegisteredNumbers()
      .then((r) => {
        if (r?.entries) setRegisteredNumbers(r.entries);
      })
      .catch(() => undefined);
  }

  function handleRegistryChanged() {
    void reloadLetters()
      .then((r) => {
        if (r && "letters" in r) {
          setLetters(r.letters as Letter[]);
          setEvents((r.events ?? []) as LetterEvent[]);
        }
      })
      .catch(() => undefined);
    void loadSchemes()
      .then((r) => {
        if (r?.schemes?.length > 0) setNumberingSchemes(r.schemes);
      })
      .catch(() => undefined);
    refreshRegisteredNumbers();
  }

  useEffect(() => {
    loadTemplates()
      .then((r) => setTemplates(r.templates as LetterTemplate[]))
      .catch(() => undefined);
    loadSchemes()
      .then((r) => {
        if (r.schemes.length > 0) setNumberingSchemes(r.schemes);
      })
      .catch(() => undefined);
    loadRegisteredNumbers()
      .then((r) => {
        if (r?.entries) setRegisteredNumbers(r.entries);
      })
      .catch(() => undefined);
    loadKop()
      .then((r) => setLetterhead(r.letterhead))
      .catch(() => undefined);
  }, [loadTemplates, loadSchemes, loadRegisteredNumbers, loadKop]);

  const activeSchemes = useMemo(
    () => numberingSchemes.filter((s) => s.is_active),
    [numberingSchemes],
  );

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
  const activeTemplate = templates.find((t) => t.id === form.template_id) ?? null;
  const activeTemplateFields: ConfiguredTemplateField[] = useMemo(
    () => (activeTemplate?.fields ?? []).filter((f) => f.enabled !== false),
    [activeTemplate],
  );

  const selectedScheme = useMemo(
    () => activeSchemes.find((s) => s.id === form.numbering_scheme_id) ?? null,
    [activeSchemes, form.numbering_scheme_id],
  );
  const autoNumberPreview = selectedScheme
    ? previewNextOutgoingNumber(selectedScheme, new Date(), {
        problem_code: form.numbering_problem_code,
        echelon_code: form.numbering_echelon_code,
      })
    : "";

  useEffect(() => {
    if (selectedScheme) {
      setStartNumberInput(String(effectiveNextNumber(selectedScheme)));
      setStartNumberMessage("");
    }
  }, [selectedScheme]);

  const activeLetterNumberValue =
    form.direction === "outgoing" &&
    form.numbering_mode === "automatic" &&
    !form.letter_number_edited
      ? autoNumberPreview
      : form.letter_number;

  const duplicateNumberInfo = useMemo(() => {
    const shouldCheck =
      form.direction === "incoming" ||
      form.numbering_mode === "manual" ||
      form.letter_number_edited;
    if (!shouldCheck) return null;

    const normNum = normalizeCompare(activeLetterNumberValue);
    if (!normNum) return null;

    const normType = normalizeCompare(form.letter_type);
    const candidates: Array<{
      id: string;
      direction: "incoming" | "outgoing";
      letter_number: string;
      letter_type: string;
      subject: string;
      source: "admin" | "student";
    }> = [];
    const seenAdminIds = new Set<string>();

    for (const l of letters) {
      if (editingId && l.id === editingId) continue;
      seenAdminIds.add(l.id);
      candidates.push({
        id: l.id,
        direction: l.direction,
        letter_number: l.letter_number,
        letter_type: l.letter_type,
        subject: l.subject,
        source: "admin",
      });
    }

    if (form.direction === "outgoing") {
      for (const r of registeredNumbers) {
        if (r.source === "admin" && (seenAdminIds.has(r.id) || (editingId && r.id === editingId))) {
          continue;
        }
        candidates.push({
          id: r.id,
          direction: "outgoing",
          letter_number: r.letter_number,
          letter_type: r.letter_type,
          subject: r.subject,
          source: r.source,
        });
      }
    }

    const matchingDirectionAndNumber = candidates.filter(
      (item) =>
        item.direction === form.direction && normalizeCompare(item.letter_number) === normNum,
    );
    if (matchingDirectionAndNumber.length === 0) return null;

    const sameTypeMatch = normType
      ? matchingDirectionAndNumber.find((item) => normalizeCompare(item.letter_type) === normType)
      : undefined;

    if (sameTypeMatch) {
      return {
        sameType: true,
        entry: sameTypeMatch,
        message: `Nomor surat "${activeLetterNumberValue.trim()}" telah terpakai pada jenis surat yang sama (${sameTypeMatch.letter_type}${sameTypeMatch.subject ? ` — ${sameTypeMatch.subject}` : ""}).`,
      };
    }

    if (form.direction === "outgoing") {
      const otherMatch = matchingDirectionAndNumber[0]!;
      return {
        sameType: false,
        entry: otherMatch,
        message: `Nomor surat "${activeLetterNumberValue.trim()}" telah terpakai pada surat keluar lain (${otherMatch.letter_type}${otherMatch.subject ? ` — ${otherMatch.subject}` : ""}).`,
      };
    }

    return null;
  }, [
    activeLetterNumberValue,
    editingId,
    form.direction,
    form.letter_number_edited,
    form.letter_type,
    form.numbering_mode,
    letters,
    registeredNumbers,
  ]);

  async function ensureLetterhead(): Promise<Letterhead | null> {
    if (letterhead) return letterhead;
    try {
      const res = await loadKop();
      setLetterhead(res.letterhead);
      return res.letterhead;
    } catch {
      return null;
    }
  }

  async function openReadyToSignPreview(letter: Letter) {
    try {
      const kop = await ensureLetterhead();
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const url = buildVerificationUrl(origin, letter.code);
      const qrSvg = await generateQrSvg(url, 120);
      const tpl = templates.find((x) => x.id === letter.template_id);
      let orientation: PageOrientation = "portrait";
      if (tpl?.file_path) {
        try {
          const dl = await supabase.storage.from("letter-templates").download(tpl.file_path);
          if (dl && !dl.error && dl.data) {
            orientation = detectDocxOrientation(await dl.data.arrayBuffer());
          }
        } catch {
          orientation = "portrait";
        }
      }
      const templateFields = tpl?.fields ?? [];
      const html = buildPrintableOutgoingLetterHtml({
        letter,
        templateFields,
        letterhead: kop,
        origin,
        qrSvg,
        orientation,
      });
      setPreviewState({
        letter,
        html,
        orientation,
        templateFields,
        qrSvg,
        origin,
        letterhead: kop,
      });
    } catch {
      setMessage("Pratinjau surat siap tanda tangan belum dapat dibuat.");
    }
  }

  const [qrOrientation, setQrOrientation] = useState<PageOrientation>("portrait");

  async function openQrDialog(letter: Letter) {
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const url = buildVerificationUrl(origin, letter.code);
      const [svg, dataUrl] = await Promise.all([
        generateQrSvg(url, 220),
        generateQrDataUrl(url, 220),
      ]);
      setCopiedUrl(false);
      setQrOrientation("portrait");
      setQrDialogState({ letter, url, svg, dataUrl });
    } catch {
      setMessage("Barcode QR verifikasi belum dapat dibuat.");
    }
  }

  async function printQrCard() {
    if (!qrDialogState) return;
    const { letter, url, svg } = qrDialogState;
    const kop = await ensureLetterhead();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const chrome = buildDocumentChrome(kop, origin, qrOrientation);
    const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Barcode Verifikasi ${esc(letter.letter_number)}</title><style>@page{size:${pageSizeCss("A4", qrOrientation)};${pageMarginCss}}body{font:11pt Arial,sans-serif;text-align:center;margin:0;padding:12px 18px 2cm;color:#111;background:#fff}${letterheadCss}${documentFooterCss}${reportLetterheadCss(qrOrientation)}svg{width:220px;height:220px;margin:8px auto}small{word-break:break-all;color:#555;display:block;margin-top:8px}@media print{html,body{height:auto;min-height:0}body{padding:0 0 1.2cm}}</style></head><body>${chrome.headHtml}<main><p><b>${esc(letter.letter_number)}</b><br>${esc(letter.subject)}</p>${svg}<p>Pindai barcode ini untuk memverifikasi keaslian surat</p><small>Kode: ${esc(letter.code)}</small><small>${esc(url)}</small></main>${chrome.footerHtml}</body></html>`;
    printHtmlDocument(html);
  }

  async function copyVerificationUrl() {
    if (!qrDialogState) return;
    try {
      await navigator.clipboard.writeText(qrDialogState.url);
      setCopiedUrl(true);
    } catch {
      setMessage("Salin tautan secara manual dari kotak dialog QR.");
    }
  }

  async function downloadDocx(letter: Letter) {
    const t = templates.find((x) => x.id === letter.template_id);
    if (!t) {
      setMessage("Template surat ini sudah tidak tersedia.");
      return;
    }
    try {
      const { data, error } = await supabase.storage.from("letter-templates").download(t.file_path);
      if (error || !data) throw new Error();
      const buf = await data.arrayBuffer();
      const orientation = detectDocxOrientation(buf);
      const kop = await ensureLetterhead();
      const resolvedKop = kop ? resolveLetterheadForOrientation(kop, orientation) : null;
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const kopDefaults: Record<string, string> = resolvedKop
        ? {
            kop_line1: resolvedKop.line1,
            kop_line2: resolvedKop.line2,
            kop_line3: resolvedKop.line3,
            kop_address: resolvedKop.address,
            kop_contact: resolvedKop.contact,
          }
        : {};
      const blob = fillTemplate(buf, {
        ...kopDefaults,
        ...buildTemplateFillContext(letter, origin),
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
    setStartNumberMessage("");
  }

  function edit(letter: Letter) {
    setEditingId(letter.id);
    const tpl = letter.template_id ? templates.find((t) => t.id === letter.template_id) : undefined;
    const matchedScheme =
      letter.direction === "outgoing"
        ? (activeSchemes.find((s) => s.id === tpl?.meta?.numbering_scheme_id) ??
          activeSchemes.find(
            (s) => normalizeCompare(s.letter_type) === normalizeCompare(letter.letter_type),
          ) ??
          null)
        : null;

    setForm({
      letter_number: letter.letter_number,
      letter_type: letter.letter_type,
      subject: letter.subject,
      direction: letter.direction,
      numbering_mode: letter.direction === "outgoing" && matchedScheme ? "automatic" : "manual",
      letter_number_edited: true,
      numbering_scheme_id: matchedScheme?.id ?? null,
      numbering_problem_code: matchedScheme?.problem_code ?? "A",
      numbering_echelon_code: matchedScheme?.echelon_code ?? "1",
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
    setStartNumberMessage("");
  }

  function update<K extends keyof LetterForm>(key: K, value: LetterForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function handleDirectionChange(nextDirection: LetterForm["direction"]) {
    setForm((current) => {
      if (nextDirection === "outgoing") {
        const defaultScheme =
          activeSchemes.find((s) => s.id === current.numbering_scheme_id) ??
          activeSchemes[0] ??
          null;
        return {
          ...current,
          direction: "outgoing",
          status: !editingId && current.status === "received" ? "issued" : current.status,
          numbering_mode: !editingId && defaultScheme ? "automatic" : current.numbering_mode,
          letter_number_edited: editingId ? current.letter_number_edited : false,
          numbering_scheme_id:
            !editingId && !current.numbering_scheme_id
              ? (defaultScheme?.id ?? null)
              : current.numbering_scheme_id,
          numbering_problem_code:
            !editingId && !current.numbering_scheme_id
              ? (defaultScheme?.problem_code ?? "A")
              : current.numbering_problem_code,
          numbering_echelon_code:
            !editingId && !current.numbering_scheme_id
              ? (defaultScheme?.echelon_code ?? "1")
              : current.numbering_echelon_code,
          letter_type:
            !current.letter_type.trim() && defaultScheme
              ? defaultScheme.letter_type
              : current.letter_type,
        };
      }
      return {
        ...current,
        direction: "incoming",
        numbering_mode: "manual",
        letter_number_edited: false,
        numbering_scheme_id: null,
        status: !editingId && current.status === "issued" ? "received" : current.status,
      };
    });
  }

  function handleTemplateChange(templateId: string | null) {
    const tpl = templates.find((t) => t.id === templateId) ?? null;
    setForm((current) => {
      const prevTpl = templates.find((t) => t.id === current.template_id) ?? null;
      if (!tpl) {
        return { ...current, template_id: null };
      }
      const linkedScheme = tpl.meta?.numbering_scheme_id
        ? (activeSchemes.find((s) => s.id === tpl.meta?.numbering_scheme_id) ?? null)
        : null;
      const shouldAutoOutgoing =
        Boolean(linkedScheme) && (!editingId || current.direction === "outgoing");
      const nextDirection = shouldAutoOutgoing ? "outgoing" : current.direction;
      const nextStatus =
        nextDirection === "outgoing" && !editingId && current.status === "received"
          ? "issued"
          : current.status;
      const nextLetterType =
        tpl.meta?.letter_type?.trim() || linkedScheme?.letter_type || current.letter_type;
      const prevDefaultSubject = prevTpl?.meta?.default_subject ?? "";
      const prevDefaultSigner = prevTpl?.meta?.default_signer_name ?? "";
      const prevDefaultTitle = prevTpl?.meta?.default_signer_title ?? "";

      return {
        ...current,
        template_id: tpl.id,
        direction: nextDirection,
        status: nextStatus,
        letter_type: nextLetterType,
        numbering_mode:
          nextDirection === "outgoing" && linkedScheme ? "automatic" : current.numbering_mode,
        letter_number_edited: editingId ? current.letter_number_edited : false,
        numbering_scheme_id: linkedScheme?.id ?? current.numbering_scheme_id,
        numbering_problem_code: linkedScheme?.problem_code ?? current.numbering_problem_code,
        numbering_echelon_code: linkedScheme?.echelon_code ?? current.numbering_echelon_code,
        subject:
          !current.subject.trim() || current.subject === prevDefaultSubject
            ? (tpl.meta?.default_subject ?? "")
            : current.subject,
        signer_name:
          !current.signer_name.trim() || current.signer_name === prevDefaultSigner
            ? (tpl.meta?.default_signer_name ?? "")
            : current.signer_name,
        signer_title:
          !current.signer_title.trim() || current.signer_title === prevDefaultTitle
            ? (tpl.meta?.default_signer_title ?? "")
            : current.signer_title,
      };
    });
  }

  async function applyStartNumber() {
    if (!selectedScheme) return;
    const parsed = Math.trunc(Number(startNumberInput));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 999999) {
      setStartNumberMessage("Start nomor surat harus berupa angka minimal 1.");
      return;
    }
    setApplyingStartNumber(true);
    setStartNumberMessage("");
    try {
      const res = await setOutgoingSchemeStartNumber({
        data: { scheme_id: selectedScheme.id, start_number: parsed },
      });
      if (res?.schemes) {
        setNumberingSchemes(res.schemes);
      }
      setForm((current) => ({
        ...current,
        letter_number_edited: false,
        letter_number: "",
      }));
      const previewNext = res?.scheme
        ? previewNextOutgoingNumber(res.scheme, new Date(), {
            problem_code: form.numbering_problem_code,
            echelon_code: form.numbering_echelon_code,
          })
        : "";
      setStartNumberMessage(
        `Start nomor "${selectedScheme.name}" diatur ke urutan ${String(parsed).padStart(3, "0")}${previewNext ? ` (${previewNext})` : ""}.`,
      );
    } catch (error) {
      setStartNumberMessage(
        error instanceof Error ? error.message : "Start nomor surat belum dapat diterapkan.",
      );
    } finally {
      setApplyingStartNumber(false);
    }
  }

  async function save() {
    if (duplicateNumberInfo) {
      setMessage(duplicateNumberInfo.message);
      return;
    }
    for (const field of activeTemplateFields) {
      if (field.required && !(form.template_data[field.key] ?? "").trim()) {
        setMessage(`Kolom "${field.label}" pada template wajib diisi.`);
        return;
      }
    }

    setBusy(true);
    setMessage("");
    try {
      const payloadNumber =
        form.direction === "outgoing" &&
        form.numbering_mode === "automatic" &&
        !form.letter_number_edited
          ? ""
          : activeLetterNumberValue;

      const result = await saveLetter({
        data: {
          ...(editingId ? { id: editingId } : {}),
          ...form,
          letter_number: payloadNumber,
        },
      });
      const savedLetter = result.letter as Letter;
      setLetters((current) =>
        editingId
          ? current.map((item) => (item.id === editingId ? savedLetter : item))
          : [savedLetter, ...current],
      );
      setEvents((current) => [result.event as LetterEvent, ...current]);
      if (result.numberingSchemes) {
        setNumberingSchemes(result.numberingSchemes);
      }
      if (savedLetter.direction === "outgoing") {
        setLastSavedOutgoing(savedLetter);
      }
      setRegistryVersion((v) => v + 1);
      refreshRegisteredNumbers();
      setMessage(
        savedLetter.direction === "outgoing"
          ? `Surat keluar ${savedLetter.letter_number} tersimpan beserta barcode verifikasi publik dan siap diekspor untuk tanda tangan.`
          : "Data surat dan riwayat aktivitas berhasil disimpan.",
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
      if (lastSavedOutgoing?.id === id) setLastSavedOutgoing(null);
      setRegistryVersion((v) => v + 1);
      refreshRegisteredNumbers();
    } catch {
      setMessage("Surat belum dapat dihapus.");
    }
  }

  const isAutoMode = form.direction === "outgoing" && form.numbering_mode === "automatic";
  const saveDisabled =
    busy ||
    !form.letter_type.trim() ||
    !form.subject.trim() ||
    Boolean(duplicateNumberInfo) ||
    (isAutoMode && !form.letter_number_edited
      ? !form.numbering_scheme_id
      : !activeLetterNumberValue.trim());

  const showNumbering = mode === "all" || mode === "numbering";
  const showCompose = mode === "all" || mode === "compose";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">
            {mode === "numbering"
              ? "Pengaturan Penomoran & Template Surat"
              : mode === "compose"
                ? "Pembuatan Surat & Arsip Persuratan"
                : "Persuratan & Surat Keluar"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "numbering"
              ? "Kelola jenis penomoran surat keluar, koneksi ke template Word (.docx), dan register nomor surat."
              : mode === "compose"
                ? "Buat atau catat surat masuk dan keluar, isi kolom template Word, ekspor siap tanda tangan, dan barcode verifikasi publik."
                : "Manajemen penomoran surat keluar otomatis/manual, pengurai isian template Word, ekspor siap tanda tangan, dan barcode verifikasi publik."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === "compose" && onNavigateSection && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onNavigateSection("letter-numbering")}
            >
              <Hash className="size-4" />
              Pengaturan Penomoran Surat
            </Button>
          )}
          {mode === "numbering" && onNavigateSection && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onNavigateSection("letters")}
            >
              <FilePlus2 className="size-4" />
              Buka Pembuatan Surat
            </Button>
          )}
          {showCompose && (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              {letters.length} surat
            </span>
          )}
        </div>
      </div>

      {showNumbering && (
        <>
          <OutgoingNumberingManager
            schemes={numberingSchemes}
            onChange={setNumberingSchemes}
            templates={templates}
            onTemplatesChange={setTemplates}
            letterhead={letterhead}
            registryRefresh={registryVersion}
            onLettersChanged={handleRegistryChanged}
            defaultExpanded={mode === "numbering"}
          />

          <LetterTemplates
            templates={templates}
            numberingSchemes={numberingSchemes}
            onChange={setTemplates}
          />
        </>
      )}

      {showCompose && (
        <>
          <section className="min-w-0 overflow-hidden rounded-2xl border bg-card p-4 sm:p-6">
            <div className="mb-5 flex items-center gap-2">
              <FilePlus2 className="size-5 shrink-0 text-primary" />
              <h3 className="font-semibold">
                {editingId ? "Ubah data surat" : "Buat / catat surat"}
              </h3>
            </div>
            <div className="grid min-w-0 gap-5">
              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Arah surat
                  <select
                    value={form.direction}
                    onChange={(event) =>
                      handleDirectionChange(event.target.value as LetterForm["direction"])
                    }
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  >
                    <option value="incoming">Surat masuk</option>
                    <option value="outgoing">Surat keluar</option>
                  </select>
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Status
                  <select
                    value={form.status}
                    onChange={(event) =>
                      update("status", event.target.value as LetterForm["status"])
                    }
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  >
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                Template surat (menampilkan kolom input sesuai jenis template)
                <select
                  value={form.template_id ?? ""}
                  onChange={(event) => handleTemplateChange(event.target.value || null)}
                  className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                >
                  <option value="">Tanpa template</option>
                  {templates.map((t) => {
                    const linked = t.meta?.numbering_scheme_id
                      ? numberingSchemes.find((s) => s.id === t.meta?.numbering_scheme_id)
                      : undefined;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {linked
                          ? ` — Nomor: ${linked.name} (${linked.code})`
                          : t.meta?.letter_type
                            ? ` (${t.meta.letter_type})`
                            : ""}
                      </option>
                    );
                  })}
                </select>
              </label>

              {form.direction === "outgoing" && (
                <div className="min-w-0 space-y-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">Penomoran Surat Keluar</span>
                      {activeTemplate?.meta?.numbering_scheme_id &&
                        selectedScheme &&
                        activeTemplate.meta.numbering_scheme_id === selectedScheme.id && (
                          <span className="rounded-md border border-campus-gold/50 bg-campus-gold/20 px-2 py-0.5 text-[11px] font-medium text-foreground">
                            Mengikuti template: {selectedScheme.name}
                          </span>
                        )}
                    </div>
                    <div className="inline-flex shrink-0 rounded-lg border bg-background p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          const firstScheme = selectedScheme ?? activeSchemes[0] ?? null;
                          setForm((current) => ({
                            ...current,
                            numbering_mode: "automatic",
                            letter_number_edited: editingId ? current.letter_number_edited : false,
                            numbering_scheme_id: firstScheme?.id ?? null,
                            letter_type:
                              !current.letter_type.trim() && firstScheme
                                ? firstScheme.letter_type
                                : current.letter_type,
                          }));
                        }}
                        className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                          form.numbering_mode === "automatic"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Otomatis
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            numbering_mode: "manual",
                            letter_number:
                              current.letter_number.trim() ||
                              autoNumberPreview ||
                              current.letter_number,
                          }))
                        }
                        className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                          form.numbering_mode === "manual"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Manual
                      </button>
                    </div>
                  </div>

                  {form.numbering_mode === "automatic" ? (
                    <div className="min-w-0 space-y-4">
                      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
                        <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                          Jenis penomoran surat keluar
                          <select
                            value={form.numbering_scheme_id ?? ""}
                            onChange={(event) => {
                              const schemeId = event.target.value || null;
                              const scheme = activeSchemes.find((s) => s.id === schemeId);
                              setForm((current) => ({
                                ...current,
                                numbering_scheme_id: schemeId,
                                letter_number_edited: false,
                                letter_number: "",
                                numbering_problem_code:
                                  scheme?.problem_code ?? current.numbering_problem_code,
                                numbering_echelon_code:
                                  scheme?.echelon_code ?? current.numbering_echelon_code,
                                letter_type: scheme?.letter_type ?? current.letter_type,
                              }));
                            }}
                            className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                          >
                            <option value="">
                              {activeSchemes.length > 0
                                ? "Pilih jenis penomoran…"
                                : "Belum ada skema aktif"}
                            </option>
                            {numberingSchemes.map((s) => (
                              <option key={s.id} value={s.id} disabled={!s.is_active}>
                                {s.name} ({s.is_active ? previewNextOutgoingNumber(s) : "Nonaktif"})
                              </option>
                            ))}
                          </select>
                          <div className="flex min-w-0 items-center gap-1.5 text-xs font-normal text-primary">
                            <Sparkles className="size-3.5 shrink-0" />
                            <span className="truncate font-mono font-medium tabular-nums">
                              {autoNumberPreview || "Pilih jenis penomoran terlebih dahulu"}
                            </span>
                          </div>
                        </label>

                        <div className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label htmlFor="compose-auto-letter-number" className="font-medium">
                              Nomor surat
                            </label>
                            {form.letter_number_edited && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((current) => ({
                                    ...current,
                                    letter_number_edited: false,
                                    letter_number: "",
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                              >
                                <RotateCcw className="size-3" />
                                Gunakan nomor otomatis
                              </button>
                            )}
                          </div>
                          <input
                            id="compose-auto-letter-number"
                            value={activeLetterNumberValue}
                            onChange={(event) =>
                              setForm((current) => ({
                                ...current,
                                letter_number: event.target.value,
                                letter_number_edited: true,
                              }))
                            }
                            maxLength={120}
                            aria-invalid={duplicateNumberInfo ? "true" : undefined}
                            placeholder="Otomatis dari skema atau ketik untuk edit langsung"
                            className={`h-10 w-full min-w-0 rounded-md border px-3 font-mono text-sm transition-colors ${
                              duplicateNumberInfo
                                ? "border-destructive bg-destructive/5 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
                                : "bg-background font-semibold text-foreground"
                            }`}
                          />
                          {duplicateNumberInfo ? (
                            <p
                              role="alert"
                              className="flex items-start gap-1.5 text-xs font-medium text-destructive"
                            >
                              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                              <span>{duplicateNumberInfo.message}</span>
                            </p>
                          ) : (
                            <span className="text-xs font-normal text-muted-foreground">
                              {form.letter_number_edited
                                ? "Nomor disesuaikan langsung (mode penomoran tetap Otomatis)."
                                : "Nomor terisi otomatis dan dapat langsung diedit tanpa mengubah mode."}
                            </span>
                          )}
                        </div>
                      </div>

                      {selectedScheme &&
                        (selectedScheme.pattern.includes("{MASALAH}") ||
                          selectedScheme.pattern.includes("{ESELON}") ||
                          selectedScheme.unit_code.includes("{ESELON}")) && (
                          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                            {selectedScheme.pattern.includes("{MASALAH}") && (
                              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                                Kode pokok masalah (A–O)
                                <select
                                  value={form.numbering_problem_code}
                                  onChange={(event) =>
                                    update("numbering_problem_code", event.target.value)
                                  }
                                  className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                                >
                                  {UMK_PROBLEM_CODES.map((item) => (
                                    <option key={item.code} value={item.code}>
                                      {item.code} — {item.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {(selectedScheme.pattern.includes("{ESELON}") ||
                              selectedScheme.unit_code.includes("{ESELON}")) && (
                              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                                Eselon pimpinan (0–3)
                                <select
                                  value={form.numbering_echelon_code}
                                  onChange={(event) =>
                                    update("numbering_echelon_code", event.target.value)
                                  }
                                  className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                                >
                                  {UMK_ECHELON_OPTIONS.map((item) => (
                                    <option key={item.code} value={item.code}>
                                      {item.code} — {item.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                          </div>
                        )}

                      {selectedScheme && (
                        <div className="min-w-0 space-y-2 rounded-lg border bg-background/85 p-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold">
                                Start Nomor Surat (Lanjutkan Surat Fisik)
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Atur angka mulai nomor urut apabila sudah ada surat terbit secara
                                fisik sebelum menggunakan portal ini.
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <label className="flex items-center gap-2 text-xs font-medium">
                                <span className="whitespace-nowrap">Mulai dari No.</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={999999}
                                  aria-label="Start nomor surat"
                                  value={startNumberInput}
                                  onChange={(event) => setStartNumberInput(event.target.value)}
                                  className="h-9 w-24 min-w-0 rounded-md border bg-background px-2.5 text-sm font-normal tabular-nums"
                                />
                              </label>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={applyingStartNumber}
                                onClick={() => void applyStartNumber()}
                              >
                                {applyingStartNumber ? "Menerapkan…" : "Terapkan Start No."}
                              </Button>
                            </div>
                          </div>
                          {startNumberMessage && (
                            <p role="status" className="text-xs font-medium text-primary">
                              {startNumberMessage}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid min-w-0 gap-1.5 text-sm font-medium">
                      <label htmlFor="compose-manual-letter-number" className="font-medium">
                        Nomor surat (manual)
                      </label>
                      <input
                        id="compose-manual-letter-number"
                        value={form.letter_number}
                        onChange={(event) => update("letter_number", event.target.value)}
                        maxLength={120}
                        aria-invalid={duplicateNumberInfo ? "true" : undefined}
                        className={`h-10 w-full min-w-0 rounded-md border px-3 font-normal transition-colors ${
                          duplicateNumberInfo
                            ? "border-destructive bg-destructive/5 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
                            : "bg-background"
                        }`}
                        placeholder="Masukkan nomor surat keluar secara manual"
                      />
                      {duplicateNumberInfo && (
                        <p
                          role="alert"
                          className="flex items-start gap-1.5 text-xs font-medium text-destructive"
                        >
                          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                          <span>{duplicateNumberInfo.message}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                {form.direction !== "outgoing" && (
                  <div className="grid min-w-0 content-start gap-1.5 text-sm font-medium sm:col-span-2">
                    <label htmlFor="compose-incoming-letter-number" className="font-medium">
                      Nomor surat
                    </label>
                    <input
                      id="compose-incoming-letter-number"
                      value={form.letter_number}
                      onChange={(event) => update("letter_number", event.target.value)}
                      maxLength={120}
                      aria-invalid={duplicateNumberInfo ? "true" : undefined}
                      className={`h-10 w-full min-w-0 rounded-md border px-3 font-normal transition-colors ${
                        duplicateNumberInfo
                          ? "border-destructive bg-destructive/5 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
                          : "bg-background"
                      }`}
                      placeholder="Nomor surat"
                    />
                    {duplicateNumberInfo && (
                      <p
                        role="alert"
                        className="flex items-start gap-1.5 text-xs font-medium text-destructive"
                      >
                        <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                        <span>{duplicateNumberInfo.message}</span>
                      </p>
                    )}
                  </div>
                )}
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Jenis surat
                  <input
                    value={form.letter_type}
                    onChange={(event) => update("letter_type", event.target.value)}
                    maxLength={120}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                    placeholder="Surat Keterangan, Tugas, Keputusan…"
                  />
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Perihal
                  <input
                    value={form.subject}
                    onChange={(event) => update("subject", event.target.value)}
                    maxLength={300}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                    placeholder="Perihal surat"
                  />
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  {form.direction === "incoming" ? "Pengirim" : "Penerima"}
                  <input
                    value={form.recipient_name}
                    onChange={(event) => update("recipient_name", event.target.value)}
                    maxLength={200}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  />
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Identitas / instansi
                  <input
                    value={form.recipient_identifier}
                    onChange={(event) => update("recipient_identifier", event.target.value)}
                    maxLength={60}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  />
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Nama penandatangan
                  <input
                    value={form.signer_name}
                    onChange={(event) => update("signer_name", event.target.value)}
                    maxLength={200}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  />
                </label>
                <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                  Jabatan penandatangan
                  <input
                    value={form.signer_title}
                    onChange={(event) => update("signer_title", event.target.value)}
                    maxLength={200}
                    className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  />
                </label>
              </div>

              {activeTemplate && activeTemplateFields.length > 0 && (
                <fieldset className="min-w-0 overflow-hidden rounded-xl border border-campus-gold/50 bg-campus-gold/5 p-4">
                  <legend className="px-1.5 text-sm font-semibold">
                    Kolom Input Data Template: {activeTemplate.name}
                  </legend>
                  <div className="mt-2 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                    {activeTemplateFields.map((f) => {
                      const value = form.template_data[f.key] ?? "";
                      const updateField = (nextValue: string) =>
                        update("template_data", {
                          ...form.template_data,
                          [f.key]: nextValue,
                        });

                      return (
                        <label
                          key={f.key}
                          className={`grid min-w-0 content-start gap-1.5 text-sm font-medium ${f.type === "textarea" ? "sm:col-span-2" : ""}`}
                        >
                          <span>
                            {f.label}
                            {f.required && <span className="ml-1 text-destructive">*</span>}
                          </span>
                          {f.type === "textarea" ? (
                            <Textarea
                              value={value}
                              rows={3}
                              maxLength={5000}
                              className="w-full min-w-0"
                              onChange={(e) => updateField(e.target.value)}
                            />
                          ) : f.type === "select" ? (
                            <select
                              value={value}
                              onChange={(e) => updateField(e.target.value)}
                              className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                            >
                              <option value="">Pilih {f.label}…</option>
                              {(f.options ?? []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={
                                f.type === "date" ? "date" : f.type === "number" ? "number" : "text"
                              }
                              value={value}
                              maxLength={5000}
                              onChange={(e) => updateField(e.target.value)}
                              className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                            />
                          )}
                          {f.helpText && (
                            <span className="text-xs font-normal text-muted-foreground">
                              {f.helpText}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                Ringkasan / isi surat
                <Textarea
                  value={form.body}
                  onChange={(event) => update("body", event.target.value)}
                  rows={4}
                  maxLength={20000}
                  className="w-full min-w-0"
                />
              </label>
              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                Catatan disposisi / tindak lanjut
                <Textarea
                  value={form.disposition_note}
                  onChange={(event) => update("disposition_note", event.target.value)}
                  rows={3}
                  maxLength={5000}
                  className="w-full min-w-0"
                  placeholder="Arahan tindak lanjut, unit tujuan, atau catatan petugas…"
                />
              </label>
              <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
                Tautan dokumen (opsional)
                <input
                  type="url"
                  value={form.document_url}
                  onChange={(event) => update("document_url", event.target.value)}
                  className="h-10 w-full min-w-0 rounded-md border bg-background px-3 font-normal"
                  placeholder="https://…"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={saveDisabled} onClick={() => void save()}>
                  {busy ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan surat"}
                </Button>
                {editingId && (
                  <Button type="button" variant="outline" onClick={resetForm}>
                    Batal
                  </Button>
                )}
              </div>
              {message && (
                <div role="status" className="space-y-2">
                  <p className="text-sm text-muted-foreground">{message}</p>
                  {lastSavedOutgoing && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void openReadyToSignPreview(lastSavedOutgoing)}
                      >
                        <Printer className="size-4" />
                        Pratinjau &amp; Ekspor Siap Tanda Tangan
                      </Button>
                      {lastSavedOutgoing.template_id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void downloadDocx(lastSavedOutgoing)}
                        >
                          <FileDown className="size-4" />
                          Unduh Word (.docx)
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void openQrDialog(lastSavedOutgoing)}
                      >
                        <QrCode className="size-4" />
                        Lihat Barcode Verifikasi
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="min-w-0 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <label className="relative min-w-0 flex-1 sm:min-w-48">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-9 w-full min-w-0 rounded-md border bg-background pl-9 pr-3 text-sm"
                  placeholder="Cari nomor, perihal, pengirim/penerima…"
                />
              </label>
              <select
                value={directionFilter}
                onChange={(event) => setDirectionFilter(event.target.value)}
                className="h-9 min-w-0 rounded-md border bg-background px-3 text-sm"
              >
                <option value="all">Semua arah</option>
                <option value="incoming">Surat masuk</option>
                <option value="outgoing">Surat keluar</option>
              </select>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="h-9 min-w-0 rounded-md border bg-background px-3 text-sm"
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
                  <article key={letter.id} className="min-w-0 rounded-xl border bg-card p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                            {letter.direction === "incoming" ? "Masuk" : "Keluar"}
                          </span>
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                            {statusLabels[letter.status] ?? letter.status}
                          </span>
                          {letter.direction === "outgoing" && letter.code && (
                            <span className="rounded-full border px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                              QR: {letter.code.slice(0, 8)}…
                            </span>
                          )}
                        </div>
                        <h4 className="mt-2 break-words font-semibold">{letter.subject}</h4>
                        <p className="mt-1 break-words text-xs text-muted-foreground">
                          <span className="font-mono">{letter.letter_number}</span> ·{" "}
                          {letter.letter_type} · {letter.recipient_name || "—"}
                        </p>
                        {letter.disposition_note && (
                          <p className="mt-2 break-words text-sm text-muted-foreground">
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
                      <div className="flex shrink-0 flex-wrap gap-1">
                        {letter.direction === "outgoing" && letter.code && (
                          <>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Ekspor surat siap tanda tangan"
                              title="Pratinjau & Ekspor surat siap tanda tangan (PDF/Cetak)"
                              onClick={() => void openReadyToSignPreview(letter)}
                            >
                              <Printer className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Barcode QR verifikasi"
                              title="Barcode QR verifikasi publik"
                              onClick={() => void openQrDialog(letter)}
                            >
                              <QrCode className="size-4" />
                            </Button>
                          </>
                        )}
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
        </>
      )}

      <Dialog
        open={previewState !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewState(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-4xl">
          {previewState && (
            <>
              <DialogHeader>
                <DialogTitle>Ekspor Surat Keluar Siap Tanda Tangan</DialogTitle>
                <DialogDescription>
                  {previewState.letter.letter_number} · {previewState.letter.subject}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Orientasi:</span>
                <Button
                  type="button"
                  size="sm"
                  variant={previewState.orientation === "portrait" ? "default" : "outline"}
                  onClick={() =>
                    setPreviewState((current) =>
                      current
                        ? {
                            ...current,
                            orientation: "portrait",
                            html: buildPrintableOutgoingLetterHtml({
                              letter: current.letter,
                              templateFields: current.templateFields,
                              letterhead: current.letterhead,
                              origin: current.origin,
                              qrSvg: current.qrSvg,
                              orientation: "portrait",
                            }),
                          }
                        : null,
                    )
                  }
                >
                  Portrait
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={previewState.orientation === "landscape" ? "default" : "outline"}
                  onClick={() =>
                    setPreviewState((current) =>
                      current
                        ? {
                            ...current,
                            orientation: "landscape",
                            html: buildPrintableOutgoingLetterHtml({
                              letter: current.letter,
                              templateFields: current.templateFields,
                              letterhead: current.letterhead,
                              origin: current.origin,
                              qrSvg: current.qrSvg,
                              orientation: "landscape",
                            }),
                          }
                        : null,
                    )
                  }
                >
                  Landscape
                </Button>
              </div>
              <iframe
                title={`Pratinjau ${previewState.letter.letter_number}`}
                srcDoc={previewState.html}
                sandbox="allow-same-origin"
                className="h-[62vh] w-full rounded-xl border bg-white"
              />
              <DialogFooter className="flex-wrap gap-2">
                {previewState.letter.template_id && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void downloadDocx(previewState.letter)}
                  >
                    <FileDown className="size-4" />
                    Unduh Word (.docx)
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => {
                    printHtmlDocument(previewState.html);
                  }}
                >
                  <Printer className="size-4" />
                  Cetak / Simpan PDF
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={qrDialogState !== null}
        onOpenChange={(open) => {
          if (!open) setQrDialogState(null);
        }}
      >
        <DialogContent className="portal-dialog sm:max-w-md">
          {qrDialogState && (
            <>
              <DialogHeader>
                <DialogTitle>Barcode Verifikasi Publik</DialogTitle>
                <DialogDescription>
                  {qrDialogState.letter.letter_number} · {qrDialogState.letter.subject}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col items-center gap-3 py-2 text-center">
                <div className="rounded-xl border bg-white p-3 shadow-xs">
                  <img
                    src={qrDialogState.dataUrl}
                    alt={`Barcode verifikasi surat ${qrDialogState.letter.letter_number}`}
                    decoding="async"
                    className="size-52"
                  />
                </div>
                <div className="w-full rounded-lg border bg-muted/40 p-2.5 text-xs">
                  <p className="font-mono font-semibold text-foreground">
                    Kode: {qrDialogState.letter.code}
                  </p>
                  <p className="mt-1 break-all text-muted-foreground">{qrDialogState.url}</p>
                </div>
                {qrDialogState.letter.status !== "issued" && (
                  <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
                    Status surat saat ini masih{" "}
                    <strong>{statusLabels[qrDialogState.letter.status]}</strong>. Ubah status ke{" "}
                    <strong>Diterbitkan</strong> agar tautan verifikasi publik menampilkan status
                    sah.
                  </p>
                )}
              </div>
              <DialogFooter className="flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Orientasi:</span>
                  <Button
                    type="button"
                    size="sm"
                    variant={qrOrientation === "portrait" ? "default" : "outline"}
                    onClick={() => setQrOrientation("portrait")}
                  >
                    Portrait
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={qrOrientation === "landscape" ? "default" : "outline"}
                    onClick={() => setQrOrientation("landscape")}
                  >
                    Landscape
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void copyVerificationUrl()}
                  >
                    {copiedUrl ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copiedUrl ? "Tautan disalin" : "Salin tautan"}
                  </Button>
                  <a
                    href={qrDialogState.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-muted"
                  >
                    <ExternalLink className="size-4" />
                    Buka verifikasi
                  </a>
                  <Button type="button" onClick={() => void printQrCard()}>
                    <Printer className="size-4" />
                    Cetak Barcode
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
