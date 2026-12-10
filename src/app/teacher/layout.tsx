import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav-links";

const nav: NavItem[] = [
  { href: "/teacher", label: "Dashboard", icon: "dashboard", exact: true },
  { href: "/teacher/attendance", label: "Attendance", icon: "attendance" },
  { href: "/teacher/tests", label: "Tests & Marks", icon: "tests" },
  { href: "/teacher/checking", label: "Paper Checking", icon: "checking" },
  { href: "/teacher/materials", label: "Study Material", icon: "materials" },
  { href: "/teacher/notices", label: "Notices", icon: "announcements" },
];

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell title="Teacher" home="/teacher" nav={nav}>
      {children}
    </AppShell>
  );
}
