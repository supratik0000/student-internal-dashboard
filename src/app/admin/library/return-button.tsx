import { returnBook } from "./actions";
import { Button } from "@/components/ui/button";
import { ConfirmForm } from "@/components/ui/confirm-form";

export function ReturnButton({ issueId, title, studentName }: { issueId: string; title: string; studentName: string }) {
  return (
    <ConfirmForm action={returnBook} confirmText={`Record "${title}" as returned by ${studentName} today?`} className="flex justify-end">
      <input type="hidden" name="issueId" value={issueId} />
      <Button type="submit" variant="secondary" size="sm">Mark returned</Button>
    </ConfirmForm>
  );
}
