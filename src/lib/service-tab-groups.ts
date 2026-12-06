type ServiceTab = { slug: string; title: string };

const activeLetterSlugs = new Set([
  "aktif-kuliah",
  "suket-aktif-kuliah",
  "surat-aktif-kuliah",
  "surat-keterangan-aktif-kuliah",
  "pengajuan-aktif-kuliah",
  "pengajuan-suket-aktif-kuliah",
  "pengajuan-surat-aktif-kuliah",
  "pengajuan-surat-keterangan-aktif-kuliah",
]);

const activeLetterTitles = new Set([
  "aktif kuliah",
  "suket aktif kuliah",
  "surat aktif kuliah",
  "surat keterangan aktif kuliah",
  "pengajuan aktif kuliah",
  "pengajuan suket aktif kuliah",
  "pengajuan surat aktif kuliah",
  "pengajuan surat keterangan aktif kuliah",
  "layanan aktif kuliah",
  "form aktif kuliah",
]);

export function isActiveLetterService(service: ServiceTab) {
  const title = service.title.trim().toLocaleLowerCase("id-ID").replace(/\s+/g, " ");
  return (
    activeLetterSlugs.has(service.slug.toLocaleLowerCase("id-ID")) || activeLetterTitles.has(title)
  );
}

export function groupCustomServiceTabs<T extends ServiceTab>(services: T[]) {
  const activeLetters: T[] = [];
  const otherServices: T[] = [];
  for (const service of services) {
    (isActiveLetterService(service) ? activeLetters : otherServices).push(service);
  }
  return { activeLetters, otherServices };
}

export function showNativeLetterHistory(customCount: number, nativeCount: number) {
  return customCount === 0 || nativeCount > 0;
}
