import { useState } from "react";
import type { getLecturerWorkspace } from "@/lib/lecturer.functions";
import { LecturerProfileManager } from "@/components/lecturer-profile-manager";
import { AcademicEntryManager } from "@/components/academic-entry-manager";

type Workspace = Awaited<ReturnType<typeof getLecturerWorkspace>>;

export function LecturerWorkspace({ initialData }: { initialData: Workspace }) {
  const [profiles, setProfiles] = useState(initialData.profiles);
  const [entries, setEntries] = useState(initialData.entries);
  const [selectedId, setSelectedId] = useState<string | null>(initialData.profiles[0]?.id ?? null);
  const selected = profiles.find((profile) => profile.id === selectedId) ?? null;
  const profileEntries = selected
    ? entries.filter((entry) => entry.lecturer_id === selected.id)
    : [];

  function updateProfileEntries(nextEntries: typeof profileEntries) {
    if (!selected) return;
    setEntries([...entries.filter((entry) => entry.lecturer_id !== selected.id), ...nextEntries]);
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
          Isi profil dan delapan kelompok data akademik. Hanya data berstatus Terbit yang tampil
          pada direktori publik.
        </p>
      </div>
      <LecturerProfileManager
        workspace={{ ...initialData, profiles, entries }}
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
          onEntriesChange={updateProfileEntries}
        />
      )}
    </div>
  );
}
