export type SubmissionColumn = { id: string; label: string; type: string };

/** Keep current form order and retain fields present only in older submissions. */
export function submissionColumns(
  current: readonly SubmissionColumn[],
  snapshots: readonly (readonly SubmissionColumn[])[],
) {
  const columns = new Map(current.map((field) => [field.id, field]));
  for (const fields of snapshots) {
    for (const field of fields) {
      if (!columns.has(field.id)) columns.set(field.id, field);
    }
  }
  return [...columns.values()];
}
