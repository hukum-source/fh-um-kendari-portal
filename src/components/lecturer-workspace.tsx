import { useEffect, useMemo, useState } from "react";
import type { getLecturerWorkspace, ScholarSyncInfo } from "@/lib/lecturer.functions";
import { LecturerProfileManager } from "@/components/lecturer-profile-manager";
import { AcademicEntryManager } from "@/components/academic-entry-manager";

type Workspace = Awaited<ReturnType<typeof getLecturerWorkspace>>;

export function LecturerWorkspace({ initialData }: { initialData: Workspace }) {
  const [profiles, setProfiles] = useState(initialData.profiles);
  const [entries, setEntries] = useState(initialData.entries);
  const [scholarSyncMap, setScholarSyncMap] = useState<Record<string, ScholarSyncInfo>>(
    initialData.scholarSyncByLecturerId,
  );
  const [selectedId, setSelectedId] = useState<string | null>(initialData.profiles[0]?.id ?? null);

  const profilesFingerprint = useMemo(
    () => JSON.stringify(initialData.profiles),
    [initialData.profiles],
  );
  const entriesFingerprint = useMemo(
    () => JSON.stringify(initialData.entries),
    [initialData.entries],
  );
  const syncFingerprint = useMemo(
    () => JSON.stringify(initialData.scholarSyncByLecturerId),
    [initialData.scholarSyncByLecturerId],
  );

  useEffect(() => {
    setProfiles(initialData.profiles);
    setSelectedId((current) =>
      current && initialData.profiles.some((profile) => profile.id === current)
        ? current
        : (initialData.profiles[0]?.id ?? null),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profilesFingerprint]);

  useEffect(() => {
    setEntries(initialData.entries);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriesFingerprint]);

  useEffect(() => {
    setScholarSyncMap(initialData.scholarSyncByLecturerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncFingerprint]);

  const selected = profiles.find((profile) => profile.id === selectedId) ?? null;
  const profileEntries = selected
    ? entries.filter((entry) => entry.lecturer_id === selected.id)
    : [];

  function updateProfileEntries(nextEntries: typeof profileEntries) {
    if (!selected) return;
    setEntries([...entries.filter((entry) => entry.lecturer_id !== selected.id), ...nextEntries]);
  }

  function handleScholarSynced(result: { googleScholarUrl: string; syncInfo: ScholarSyncInfo }) {
    if (!selected) return;
    setScholarSyncMap((current) => ({ ...current, [selected.id]: result.syncInfo }));
    if (result.googleScholarUrl && selected.google_scholar_url !== result.googleScholarUrl) {
      setProfiles((current) =>
        current.map((profile) =>
          profile.id === selected.id
            ? { ...profile, google_scholar_url: result.googleScholarUrl }
            : profile,
        ),
      );
    }
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-bold uppercase text-primary">Direktori SDM</p>
        <h2 className="mt-2 text-2xl font-bold">
          {initialData.mode === "reviewer"
            ? "Dosen dan Peninjauan Akademik"
            : "Profil Akademik Saya"}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          {initialData.mode === "reviewer"
            ? "Kelola profil dan delapan kelompok data akademik dosen. Hanya data berstatus Terbit yang tampil pada direktori publik."
            : "Kelola profil dan delapan kelompok data akademik Anda. Perubahan yang disimpan dan diterbitkan langsung tampil di direktori publik tanpa menunggu persetujuan admin."}
        </p>
      </div>
      <LecturerProfileManager
        workspace={{ ...initialData, profiles, entries, scholarSyncByLecturerId: scholarSyncMap }}
        profiles={profiles}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onProfilesChange={setProfiles}
      />
      {selected && (
        <AcademicEntryManager
          profile={selected}
          entries={profileEntries}
          reviewer={initialData.mode === "reviewer"}
          currentUserId={initialData.currentUserId}
          scholarSync={scholarSyncMap[selected.id] ?? null}
          onEntriesChange={updateProfileEntries}
          onScholarSynced={handleScholarSynced}
        />
      )}
    </div>
  );
}
