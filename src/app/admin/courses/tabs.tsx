import { TabLinks } from "@/components/ui/tabs";

export function CatalogTabs({ active }: { active: "courses" | "batches" }) {
  return (
    <TabLinks
      active={active}
      tabs={[
        { key: "courses", label: "Courses", href: "/admin/courses" },
        { key: "batches", label: "Batches", href: "/admin/courses/batches" },
      ]}
    />
  );
}
