"use client";

import { useEffect, useState } from "react";

function timeNow() {
  // Step 0.5 closure (B5, 2026-12-02): fixed to Asia/Shanghai. The previous
  // `undefined` locale used the browser's local timezone, so the clock showed
  // UTC/Denver time instead of Beijing time outside China.
  // Step 2: locale is explicit "zh-CN" too (an `undefined` locale could render
  // non-Latin digits on some devices); the visible label and aria-label say
  // 北京时间, not the old English label / aria-label (Step 0.5 leftover).
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function LiveClock({ compact = false }: { compact?: boolean }) {
  // UI fix 2026-12-03 (round 5, issue 8): the clock used to render
  // "北京时间 --:--:--" for about a second on first load (placeholder
  // state, ticked in only after mount). Start at null and render no
  // <time> at all until the first tick, so nothing flashes a fake value.
  // The label and aria-label keep the "北京时间 ${time}" / "北京时间"
  // forms (step2:125/126 assert those substrings in this source).
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setTime(timeNow());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className={`live-clock${compact ? " is-compact" : ""}`} aria-label={time ? `北京时间 ${time}` : "北京时间"}>
      <span className="live-clock-dot" aria-hidden />
      <span className="live-clock-label">北京时间</span>
      {time ? <time className="tnum">{time}</time> : null}
    </span>
  );
}
