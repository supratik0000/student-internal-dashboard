import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav-links";

const nav: NavItem[] = [
  { href: "/parent", label: "My children", icon: "students", exact: true },
  { href: "/parent/attendance", label: "Attendance", icon: "attendance" },
  { href: "/parent/marks", label: "Marks", icon: "tests" },
  { href: "/parent/notices", label: "Notices", icon: "announcements" },
];

export default function ParentLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell title="Parent" home="/parent" nav={nav}>
      {children}
    </AppShell>
  );
}
