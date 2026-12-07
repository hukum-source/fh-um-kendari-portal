import type { PortalRole } from "@/lib/access-rules";
import { roleCanManageContent } from "@/lib/access-rules";
import {
  Activity,
  BookOpenCheck,
  CalendarDays,
  ClipboardList,
  DatabaseBackup,
  FileCheck2,
  FileText,
  Globe,
  GraduationCap,
  Handshake,
  Hash,
  History,
  Image,
  Info,
  LayoutList,
  LayoutTemplate,
  Mail,
  Megaphone,
  Newspaper,
  Package,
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
  | "letter-numbering"
  | "letterhead"
  | "suket-templates"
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
  | "inventory"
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
  available: { accounts: boolean; lecturer: boolean; ebimbingan?: boolean; inventory?: boolean },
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
    add("Operasional Harian", "Layanan Mahasiswa", ClipboardList, [
      ["services", "Pengajuan Mahasiswa", ClipboardList],
      ["service-catalog", "Form & Template Layanan", Settings],
    ]);
    if (available.ebimbingan) {
      add("Operasional Harian", "E-Bimbingan Tugas Akhir", BookOpenCheck, [
        ["ebimbingan", "E-Bimbingan Tugas Akhir", BookOpenCheck],
      ]);
    }
    if (available.inventory) {
      add("Operasional Harian", "Inventaris Kampus", Package, [
        ["inventory", "Inventaris Kampus", Package],
      ]);
    }
    add("Operasional Harian", "Persuratan", Mail, [
      ["letters", "Pembuatan Surat", Mail],
      ["letter-numbering", "Pengaturan Penomoran Surat", Hash],
      ["letterhead", "Kop Surat & Ekspor", FileText],
      ...(role === "super_admin"
        ? ([["suket-templates", "Pengaturan Template Surat", FileCheck2]] as Array<
            [DashboardSection, string, LucideIcon]
          >)
        : []),
    ]);
    add("Operasional Harian", "Pengumuman & Broadcast", Megaphone, [
      ["announcements", "Pengumuman & Broadcast", Megaphone],
    ]);
    add("Konten & Direktori", "Konten Publik", Newspaper, [
      ["news", "Berita", Newspaper],
      ["agendas", "Agenda", CalendarDays],
      ["pages", "Laman", FileText],
    ]);
    add("Konten & Direktori", "Mitra Kerja Sama", Handshake, [
      ["partners", "Mitra Kerja Sama", Handshake],
    ]);
    add("Konten & Direktori", "Dosen & Tendik", GraduationCap, [
      ["lecturers", "Dosen", GraduationCap],
      ["tendik", "Tenaga Kependidikan", Users],
    ]);
    add("Konten & Direktori", "Data Mahasiswa", GraduationCap, [
      ["students", "Data Mahasiswa", GraduationCap],
    ]);
    add("Konten & Direktori", "Berkas", FileText, [["files", "Penyimpanan Berkas", FileText]]);
    add("Pengaturan Portal", "Tampilan & Identitas", Globe, [
      ["home", "Isi Beranda", LayoutTemplate],
      ["banners", "Banner", Image],
      ["navigation", "Menu Navigasi", LayoutList],
      ["identity", "Identitas Portal", Info],
    ]);
    if (role === "super_admin") {
      if (available.accounts)
        add("Sistem", "Akun & Peran", Users, [["accounts", "Akun & Peran", Users]]);
      add("Sistem", "Pemantauan", Activity, [
        ["traffic", "Statistik Pengunjung", Activity],
        ["audit", "Log Aktivitas", History],
      ]);
      add("Sistem", "Cadangan & Pemulihan", DatabaseBackup, [
        ["backup", "Cadangan & Pemulihan", DatabaseBackup],
      ]);
    }
  } else if (role === "tendik") {
    add("Administrasi", "Persuratan Internal", Mail, [
      ["letters", "Pembuatan Surat", Mail],
      ["letter-numbering", "Pengaturan Penomoran Surat", Hash],
    ]);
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
  if (!roleCanManageContent(role) && available.ebimbingan) {
    if (role === "student") {
      add("Akademik", "Bimbingan Saya", BookOpenCheck, [
        ["ebimbingan", "Bimbingan Saya", BookOpenCheck],
      ]);
    } else {
      add("Akademik & E-Bimbingan", "E-Bimbingan Tugas Akhir", BookOpenCheck, [
        ["ebimbingan", "E-Bimbingan Tugas Akhir", BookOpenCheck],
      ]);
    }
  }
  if (!roleCanManageContent(role) && available.inventory) {
    add(role === "tendik" ? "Administrasi" : "Akses Khusus", "Inventaris Kampus", Package, [
      ["inventory", "Inventaris Kampus", Package],
    ]);
  }
  if (role) add("Akun Saya", "Profil Akun", UserRound, [["profile", "Profil Akun", UserRound]]);
  return groups;
}
