export const lecturerCategories = [
  {
    key: "research",
    label: "Penelitian",
    titleLabel: "Judul penelitian",
    urlLabel: "Tautan hasil",
    fields: [
      { key: "role", label: "Peran dosen" },
      { key: "funding", label: "Skema atau sumber pendanaan" },
      { key: "activity_status", label: "Status penelitian" },
    ],
  },
  {
    key: "community_service",
    label: "Pengabdian kepada Masyarakat",
    titleLabel: "Judul pengabdian",
    urlLabel: "Tautan luaran",
    fields: [
      { key: "role", label: "Peran dosen" },
      { key: "partner", label: "Mitra atau sasaran" },
      { key: "location", label: "Lokasi" },
      { key: "output", label: "Luaran" },
    ],
  },
  {
    key: "books",
    label: "Publikasi Buku",
    titleLabel: "Judul buku",
    urlLabel: "Tautan buku atau katalog",
    fields: [
      { key: "book_type", label: "Jenis buku" },
      { key: "role", label: "Peran dosen" },
      { key: "publisher", label: "Penerbit" },
      { key: "isbn", label: "ISBN" },
    ],
  },
  {
    key: "journals",
    label: "Publikasi Jurnal",
    titleLabel: "Judul artikel",
    urlLabel: "DOI atau tautan",
    fields: [
      { key: "journal_name", label: "Nama jurnal" },
      { key: "volume", label: "Volume" },
      { key: "issue", label: "Nomor" },
      { key: "role", label: "Peran penulis" },
      { key: "indexing", label: "Indeksasi atau peringkat" },
    ],
  },
  {
    key: "awards",
    label: "Penghargaan",
    titleLabel: "Nama penghargaan",
    urlLabel: "Tautan bukti publik",
    fields: [
      { key: "award_category", label: "Kategori" },
      { key: "level", label: "Tingkat" },
      { key: "issuer", label: "Lembaga pemberi" },
    ],
  },
  {
    key: "certifications",
    label: "Sertifikasi",
    titleLabel: "Nama sertifikasi",
    urlLabel: "Tautan verifikasi",
    fields: [
      { key: "competency", label: "Bidang kompetensi" },
      { key: "issuer", label: "Lembaga penerbit" },
      { key: "validity", label: "Masa berlaku" },
    ],
  },
  {
    key: "intellectual_property",
    label: "Riset & HKI",
    titleLabel: "Judul invensi atau karya",
    urlLabel: "Tautan verifikasi",
    fields: [
      { key: "ip_type", label: "Jenis HKI" },
      { key: "role", label: "Peran dosen" },
      { key: "registration_number", label: "Nomor permohonan atau pencatatan" },
      { key: "activity_status", label: "Status" },
      { key: "related_research", label: "Penelitian terkait" },
    ],
  },
  {
    key: "external_education",
    label: "Pendidikan Eksternal",
    titleLabel: "Nama program",
    urlLabel: "Tautan program",
    fields: [
      { key: "activity_type", label: "Jenis kegiatan" },
      { key: "institution", label: "Institusi penyelenggara" },
      { key: "field", label: "Bidang" },
      { key: "location", label: "Lokasi atau negara" },
      { key: "period", label: "Periode" },
      { key: "completion_status", label: "Status penyelesaian" },
    ],
  },
] as const;

export type LecturerCategory = (typeof lecturerCategories)[number]["key"];
export type ReviewStatus = "draft" | "submitted" | "published" | "needs_revision";

export const reviewStatusLabels: Record<ReviewStatus, string> = {
  draft: "Draf",
  submitted: "Diajukan untuk Ditinjau",
  published: "Terbit",
  needs_revision: "Perlu Revisi",
};

export function isLecturerCategory(value: string): value is LecturerCategory {
  return lecturerCategories.some((category) => category.key === value);
}

export function getLecturerCategory(value: string) {
  return lecturerCategories.find((category) => category.key === value) ?? lecturerCategories[0];
}

export function entryDetails(details: unknown): Record<string, string> {
  if (!details || typeof details !== "object" || Array.isArray(details)) return {};
  return Object.fromEntries(
    Object.entries(details).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export function canSetReviewStatus(status: ReviewStatus, isReviewer: boolean) {
  if (status === "needs_revision") return isReviewer;
  return true;
}

const FRONT_TITLES_PATTERN =
  /^(?:(?:assoc\.?\s*prof|prof|drs|dra|dr|ir|k\.?\s*h|hj|h|ustd?|tgk)(?:\.\s*|\s+))+/i;

export function lecturerAlphabeticalKey(fullName: string): string {
  const trimmed = fullName.trim().replace(/\s+/g, " ");
  let stripped = trimmed;
  while (FRONT_TITLES_PATTERN.test(stripped)) {
    const next = stripped.replace(FRONT_TITLES_PATTERN, "").trim();
    if (!next || next === stripped) break;
    stripped = next;
  }
  return stripped || trimmed;
}

export function compareLecturerNames(a: string, b: string): number {
  const primary = lecturerAlphabeticalKey(a).localeCompare(lecturerAlphabeticalKey(b), "id-ID", {
    sensitivity: "base",
  });
  if (primary !== 0) return primary;
  return a.trim().localeCompare(b.trim(), "id-ID", { sensitivity: "base" });
}

export function hasDoctorTitle(fullName: string): boolean {
  return /\bdr\./i.test(fullName);
}

export function sortLecturersAlphabetically<T extends { full_name: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((first, second) =>
    compareLecturerNames(first.full_name, second.full_name),
  );
}

export function sortLecturersDirectory<T extends { full_name: string }>(items: readonly T[]): T[] {
  return [...items].sort((first, second) => {
    const firstDoctor = hasDoctorTitle(first.full_name);
    const secondDoctor = hasDoctorTitle(second.full_name);
    if (firstDoctor !== secondDoctor) return firstDoctor ? -1 : 1;
    return compareLecturerNames(first.full_name, second.full_name);
  });
}
