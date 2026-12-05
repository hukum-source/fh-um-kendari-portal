const labels = new Map(
  Object.entries({
    "Layanan Mahasiswa": "Student Services",
    "Form Layanan": "Service Forms",
    "Tenaga Kependidikan": "Administrative Staff",
    "Penyimpanan Berkas": "File Storage",
    "Pengumuman & Broadcast": "Announcements & Broadcasts",
    "Persuratan Internal": "Internal Correspondence",
    "Kop Surat & Ekspor": "Letterhead & Export",
    "Mitra Kerja Sama": "Partners",
    "Pengelolaan Portal": "Portal Management",
    Banner: "Banners",
    "Menu Navigasi": "Navigation Menu",
    "Identitas Portal": "Portal Identity",
    "Profil Akun": "Account Profile",
    "Akun & Peran": "Accounts & Roles",
    "Statistik Pengunjung": "Visitor Statistics",
    "Log Aktivitas": "Activity Log",
    "Cadangan & Pemulihan": "Backup & Restore",
    "Layanan Saya": "My Services",
    "Surat Aktif Kuliah": "Enrollment Certificate",
    "Profil Akademik": "Academic Profile",
    Ringkasan: "Overview",
    Utama: "Main",
    "Akademik & Layanan": "Academics & Services",
    Komunikasi: "Communication",
    "Konten Portal": "Portal Content",
    Akun: "Account",
    "Masuk sebagai": "Signed in as",
    "Laman publik": "Public site",
    "Cari menu dashboard": "Search dashboard menus",
    "Cari menu sidebar": "Search sidebar menus",
    "Cari menu": "Search menus",
    "Perkecil sidebar": "Collapse sidebar",
    "Perbesar sidebar": "Expand sidebar",
    "Daftar Berita": "News List",
    "Daftar Laman": "Page List",
    "Nomor surat": "Letter number",
    Jenis: "Type",
    Perihal: "Subject",
    "Ditujukan kepada": "Recipient",
    Penandatangan: "Signatory",
    "Tanggal terbit": "Issue date",
    "Buka dashboard": "Open dashboard",
    "Masuk ke portal": "Sign in to the portal",
    "Pilih berkas": "Choose file",
    Pengaturan: "Settings",
    Pengguna: "Users",
    "Manajemen Akun": "Account Management",
    "Kelola Akun": "Manage Accounts",
    "Nama lengkap": "Full name",
    Nama: "Name",
    Alamat: "Address",
    "Nomor telepon": "Phone number",
    "Kata sandi baru": "New password",
    "Konfirmasi kata sandi": "Confirm password",
    "Lupa kata sandi": "Forgot password",
    "Atur ulang kata sandi": "Reset password",
    "Masuk dengan Google": "Sign in with Google",
    "Kembali ke beranda": "Back to home",
    "Simpan perubahan": "Save changes",
    Tambah: "Add",
    Kirim: "Submit",
    Unggah: "Upload",
    Lihat: "View",
    "Edit profil": "Edit profile",
    Profil: "Profile",
    Riwayat: "History",
    Pengajuan: "Requests",
    Dokumen: "Documents",
    Judul: "Title",
    Deskripsi: "Description",
    Tanggal: "Date",
    Diterbitkan: "Published",
    Terbitkan: "Publish",
    Draf: "Draft",
    Laman: "Pages",
    Navigasi: "Navigation",
    "Pengaturan Portal": "Portal settings",
    "Ruang Dosen": "Lecturer workspace",
    "Data Dosen": "Lecturer records",
    Publikasi: "Publications",
    Pendidikan: "Education",
    Penghargaan: "Awards",
    Sertifikasi: "Certifications",
    Semua: "All",
    Aktif: "Active",
    "Tidak aktif": "Inactive",
    Peran: "Role",
    Aksi: "Actions",
    Berikutnya: "Next",
    Sebelumnya: "Previous",
    "Coba lagi": "Try again",
    "Sedang memuat…": "Loading…",
    "Memuat akun…": "Loading account…",
    "Tutup navigasi": "Close navigation",
    "Buka navigasi": "Open navigation",
    "Navigasi utama": "Main navigation",
    Beranda: "Home",
    Fakultas: "Faculty",
    "Fakultas Hukum": "Faculty of Law",
    "Fakultas Hukum Universitas Muhammadiyah Kendari":
      "Faculty of Law, Universitas Muhammadiyah Kendari",
    "Universitas Muhammadiyah Kendari": "Universitas Muhammadiyah Kendari",
    "FH UM Kendari": "FH UM Kendari",
    Akademik: "Academics",
    Kemahasiswaan: "Student Affairs",
    Dosen: "Lecturers",
    Mahasiswa: "Students",
    Berita: "News",
    Agenda: "Events",
    Unduh: "Downloads",
    Unduhan: "Downloads",
    Kontak: "Contact",
    Masuk: "Sign in",
    Keluar: "Sign out",
    Daftar: "Register",
    Layanan: "Services",
    "Akses Cepat": "Quick Links",
    "Sambutan Dekan": "Dean’s Welcome",
    "Tentang Fakultas": "About the Faculty",
    Selengkapnya: "Read more",
    "Baca selengkapnya": "Read more",
    "Lihat semua": "View all",
    "Program Studi": "Study Programs",
    Sejarah: "History",
    "Visi dan Misi": "Vision and Mission",
    "Kerja Sama": "Partnerships",
    "Struktur Organisasi": "Organizational Structure",
    "Profil Dosen": "Lecturer Profile",
    Penelitian: "Research",
    "Pengabdian kepada Masyarakat": "Community Service",
    Simpan: "Save",
    Batal: "Cancel",
    Hapus: "Delete",
    Ubah: "Edit",
    Cari: "Search",
    Kembali: "Back",
    Tutup: "Close",
    "Profil Saya": "My Profile",
    "Kata sandi": "Password",
    "Lupa kata sandi?": "Forgot password?",
    Informasi: "Information",
    Pengumuman: "Announcements",
    "Portal Fakultas Hukum UM Kendari": "UM Kendari Faculty of Law Portal",
  }).map(([k, v]) => [k.toLowerCase(), v]),
);
type RecordValue = { source: string; shown: string };
const originals = new WeakMap<Node, Map<string, RecordValue>>();
const skip =
  'script,style,noscript,code,pre,textarea,[data-private],[contenteditable]:not([contenteditable="false"]),[translate="no"],.notranslate,[data-translation-control]';
