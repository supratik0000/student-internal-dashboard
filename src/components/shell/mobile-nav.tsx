"use client";

import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { NavLinks, type NavItem } from "./nav-links";

export function MobileNav({
  items,
  title,
  brand,
  contact,
}: {
  items: NavItem[];
  title: string;
  brand: ReactNode;
  contact: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="shrink-0 md:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <nav className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-gradient-to-b from-navy-900 to-navy-800 p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="min-w-0">{brand}</div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Close menu"
              >
                <X className="size-4" />
              </button>
            </div>
            <NavLinks items={items} onNavigate={() => setOpen(false)} />
            <div className="-mx-4 mt-4">{contact}</div>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
