const labels = new Map(
  Object.entries({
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
  'script,style,noscript,code,pre,textarea,[contenteditable]:not([contenteditable="false"]),[translate="no"],.notranslate,[data-translation-control]';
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
  let queue = Promise.resolve();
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
    const put = (s: string) => {
      if (
        !active ||
        !n.isConnected ||
        read(n, k) !== value ||
        !s?.trim() ||
        n.parentElement?.closest(skip)
      )
        return;
      const shown = value.replace(raw, () => s.trim());
      if (shown === value) return;
      if (!originals.has(n)) originals.set(n, new Map());
      originals.get(n)!.set(k, { source: value, shown });
      write(n, k, shown);
    };
    const known = labels.get(raw.toLowerCase());
    if (known) {
      put(known);
      return;
    }
    if (!engine) return;
    let p = cache.get(raw);
    if (!p) {
      p = queue.then(() => (active ? engine(raw) : ""));
      queue = p.then(
        () => {},
        () => {
          if (active) failed();
        },
      );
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
