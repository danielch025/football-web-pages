"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Step 2 (r2 §2.2): navigation is our six pages, in Chinese. Replaces the
// base's seven English links and its marketing call-to-action (which pointed
// at a route that does not exist).
// Removed: the marketing CTA, the snapshot props + drawer-only snapshot link
// (frozen snapshots are wired in Step 7; until then there is no snapshot
// link), and the narrow-viewport collapse set (six short Chinese labels fit
// the desktop bar; the mobile drawer handles narrow screens).
// Active-link detection is basePath-safe: Next.js 15.5.29's usePathname()
// returns the pathname with basePath stripped (app-router.js applies
// removeBasePath), so comparing against "/" / "/matches/" etc. is correct
// on the live Pages site (basePath "/football-web-pages") as well as locally.
const LINKS = [
  { href: "/", label: "首页" },
  { href: "/matches/", label: "在售" },
  { href: "/match/", label: "单场" },
  { href: "/picks/", label: "推荐" },
  { href: "/history/", label: "历史" },
  { href: "/model/", label: "模型" },
];

// Phone UX 2026-12-03 (audit P9): the bottom tab bar (phones only) shows
// the four most-used pages. It is a separate export rendered in
// layout.tsx after the footer, so no transformed ancestor breaks its
// position: fixed. Same basePath-safe active detection as MainNav.
const TAB_LINKS = [
  { href: "/", label: "首页" },
  { href: "/matches/", label: "在售" },
  { href: "/picks/", label: "推荐" },
  { href: "/model/", label: "模型" },
];

export function TabBar() {
  const pathname = usePathname();
  const currentPath = pathname.replace(/\/$/, "");
  const isActive = (href: string) => {
    const t = href.replace(/\/$/, "");
    return t === "" ? currentPath === "" : currentPath === t || currentPath.startsWith(`${t}/`);
  };
  return (
    <nav className="tabbar" aria-label="底部导航">
      {TAB_LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={isActive(link.href) ? "is-active" : ""}
          aria-current={isActive(link.href) ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function MainNav() {
  const pathname = usePathname();
  const currentPath = pathname.replace(/\/$/, "");
  const [open, setOpen] = useState(false);

  // Close the drawer whenever the route changes.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const isActive = (href: string) => {
    const t = href.replace(/\/$/, "");
    return t === "" ? currentPath === "" : currentPath === t || currentPath.startsWith(`${t}/`);
  };

  return (
    <>
      <button
        type="button"
        className="nav-toggle"
        aria-label={open ? "关闭菜单" : "打开菜单"}
        aria-expanded={open}
        aria-controls="primary-nav"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`nav-toggle-bars${open ? " is-open" : ""}`} aria-hidden><i /><i /><i /></span>
      </button>

      {open && <button type="button" className="nav-scrim" aria-label="关闭菜单" onClick={() => setOpen(false)} />}

      <nav id="primary-nav" className={`main${open ? " is-open" : ""}`} aria-label="主导航">
        <div className="nav-drawer-head">
          <span>足球预测</span>
          <span>菜单</span>
        </div>
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={isActive(link.href) ? "is-active" : ""}
            aria-current={isActive(link.href) ? "page" : undefined}
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
