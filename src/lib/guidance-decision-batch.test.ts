import { describe, expect, it, vi } from "vitest";
import { processGuidanceDecisionBatch } from "./guidance-decision-batch";
import { resolveStageAccess, validateDocumentStageOwnership } from "./ebimbingan-rules";

describe("pelaksanaan keputusan terjadwal", () => {
  it("memakai siklus terbaru dan menolak revisi pada dokumen siklus lama", () => {
    const stages = [
      { stage_number: 1 as const, cycle: 1, status: "validated" as const, validated_at: null },
      { stage_number: 2 as const, cycle: 1, status: "validated" as const, validated_at: null },
      { stage_number: 1 as const, cycle: 2, status: "in_progress" as const, validated_at: null },
      { stage_number: 2 as const, cycle: 2, status: "locked" as const, validated_at: null },
    ];
    expect(resolveStageAccess(stages, 2).allowed).toBe(false);
    expect(resolveStageAccess(stages, 1)).toEqual({ allowed: true, currentCycle: 2 });
    expect(
      validateDocumentStageOwnership({ project_id: "p", stage_number: 1, cycle: 1 }, "p", 1, 2),
    ).toContain("siklus sebelumnya");
    expect(
      validateDocumentStageOwnership({ project_id: "p", stage_number: 1, cycle: 2 }, "p", 1, 2),
    ).toBeNull();
  });
  it("tetap menjalankan keputusan berikutnya ketika satu keputusan gagal", async () => {
    const activate = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error("invalid"))
      .mockResolvedValueOnce(true);
    const result = await processGuidanceDecisionBatch(
      [
        { id: "a", decision_number: "SK-001" },
        { id: "b", decision_number: "SK-002" },
        { id: "c", decision_number: "SK-003" },
      ],
      activate,
    );
    expect(result).toEqual({ activated: 2, failed: [{ id: "b", decision_number: "SK-002" }] });
    expect(activate).toHaveBeenCalledTimes(3);
  });
  it("tidak menghitung keputusan yang sudah dilaksanakan sebagai aktivasi baru", async () => {
    expect(
      await processGuidanceDecisionBatch(
        [{ id: "a", decision_number: "SK-001" }],
        async () => false,
      ),
    ).toEqual({ activated: 0, failed: [] });
  });
});
