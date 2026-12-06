export const DEFAULT_WA_MESSAGE =
  "Halo Admin Fakultas Hukum UM Kendari, saya ingin menanyakan informasi layanan publik.";

export type WaIdentitySource = {
  whatsapp_number?: string | null;
  whatsapp_visible?: boolean;
  whatsapp_message?: string | null;
  contact_phone?: string | null;
  contact_phone_visible?: boolean;
  social_links?: Array<{
    provider: string;
    url: string | null;
    is_visible: boolean;
  }>;
} | null;

export function normalizeWaPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits;
}

export function isValidWaPhone(phone: string): boolean {
  const normalized = normalizeWaPhone(phone);
  return normalized.length >= 8 && normalized.length <= 16;
}

export function isWaEnabled(identity: WaIdentitySource): boolean {
  return identity?.whatsapp_visible !== false;
}

export function resolveWaDefaultMessage(identity: WaIdentitySource): string {
  const custom = identity?.whatsapp_message?.trim();
  return custom ? custom : DEFAULT_WA_MESSAGE;
}

export function buildWaMeUrl(identity: WaIdentitySource, message: string): string {
  const trimmed = message.trim();
  const encoded = encodeURIComponent(trimmed);

  const dedicatedPhone = identity?.whatsapp_number
    ? normalizeWaPhone(identity.whatsapp_number)
    : "";
  if (dedicatedPhone) {
    return encoded
      ? `https://wa.me/${dedicatedPhone}?text=${encoded}`
      : `https://wa.me/${dedicatedPhone}`;
  }

  const waSocial = identity?.social_links?.find(
    (item) => item.provider === "whatsapp" && item.is_visible && item.url,
  );
  if (waSocial?.url) {
    try {
      const parsed = new URL(waSocial.url);
      if (parsed.protocol === "https:") {
        if ((parsed.hostname === "wa.me" || parsed.hostname.endsWith("whatsapp.com")) && encoded) {
          parsed.searchParams.set("text", trimmed);
        }
        return parsed.toString();
      }
    } catch {
      /* fallback to phone */
    }
  }

  const phone =
    identity?.contact_phone && identity.contact_phone_visible !== false
      ? normalizeWaPhone(identity.contact_phone)
      : "";
  if (phone) {
    return encoded ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/${phone}`;
  }
  return encoded ? `https://wa.me/?text=${encoded}` : "https://wa.me/";
}
