import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, LoaderCircle, UserRound, Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateMyProfile } from "@/lib/dashboard.functions";
import { deleteMyAccount } from "@/lib/accounts.functions";
import { confirmAction, promptInput } from "@/components/confirm-dialog";
import { useServerFn } from "@tanstack/react-start";
import { AccountSecurity } from "@/components/account-security";
import { ProfilePhoto } from "@/components/profile-photo";
import { supabase } from "@/integrations/supabase/client";
import type { getDashboardState } from "@/lib/dashboard.functions";
import { mergeDefaultStudyPrograms } from "@/lib/study-programs";

type DashboardState = Awaited<ReturnType<typeof getDashboardState>>;

export function ProfileEditor({
  profile,
  userId,
  role,
  studyPrograms,
}: {
  profile: DashboardState["profile"];
  userId: string;
  role?: DashboardState["role"];
  studyPrograms: DashboardState["studyPrograms"];
}) {
  const isStudent = role === "student";
  const programOptions = mergeDefaultStudyPrograms(studyPrograms);
  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [username, setUsername] = useState(profile?.username ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [studyProgramId, setStudyProgramId] = useState(profile?.study_program_id ?? "");
  const [semester, setSemester] = useState(profile?.semester ? String(profile.semester) : "");
  const [photoUrl, setPhotoUrl] = useState(profile?.photo_url ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveProfile = useSavingServerFn(updateMyProfile);
  const removeAccount = useServerFn(deleteMyAccount);
  const [deleting, setDeleting] = useState(false);

  const profileDisplayName = profile?.display_name ?? "";
  const profileUsername = profile?.username ?? "";
  const profileBio = profile?.bio ?? "";
  const profileStudyProgramId = profile?.study_program_id ?? "";
  const profileSemester = profile?.semester ? String(profile.semester) : "";
  const profilePhotoUrl = profile?.photo_url ?? "";

  useEffect(() => {
    setDisplayName(profileDisplayName);
    setUsername(profileUsername);
    setBio(profileBio);
    setStudyProgramId(profileStudyProgramId);
    setSemester(profileSemester);
    setPhotoUrl(profilePhotoUrl);
  }, [
    profileDisplayName,
    profileUsername,
    profileBio,
    profileStudyProgramId,
    profileSemester,
    profilePhotoUrl,
  ]);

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

  async function removePhoto() {
    if (!(await confirmAction("Hapus foto profil?", { confirmLabel: "Hapus foto" }))) return;
    setSaving(true);
    setMessage(null);
    try {
      await saveProfile({
        data: {
          ...(isStudent ? {} : { display_name: displayName.trim() }),
          username: username.trim() || null,
          bio,
          study_program_id: studyProgramId || null,
          ...(isStudent ? { semester: semester ? Number(semester) : null } : {}),
          photo_url: null,
        },
      });
      setPhotoUrl("");
      setPhotoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setMessage("Foto profil dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Foto belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  async function removeMyAccount() {
    const typed = await promptInput("Hapus akun dan profil Anda?", {
      description:
        "Tindakan ini permanen: Anda tidak dapat masuk lagi dengan akun ini. Ketik HAPUS untuk melanjutkan.",
      placeholder: "HAPUS",
    });
    if (typed === null) return;
    if (typed.trim() !== "HAPUS") {
      setMessage("Penghapusan dibatalkan karena konfirmasi tidak sesuai.");
      return;
    }
    setDeleting(true);
    setMessage(null);
    try {
      await removeAccount({ data: { confirm: "HAPUS" } });
      await supabase.auth.signOut();
      window.location.assign("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Akun belum dapat dihapus.");
      setDeleting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      let nextPhotoUrl = photoUrl || null;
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
        const path = `${userId}/avatar-${Date.now()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from("profile-photos")
          .upload(path, readyPhoto, {
            upsert: true,
            contentType: readyPhoto.type,
            cacheControl: "3600",
          });
        if (uploadError) throw new Error("Foto belum dapat diunggah.");
        nextPhotoUrl = supabase.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
      }
      await saveProfile({
        data: {
          ...(isStudent ? {} : { display_name: displayName.trim() }),
          username: username.trim() || null,
          bio,
          study_program_id: studyProgramId || null,
          ...(isStudent ? { semester: semester ? Number(semester) : null } : {}),
          photo_url: nextPhotoUrl,
        },
      });
      setPhotoUrl(nextPhotoUrl ?? "");
      setPhotoFile(null);
      if (photoInputRef.current) photoInputRef.current.value = "";
      setMessage("Perubahan profil tersimpan langsung tanpa perlu peninjauan.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Profil belum dapat disimpan. Periksa kembali data Anda.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="border-t pt-8" aria-labelledby="profile-title">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-sm bg-soft-red text-primary">
          <UserRound aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="profile-title" className="text-lg font-bold text-foreground">
            Pengaturan profil
          </h2>
          <p className="text-sm text-muted-foreground">
            {isStudent
              ? "Perubahan data diri (foto, username, program studi, semester, dan bio) langsung tersimpan tanpa peninjauan. Perubahan Nama lengkap dan NIM dilakukan oleh Admin atau Super Admin."
              : "Perbarui foto dan informasi akun Anda. Data identitas resmi dikelola oleh petugas."}
          </p>
        </div>
      </div>

      <form className="grid max-w-2xl gap-5" onSubmit={(event) => void handleSubmit(event)}>
        <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-muted/30 p-4">
          <ProfilePhoto
            src={localPreviewUrl || photoUrl}
            alt="Foto profil"
            className="size-20 rounded-full border object-cover"
          />
          <div className="grid min-w-0 flex-1 gap-2">
            <Label htmlFor="profile-photo">Foto profil</Label>
            <Input
              ref={photoInputRef}
              id="profile-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhotoFile(event.target.files?.[0] ?? null)}
            />
            <p className="text-xs text-muted-foreground">
              Format JPG, PNG, atau WebP (Full HD otomatis dioptimalkan jika &gt; 3 MB).
            </p>
            {photoFile && <p className="text-xs text-primary">{photoFile.name}</p>}
            {photoUrl && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="w-fit text-destructive"
                disabled={saving}
                onClick={() => void removePhoto()}
              >
                <Trash2 /> Hapus foto
              </Button>
            )}
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="profile-display-name">Nama lengkap</Label>
          <Input
            id="profile-display-name"
            value={displayName}
            onChange={(event) => {
              if (!isStudent) setDisplayName(event.target.value);
            }}
            autoComplete="name"
            maxLength={120}
            required={!isStudent}
            readOnly={isStudent}
            disabled={isStudent}
            aria-describedby={isStudent ? "display-name-lock-hint" : undefined}
            className={isStudent ? "cursor-not-allowed bg-muted text-muted-foreground" : undefined}
          />
          {isStudent && (
            <p id="display-name-lock-hint" className="text-xs text-muted-foreground">
              Nama lengkap mahasiswa hanya dapat diubah oleh Admin atau Super Admin.
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="profile-username">Username</Label>
          <Input
            id="profile-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            maxLength={40}
            pattern="[A-Za-z0-9._-]*"
            aria-describedby="username-hint"
          />
          <p id="username-hint" className="text-xs text-muted-foreground">
            Gunakan huruf, angka, titik, garis bawah, atau tanda hubung.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="profile-study-program">Program studi</Label>
          <select
            id="profile-study-program"
            value={studyProgramId}
            onChange={(event) => setStudyProgramId(event.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Pilih program studi</option>
            {programOptions.map((program) => (
              <option key={program.id} value={program.id}>
                {program.name} ({program.degree})
              </option>
            ))}
          </select>
        </div>
        {isStudent && (
          <div className="grid gap-2">
            <Label htmlFor="profile-semester">Semester</Label>
            <select
              id="profile-semester"
              value={semester}
              onChange={(event) => setSemester(event.target.value)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Pilih semester</option>
              {Array.from({ length: 14 }, (_, index) => index + 1).map((num) => (
                <option key={num} value={String(num)}>
                  Semester {num}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="profile-bio">Bio singkat</Label>
          <Textarea
            id="profile-bio"
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            rows={4}
            maxLength={500}
          />
          <p className="text-xs text-muted-foreground">Maksimal 500 karakter.</p>
        </div>
        {(isStudent || profile?.nim || profile?.nidn) && (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm">
            {(isStudent || profile?.nim) && (
              <p className="font-medium text-foreground">NIM: {profile?.nim || "Belum diisi"}</p>
            )}
            {profile?.nidn && <p className="font-medium text-foreground">NIDN: {profile.nidn}</p>}
            {profile?.nim && (
              <p className="mt-1 text-muted-foreground">
                {profile.nim_verified
                  ? "NIM telah diverifikasi."
                  : "NIM menunggu verifikasi petugas."}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {isStudent
                ? "Nama lengkap dan NIM hanya dapat diubah oleh Admin atau Super Admin."
                : "NIM/NIDN tidak dapat diubah dari halaman ini."}
            </p>
          </div>
        )}
        {message && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            {message.includes("tersimpan") && (
              <Check aria-hidden="true" className="size-4 text-primary" />
            )}
            {message}
          </p>
        )}
        <div>
          <Button
            type="submit"
            disabled={saving}
            className="portal-gradient text-primary-foreground"
          >
            {saving ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Camera aria-hidden="true" />
            )}
            Simpan perubahan
          </Button>
        </div>
      </form>
      <AccountSecurity />
      <div className="mt-8 max-w-2xl rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <h3 className="font-semibold text-destructive">Hapus profil & akun</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Menghapus akun, foto, dan data profil Anda secara permanen.
        </p>
        <Button
          type="button"
          variant="destructive"
          className="mt-3"
          disabled={deleting}
          onClick={() => void removeMyAccount()}
        >
          {deleting ? <LoaderCircle className="animate-spin" /> : <Trash2 />} Hapus akun saya
        </Button>
      </div>
    </section>
  );
}