const attrs = ["placeholder", "aria-label", "title", "alt"];
function read(n: Node, key: string) {
  return key ? (n as Element).getAttribute(key) : n.nodeValue;
}
function write(n: Node, key: string, value: string) {
  if (key) (n as Element).setAttribute(key, value);
  else n.nodeValue = value;
}
function visit(fn: (n: Node, k: string) => void) {
  const walk = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode: (n) =>
        n instanceof Element && n.matches(skip)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    },
  );
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (n instanceof Element) {
      for (const k of attrs) if (n.hasAttribute(k)) fn(n, k);
    } else fn(n, "");
  }
  const title = document.querySelector("title")?.firstChild;
  if (title) fn(title, "");
}
export function translatePage(
  engine: ((s: string) => Promise<string>) | null,
  failed: () => void,
) {
  let active = true,
    scheduled = false;
  const cache = new Map<string, Promise<string>>();

  function apply(n: Node, k: string) {
    const value = read(n, k);
    if (!value) return;
    const saved = originals.get(n)?.get(k);
    if (saved?.shown === value) return;
    originals.get(n)?.delete(k);
    const raw = value.trim();
    if (
      !/\p{L}/u.test(raw) ||
      (/^(https?:|www\.|\S+@\S+$|[A-Z0-9_.-]{1,5}$)/.test(raw) &&
        !labels.has(raw.toLowerCase()))
    )
      return;
    const element = n instanceof Element ? n : n.parentElement;
    if (!element) return;
    const canSend = () =>
      !!element.closest("[data-public-portal]") &&
      !element.closest("form, input, select, [data-local-translation], [data-dashboard-portal]");
    const known = labels.get(raw.toLowerCase());
    const put = (s: string) => {
      if (
        !active ||
        !n.isConnected ||
        read(n, k) !== value ||
        !s?.trim() ||
        element.closest(skip) ||
        (!known && !canSend())
      )
        return;
      const shown = value.replace(raw, () => s.trim());
      if (shown === value) return;
      if (!originals.has(n)) originals.set(n, new Map());
      originals.get(n)!.set(k, { source: value, shown });
      write(n, k, shown);
    };
    if (known) {
      put(known);
      return;
    }
    // Only published content may leave the browser. Private screens use local labels.
    if (!canSend()) return;
    if (!engine || /https?:\/\/|\S+@\S+\.\S+/.test(raw)) return;
    let p = cache.get(raw);
    if (!p) {
      p = engine(raw);
      void p.catch(() => {
        if (active) failed();
      });
      cache.set(raw, p);
      void p.then(
        (s) => {
          if (!s) cache.delete(raw);
        },
        () => {},
      );
      if (cache.size > 1500) cache.delete(cache.keys().next().value!);
    }
    void p.then(put, () => {});
  }
  const observer = new MutationObserver((changes) => {
    // Ignore our own translations to avoid rescanning the page for every sentence.
    if (
      changes.every((change) => {
        if (change.type === "childList") return false;
        const key = change.attributeName ?? "";
        const saved = originals.get(change.target)?.get(key);
        return saved && saved.shown === read(change.target, key);
      })
    )
      return;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (active) visit(apply);
    });
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: attrs,
  });
  document.documentElement.lang = engine ? "en" : "id";
  visit(apply);
  return () => {
    active = false;
    observer.disconnect();
    document.documentElement.lang = "id";
    visit((n, k) => {
      const old = originals.get(n)?.get(k);
      if (old && read(n, k) === old.shown) write(n, k, old.source);
      originals.get(n)?.delete(k);
    });
  };
}
