import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import type { NavItem } from "@/components/shell/nav-links";

const nav: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "dashboard", exact: true },
  { href: "/admin/students", label: "Students", icon: "students", section: "Students & fees" },
  { href: "/admin/fees", label: "Fees", icon: "fees" },
  { href: "/admin/demos", label: "Demo Classes", icon: "demos" },
  { href: "/admin/id-cards", label: "ID Cards", icon: "idCard" },
  { href: "/admin/courses", label: "Courses & Batches", icon: "courses", section: "Teaching" },
  { href: "/admin/attendance", label: "Attendance", icon: "attendance" },
  { href: "/admin/tests", label: "Tests & Marks", icon: "tests" },
  { href: "/admin/mock-tests", label: "Mock Tests", icon: "exam" },
  { href: "/admin/checking", label: "Paper Checking", icon: "checking" },
  { href: "/admin/materials", label: "Study Material", icon: "materials" },
  { href: "/admin/placements", label: "Placements & Jobs", icon: "placements", section: "Careers & library" },
  { href: "/admin/library", label: "Library", icon: "library" },
  { href: "/admin/announcements", label: "Announcements", icon: "announcements", section: "Messages" },
  { href: "/admin/notifications", label: "Notifications", icon: "notifications" },
  // Staff comes last because branch admins don't see it, and the section label sits on the first item.
  { href: "/admin/data", label: "Import & Export", icon: "data", section: "Setup" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
  { href: "/admin/staff", label: "Staff", icon: "staff", superAdminOnly: true },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell title="Admin" home="/admin" nav={nav}>
      {children}
    </AppShell>
  );
}
