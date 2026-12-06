import { Link } from "@tanstack/react-router";
import { ArrowUpRight, UserRound, GraduationCap, BriefcaseBusiness } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProfilePortrait({
  photo,
  name,
  detail = false,
}: {
  photo: string | null;
  name: string;
  detail?: boolean;
}) {
  return (
    <div className={`profile-portrait ${detail ? "profile-portrait-detail" : ""}`}>
      <div className="profile-portrait-image">
        {photo ? (
          <img
            src={photo}
            alt={`Foto ${name}`}
            loading={detail ? "eager" : "lazy"}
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
    <article className="portal-card person-directory-card portal-reveal group flex h-full min-w-0 flex-col">
      <div className="person-directory-portrait relative flex justify-center px-4 pb-4 pt-10">
        <span className="absolute left-3 top-3 flex items-center gap-1.5 text-xs font-semibold text-primary">
          <Icon aria-hidden="true" className="size-3.5" />
          {kind === "dosen" ? "Dosen" : "Tenaga kependidikan"}
        </span>
        <ProfilePortrait photo={photo} name={name} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col px-4 pb-3 pt-3">
        <h2 className="break-words text-base font-bold leading-6">
          <Link to={to} params={{ slug }} className="transition-colors hover:text-primary">
            {name}
          </Link>
        </h2>
        {subtitle && (
          <p className="mt-1 break-words text-sm font-medium text-primary">{subtitle}</p>
        )}
        {unit && (
          <p className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
            <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span className="break-words">{unit}</span>
          </p>
        )}
        {description && (
          <p className="mt-2 line-clamp-2 break-words text-sm leading-5 text-muted-foreground">
            {description}
          </p>
        )}
        <div className="mt-auto pt-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="w-full justify-between border-t border-border rounded-none px-0 text-primary hover:bg-transparent hover:text-primary"
          >
            <Link to={to} params={{ slug }}>
              Lihat profil
              <ArrowUpRight
                aria-hidden="true"
                className="size-4 transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5"
              />
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
