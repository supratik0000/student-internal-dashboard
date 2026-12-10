import type { ReactNode } from "react";
import Image from "next/image";
import { Check, GraduationCap } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate, titleCase } from "@/lib/format";
import type { DocumentCentre } from "@/lib/domain/id-card";

// The whole form design lives in this file. To match a sample form, change AdmissionForm; the
// blank and filled-in pages both render it. With no student, every line is left empty to write on.
export type AdmissionFormData = {
  centre: DocumentCentre;
  sessionName: string | null;
  student: {
    branchId: string | null;
    name: string;
    phone: string;
    email: string | null;
    studentCode: string | null;
    mode: "offline" | "online" | null;
    dateOfBirth: string | null;
    gender: string | null;
    address: string | null;
    city: string | null;
    pincode: string | null;
    college: string | null;
    qualification: string | null;
    photoUrl: string | null;
    admissionDate: string | null;
  } | null;
  parents: Array<{ name: string; relation: string; phone: string; email: string | null }>;
  courses: Array<{ courseName: string; batchName: string; timing: string }>;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 break-inside-avoid">
      <h2 className="mb-2 rounded bg-slate-100 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-700 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
        {title}
      </h2>
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 print:grid-cols-2">{children}</div>
    </section>
  );
}

function Line({ label, value, wide }: { label: string; value?: string | null; wide?: boolean }) {
  return (
    <div className={cn("flex min-w-0 items-end gap-2", wide && "sm:col-span-2 print:col-span-2")}>
      <span className="shrink-0 text-xs text-slate-600">{label}</span>
      <span className="min-h-6 min-w-0 flex-1 break-words border-b border-slate-400 text-sm font-medium text-slate-900">
        {value}
      </span>
    </div>
  );
}

function Tick({ label, on }: { label: string; on: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-900">
      <span className="grid size-4 place-items-center border border-slate-500">
        {on ? <Check className="size-3.5" aria-label="Selected" /> : null}
      </span>
      {label}
    </span>
  );
}

function Signature({ label }: { label: string }) {
  return (
    <div className="pt-10">
      <p className="border-t border-slate-500 pt-1 text-center text-xs text-slate-600">{label}</p>
    </div>
  );
}

export function AdmissionForm({ form }: { form: AdmissionFormData }) {
  const { centre, student, courses } = form;
  const contact = [[centre.phone, centre.altPhone].filter(Boolean).join(", "), centre.email, centre.website].filter(Boolean).join(" · ");
  // Always leaves room for two parents to write in on a blank form, and one on a filled-in form.
  const parents = form.parents.length ? form.parents : Array.from({ length: student ? 1 : 2 }, () => null);
  const rows = courses.length ? courses : [null];

  return (
    <article className="mx-auto max-w-[210mm] bg-white p-4 text-slate-900 shadow-sm ring-1 ring-slate-200 sm:p-[12mm] print:max-w-none print:p-0 print:shadow-none print:ring-0">
      <header className="flex flex-wrap items-start gap-4 border-b-2 border-indigo-700 pb-3 sm:flex-nowrap print:flex-nowrap">
        <span className="grid size-[16mm] shrink-0 place-items-center overflow-hidden rounded-lg bg-indigo-50 text-indigo-700 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          {centre.logoUrl ? (
            <Image src={centre.logoUrl} alt="" width={60} height={60} unoptimized className="size-full object-contain" />
          ) : (
            <GraduationCap className="size-8" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xl font-bold leading-tight">{centre.name}</p>
          {centre.address ? <p className="mt-1 text-xs text-slate-600">{centre.address}</p> : null}
          {contact ? <p className="text-xs text-slate-600">{contact}</p> : null}
          <h1 className="mt-3 text-base font-semibold uppercase tracking-widest text-indigo-700">Admission form</h1>
        </div>
        <div className="grid h-[38mm] w-[30mm] shrink-0 place-items-center overflow-hidden border border-slate-400 text-center text-[10px] text-slate-500">
          {student?.photoUrl ? (
            <Image src={student.photoUrl} alt={`Photo of ${student.name}`} width={113} height={144} unoptimized className="size-full object-cover" />
          ) : (
            <span className="px-2">Paste passport size photo</span>
          )}
        </div>
      </header>

      <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-3 print:grid-cols-3">
        <Line label="Student ID" value={student?.studentCode} />
        <Line label="Admission date" value={student?.admissionDate ? formatDate(student.admissionDate) : ""} />
        <Line label="Session" value={form.sessionName} />
      </div>

      <Section title="Student details">
        <Line wide label="Full name" value={student?.name} />
        <Line label="Date of birth" value={student?.dateOfBirth ? formatDate(student.dateOfBirth) : ""} />
        <Line label="Gender" value={student?.gender ? titleCase(student.gender) : ""} />
        <Line label="Mobile" value={student?.phone} />
        <Line label="Email" value={student?.email} />
        <Line wide label="Address" value={student?.address} />
        <Line label="City" value={student?.city} />
        <Line label="PIN code" value={student?.pincode} />
        <Line label="School or college" value={student?.college} />
        <Line label="Qualification" value={student?.qualification} />
      </Section>

      <Section title="Parent or guardian details">
        {parents.flatMap((p, i) => [
          <Line key={`name-${i}`} label="Name" value={p?.name} />,
          <Line key={`relation-${i}`} label="Relation" value={p?.relation} />,
          <Line key={`phone-${i}`} label="Mobile" value={p?.phone} />,
          <Line key={`email-${i}`} label="Email" value={p?.email} />,
        ])}
      </Section>

      <Section title="Course details">
        {rows.flatMap((c, i) => [
          <Line key={`course-${i}`} label="Course" value={c?.courseName} />,
          <Line key={`batch-${i}`} label="Batch" value={c?.batchName} />,
          <Line key={`timing-${i}`} wide label="Class days and time" value={c?.timing} />,
        ])}
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 print:col-span-2">
          <span className="text-xs text-slate-600">Class mode</span>
          <Tick label="Offline" on={student?.mode === "offline"} />
          <Tick label="Online" on={student?.mode === "online"} />
        </div>
      </Section>

      <section className="mt-4 break-inside-avoid">
        <h2 className="mb-2 rounded bg-slate-100 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-slate-700 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          Declaration
        </h2>
        <p className="text-xs leading-relaxed text-slate-700">
          I declare that the details given in this form are true and complete. I agree to follow the rules of the centre
          and to pay all fees at the centre by their due dates. As parent or guardian, I agree to this admission.
        </p>
        {centre.refundPolicy ? (
          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
            <span className="font-semibold">Refund policy: </span>
            {centre.refundPolicy}
          </p>
        ) : null}
        <div className="mt-2 max-w-48">
          <Line label="Date" />
        </div>
        <div className="grid gap-x-6 sm:grid-cols-3 print:grid-cols-3">
          <Signature label="Signature of student" />
          <Signature label="Signature of parent or guardian" />
          <Signature label="Authorised signatory" />
        </div>
      </section>
    </article>
  );
}
