type ServiceTab = { slug: string; title: string };

const activeLetterSlugs = new Set([
  "aktif-kuliah",
  "suket-aktif-kuliah",
  "surat-aktif-kuliah",
  "surat-keterangan-aktif-kuliah",
]);

export function groupCustomServiceTabs(services: ServiceTab[]) {
  const activeLetters: ServiceTab[] = [];
  const otherServices: ServiceTab[] = [];
  for (const service of services) {
    const title = service.title.trim().toLocaleLowerCase("id-ID").replace(/\s+/g, " ");
    const isActiveLetter =
      activeLetterSlugs.has(service.slug.toLocaleLowerCase("id-ID")) ||
      title === "suket aktif kuliah" ||
      title === "surat aktif kuliah" ||
      title === "surat keterangan aktif kuliah";
    (isActiveLetter ? activeLetters : otherServices).push(service);
  }
  return { activeLetters, otherServices };
}

export function showNativeLetterHistory(customCount: number, nativeCount: number) {
  return customCount === 0 || nativeCount > 0;
}
