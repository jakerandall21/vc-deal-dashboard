"use client";
import { Suspense } from "react";
import Link from "next/link";
import { dataThrough } from "@/lib/v2";
import { useData, useDataset } from "./DataProvider";
import { useGlobalState } from "./useGlobalState";
import { ThemeControl } from "./ThemeControl";
import s from "./shell.module.css";

/** Primary sections in nav order. `match` decides which section a path belongs to. */
export const NAV: { href: string; label: string; match: (p: string) => boolean }[] = [
  { href: "/", label: "Brief", match: (p) => p === "/" },
  { href: "/explore", label: "Explore", match: (p) => p === "/explore" || p.startsWith("/explore/") },
  { href: "/companies", label: "Companies and deals", match: (p) => p === "/companies" || p.startsWith("/company/") },
  { href: "/themes", label: "Themes", match: (p) => p === "/themes" || p.startsWith("/themes/") },
  { href: "/methods", label: "Methods", match: (p) => p === "/methods" },
];

/** aria-current: "page" on the section's own page, "true" on pages inside the section. */
function current(pathname: string, item: (typeof NAV)[number]): "page" | "true" | undefined {
  if (pathname === item.href) return "page";
  return item.match(pathname) ? "true" : undefined;
}

function NavLinks() {
  const ds = useDataset();
  const { href, pathname } = useGlobalState(ds);
  return (
    <ul>
      {NAV.map((item) => (
        <li key={item.href}>
          <Link href={href(item.href)} aria-current={current(pathname, item)}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ProductLink() {
  const ds = useDataset();
  const { href } = useGlobalState(ds);
  return <Link href={href("/")}>Venture deal activity</Link>;
}

function DataThrough() {
  const d = useData();
  if (d.status !== "ready") return null;
  return <span>{dataThrough(d.ds).text}</span>;
}

/** Site header: product title, data-through date, theme control and the primary nav. */
export function SiteHeader() {
  return (
    <header className={s.header}>
      <div className={s.frame}>
        <div className={s.headerTop}>
          <p className={s.product}>
            <Suspense fallback={<Link href="/">Venture deal activity</Link>}>
              <ProductLink />
            </Suspense>
          </p>
          <div className={s.meta}>
            <DataThrough />
            <ThemeControl />
          </div>
        </div>
        <nav className={s.nav} aria-label="Primary">
          <Suspense fallback={<NavFallbackStatic />}>
            <NavLinks />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

/** Static nav for the prerendered shell (no URL hooks at all). */
function NavFallbackStatic() {
  return (
    <ul>
      {NAV.map((item) => (
        <li key={item.href}>
          <Link href={item.href}>{item.label}</Link>
        </li>
      ))}
    </ul>
  );
}

