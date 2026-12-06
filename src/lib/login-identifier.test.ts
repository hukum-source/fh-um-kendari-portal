import { describe, expect, it } from "vitest";
import {
  buildCompactCodeCandidate,
  escapeLikePattern,
  isEmailNotConfirmedError,
  isRateLimitAuthError,
  normalizeLoginIdentifier,
} from "./login-identifier";

describe("pembantu identitas masuk", () => {
  it("menormalkan spasi di awal/akhir dan membangun kandidat kode tanpa spasi/strip/titik", () => {
    expect(normalizeLoginIdentifier("  admin.hukum  ")).toBe("admin.hukum");
    expect(buildCompactCodeCandidate("0011 2233-44")).toBe("0011223344");
    expect(buildCompactCodeCandidate("E1A1 22.001")).toBe("E1A122001");
  });

  it("meloloskan karakter wildcard LIKE/ILIKE agar underscore dan persen cocok secara harfiah", () => {
    expect(escapeLikePattern("super_admin")).toBe("super\\_admin");
    expect(escapeLikePattern("100%staff\\id")).toBe("100\\%staff\\\\id");
  });

  it("mengenali error konfirmasi email dan rate-limit dari auth", () => {
    expect(isEmailNotConfirmedError({ code: "email_not_confirmed" })).toBe(true);
    expect(isEmailNotConfirmedError({ message: "Email not confirmed" })).toBe(true);
    expect(isEmailNotConfirmedError({ message: "Invalid login credentials" })).toBe(false);

    expect(isRateLimitAuthError({ status: 429 })).toBe(true);
    expect(isRateLimitAuthError({ code: "over_request_rate_limit" })).toBe(true);
    expect(isRateLimitAuthError({ message: "Request rate limit reached" })).toBe(true);
    expect(isRateLimitAuthError({ message: "Invalid login credentials" })).toBe(false);
  });
});
