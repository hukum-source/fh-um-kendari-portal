import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, LoaderCircle, Pencil, Plus, Send, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import type { getLecturerWorkspace } from "@/lib/lecturer.functions";
import {
  deleteLecturerProfile,
  reviewLecturerProfile,
  saveLecturerProfile,
} from "@/lib/lecturer.functions";
import { reviewStatusLabels, sortLecturersAlphabetically, type ReviewStatus } from "@/lib/lecturer";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { ProfilePhoto } from "@/components/profile-photo";
import { ownsLecturerPhoto } from "@/lib/lecturer-photo-path";
import { seedPrivateImageUrl } from "@/lib/private-image-cache";

type Workspace = Awaited<ReturnType<typeof getLecturerWorkspace>>;
type Profile = Workspace["profiles"][number];
type ProfileDraft = {
  id?: string;
  user_id: string;
  study_program_id: string;
  slug: string;
  full_name: string;
  academic_rank: string;
  expertise: string;
  nidn: string;
  biography: string;
  photo_url: string;
  scopus_url: string;
  google_scholar_url: string;
  sinta_url: string;
  orcid_url: string;
  is_active: boolean;
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function statusLabel(status: string) {
  return reviewStatusLabels[status as ReviewStatus] ?? status;
}

function toDraft(profile: Profile): ProfileDraft {
  return {
    id: profile.id,
    user_id: profile.user_id,
    study_program_id: profile.study_program_id ?? "",
    slug: profile.slug,
    full_name: profile.full_name,
    academic_rank: profile.academic_rank,
    expertise: profile.expertise,
    nidn: profile.nidn ?? "",
    biography: profile.biography,
    photo_url: profile.photo_url ?? "",
    scopus_url: profile.scopus_url ?? "",
    google_scholar_url: profile.google_scholar_url ?? "",
    sinta_url: profile.sinta_url ?? "",
    orcid_url: profile.orcid_url ?? "",
    is_active: profile.is_active,
  };
}

function blankDraft(account: Workspace["accounts"][number] | undefined): ProfileDraft {
  return {
    user_id: account?.user_id ?? "",
    study_program_id: "",
    slug: slugify(account?.display_name ?? ""),
    full_name: account?.display_name ?? "",
    academic_rank: "",
    expertise: "",
    nidn: account?.nidn ?? "",
    biography: "",
    photo_url: "",
    scopus_url: "",
    google_scholar_url: "",
    sinta_url: "",
    orcid_url: "",
    is_active: true,
  };
}

export function LecturerProfileManager({
  workspace,
  profiles,
  selectedId,
  onSelect,
  onProfilesChange,
}: {
  workspace: Workspace;
  profiles: Profile[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onProfilesChange: (profiles: Profile[]) => void;
}) {
  const reviewer = workspace.mode === "reviewer";
  const selected = profiles.find((profile) => profile.id === selectedId) ?? null;
  const profilePager = usePagination(profiles, 8);
  const availableAccounts = workspace.accounts.filter(
    (account) => !profiles.some((profile) => profile.user_id === account.user_id),
  );
  const [draft, setDraft] = useState<ProfileDraft | null>(
    selected ? toDraft(selected) : !reviewer ? blankDraft(workspace.accounts[0]) : null,
  );
  const [reviewNote, setReviewNote] = useState(selected?.review_note ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useSavingServerFn(saveLecturerProfile);
  const review = useSavingServerFn(reviewLecturerProfile);
  const remove = useSavingServerFn(deleteLecturerProfile);

  const selectedSnapshot = selected
    ? JSON.stringify([
        selected.id,
        selected.updated_at,
        selected.photo_url,
        selected.status,
        selected.review_note,
        selected.google_scholar_url,
      ])
    : "";
  const syncedSnapshotRef = useRef(selectedSnapshot);

  useEffect(() => {
    if (!selected) return;
    if (syncedSnapshotRef.current !== selectedSnapshot) {
      syncedSnapshotRef.current = selectedSnapshot;
      setDraft(toDraft(selected));
      setReviewNote(selected.review_note);
    }
  }, [selected, selectedSnapshot]);

  useEffect(() => {
    if (!photoFile || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      setLocalPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(photoFile);
    setLocalPreviewUrl(objectUrl);
    return () => {
      if (typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [photoFile]);

  function selectProfile(profile: Profile) {
    onSelect(profile.id);
    syncedSnapshotRef.current = JSON.stringify([
      profile.id,
      profile.updated_at,
      profile.photo_url,
      profile.status,
      profile.review_note,
      profile.google_scholar_url,
    ]);
    setDraft(toDraft(profile));
    setReviewNote(profile.review_note);
    setPhotoFile(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    setRemovePhoto(false);
    setMessage(null);
  }

  function startNew() {
    const account = availableAccounts[0] ?? workspace.accounts[0];
    onSelect(null);
    syncedSnapshotRef.current = "";
    setDraft(blankDraft(account));
    setReviewNote("");
    setPhotoFile(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
    setRemovePhoto(false);
    setMessage(null);
  }

  function update<K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  }

  async function submit(action: "draft" | "publish") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    let uploadedPath: string | null = null;
    try {
      const previousPath = draft.photo_url || null;
      let photoPath = removePhoto ? null : previousPath;
      if (photoFile) {
        const { prepareHdImage } = await import("@/lib/image-hd");
        const readyPhoto = await prepareHdImage(photoFile, {
          maxBytes: 450 * 1024,
          maxLongEdge: 1200,
        });
        const extension =
          readyPhoto.type === "image/png"
            ? "png"
            : readyPhoto.type === "image/webp"
              ? "webp"
              : "jpg";
        uploadedPath = `${draft.user_id}/${crypto.randomUUID()}.${extension}`;
        const upload = await supabase.storage
          .from("lecturer-photos")
          .upload(uploadedPath, readyPhoto, { contentType: readyPhoto.type });
        if (upload.error) throw new Error("Foto profil belum dapat diunggah.");
        seedPrivateImageUrl("lecturer-photos", uploadedPath, readyPhoto);
        photoPath = uploadedPath;
      }
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          user_id: draft.user_id,
          study_program_id: draft.study_program_id || null,
          slug: draft.slug,
          full_name: draft.full_name,
          academic_rank: draft.academic_rank,
          expertise: draft.expertise,
          nidn: draft.nidn || null,
          biography: draft.biography,
          photo_url: photoPath,
          scopus_url: draft.scopus_url || null,
          google_scholar_url: draft.google_scholar_url || null,
          sinta_url: draft.sinta_url || null,
          orcid_url: draft.orcid_url || null,
          is_active: draft.is_active,
          action,
        },
      });
      if (
        previousPath &&
        ownsLecturerPhoto(previousPath, draft.user_id) &&
        (uploadedPath || removePhoto) &&
        previousPath !== uploadedPath
      )
        await supabase.storage.from("lecturer-photos").remove([previousPath]);
      onProfilesChange(
        sortLecturersAlphabetically([
          saved,
          ...profiles.filter((profile) => profile.id !== saved.id),
        ]),
      );
      onSelect(saved.id);
      setDraft(toDraft(saved));
      setPhotoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setRemovePhoto(false);
      setReviewNote("");
      setMessage(
        action === "publish"
          ? "Profil berhasil disimpan dan langsung diterbitkan ke direktori publik."
          : "Draf profil tersimpan.",
      );
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("lecturer-photos").remove([uploadedPath]);
      setMessage(error instanceof Error ? error.message : "Profil belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function submitReview(action: "publish" | "revise") {
    if (!selected) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await review({ data: { id: selected.id, action, note: reviewNote } });
      onProfilesChange(profiles.map((profile) => (profile.id === saved.id ? saved : profile)));
      setDraft(toDraft(saved));
      setReviewNote(saved.review_note);
      setMessage(
        action === "publish" ? "Profil dosen diterbitkan." : "Catatan revisi dikirim ke dosen.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peninjauan belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteProfile() {
    if (
      !selected ||
      !(await confirmAction(
        `Hapus profil ${selected.full_name} beserta seluruh entri akademiknya?`,
      ))
    )
      return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: selected.id } });
      const remaining = profiles.filter((profile) => profile.id !== selected.id);
      onProfilesChange(remaining);
      onSelect(remaining[0]?.id ?? null);
      setDraft(null);
      setMessage("Profil dosen dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Profil belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`grid gap-8 ${reviewer ? "xl:grid-cols-[18rem_minmax(0,1fr)]" : ""}`}>
      {reviewer && (
        <aside>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-semibold">Direktori dosen</h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={availableAccounts.length === 0}
              onClick={startNew}
            >
              <Plus aria-hidden="true" /> Tambah
            </Button>
          </div>
          {profiles.length === 0 ? (
            <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
              Belum ada profil dosen. Tambahkan dari akun berperan Dosen.
            </p>
          ) : (
            <div className="divide-y border-y">
              {profilePager.pageItems.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => selectProfile(profile)}
                  className={`w-full px-3 py-3 text-left ${selectedId === profile.id ? "bg-accent" : "hover:bg-muted"}`}
                >
                  <span className="block font-medium text-foreground">{profile.full_name}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {statusLabel(profile.status)}
                  </span>
                </button>
              ))}
            </div>
          )}
          <PaginationBar {...profilePager} onPage={profilePager.setPage} label="profil dosen" />
          {availableAccounts.length === 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Semua akun dosen sudah memiliki profil.
            </p>
          )}
        </aside>
      )}

      <section aria-labelledby="lecturer-profile-form">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3
              id="lecturer-profile-form"
              className="flex items-center gap-2 text-lg font-semibold"
            >
              <UserRound aria-hidden="true" className="size-5 text-primary" /> Profil akademik
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {reviewer
                ? "Kelola publikasi atau catatan revisi profil dosen."
                : "Perubahan yang Anda simpan dan terbitkan langsung tampil di direktori publik tanpa menunggu persetujuan admin."}
            </p>
          </div>
          {selected && (
            <Badge variant={selected.status === "published" ? "default" : "outline"}>
              {statusLabel(selected.status)}
            </Badge>
          )}
        </div>
        {message && (
          <p
            role="status"
            className="mb-4 border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
          >
            {message}
          </p>
        )}
        {!draft ? (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-5 py-6 text-sm text-muted-foreground">
            Pilih profil atau tambahkan profil dosen untuk mulai mengisi data.
          </div>
        ) : (
          <div className="grid gap-5">
            {reviewer && !draft.id && (
              <div className="grid gap-2">
                <Label htmlFor="lecturer-account">Akun dosen</Label>
                <select
                  id="lecturer-account"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.user_id}
                  onChange={(event) => {
                    const account = workspace.accounts.find(
                      (item) => item.user_id === event.target.value,
                    );
                    setDraft(blankDraft(account));
                  }}
                  required
                >
                  {availableAccounts.map((account) => (
                    <option key={account.user_id} value={account.user_id}>
                      {account.display_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="lecturer-name">Nama dan gelar</Label>
                <Input
                  id="lecturer-name"
                  value={draft.full_name}
                  maxLength={160}
                  onChange={(event) =>
                    setDraft((current) =>
                      current
                        ? {
                            ...current,
                            full_name: event.target.value,
                            slug: current.id ? current.slug : slugify(event.target.value),
                          }
                        : current,
                    )
                  }
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="lecturer-slug">Alamat profil</Label>
                <Input
                  id="lecturer-slug"
                  value={draft.slug}
                  maxLength={120}
                  onChange={(event) => update("slug", slugify(event.target.value))}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  /dosen/{draft.slug || "alamat-profil"}
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="lecturer-program">Program studi</Label>
                <select
                  id="lecturer-program"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.study_program_id}
                  onChange={(event) => update("study_program_id", event.target.value)}
                >
                  <option value="">Belum ditentukan</option>
                  {workspace.programs.map((program) => (
                    <option key={program.id} value={program.id}>
                      {program.degree} {program.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="lecturer-rank">Jabatan akademik</Label>
                <Input
                  id="lecturer-rank"
                  value={draft.academic_rank}
                  maxLength={160}
                  onChange={(event) => update("academic_rank", event.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="lecturer-nidn">NIDN</Label>
                <Input
                  id="lecturer-nidn"
                  value={draft.nidn}
                  maxLength={40}
                  onChange={(event) => update("nidn", event.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="lecturer-photo">Unggah foto profil</Label>
                <Input
                  ref={photoInputRef}
                  id="lecturer-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    setPhotoFile(event.target.files?.[0] ?? null);
                    setRemovePhoto(false);
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  JPG, PNG, atau WebP (Full HD otomatis dioptimalkan jika &gt; 5 MB).
                </p>
                {photoFile && (
                  <p className="text-xs text-muted-foreground">Foto dipilih: {photoFile.name}</p>
                )}
              </div>
            </div>
            {(localPreviewUrl || (draft.photo_url && !removePhoto)) && (
              <div className="flex flex-wrap items-center gap-3">
                <ProfilePhoto
                  src={localPreviewUrl || draft.photo_url}
                  alt="Pratinjau foto profil"
                  className="size-28 rounded-md border object-cover"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPhotoFile(null);
                    if (photoInputRef.current) photoInputRef.current.value = "";
                    if (draft.photo_url) setRemovePhoto(true);
                  }}
                >
                  <Trash2 aria-hidden="true" />{" "}
                  {photoFile && !draft.photo_url ? "Batalkan foto" : "Hapus foto"}
                </Button>
              </div>
            )}
            {removePhoto && (
              <p className="text-sm text-muted-foreground">
                Foto akan dihapus saat profil disimpan.
              </p>
            )}
            <div className="grid gap-2">
              <Label htmlFor="lecturer-expertise">Bidang keahlian</Label>
              <Input
                id="lecturer-expertise"
                value={draft.expertise}
                maxLength={500}
                onChange={(event) => update("expertise", event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lecturer-bio">Biografi singkat</Label>
              <Textarea
                id="lecturer-bio"
                rows={5}
                value={draft.biography}
                maxLength={10000}
                onChange={(event) => update("biography", event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["scopus_url", "Scopus"],
                  ["google_scholar_url", "Google Scholar"],
                  ["sinta_url", "SINTA"],
                  ["orcid_url", "ORCID"],
                ] as const
              ).map(([key, label]) => (
                <div className="grid gap-2" key={key}>
                  <Label htmlFor={`lecturer-${key}`}>URL {label}</Label>
                  <Input
                    id={`lecturer-${key}`}
                    type="url"
                    value={draft[key]}
                    onChange={(event) => update(key, event.target.value)}
                  />
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.is_active}
                onChange={(event) => update("is_active", event.target.checked)}
              />{" "}
              Dosen aktif dalam direktori
            </label>
            {selected?.review_note && (
              <div className="border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm">
                <span className="font-medium">Catatan peninjau:</span> {selected.review_note}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={saving || !draft.full_name.trim() || !draft.slug || !draft.user_id}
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
                disabled={saving || !draft.full_name.trim() || !draft.slug || !draft.user_id}
                onClick={() => void submit("draft")}
              >
                <Check aria-hidden="true" /> Simpan draf
              </Button>
              {selected?.status === "published" && (
                <Button asChild type="button" variant="ghost">
                  <Link to="/dosen/$slug" params={{ slug: selected.slug }}>
                    Lihat profil publik
                  </Link>
                </Button>
              )}
            </div>
            {reviewer && selected && (
              <div className="mt-3 grid gap-3 border-t pt-5">
                <Label htmlFor="profile-review-note">Catatan peninjau</Label>
                <Textarea
                  id="profile-review-note"
                  value={reviewNote}
                  onChange={(event) => setReviewNote(event.target.value)}
                  maxLength={2000}
                  placeholder="Wajib diisi saat meminta revisi"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void submitReview("publish")}
                  >
                    <Check aria-hidden="true" /> Terbitkan profil
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving || !reviewNote.trim()}
                    onClick={() => void submitReview("revise")}
                  >
                    <Pencil aria-hidden="true" /> Perlu revisi
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => void deleteProfile()}
                  >
                    <Trash2 aria-hidden="true" /> Hapus profil
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
