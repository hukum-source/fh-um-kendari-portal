import { Link } from "@tanstack/react-router";
import { CalendarDays, MapPin } from "lucide-react";
import { formatAgendaBadgeParts, formatWitaDate } from "@/lib/portal-dates";

export interface AgendaCardItem {
  id: string;
  slug: string;
  title: string;
  starts_at: string;
  ends_at?: string | null;
  location: string | null;
}

export function AgendaCard({ item }: { item: AgendaCardItem }) {
  const { day, monthShort, year } = formatAgendaBadgeParts(item.starts_at);
  const locationText = item.location?.trim() || "—";

  return (
    <Link
      to="/agenda/$slug"
      params={{ slug: item.slug }}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-[#303441] dark:bg-[#171A26] dark:hover:border-campus-gold/50 dark:hover:bg-[#1D202C]"
    >
      <div className="portal-gradient flex min-h-[76px] items-center gap-3.5 px-4 py-3 text-white dark:bg-gradient-to-r dark:from-[#781719] dark:to-[#951f29]">
        <div aria-hidden="true" className="w-14 shrink-0 text-center tabular-nums">
          <p className="text-xl font-extrabold leading-none text-white">{day}</p>
          {(monthShort || year) && (
            <p className="mt-1 text-[10px] font-semibold uppercase leading-tight tracking-wide text-white/90">
              {[monthShort, year].filter(Boolean).join(" ")}
            </p>
          )}
        </div>
        <span aria-hidden="true" className="h-9 w-px shrink-0 bg-white/25 dark:bg-campus-gold/30" />
        <h3 className="min-w-0 flex-1 line-clamp-2 text-sm font-semibold leading-snug text-white transition-colors group-hover:text-campus-gold">
          {item.title}
        </h3>
      </div>

      <div className="flex flex-1 flex-col justify-center gap-1.5 bg-card px-4 py-3 text-xs text-muted-foreground transition-colors dark:bg-[#171A26] dark:group-hover:bg-[#1D202C]">
        <div className="flex min-w-0 items-center gap-2">
          <MapPin
            aria-hidden="true"
            className="size-3.5 shrink-0 text-primary dark:text-campus-gold"
          />
          <span className="truncate" title={locationText}>
            {locationText}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <CalendarDays
            aria-hidden="true"
            className="size-3.5 shrink-0 text-primary dark:text-campus-gold"
          />
          <time dateTime={item.starts_at} className="truncate tabular-nums">
            {formatWitaDate(item.starts_at)}
          </time>
        </div>
      </div>
    </Link>
  );
}
