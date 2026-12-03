// UNUSED since UI fix round 10 (2026-12-03). Do NOT use for frozen numbers.
//
// The component animates a number from useState(0) up to `end` when it
// becomes 40% visible. That zero start rendered "0 场" on first paint (and
// forever with JS off) for the homepage "已核验在售场次" cell, while the
// wording sentence right below said 14 — so round 10 replaced its only
// use site (app/page.tsx) with a static render of the frozen value.
//
// Kept in the tree only because the snapshot push used for site deploys
// cannot delete files (omission != deletion). Delete this file with a
// git push (or the GitHub web UI) when convenient; nothing imports it.
"use client";
import { useEffect, useRef, useState } from "react";

export function CountUp({ end, suffix = "", duration = 1200 }: { end: number; suffix?: string; duration?: number }) {
  const [v, setV] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started.current) return;
      started.current = true;
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / duration);
        setV(Math.round(end * (1 - Math.pow(1 - k, 3))));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [end, duration]);

  return <span ref={ref} className="tnum">{v.toLocaleString("en-US")}{suffix}</span>;
}
