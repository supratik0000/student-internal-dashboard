import { asc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { branchScope } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { addTable, excelDate, excelResponse, newWorkbook } from "@/lib/domain/excel";
import { titleCase, todayIST } from "@/lib/format";

export async function GET() {
  const admin = await requireAdmin();
  const scope = branchScope(admin);

  const rows = await db
    .select({
      studentCode: s.students.studentCode,
      name: s.users.name,
      phone: s.users.phone,
      email: s.users.email,
      mode: s.students.mode,
      status: s.students.status,
      branch: s.branches.name,
      admissionDate: s.students.admissionDate,
      dateOfBirth: s.students.dateOfBirth,
      gender: s.students.gender,
      college: s.students.college,
      qualification: s.students.qualification,
      address: s.students.address,
      city: s.students.city,
      pincode: s.students.pincode,
      batches: sql<string | null>`(
        select string_agg(b.name, ', ' order by b.name)
        from ${s.enrollments} e join ${s.batches} b on b.id = e.batch_id
        where e.student_id = ${s.students.id} and e.status = 'active'
      )`,
      parents: sql<string | null>`(
        select string_agg(p.name || ' (' || sp.relation || ')', ', ' order by p.name)
        from ${s.studentParents} sp join ${s.parents} p on p.id = sp.parent_id
        where sp.student_id = ${s.students.id}
      )`,
      parentMobiles: sql<string | null>`(
        select string_agg(p.phone, ', ' order by p.name)
        from ${s.studentParents} sp join ${s.parents} p on p.id = sp.parent_id
        where sp.student_id = ${s.students.id}
      )`,
      parentEmails: sql<string | null>`(
        select string_agg(p.email, ', ' order by p.name)
        from ${s.studentParents} sp join ${s.parents} p on p.id = sp.parent_id
        where sp.student_id = ${s.students.id}
      )`,
      unpaid: sql<number>`(
        select coalesce(sum(d.amount - d.discount + d.late_fee), 0)::int
        from ${s.feeDues} d where d.student_id = ${s.students.id} and d.status = 'unpaid'
      )`,
    })
    .from(s.students)
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .leftJoin(s.branches, eq(s.branches.id, s.students.branchId))
    .where(scope ? eq(s.students.branchId, scope) : undefined)
    .orderBy(asc(s.users.name), asc(s.students.id));

  const workbook = newWorkbook();
  addTable(
    workbook,
    "Students",
    [
      { header: "Student ID", width: 18 },
      { header: "Name", width: 26 },
      { header: "Mobile", width: 14 },
      { header: "Email", width: 26 },
      { header: "Class mode", width: 12 },
      { header: "Status", width: 18 },
      { header: "Branch", width: 18 },
      { header: "Batches", width: 28 },
      { header: "Admission date", width: 15, date: true },
      { header: "Date of birth", width: 15, date: true },
      { header: "Gender", width: 10 },
      { header: "College", width: 24 },
      { header: "Qualification", width: 16 },
      { header: "Address", width: 30 },
      { header: "City", width: 14 },
      { header: "PIN code", width: 10 },
      { header: "Parents", width: 28 },
      { header: "Parent mobile", width: 16 },
      { header: "Parent email", width: 26 },
      { header: "Unpaid fees (Rs)", width: 16 },
    ],
    rows.map((r) => [
      r.studentCode,
      r.name,
      r.phone,
      r.email,
      r.mode ? titleCase(r.mode) : null,
      titleCase(r.status),
      r.branch,
      r.batches,
      excelDate(r.admissionDate),
      excelDate(r.dateOfBirth),
      r.gender,
      r.college,
      r.qualification,
      r.address,
      r.city,
      r.pincode,
      r.parents,
      r.parentMobiles,
      r.parentEmails,
      r.unpaid,
    ]),
  );
  return excelResponse(workbook, `students-${todayIST()}.xlsx`);
}
