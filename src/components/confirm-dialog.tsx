import { useEffect, useState } from "react";
import { AlertTriangle, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Request =
  | {
      kind: "confirm";
      title: string;
      description?: string | undefined;
      confirmLabel: string;
      destructive: boolean;
      resolve: (v: boolean) => void;
    }
  | {
      kind: "prompt";
      title: string;
      description?: string | undefined;
      defaultValue: string;
      placeholder?: string | undefined;
      resolve: (v: string | null) => void;
    };

let push: ((r: Request) => void) | null = null;

/** Portal-styled replacement for window.confirm. */
export function confirmAction(
  title: string,
  opts: { description?: string | undefined; confirmLabel?: string; destructive?: boolean } = {},
) {
  return new Promise<boolean>((resolve) => {
    if (!push) return resolve(false);
    push({
      kind: "confirm",
      title,
      description: opts.description,
      confirmLabel: opts.confirmLabel ?? "Hapus",
      destructive: opts.destructive ?? true,
      resolve,
    });
  });
}

/** Portal-styled replacement for window.prompt. Resolves null when cancelled. */
export function promptInput(
  title: string,
  opts: { description?: string | undefined; defaultValue?: string; placeholder?: string } = {},
) {
  return new Promise<string | null>((resolve) => {
    if (!push) return resolve(null);
    push({
      kind: "prompt",
      title,
      description: opts.description,
      defaultValue: opts.defaultValue ?? "",
      placeholder: opts.placeholder,
      resolve,
    });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState<Request | null>(null);
  const [value, setValue] = useState("");
  useEffect(() => {
    push = (r) => {
      setValue(r.kind === "prompt" ? r.defaultValue : "");
      setReq(r);
    };
    return () => {
      push = null;
    };
  }, []);

  function close(ok: boolean) {
    if (!req) return;
    if (req.kind === "confirm") req.resolve(ok);
    else req.resolve(ok ? value : null);
    setReq(null);
  }

  return (
    <Dialog
      open={req !== null}
      onOpenChange={(open) => {
        if (!open) close(false);
      }}
    >
      <DialogContent className="overflow-hidden rounded-2xl border-border/70 p-0 shadow-2xl sm:max-w-md">
        {req && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              close(true);
            }}
            className="space-y-5 p-1"
          >
            <DialogHeader className="flex-row items-start gap-3 space-y-0 rounded-xl bg-muted/40 p-4 text-left">
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-full ${req.kind === "confirm" && req.destructive ? "bg-destructive/10 text-destructive" : "bg-campus-gold/20 text-primary"}`}
              >
                {req.kind === "confirm" ? (
                  <AlertTriangle aria-hidden="true" className="size-5" />
                ) : (
                  <PenLine aria-hidden="true" className="size-5" />
                )}
              </span>
              <div className="min-w-0 space-y-1.5">
                <DialogTitle>{req.title}</DialogTitle>
                <DialogDescription>
                  {req.description ??
                    (req.kind === "confirm"
                      ? "Tindakan ini tidak dapat dibatalkan."
                      : "Isi kolom di bawah lalu tekan Simpan.")}
                </DialogDescription>
              </div>
            </DialogHeader>
            {req.kind === "prompt" && (
              <Input
                autoFocus
                value={value}
                placeholder={req.placeholder}
                onChange={(e) => setValue(e.target.value)}
                aria-label={req.title}
                className="h-11 rounded-xl focus-visible:ring-2"
              />
            )}
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={() => close(false)}>
                Batal
              </Button>
              {req.kind === "confirm" ? (
                <Button
                  type="submit"
                  autoFocus
                  variant={req.destructive ? "destructive" : "default"}
                  className={req.destructive ? "" : "portal-gradient"}
                >
                  {req.confirmLabel}
                </Button>
              ) : (
                <Button type="submit" className="portal-gradient">
                  Simpan
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
