import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { useState, type FormEvent } from "react";
import { Check, LoaderCircle, UserRound, Camera } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateMyProfile } from "@/lib/dashboard.functions";
import { supabase } from "@/integrations/supabase/client";
import type { getDashboardState } from "@/lib/dashboard.functions";

type DashboardState = Awaited<ReturnType<typeof getDashboardState>>;

export function ProfileEditor({ profile, userId, studyPrograms }: { profile: DashboardState["profile"]; userId: string; studyPrograms: DashboardState["studyPrograms"] }) {
  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [username, setUsername] = useState(profile?.username ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [studyProgramId, setStudyProgramId] = useState(profile?.study_program_id ?? "");
  const [photoUrl, setPhotoUrl] = useState(profile?.photo_url ?? "");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveProfile = useSavingServerFn(updateMyProfile);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await saveProfile({
        data: {
          display_name: displayName.trim(),
          username: username.trim() || null,
          bio,
        },
      });
      setPhotoUrl(nextPhotoUrl ?? "");\n      setPhotoFile(null);\n      setMessage("Perubahan profil tersimpan.");
    } catch {
      setMessage("Profil belum dapat disimpan. Periksa foto, username, dan data lainnya.");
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
          <h2 id="profile-title" className="text-lg font-bold text-foreground">Profil akun</h2>
          <p className="text-sm text-muted-foreground">Informasi yang dapat Anda kelola sendiri.</p>
        </div>
      </div>

      <form className="grid max-w-2xl gap-5" onSubmit={(event) => void handleSubmit(event)}>
        <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-muted/30 p-4">
          {photoUrl ? <img src={photoUrl} alt="Foto profil" className="size-20 rounded-full border object-cover" /> : <span className="flex size-20 items-center justify-center rounded-full bg-muted text-muted-foreground"><UserRound className="size-8" /></span>}
          <div className="grid gap-2">
            <Label htmlFor="profile-photo">Foto profil</Label>
            <Input id="profile-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhotoFile(event.target.files?.[0] ?? null)} />
            <p className="text-xs text-muted-foreground">JPG, PNG, atau WebP. Maksimal 3 MB.</p>
            {photoFile && <p className="text-xs text-primary">{photoFile.name}</p>}
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="profile-display-name">Nama</Label>
          <Input
            id="profile-display-name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoComplete="name"
            maxLength={120}
            required
          />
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
          <Label htmlFor="profile-bio">Bio singkat</Label>
          <Textarea
            id="profile-bio"
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            rows={4}
            maxLength={500}
          />
        </div>
        {(profile?.nim || profile?.nidn) && (
          <div className="border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm">
            {profile?.nim && <p className="font-medium text-foreground">NIM: {profile.nim}</p>}\n            {profile?.nidn && <p className="font-medium text-foreground">NIDN: {profile.nidn}</p>}
            <p className="mt-1 text-muted-foreground">
              {profile.nim_verified ? "NIM telah diverifikasi." : "NIM menunggu verifikasi petugas."}
            </p>
          </div>
        )}
        {message && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            {message === "Perubahan profil tersimpan." && <Check aria-hidden="true" className="size-4 text-primary" />}
            {message}
          </p>
        )}
        <div>
          <Button type="submit" disabled={saving} className="portal-gradient text-primary-foreground">
            {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
            Simpan profil
          </Button>
        </div>
      </form>
    </section>
  );
}