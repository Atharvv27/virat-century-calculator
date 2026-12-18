"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/calculator", label: "Calculator" },
  { href: "/venues", label: "Venues" },
  { href: "/opposition", label: "Opposition" },
  { href: "/form", label: "Form" },
  { href: "/next-match", label: "Next Match" },
  { href: "/what-if", label: "What-if" },
  { href: "/model", label: "Model & Backtest" },
];

export default function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[var(--bg)]/92 backdrop-blur-md">
      <div className="tricolour" aria-hidden />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <span className="stamp" aria-hidden>
            100
          </span>
          <span className="leading-tight">
            <span className="block font-display text-[15px] font-bold tracking-tight text-[var(--ink)] sm:text-[17px]">
              Virat Kohli Century Calculator
            </span>
            <span className="block text-[11px] text-[var(--muted)]">Ek cricket fan ka data project · guarantee nahi</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-0.5 lg:flex">
          {LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`relative rounded-[4px] px-2 py-1.5 text-[13px] font-medium transition ${
                  active
                    ? "text-[var(--ink)] after:absolute after:inset-x-2 after:-bottom-[3px] after:h-[2px] after:bg-[var(--saffron)]"
                    : "text-[var(--ink-2)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          <Link
            href="/admin"
            className={`ml-1.5 rounded-[4px] border px-2 py-1 text-[12px] font-semibold transition ${
              isActive("/admin")
                ? "border-[var(--ink)] bg-[var(--ink)] text-[#fbf8f0]"
                : "border-[var(--line-strong)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            }`}
          >
            Admin
          </Link>
        </nav>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="btn btn-ghost px-3 py-1.5 lg:hidden"
        >
          {open ? "✕" : "☰"}
        </button>
      </div>

      {open && (
        <nav className="border-t border-[var(--line)] bg-[var(--card)] px-4 py-3 lg:hidden">
          <div className="grid grid-cols-2 gap-1">
            {[...LINKS, { href: "/admin", label: "Admin" }].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className={`rounded-[4px] px-3 py-2 text-sm font-medium ${
                  isActive(link.href) ? "bg-[var(--blue-soft)] text-[var(--blue)]" : "text-[var(--ink-2)] hover:bg-[var(--paper-2)]"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
