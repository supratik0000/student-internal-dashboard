"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote,
  Bell,
  BookOpen,
  Briefcase,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  Contact,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Library,
  Megaphone,
  Presentation,
  Settings,
  User,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

// Icons are referenced by name because components can't be passed from Server to Client Components.
const icons = {
  dashboard: LayoutDashboard,
  students: Users,
  courses: BookOpen,
  fees: Banknote,
  demos: Presentation,
  attendance: CalendarCheck,
  tests: ClipboardList,
  placements: Briefcase,
  library: Library,
  announcements: Megaphone,
  settings: Settings,
  profile: User,
  batches: GraduationCap,
  materials: FolderOpen,
  idCard: Contact,
  staff: UserCog,
  data: FileSpreadsheet,
  notifications: Bell,
  exam: ClipboardCheck,
  checking: FileCheck2,
} satisfies Record<string, LucideIcon>;

// The menu sits on the dark navy sidebar and phone drawer.
// `section` starts a labelled group in the menu; items after it without one stay in it.
export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof icons;
  exact?: boolean;
  superAdminOnly?: boolean;
  section?: string;
};

const linkClass = "flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors";

function SectionHeading({ item, index }: { item: NavItem; index: number }) {
  if (!item.section) return null;
  return (
    <li className={cn("px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500", index ? "pt-4" : "pt-1")} aria-hidden>
      {item.section}
    </li>
  );
}

export function NavLinks({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-0.5">
      {items.map((item, index) => {
        const Icon = icons[item.icon];
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Fragment key={item.href}>
            <SectionHeading item={item} index={index} />
            <li>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  linkClass,
                  active
                    ? "bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-md shadow-indigo-950/40"
                    : "text-slate-300 hover:bg-white/5 hover:text-white",
                )}
              >
                <Icon className={cn("size-4", active ? "text-accent-300" : "text-slate-400")} aria-hidden />
                {item.label}
              </Link>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}

// Plain list without active state, shown while the pathname is not yet known.
export function NavLinksFallback({ items }: { items: NavItem[] }) {
  return (
    <ul className="space-y-0.5">
      {items.map((item, index) => {
        const Icon = icons[item.icon];
        return (
          <Fragment key={item.href}>
            <SectionHeading item={item} index={index} />
            <li>
              <Link href={item.href} className={cn(linkClass, "text-slate-300 hover:bg-white/5 hover:text-white")}>
                <Icon className="size-4 text-slate-400" aria-hidden />
                {item.label}
              </Link>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}
