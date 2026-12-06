import { z } from "zod";

export const announcementAudiences = [
  "public",
  "student",
  "lecturer",
  "tendik",
  "admin",
  "super_admin",
] as const;

export type AnnouncementAudience = (typeof announcementAudiences)[number];

export const announcementAudienceLabels: Record<AnnouncementAudience, string> = {
  public: "Publik (Tanpa login)",
  student: "Mahasiswa",
  lecturer: "Dosen",
  tendik: "Tendik",
  admin: "Admin",
  super_admin: "Super Admin",
};

export const announcementSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(1).max(12000),
  audience_roles: z.array(z.enum(announcementAudiences)).min(1).max(6),
  status: z.enum(["draft", "published", "archived"]),
});

export type PublicBroadcast = {
  id: string;
  title: string;
  body: string;
  audience_roles: string[];
  published_at: string | null;
  created_at: string;
};

export function formatBroadcastSnippet(body: string, maxLength = 160): string {
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  if (collapsed.length <= maxLength) return collapsed;
  return `${collapsed.slice(0, maxLength - 1).trimEnd()}…`;
}

export function computeTickerDurationSeconds(
  items: ReadonlyArray<Pick<PublicBroadcast, "title" | "body">>,
): number {
  const totalChars = items.reduce(
    (sum, item) => sum + item.title.length + formatBroadcastSnippet(item.body).length + 6,
    0,
  );
  return Math.max(18, Math.min(80, Math.round(totalChars * 0.18 + 12)));
}
