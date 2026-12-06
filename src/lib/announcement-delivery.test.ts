import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0040_fix_broadcast_delivery_order.sql", "utf8");

describe("broadcast delivery regression", () => {
  it("delivers after the announcement exists so the notification foreign key succeeds", () => {
    expect(migration).toMatch(
      /CREATE TRIGGER announcements_deliver_notifications AFTER INSERT OR UPDATE ON public\.announcements/,
    );
    expect(migration).not.toMatch(/announcements_deliver_notifications BEFORE/);
  });

  it("does not notify recipients when a draft is saved", () => {
    const delivery = migration.split(
      "CREATE OR REPLACE FUNCTION public.deliver_announcement_notifications()",
    )[1];
    expect(delivery).toBeDefined();
    expect(delivery).toMatch(/IF NEW\.status = 'published' AND/);
  });

  it("deduplicates recipients with multiple matching roles and repeat publications", () => {
    expect(migration).toMatch(/SELECT DISTINCT ur\.user_id/);
    expect(migration).toMatch(/ON CONFLICT \(recipient_id, announcement_id\) DO NOTHING/);
  });
});
