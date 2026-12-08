import { Link, useLoaderData } from "@tanstack/react-router";
import { ArrowUpRight, UserRound, GraduationCap, BriefcaseBusiness } from "lucide-react";
import fallbackLogoAsset from "@/assets/umkendari-fakultas-hukum-logo.png.asset.json";
import { normalizePublicMediaText } from "@/lib/public-media-url";

export function ProfilePortrait({
  photo,
  name,
  detail = false,
  logoSrc,
}: {
  photo: string | null;
  name: string;
  detail?: boolean;
  logoSrc?: string | null;
}) {
  const rootData = useLoaderData({ from: "__root__" }) as
    | {
        portal?: { identity?: { logo_url?: string | null } | null };
      }
    | undefined;
  const resolvedLogoSrc =
    normalizePublicMediaText(
      (logoSrc === undefined ? rootData?.portal?.identity?.logo_url : logoSrc) ||
        fallbackLogoAsset.url,
    ) || fallbackLogoAsset.url;

  return (
    <div className={`profile-portrait ${detail ? "profile-portrait-detail" : ""}`}>
      {photo && (
        <div
          data-testid="profile-portrait-web-logo"
          aria-hidden="true"
          className={`flex items-center justify-start bg-transparent ${detail ? "mb-2" : "mb-1"}`}
        >
          <img
            src={resolvedLogoSrc}
            alt=""
            decoding="async"
            onError={(event) => {
              if (!event.currentTarget.dataset["fallback"]) {
                event.currentTarget.dataset["fallback"] = "1";
                event.currentTarget.src = "/logo-fh-umkendari.webp";
              }
            }}
            className={`block w-auto bg-transparent object-contain object-left ${
              detail ? "h-6 max-w-[65%] sm:h-7" : "h-3.5 max-w-[78%] sm:h-4"
            }`}
          />
        </div>
      )}
      <div className="profile-portrait-image">
        {photo ? (
          <img
            src={photo}
            alt={`Foto ${name}`}
            loading={detail ? "eager" : "lazy"}
            decoding="async"
            className="h-full w-full object-contain"
          />
        ) : (
          <UserRound aria-hidden="true" className="size-16 text-muted-foreground" />
        )}
      </div>
    </div>
  );
}

export function PersonProfileCard({
  kind,
  slug,
  name,
  photo,
  subtitle,
  unit,
  description,
}: {
  kind: "dosen" | "tendik";
  slug: string;
  name: string;
  photo: string | null;
  subtitle: string;
  unit: string;
  description: string;
}) {
  const Icon = kind === "dosen" ? GraduationCap : BriefcaseBusiness;
  const to = kind === "dosen" ? "/dosen/$slug" : "/tendik/$slug";
  return (
    <article className="portal-card person-directory-card portal-reveal group flex h-full min-w-0 items-start gap-4 p-4 sm:p-5">
      <Link to={to} params={{ slug }} className="shrink-0" aria-label={`Lihat profil ${name}`}>
        <ProfilePortrait photo={photo} name={name} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <h2 className="break-words text-base font-bold leading-snug text-foreground">
          <Link to={to} params={{ slug }} className="transition-colors hover:text-primary">
            {name}
          </Link>
        </h2>
        {subtitle && (
          <p className="mt-1 break-words text-xs font-semibold text-primary">{subtitle}</p>
        )}
        {unit && (
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary/75" />
            <span className="break-words">{unit}</span>
          </p>
        )}
        {description && (
          <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
        <div className="mt-auto pt-3">
          <Link
            to={to}
            params={{ slug }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:underline"
          >
            Lihat profil
            <ArrowUpRight
              aria-hidden="true"
              className="size-3.5 transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      </div>
    </article>
  );
}
