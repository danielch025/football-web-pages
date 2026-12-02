"use client";
// Kickoff time, ALWAYS in Beijing time (Asia/Shanghai) — r2 §2.2 / B5.
// This fix is pulled forward from Step 2 (same rationale as the LiveClock
// fix in the Step 0.5 closure): the Step 1 match pages display kickoff
// times, and they must not depend on the visitor's device timezone.
// The format uses an explicit timeZone + zh-CN locale, so the server
// prerender and the client hydration produce the identical string (no
// hydration mismatch, no UTC placeholder flash).
// Step 2: the Countdown unit labels are Chinese (天/时/分/秒); the countdown
// itself is a duration (target minus now), so it is timezone-independent.
import { useEffect, useState } from "react";

const TIME_ZONE = "Asia/Shanghai";

function formatKickoff(iso: string, style?: "long" | "time"): string {
  const d = new Date(iso);
  if (style === "time") {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  }
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function Kickoff({ iso, style }: { iso: string; style?: "long" | "time" }) {
  const [txt] = useState(() => `${formatKickoff(iso, style)} 北京时间`);
  return <span className="tnum">{txt}</span>;
}

export function Countdown({ target, label }: { target: string; label: string }) {
  const [t, setT] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setT(Math.max(0, new Date(target).getTime() - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [target]);
  if (t === null) return <span className="mono tnum" style={{ fontSize: 12, color: "var(--muted)" }}>{label}</span>;
  const d = Math.floor(t / 86400000), h = Math.floor(t / 3600000) % 24,
    m = Math.floor(t / 60000) % 60, s = Math.floor(t / 1000) % 60;
  const seg = (v: number, u: string) => (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", minWidth: 44 }}>
      <b className="tnum" style={{ fontFamily: "var(--font-head)", fontSize: 26, lineHeight: 1 }}>{String(v).padStart(2, "0")}</b>
      <span className="mono" style={{ fontSize: 9, letterSpacing: ".14em", color: "var(--muted)", textTransform: "uppercase", marginTop: 4 }}>{u}</span>
    </span>
  );
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      {seg(d, "天")}<span style={{ color: "var(--faint)" }}>:</span>
      {seg(h, "时")}<span style={{ color: "var(--faint)" }}>:</span>
      {seg(m, "分")}<span style={{ color: "var(--faint)" }}>:</span>
      {seg(s, "秒")}
    </span>
  );
}
