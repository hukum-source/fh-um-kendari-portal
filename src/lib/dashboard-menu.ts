import type { PortalRole } from "@/lib/access-rules";
import { roleCanManageContent } from "@/lib/access-rules";
import {
  Activity,
  BookOpenCheck,
  CalendarDays,
  ClipboardList,
  DatabaseBackup,
  FileText,
  Globe,
  GraduationCap,
  Handshake,
  History,
  Image,
  Info,
  LayoutList,
  LayoutTemplate,
  Mail,
  Megaphone,
  Newspaper,
  Settings,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type DashboardSection =
  | "overview"
  | "services"
  | "service-catalog"
  | "student-letters"
  | "lecturers"
  | "tendik"
  | "students"
  | "files"
  | "announcements"
  | "letters"
  | "letterhead"
  | "partners"
  | "home"
  | "pages"
  | "news"
  | "agendas"
  | "banners"
  | "navigation"
  | "identity"
  | "accounts"
  | "ebimbingan"
  | "profile"
  | "traffic"
  | "audit"
  | "backup";
export type DashboardMenuItem = {
  key: DashboardSection;
  label: string;
  icon: LucideIcon;
  group: string;
};
export type DashboardMenuGroup = DashboardMenuItem & { sections: DashboardMenuItem[] };

export function dashboardMenu(
  role: PortalRole | null,
  available: { accounts: boolean; lecturer: boolean; ebimbingan?: boolean },
) {
  const groups: DashboardMenuGroup[] = [];
  function add(
    group: string,
    label: string,
    icon: LucideIcon,
    sections: Array<[DashboardSection, string, LucideIcon]>,
  ) {
    const first = sections[0];
    if (!first) return;
    groups.push({
      key: first[0],
      label,
      icon,
      group,
      sections: sections.map(([key, title, itemIcon]) => ({
        key,
        label: title,
        icon: itemIcon,
        group,
      })),
    });
  }
  add("Utama", "Ringkasan", LayoutTemplate, [["overview", "Ringkasan", LayoutTemplate]]);
  if (roleCanManageContent(role)) {
    add("Akademik & Administrasi", "Layanan Mahasiswa", ClipboardList, [
      ["services", "Pengajuan Mahasiswa", ClipboardList],
      ["service-catalog", "Form & Template Layanan", Settings],
    ]);
    add("Akademik & Administrasi", "Dosen & Tendik", GraduationCap, [
      ["lecturers", "Dosen", GraduationCap],
      ["tendik", "Tenaga Kependidikan", Users],
    ]);
    add("Akademik & Administrasi", "Data Mahasiswa", GraduationCap, [
      ["students", "Data Mahasiswa", GraduationCap],
    ]);
    add("Akademik & Administrasi", "Persuratan", Mail, [
      ["letters", "Surat Internal", Mail],
      ["letterhead", "Kop Surat & Ekspor", FileText],
    ]);
    add("Akademik & Administrasi", "Berkas", FileText, [["files", "Penyimpanan Berkas", FileText]]);
    add("Informasi & Portal", "Pengumuman & Broadcast", Megaphone, [
      ["announcements", "Pengumuman & Broadcast", Megaphone],
    ]);
    add("Informasi & Portal", "Konten Publik", Newspaper, [
      ["news", "Berita", Newspaper],
      ["agendas", "Agenda", CalendarDays],
      ["pages", "Laman", FileText],
    ]);
    add("Informasi & Portal", "Tampilan & Identitas", Globe, [
      ["home", "Isi Beranda", LayoutTemplate],
      ["banners", "Banner", Image],
      ["navigation", "Menu Navigasi", LayoutList],
      ["identity", "Identitas Portal", Info],
    ]);
    add("Informasi & Portal", "Mitra Kerja Sama", Handshake, [
      ["partners", "Mitra Kerja Sama", Handshake],
    ]);
    if (role === "super_admin") {
      if (available.accounts)
        add("Pengelolaan Sistem", "Akun & Peran", Users, [["accounts", "Akun & Peran", Users]]);
      add("Pengelolaan Sistem", "Pemantauan", Activity, [
        ["traffic", "Statistik Pengunjung", Activity],
        ["audit", "Log Aktivitas", History],
      ]);
      add("Pengelolaan Sistem", "Cadangan & Pemulihan", DatabaseBackup, [
        ["backup", "Cadangan & Pemulihan", DatabaseBackup],
      ]);
    }
  } else if (role === "tendik") {
    add("Administrasi", "Persuratan Internal", Mail, [["letters", "Persuratan Internal", Mail]]);
    add("Administrasi", "Pengumuman & Broadcast", Megaphone, [
      ["announcements", "Pengumuman & Broadcast", Megaphone],
    ]);
    add("Administrasi", "Berkas", FileText, [["files", "Penyimpanan Berkas", FileText]]);
  } else if (role === "student" || role === "lecturer") {
    if (role === "student")
      add("Akademik", "Layanan Saya", ClipboardList, [
        ["services", "Pengajuan Layanan", ClipboardList],
        ["student-letters", "Surat Aktif Kuliah", FileText],
      ]);
    if (role === "lecturer" && available.lecturer)
      add("Akademik", "Profil & Rekam Akademik", GraduationCap, [
        ["lecturers", "Profil & Rekam Akademik", GraduationCap],
      ]);
    add("Akademik", "Berkas Saya", FileText, [["files", "Berkas Saya", FileText]]);
  }
  if (available.ebimbingan) {
    add("Akademik & E-Bimbingan", "E-Bimbingan Tugas Akhir", BookOpenCheck, [
      ["ebimbingan", "E-Bimbingan Tugas Akhir", BookOpenCheck],
    ]);
  }
  if (role) add("Akun Saya", "Profil Akun", UserRound, [["profile", "Profil Akun", UserRound]]);
  return groups;
}
