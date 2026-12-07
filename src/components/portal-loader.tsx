import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

const LOGO_SRC = "/assets/aistudio/logo__4__2bbbfe8e.png";

export function PortalLoader({
  label = "Memuat portal…",
  fullScreen = false,
  size = "lg",
  className,
}: {
  label?: string;
  fullScreen?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dimensionClass =
    size === "sm" ? "size-14" : size === "md" ? "size-20" : "size-24 sm:size-28";
  const imagePaddingClass = size === "sm" ? "p-2" : size === "md" ? "p-2.5" : "p-3";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn(
        "flex flex-col items-center justify-center gap-3 text-center",
        fullScreen ? "min-h-[65vh] px-4 py-16" : "py-8",
        className,
      )}
    >
      <div
        className={cn(
          "portal-loader-stage relative flex items-center justify-center",
          dimensionClass,
        )}
      >
        <span aria-hidden="true" className="portal-loader-impact" />
        <span aria-hidden="true" className="portal-loader-ring-yellow" />
        <span aria-hidden="true" className="portal-loader-ring-red" />
        <div
          className={cn(
            "relative z-10 flex size-[76%] items-center justify-center rounded-full bg-background/95 shadow-sm ring-1 ring-border/60",
            imagePaddingClass,
          )}
        >
          <picture className="block size-full">
            <source srcSet="/assets/aistudio/logo__4__2bbbfe8e.webp" type="image/webp" />
            <img
              src={LOGO_SRC}
              alt="Logo Fakultas Hukum Universitas Muhammadiyah Kendari"
              width={72}
              height={72}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="size-full object-contain"
            />
          </picture>
        </div>
      </div>
      {label && <p className="text-sm font-medium text-foreground/85">{label}</p>}
    </div>
  );
}

export function PortalRouteLoadingOverlay() {
  const isNavigating = useRouterState({
    select: (state) => state.status === "pending" && state.isLoading,
  });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const navigating = hydrated && isNavigating;
  if (!navigating) return null;

  return (
    <div
      data-portal-loading-overlay=""
      aria-hidden={!navigating}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-background/85 backdrop-blur-xs transition-opacity duration-200 pointer-events-auto"
    >
      <PortalLoader label="Memuat halaman…" />
    </div>
  );
}
