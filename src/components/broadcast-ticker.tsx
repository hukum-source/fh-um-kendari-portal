import { useState, type CSSProperties } from "react";
import { Megaphone, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  announcementAudienceLabels,
  computeTickerDurationSeconds,
  formatBroadcastSnippet,
  type AnnouncementAudience,
  type PublicBroadcast,
} from "@/lib/announcements";
import { formatWitaDateTime } from "@/lib/portal-dates";

export function BroadcastTicker({
  items,
  variant = "public",
}: {
  items: PublicBroadcast[];
  variant?: "public" | "dashboard";
}) {
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<PublicBroadcast | null>(null);

  if (items.length === 0) return null;

  const duration = computeTickerDurationSeconds(items);

  return (
    <>
      <section
        aria-label="Pesan siaran berjalan"
        data-broadcast-ticker=""
        className={`border-b border-primary/20 bg-soft-red text-foreground ${
          variant === "dashboard" ? "px-4 sm:px-6" : ""
        }`}
      >
        <div
          className={`flex items-center gap-2.5 py-1.5 ${
            variant === "public" ? "mx-auto max-w-portal px-3 sm:px-6 lg:px-8" : ""
          }`}
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-primary px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-primary-foreground">
            <Megaphone aria-hidden="true" className="size-3.5" />
            <span>Broadcast</span>
          </span>

          <div
            className="broadcast-marquee-viewport min-w-0 flex-1 overflow-hidden"
            aria-live="off"
          >
            <div
              className="broadcast-marquee-track"
              data-paused={paused ? "true" : "false"}
              style={{ "--broadcast-duration": `${duration}s` } as CSSProperties}
            >
              {items.map((item, index) => {
                const snippet = formatBroadcastSnippet(item.body);
                return (
                  <span key={item.id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-1 py-0.5 text-left text-xs font-medium text-foreground transition-colors hover:text-primary focus-visible:underline sm:text-[13px]"
                      title="Klik untuk membaca detail pengumuman"
                    >
                      <strong className="font-bold text-primary">{item.title}</strong>
                      {snippet && <span className="text-foreground/85">— {snippet}</span>}
                    </button>
                    {index < items.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="mx-5 inline-block size-1.5 shrink-0 rounded-full bg-campus-gold"
                      />
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-primary hover:bg-primary/10"
            aria-label={paused ? "Lanjutkan pesan berjalan" : "Jeda pesan berjalan"}
            title={paused ? "Lanjutkan" : "Jeda"}
            onClick={() => setPaused((current) => !current)}
          >
            {paused ? (
              <Play aria-hidden="true" className="size-3.5" />
            ) : (
              <Pause aria-hidden="true" className="size-3.5" />
            )}
          </Button>
        </div>
      </section>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="portal-dialog max-w-xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-start gap-2 text-left">
                  <Megaphone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                  <span>{selected.title}</span>
                </DialogTitle>
                <DialogDescription className="text-left">
                  Diterbitkan {formatWitaDateTime(selected.published_at ?? selected.created_at)} ·{" "}
                  {selected.audience_roles
                    .map((role) => announcementAudienceLabels[role as AnnouncementAudience] ?? role)
                    .join(", ")}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[60dvh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {selected.body}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
