import logo from "@/assets/umkendari-fakultas-hukum-logo.png.asset.json";
import { cn } from "@/lib/utils";
import { useLoaderData } from "@tanstack/react-router";
import { brandText } from "@/lib/portal-brand";
import { normalizePublicMediaText } from "@/lib/public-media-url";

export function PortalLogo({ className, src }: { className?: string; src?: string | null }) {
  const data = useLoaderData({ from: "__root__" });
  const source = normalizePublicMediaText(
    (src === undefined ? data.portal.identity?.logo_url : src) || logo.url,
  );
  const text = brandText(data.portal.identity);
  return (
    <>
      <img
        key={source}
        src={source}
        alt="Universitas Muhammadiyah Kendari — Fakultas Hukum"
        decoding="async"
        onError={(event) => {
          if (!event.currentTarget.dataset["fallback"]) {
            event.currentTarget.dataset["fallback"] = "1";
            event.currentTarget.src = "/logo-fh-umkendari.webp";
          }
        }}
        className={cn(
          "block h-auto max-h-10 sm:max-h-12 w-auto max-w-full object-contain object-left dark:rounded-lg dark:bg-[#F5F5F5] dark:px-2.5 dark:py-1 dark:shadow-xs dark:ring-1 dark:ring-[#D5A832]/40",
          className,
        )}
      />
      {text.name && (
        <span className="mt-1 block line-clamp-2 break-words text-sm font-semibold leading-snug">
          {text.name}
        </span>
      )}
      {text.description && (
        <span className="mt-1 block line-clamp-2 break-words text-xs font-normal leading-relaxed opacity-80">
          {text.description}
        </span>
      )}
    </>
  );
}
