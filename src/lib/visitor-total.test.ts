import { expect, it, vi } from "vitest";
import { visitorTotal } from "./visitor-total.server";

function database(initial?: number, concurrent?: number) {
  let value = initial;
  const insert = vi.fn(async (row: { value: number }) => {
    value = concurrent ?? row.value;
    return { error: concurrent === undefined ? null : { code: "23505" } };
  });
  const table = {
    select: () => table,
    eq: () => table,
    insert,
    maybeSingle: async () => ({
      data: value === undefined ? null : { value },
      error: null,
    }),
  };
  return {
    db: { from: () => table } as unknown as Parameters<typeof visitorTotal>[0],
    insert,
  };
}

it("starts at 30.243 and counts only subsequent visitors across refreshes", async () => {
  const { db, insert } = database();
  expect((await visitorTotal(db, 821)).toLocaleString("id-ID")).toBe("30.243");
  expect(await visitorTotal(db, 821)).toBe(30243);
  expect(await visitorTotal(db, 822)).toBe(30244);
  expect(insert).toHaveBeenCalledTimes(1);
});
it("respects a zero origin and never resets it", async () => {
  const { db, insert } = database(0);
  expect(await visitorTotal(db, 12)).toBe(30255);
  expect(insert).not.toHaveBeenCalled();
});
it("uses the winning origin on concurrent initialization", async () => {
  expect(await visitorTotal(database(undefined, 100).db, 102)).toBe(30245);
});
it("does not initialize from a failed reading", async () => {
  const { db, insert } = database();
  await expect(visitorTotal(db, NaN)).rejects.toThrow();
  expect(insert).not.toHaveBeenCalled();
});
