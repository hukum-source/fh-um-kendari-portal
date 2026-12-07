export const GENERIC_LOGIN_ERROR = "Identitas atau kata sandi tidak valid.";
export const RATE_LIMIT_LOGIN_ERROR =
  "Terlalu banyak percobaan masuk yang gagal. Tunggu 15 menit sebelum mencoba lagi.";
export const EMAIL_UNCONFIRMED_ERROR =
  'Email akun belum dikonfirmasi. Periksa email Anda atau klik "Email belum terkonfirmasi?" untuk mengirim ulang tautan.';
export const SERVER_CONFIG_LOGIN_ERROR =
  "Layanan masuk belum siap karena konfigurasi server belum lengkap. Hubungi administrator portal.";
export const IDENTIFIER_LOOKUP_CONFIG_ERROR =
  "Masuk dengan username, NIM, atau NIDN belum dapat diproses karena konfigurasi server belum lengkap. Gunakan email atau hubungi administrator.";

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export function normalizeLoginIdentifier(raw: string): string {
  return raw.trim();
}

export function buildCompactCodeCandidate(normalized: string): string {
  return normalized.replace(/[\s.-]+/g, "");
}

/** Escapes PostgreSQL LIKE/ILIKE wildcards (`\`, `%`, `_`) so `_` in usernames matches literally. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function isEmailNotConfirmedError(
  error: { code?: string | undefined; message?: string | undefined } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "email_not_confirmed") return true;
  return /email\s+not\s+confirmed/i.test(error.message ?? "");
}

export function isRateLimitAuthError(
  error:
    | { status?: number | undefined; code?: string | undefined; message?: string | undefined }
    | null
    | undefined,
): boolean {
  if (!error) return false;
  if (error.status === 429 || error.code === "over_request_rate_limit") return true;
  return /rate\s*limit|too\s+many/i.test(error.message ?? "");
}
