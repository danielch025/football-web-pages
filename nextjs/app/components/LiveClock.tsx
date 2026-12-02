"use client";

import { useEffect, useState } from "react";

function timeNow() {
  // Step 0.5 closure (B5, 2026-12-02): fixed to Asia/Shanghai. The previous
  // `undefined` locale used the browser's local timezone, so the clock showed
  // UTC/Denver time instead of Beijing time outside China.
  return new Intl.DateTimeFormat(undefined, {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function LiveClock({ compact = false }: { compact?: boolean }) {
  const [time, setTime] = useState("--:--:--");

  useEffect(() => {
    const tick = () => setTime(timeNow());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className={`live-clock${compact ? " is-compact" : ""}`} aria-label={`Local time ${time}`}>
      <span className="live-clock-dot" aria-hidden />
      <span className="live-clock-label">model live</span>
      <time className="tnum">{time}</time>
    </span>
  );
}
