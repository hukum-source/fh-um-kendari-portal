const COUNTRY_SHORT_NAMES: Record<string, string> = {
  AE: "UEA",
  AR: "ARGE",
  AT: "AT",
  AU: "AUS",
  BE: "BELG",
  BN: "BRUN",
  BR: "BRAS",
  CA: "KANA",
  CH: "SWIS",
  CN: "CHN",
  DE: "JERM",
  DK: "DENM",
  EG: "MESI",
  ES: "SPAN",
  FI: "FINL",
  FR: "PRAN",
  GB: "UK",
  HK: "HK",
  ID: "INDO",
  IE: "IRLA",
  IN: "INDI",
  IT: "ITAL",
  JP: "JPN",
  KR: "KOR",
  MY: "MLY",
  NL: "BELA",
  NO: "NORW",
  NZ: "NZ",
  PH: "FILI",
  PL: "POLA",
  PT: "PORT",
  RU: "RUSI",
  SA: "SAUD",
  SE: "SWED",
  SG: "SING",
  TH: "THAI",
  TR: "TURK",
  TW: "TAIW",
  US: "USA",
  VN: "VIET",
  ZA: "AFSL",
};

const SKIPPED_PREFIXES = new Set(["republik", "kepulauan", "negara", "federasi", "kerajaan"]);

export function getCountryFullName(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return "";
  try {
    return new Intl.DisplayNames(["id"], { type: "region" }).of(normalized) ?? normalized;
  } catch {
    return normalized;
  }
}

export function getCountryShortName(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return "";
  const mapped = COUNTRY_SHORT_NAMES[normalized];
  if (mapped) return mapped;

  const fullName = getCountryFullName(normalized);
  if (!fullName || fullName === normalized) return normalized;

  const words = fullName
    .split(/[\s-]+/)
    .map((word) => word.replace(/[^A-Za-z]/g, ""))
    .filter(Boolean);

  const significantWord =
    words.find((word) => !SKIPPED_PREFIXES.has(word.toLowerCase())) ?? words[0] ?? normalized;

  return significantWord.slice(0, 4).toUpperCase();
}
