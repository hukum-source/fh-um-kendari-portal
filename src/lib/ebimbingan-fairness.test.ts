import { describe, expect, it } from "vitest";
import { isOverloadedPick, rankByLoad, suggestPair } from "./ebimbingan-fairness";
const w = (id: string, n: number) => ({ user_id: id, display_name: id, p1_count: n, p2_count: 0, total_active: n });
const list = [w("A", 3), w("B", 1), w("C", 1), w("D", 0)];
describe("pemerataan pembimbing", () => {
  it("urut dari beban paling sedikit", () => expect(rankByLoad(list).map((x) => x.user_id)).toEqual(["D", "B", "C", "A"]));
  it("saran dua dosen beban terendah", () => expect(suggestPair(list)).toEqual(["D", "B"]));
  it("peringatan bila memilih dosen yang bebannya di atas terendah", () => {
    expect(isOverloadedPick(list, "A")).toBe(true);
    expect(isOverloadedPick(list, "D")).toBe(false);
  });
});
