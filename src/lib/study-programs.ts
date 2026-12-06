export type StudyProgramOption = {
  id: string;
  name: string;
  degree: string;
};

export const DEFAULT_STUDY_PROGRAMS = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    name: "Ilmu Hukum",
    degree: "S1",
    sort_order: 1,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    name: "Magister Hukum",
    degree: "S2",
    sort_order: 2,
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    name: "Magister Kenotariatan",
    degree: "S2",
    sort_order: 3,
  },
] as const;

export function normalizeStudyProgramName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function findDefaultStudyProgramById(id: string | null | undefined) {
  if (!id) return null;
  return DEFAULT_STUDY_PROGRAMS.find((item) => item.id === id) ?? null;
}

export function mergeDefaultStudyPrograms(
  programs: readonly StudyProgramOption[],
): StudyProgramOption[] {
  const byName = new Map<string, StudyProgramOption>();
  const extras: StudyProgramOption[] = [];

  for (const program of programs) {
    const key = normalizeStudyProgramName(program.name);
    if (!key) continue;
    if (!byName.has(key)) {
      byName.set(key, program);
    }
  }

  const ordered: StudyProgramOption[] = [];
  const defaultKeys = new Set<string>();

  for (const def of DEFAULT_STUDY_PROGRAMS) {
    const key = normalizeStudyProgramName(def.name);
    defaultKeys.add(key);
    const existing = byName.get(key);
    ordered.push(existing ?? { id: def.id, name: def.name, degree: def.degree });
  }

  for (const program of programs) {
    const key = normalizeStudyProgramName(program.name);
    if (key && !defaultKeys.has(key)) {
      extras.push(program);
    }
  }

  return [...ordered, ...extras];
}
