"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

export type NavItem = { href: string; label: string; icon: IconName; count?: number; also?: string[] };

/** Top navigation. Runs in the browser so the active tab follows every page change.
 *  Below 1860px it sits on its own row and scrolls sideways instead of squeezing the header. */
export function MainNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="scroll-x no-scrollbar fade-x -mx-1 flex min-w-0 gap-0.5 px-1">
      {items.map((n) => {
        const active = [n.href, ...(n.also ?? [])].some((h) => path === h || path.startsWith(`${h}/`));
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`relative inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-sm transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:transition-colors ${
              active ? "text-white after:bg-[#4f8fe6]" : "text-white/60 hover:text-white after:bg-transparent"
            }`}
          >
            
            {n.label}
            {!!n.count && (
              <span className="num min-w-[18px] rounded-full bg-crit px-1.5 text-center text-[11px] font-medium leading-[18px] text-white" aria-label={`${n.count} waiting`}>
                {n.count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Light / dark switch. Remembers the choice in a cookie; with no choice it follows the system. */
export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `theme=${next ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
    setDark(next);
  };
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" onClick={toggle} className="btn-shell btn-icon" aria-label={label} title={label}>
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );
}
