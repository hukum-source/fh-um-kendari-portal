type PendingDecision = { id: string; decision_number: string };

// Keep independent projects moving even when one pending decision is invalid.
export async function processGuidanceDecisionBatch<T extends PendingDecision>(
  decisions: readonly T[],
  activate: (decision: T) => Promise<boolean>,
) {
  let activated = 0;
  const failed: PendingDecision[] = [];
  for (const decision of decisions) {
    try {
      if (await activate(decision)) activated++;
    } catch {
      failed.push({ id: decision.id, decision_number: decision.decision_number });
    }
  }
  return { activated, failed };
}
