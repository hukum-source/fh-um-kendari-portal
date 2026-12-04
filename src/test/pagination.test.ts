import { describe, expect, it } from "vitest";
import { pageNumbers } from "@/components/paged-list";

describe("pageNumbers", () => {
  it("lists every page when there are few", () => {
    expect(pageNumbers(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("collapses distant pages into gaps", () => {
    expect(pageNumbers(6, 12)).toEqual([1, "gap", 5, 6, 7, "gap", 12]);
  });
});
