import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { TabLinks } from "@/components/ui/tabs";
import { textParam, type SearchParams } from "./helpers";

type Child = { studentId: string; name: string };

// The child a parent's page is showing. Only a child from the parent's own confirmed list
// can be chosen, so changing the address can't open another family's record.
export function pickChild<T extends Child>(children: T[], sp: SearchParams) {
  const wanted = textParam(sp.child);
  return children.find((c) => c.studentId === wanted) ?? children[0];
}

// Tabs for switching between children. A parent with one child doesn't need them.
export function ChildTabs({ items, active, href }: { items: Child[]; active: string; href: (studentId: string) => string }) {
  if (items.length < 2) return null;
  return <TabLinks active={active} tabs={items.map((c) => ({ key: c.studentId, label: c.name, href: href(c.studentId) }))} />;
}

export function NoChildren() {
  return (
    <Card>
      <EmptyState title="No children linked to your account">Please contact the centre.</EmptyState>
    </Card>
  );
}
