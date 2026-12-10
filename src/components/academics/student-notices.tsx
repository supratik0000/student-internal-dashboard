import { requireOnboardedStudent } from "@/lib/domain/student";
import { NoticesScreen } from "./notice-list";
import type { SearchParams } from "./helpers";

// Content of the student Notices page.
export async function StudentNotices({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { student } = await requireOnboardedStudent();
  return <NoticesScreen audiences={["students"]} context={{ studentId: student.id }} sp={await searchParams} path="/student/notices" />;
}
