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

/** Accepts any year (1–6 digits) so past and far-future dates can be scheduled. */
export function witaInputToIso(value: string | null): string | null {
  if (!value) return null;
  if (!/^\d{4,6}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Format tanggal dan waktu belum valid.");
  }
  const [year, rest] = [value.slice(0, value.indexOf("-")), value.slice(value.indexOf("-"))];
  const isoYear = year.length > 4 ? `+${year.padStart(6, "0")}` : year;
  const date = new Date(`${isoYear}${rest}:00+08:00`);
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

export function formatAgendaBadgeParts(value: string): {
  day: string;
  monthShort: string;
  year: string;
} {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { day: "—", monthShort: "", year: "" };
  }
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: PORTAL_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).formatToParts(date);
  const day = parts.find((part) => part.type === "day")?.value ?? "—";
  const month = (parts.find((part) => part.type === "month")?.value ?? "")
    .replace(".", "")
    .toUpperCase();
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  return { day, monthShort: month, year };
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
  chosenPublishedAt?: string | null,
): string | null {
  if (status === "draft") return null;
  return chosenPublishedAt ?? previousPublishedAt ?? now;
}
