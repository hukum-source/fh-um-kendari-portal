export const PORTAL_TIMEZONE = "Asia/Makassar";

const inputPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PORTAL_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function toWitaInputValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(
    inputPartsFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}`;
}

export function witaInputToIso(value: string | null): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Format tanggal dan waktu belum valid.");
  }
  const date = new Date(`${value}:00+08:00`);
  if (Number.isNaN(date.getTime())) throw new Error("Tanggal dan waktu belum valid.");
  return date.toISOString();
}

export function formatWitaDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: PORTAL_TIMEZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

export function formatWitaDateTime(value: string): string {
  return `${new Intl.DateTimeFormat("id-ID", {
    timeZone: PORTAL_TIMEZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value))} WITA`;
}

export function resolvePublicationTime(
  status: "draft" | "published",
  previousPublishedAt: string | null,
  now: string,
): string | null {
  if (status === "draft") return null;
  return previousPublishedAt ?? now;
}
