import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, LoaderCircle, Pencil, Save, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteAgenda, saveAgenda } from "@/lib/news-agenda.functions";
import { formatWitaDateTime, toWitaInputValue, witaInputToIso } from "@/lib/portal-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { ActionMenu } from "@/components/action-menu";

type AgendaRow = Tables<"agendas">;
type AgendaDraft = {
  id?: string;
  title: string;
  slug: string;
  description: string;
  location: string;
  starts_at: string;
  ends_at: string;
};

const blankAgenda = (): AgendaDraft => ({
  title: "",
  slug: "",
  description: "",
  location: "",
  starts_at: "",
  ends_at: "",
});

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "");
}

function toDraft(row: AgendaRow): AgendaDraft {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    location: row.location,
    starts_at: toWitaInputValue(row.starts_at),
    ends_at: toWitaInputValue(row.ends_at),
  };
}

export function AgendaManager({ initialAgendas }: { initialAgendas: AgendaRow[] }) {
  const [agendas, setAgendas] = useState(initialAgendas);
  const agendasFingerprint = useMemo(() => JSON.stringify(initialAgendas), [initialAgendas]);
  useEffect(() => {
    setAgendas(initialAgendas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agendasFingerprint]);
  const [draft, setDraft] = useState<AgendaDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useSavingServerFn(saveAgenda);
  const remove = useSavingServerFn(deleteAgenda);
  const pager = usePagination(agendas, 10);

  async function submit(status: "draft" | "published") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const startsAt = witaInputToIso(draft.starts_at);
      if (!startsAt) throw new Error("Waktu mulai wajib diisi.");
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          title: draft.title,
          slug: draft.slug,
          description: draft.description,
          location: draft.location,
          starts_at: startsAt,
          ends_at: witaInputToIso(draft.ends_at),
          status,
        },
      });
      setAgendas((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setDraft(toDraft(saved));
      setMessage(status === "published" ? "Agenda diterbitkan." : "Draf agenda tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Agenda belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeAgenda(row: AgendaRow) {
    if (!(await confirmAction(`Hapus agenda “${row.title}”?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      setAgendas((current) => current.filter((item) => item.id !== row.id));
      if (draft?.id === row.id) setDraft(null);
      setMessage("Agenda dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Agenda belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <div>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-semibold text-foreground">Daftar agenda</h3>
          <Button type="button" size="sm" disabled={saving} onClick={() => setDraft(blankAgenda())}>
            <CalendarPlus aria-hidden="true" /> Tambah agenda
          </Button>
        </div>
        {message && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {agendas.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
            Belum ada agenda tersimpan.
          </p>
        ) : (
          <div className="divide-y border-y">
            {pager.pageItems.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h4 className="font-semibold text-foreground">{row.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.status === "published" ? "Terbit" : "Draf"} ·{" "}
                    {formatWitaDateTime(row.starts_at)}
                  </p>
                  {row.location && (
                    <p className="mt-1 text-xs text-muted-foreground">{row.location}</p>
                  )}
                </div>
                <ActionMenu
                  label={row.title}
                  disabled={saving}
                  items={[
                    { label: "Edit", icon: Pencil, onSelect: () => setDraft(toDraft(row)) },
                    {
                      label: "Hapus",
                      icon: Trash2,
                      destructive: true,
                      onSelect: () => void removeAgenda(row),
                    },
                  ]}
                />
              </article>
            ))}
          </div>
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="agenda" />
      </div>

      {draft && (
        <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">
              {draft.id ? "Edit agenda" : "Agenda baru"}
            </h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Batal
            </Button>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="agenda-title">Judul agenda</Label>
              <Input
                id="agenda-title"
                value={draft.title}
                maxLength={200}
                onChange={(event) =>
                  setDraft(
                    (current) =>
                      current && {
                        ...current,
                        title: event.target.value,
                        slug: current.id ? current.slug : slugify(event.target.value),
                      },
                  )
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agenda-slug">Alamat agenda</Label>
              <Input
                id="agenda-slug"
                value={draft.slug}
                maxLength={120}
                onChange={(event) =>
                  setDraft(
                    (current) => current && { ...current, slug: slugify(event.target.value) },
                  )
                }
              />
              <p className="text-xs text-muted-foreground">
                /agenda/{draft.slug || "alamat-agenda"}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="agenda-starts">Mulai (WITA)</Label>
                <Input
                  id="agenda-starts"
                  type="datetime-local"
                  value={draft.starts_at}
                  onChange={(event) =>
                    setDraft((current) => current && { ...current, starts_at: event.target.value })
                  }
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="agenda-ends">Selesai (opsional)</Label>
                <Input
                  id="agenda-ends"
                  type="datetime-local"
                  value={draft.ends_at}
                  onChange={(event) =>
                    setDraft((current) => current && { ...current, ends_at: event.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agenda-location">Lokasi</Label>
              <Input
                id="agenda-location"
                value={draft.location}
                maxLength={300}
                onChange={(event) =>
                  setDraft((current) => current && { ...current, location: event.target.value })
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="agenda-description">Deskripsi</Label>
              <Textarea
                id="agenda-description"
                rows={8}
                value={draft.description}
                maxLength={50000}
                onChange={(event) =>
                  setDraft((current) => current && { ...current, description: event.target.value })
                }
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving || !draft.title.trim() || !draft.slug || !draft.starts_at}
                onClick={() => void submit("draft")}
              >
                {saving ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Save aria-hidden="true" />
                )}{" "}
                Simpan draf
              </Button>
              <Button
                type="button"
                disabled={saving || !draft.title.trim() || !draft.slug || !draft.starts_at}
                onClick={() => void submit("published")}
              >
                Terbitkan
              </Button>
              {draft.id && agendas.find((row) => row.id === draft.id)?.status === "published" && (
                <Button asChild type="button" variant="ghost">
                  <Link to="/agenda/$slug" params={{ slug: draft.slug }}>
                    Lihat agenda
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
