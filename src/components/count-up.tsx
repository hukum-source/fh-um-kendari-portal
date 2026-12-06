import { useEffect, useRef, useState } from "react";

/** Animates the first number inside a text (e.g. "1.250+") from 0 when it scrolls into view. */
export function CountUp({ value, duration = 1600 }: { value: string; duration?: number }) {
  const match = value.match(/\d[\d.,]*/);
  const raw = match?.[0] ?? "";
  const target = Number(raw.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !match || !Number.isFinite(target) || target === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const decimals =
      raw.includes(",") && !/[.,]\d{3}\b/.test(raw) ? (raw.split(",")[1]?.length ?? 0) : 0;
    const fmt = (n: number) =>
      n.toLocaleString("id-ID", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    const render = (n: number) => setShown(value.replace(raw, fmt(n)));
    render(0);
    let frame = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - start) / duration);
          render(target * (1 - Math.pow(1 - p, 3)));
          if (p < 1) frame = requestAnimationFrame(tick);
          else setShown(value);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      setShown(value);
    };
  }, [value]);
  return (
    <span ref={ref} className="tabular-nums">
      {shown}
    </span>
  );
}
