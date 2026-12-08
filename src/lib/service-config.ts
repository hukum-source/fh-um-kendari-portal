export const serviceKeys = ["judul_skripsi", "cek_plagiasi", "validasi_jurnal"] as const;
export type ServiceKey = (typeof serviceKeys)[number];
export const serviceStatuses = [
  "submitted",
  "in_review",
  "revision",
  "approved",
  "rejected",
] as const;
export type ServiceStatus = (typeof serviceStatuses)[number];

export type ServiceField = {
  key: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkboxes" | "date" | "url" | "number";
  options?: string[];
  required?: boolean;
  max?: number;
  helpText?: string;
};

export const serviceConfig: Record<
  ServiceKey,
  {
    label: string;
    titleLabel: string;
    fileLabel: string;
    fileRequired: boolean;
    resultLabel: string;
    fields: ServiceField[];
  }
> = {
  judul_skripsi: {
    label: "Pendaftaran Judul Tugas Akhir",
    titleLabel: "Judul 1",
    fileLabel: "Dokumen pendukung (opsional)",
    fileRequired: false,
    resultLabel: "Dosen pembimbing yang ditetapkan",
    fields: [
      { key: "nama_lengkap", label: "Nama lengkap", type: "text", required: true, max: 120 },
      { key: "nim", label: "NIM", type: "text", required: true, max: 32 },
      {
        key: "program_studi",
        label: "Program studi",
        type: "select",
        required: true,
        options: ["Magister Hukum", "Magister Kenotariatan", "Ilmu Hukum"],
      },
      {
        key: "konsentrasi",
        label: "Konsentrasi",
        type: "select",
        required: true,
        options: ["Pidana", "Perdata", "HTN"],
      },
      {
        key: "jenis_tugas_akhir",
        label: "Jenis tugas akhir",
        type: "select",
        required: true,
        options: ["Tesis", "Skripsi", "Jurnal", "Legal Memorandum"],
      },
      { key: "judul_1", label: "Judul 1", type: "textarea", required: true, max: 500 },
      { key: "judul_2", label: "Judul 2 (opsional)", type: "textarea", required: false, max: 500 },
      { key: "judul_3", label: "Judul 3 (opsional)", type: "textarea", required: false, max: 500 },
    ],
  },
  cek_plagiasi: {
    label: "Pengajuan Cek Plagiasi",
    titleLabel: "Pengajuan",
    fileLabel: "Unggah Dokumen (PDF/DOC/DOCX, maks. 10 MB)",
    fileRequired: true,
    resultLabel: "Hasil kemiripan (%)",
    fields: [
      { key: "nama_lengkap", label: "Nama lengkap", type: "text", required: true, max: 120 },
      { key: "nim", label: "NIM", type: "text", required: true, max: 32 },
      { key: "konsentrasi", label: "Konsentrasi", type: "text", required: true, max: 200 },
      { key: "plagiasi_ke", label: "Plagiasi ke berapa", type: "number", required: true, max: 9 },
    ],
  },
  validasi_jurnal: {
    label: "Pengajuan Validasi Jurnal",
    titleLabel: "Judul artikel",
    fileLabel: "Berkas artikel / LoA (PDF, opsional)",
    fileRequired: false,
    resultLabel: "Nomor validasi",
    fields: [
      { key: "nama_jurnal", label: "Nama jurnal", type: "text", required: true, max: 300 },
      { key: "autor_correspondence", label: "Autor Correspondence", type: "text", max: 300 },
      { key: "bulan_tahun_terbit", label: "Bulan / Tahun Terbit", type: "text", max: 120 },
      {
        key: "peringkat",
        label: "Peringkat jurnal",
        type: "select",
        required: true,
        options: [
          "SINTA 1",
          "SINTA 2",
          "SINTA 3",
          "SINTA 4",
          "SINTA 5",
          "SINTA 6",
          "Scopus",
          "Belum terakreditasi",
        ],
      },
      { key: "issn", label: "ISSN / e-ISSN", type: "text", max: 40 },
      { key: "terbitan", label: "Volume, nomor, tahun terbit", type: "text", max: 120 },
      { key: "url_artikel", label: "Tautan artikel", type: "url", max: 2048 },
    ],
  },
};

export const statusLabels: Record<ServiceStatus, string> = {
  submitted: "Diajukan",
  in_review: "Diproses",
  revision: "Perlu Revisi",
  approved: "Disetujui",
  rejected: "Ditolak",
};

export const studentLetterStatuses = [
  "submitted",
  "in_review",
  "revision",
  "approved",
  "completed",
  "rejected",
] as const;
export type StudentLetterStatus = (typeof studentLetterStatuses)[number];

export const studentLetterStatusLabels: Record<StudentLetterStatus, string> = {
  submitted: "Menunggu Verifikasi",
  in_review: "Sedang Ditinjau",
  revision: "Perlu Revisi",
  approved: "Diterbitkan",
  completed: "Selesai",
  rejected: "Ditolak",
};

export function isIssuedLetterStatus(status: string): boolean {
  return status === "approved" || status === "completed";
}

/** Admin review transitions allowed from each status. */
export const reviewTransitions: Record<ServiceStatus, ServiceStatus[]> = {
  submitted: ["in_review", "revision", "approved", "rejected"],
  in_review: ["revision", "approved", "rejected"],
  revision: ["in_review", "rejected"],
  approved: [],
  rejected: [],
};

export function canStudentRevise(status: ServiceStatus) {
  return status === "revision";
}

/** CSV with BOM so Excel opens Indonesian text correctly. */
export function toCsv(rows: Array<Record<string, string | number | null>>) {
  if (rows.length === 0) return "\uFEFF";
  const headers = Object.keys(rows[0]!);
  const esc = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return (
    "\uFEFF" +
    [
      headers.map(esc).join(";"),
      ...rows.map((r) => headers.map((h) => esc(r[h] ?? "")).join(";")),
    ].join("\n")
  );
}

export function isPlagiarismAttempt(value: string) {
  return /^[1-9][0-9]{0,8}$/.test(value);
}
