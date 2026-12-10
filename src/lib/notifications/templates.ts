import { formatDate, formatINR } from "@/lib/format";

export type Template = "fee_due_soon" | "fee_overdue" | "absence_alert" | "job_notice";

// What is saved with each queued message. `attempts` counts failed tries, because the
// notifications table has no column for it.
export type MessagePayload = {
  studentId: string;
  studentName: string;
  recipientName: string;
  // Empty when the message goes to the student because no parent is on record.
  parentId?: string;
  dueId?: string;
  title?: string;
  amount?: number;
  dueDate?: string;
  batchId?: string;
  batchName?: string;
  date?: string;
  noticeId?: string;
  organisation?: string;
  attempts?: number;
};

const money = (p: MessagePayload) => formatINR(p.amount ?? 0);

// One line for the admin's list.
export function describeMessage(template: string, p: MessagePayload) {
  switch (template) {
    case "fee_due_soon":
      return `Fee reminder for ${p.studentName}: ${p.title}, ${money(p)}, due ${formatDate(p.dueDate)}`;
    case "fee_overdue":
      return `Overdue fee for ${p.studentName}: ${p.title}, ${money(p)}, was due ${formatDate(p.dueDate)}`;
    case "absence_alert":
      return `Absence alert for ${p.studentName}: ${p.batchName} on ${formatDate(p.date)}`;
    case "job_notice":
      return `Job notice for ${p.studentName}: ${p.title} at ${p.organisation}`;
    default:
      return template;
  }
}

export function renderEmail(template: Template, p: MessagePayload, centre: { name: string; phone: string | null }) {
  const signature = centre.phone ? `${centre.name}\n${centre.phone}` : centre.name;
  const greeting = `Dear ${p.recipientName},`;
  switch (template) {
    case "fee_due_soon":
      return {
        subject: `Fee reminder for ${p.studentName}`,
        text: `${greeting}\n\n${p.title} of ${money(p)} for ${p.studentName} is due on ${formatDate(p.dueDate)}. Please pay at the centre.\n\n${signature}`,
      };
    case "fee_overdue":
      return {
        subject: `Overdue fee for ${p.studentName}`,
        text: `${greeting}\n\n${p.title} of ${money(p)} for ${p.studentName} was due on ${formatDate(p.dueDate)} and is still unpaid. Please pay at the centre.\n\n${signature}`,
      };
    case "absence_alert":
      return {
        subject: `${p.studentName} was absent on ${formatDate(p.date)}`,
        text: `${greeting}\n\n${p.studentName} was marked absent from ${p.batchName} on ${formatDate(p.date)}. Please contact the centre if this is a mistake.\n\n${signature}`,
      };
    case "job_notice":
      return {
        subject: `New job notice: ${p.title} at ${p.organisation}`,
        text: `${greeting}\n\n${p.organisation} has a new opening: ${p.title}. See Jobs & Placements in your student login for details.\n\n${signature}`,
      };
  }
}

// WhatsApp only delivers messages a business starts when they use a template approved
// by Meta, so the wording lives in the Meta account. Each template there must have this
// name and this wording.
export const WHATSAPP_TEMPLATES: Array<{ name: Template; label: string; wording: string }> = [
  {
    name: "fee_due_soon",
    label: "Fee reminder",
    wording: "Dear {{1}}, {{2}} of {{3}} for {{4}} is due on {{5}}. Please pay at the centre. - {{6}}",
  },
  {
    name: "fee_overdue",
    label: "Overdue fee",
    wording: "Dear {{1}}, {{2}} of {{3}} for {{4}} was due on {{5}} and is still unpaid. Please pay at the centre. - {{6}}",
  },
  {
    name: "absence_alert",
    label: "Absence alert",
    wording: "Dear {{1}}, {{2}} was marked absent from {{3}} on {{4}}. Please contact the centre if this is a mistake. - {{5}}",
  },
  {
    name: "job_notice",
    label: "Job notice",
    wording: "Dear {{1}}, {{2}} has a new opening: {{3}}. See Jobs & Placements in your student login for details. - {{4}}",
  },
];

// The values for the {{1}}, {{2}} slots above, in order.
export function whatsappValues(template: Template, p: MessagePayload, centreName: string) {
  const slots: Record<Template, unknown[]> = {
    fee_due_soon: [p.recipientName, p.title, money(p), p.studentName, formatDate(p.dueDate), centreName],
    fee_overdue: [p.recipientName, p.title, money(p), p.studentName, formatDate(p.dueDate), centreName],
    absence_alert: [p.recipientName, p.studentName, p.batchName, formatDate(p.date), centreName],
    job_notice: [p.recipientName, p.organisation, p.title, centreName],
  };
  const values = slots[template];
  // Meta refuses a value holding a line break or a run of spaces.
  return values.map((value) => String(value ?? "").replace(/\s+/g, " ").trim());
}
