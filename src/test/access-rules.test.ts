import { describe, expect, it } from "vitest";
import {
  resolvePortalRole,
  roleCanManageAccounts,
  roleCanManageContent,
} from "@/lib/access-rules";

describe("portal role access rules", () => {
  it("routes student accounts to the student dashboard", () => {
    expect(resolvePortalRole(["student"])).toBe("student");
  });

  it("routes lecturer accounts to the lecturer dashboard", () => {
    expect(resolvePortalRole(["lecturer"])).toBe("lecturer");
  });

  it("allows Admin to manage public content but not account roles", () => {
    expect(roleCanManageContent("admin")).toBe(true);
    expect(roleCanManageAccounts("admin")).toBe(false);
  });

  it("reserves account-role management for Super Admin", () => {
    expect(roleCanManageContent("super_admin")).toBe(true);
    expect(roleCanManageAccounts("super_admin")).toBe(true);
  });

  it("prefers Super Admin when an account has more than one role", () => {
    expect(resolvePortalRole(["student", "super_admin"])).toBe("super_admin");
  });
});