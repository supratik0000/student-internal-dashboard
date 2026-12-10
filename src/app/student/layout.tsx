import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav-links";

const nav: NavItem[] = [
  { href: "/student", label: "Dashboard", icon: "dashboard", exact: true },
  { href: "/student/fees", label: "My Fees", icon: "fees" },
  { href: "/student/attendance", label: "My Attendance", icon: "attendance" },
  { href: "/student/marks", label: "My Marks", icon: "tests" },
  { href: "/student/exams", label: "Mock Tests", icon: "exam" },
  { href: "/student/materials", label: "Study Material", icon: "materials" },
  { href: "/student/notices", label: "Notices", icon: "announcements" },
  { href: "/student/library", label: "Library", icon: "library" },
  { href: "/student/jobs", label: "Jobs & Placements", icon: "placements" },
  { href: "/student/id-card", label: "ID Card", icon: "idCard" },
  { href: "/student/profile", label: "My Profile", icon: "profile" },
];

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell title="Student" home="/student" nav={nav}>
      {children}
    </AppShell>
  );
}
