export type Workload = { user_id: string; display_name: string; nidn?: string | null; p1_count: number; p2_count: number; total_active: number };

/** Lecturers ordered from lightest to heaviest active supervision load. */
export function rankByLoad<T extends Workload>(list: T[]): T[] {
  return [...list].sort((a, b) => a.total_active - b.total_active || a.display_name.localeCompare(b.display_name));
}

/** A pick is unfair when the lecturer already has more active load than the lightest lecturer. */
export function isOverloadedPick(list: Workload[], userId: string): boolean {
  if (!list.length || !userId) return false;
  const min = Math.min(...list.map((w) => w.total_active));
  const pick = list.find((w) => w.user_id === userId);
  return !!pick && pick.total_active > min;
}

/** Suggest the two lightest-loaded distinct lecturers. */
export function suggestPair(list: Workload[]): [string | null, string | null] {
  const r = rankByLoad(list);
  return [r[0]?.user_id ?? null, r[1]?.user_id ?? null];
}
