import "server-only";
import { and, asc, count, eq, ilike, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { todayIST } from "@/lib/format";
import { PAGE_SIZE, pageOffset } from "@/lib/pagination";

// Callers must check the user's role with requireUser() before calling these.

type BookCategory = (typeof s.bookCategory.enumValues)[number];

const LOAN_DAYS = 14;

// Copies out on loan, per book. Availability is always worked out from these loan records and
// never read from library_books.copies_available, so a book can't show a number that no
// borrower backs up. The stored column is only kept in step when a book changes.
const loans = db
  .select({ bookId: s.bookIssues.bookId, onLoan: count().as("on_loan") })
  .from(s.bookIssues)
  .where(isNull(s.bookIssues.returnedOn))
  .groupBy(s.bookIssues.bookId)
  .as("loans");

const bookColumns = {
  id: s.libraryBooks.id,
  category: s.libraryBooks.category,
  title: s.libraryBooks.title,
  author: s.libraryBooks.author,
  publisher: s.libraryBooks.publisher,
  isbn: s.libraryBooks.isbn,
  shelf: s.libraryBooks.shelf,
  fileUrl: s.libraryBooks.fileUrl,
  copiesTotal: s.libraryBooks.copiesTotal,
  onLoan: sql<number>`coalesce(${loans.onLoan}, 0)::int`,
  available: sql<number>`greatest(${s.libraryBooks.copiesTotal} - coalesce(${loans.onLoan}, 0), 0)::int`,
};

export async function listBooks(filters: { q?: string; category?: BookCategory; page: number }) {
  const conditions: Array<SQL | undefined> = [];
  if (filters.category) conditions.push(eq(s.libraryBooks.category, filters.category));
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(
      or(
        ilike(s.libraryBooks.title, q),
        ilike(s.libraryBooks.author, q),
        ilike(s.libraryBooks.publisher, q),
        ilike(s.libraryBooks.isbn, q),
        ilike(s.libraryBooks.shelf, q),
      ),
    );
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select(bookColumns)
      .from(s.libraryBooks)
      .leftJoin(loans, eq(loans.bookId, s.libraryBooks.id))
      .where(where)
      .orderBy(asc(sql`lower(${s.libraryBooks.title})`), asc(s.libraryBooks.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db.select({ total: count() }).from(s.libraryBooks).where(where),
  ]);
  return { rows, total };
}

export async function getBook(id: string) {
  const [row] = await db
    .select(bookColumns)
    .from(s.libraryBooks)
    .leftJoin(loans, eq(loans.bookId, s.libraryBooks.id))
    .where(eq(s.libraryBooks.id, id))
    .limit(1);
  return row ?? null;
}

// Stock figures cover the whole centre. Loan figures follow the branch filter, because a
// branch admin only sees their own branch's students.
export async function getLibraryTotals(branchId?: string) {
  const today = todayIST();
  const [[stock], [lent]] = await Promise.all([
    db
      .select({
        titles: count(),
        copies: sql<number>`coalesce(sum(${s.libraryBooks.copiesTotal}), 0)::int`,
        available: sql<number>`coalesce(sum(greatest(${s.libraryBooks.copiesTotal} - coalesce(${loans.onLoan}, 0), 0)), 0)::int`,
      })
      .from(s.libraryBooks)
      .leftJoin(loans, eq(loans.bookId, s.libraryBooks.id)),
    db
      .select({
        onLoan: count(),
        overdue: sql<number>`(count(*) filter (where ${s.bookIssues.dueOn} < ${today}))::int`,
      })
      .from(s.bookIssues)
      .innerJoin(s.students, eq(s.students.id, s.bookIssues.studentId))
      .where(and(isNull(s.bookIssues.returnedOn), branchId ? eq(s.students.branchId, branchId) : undefined)),
  ]);
  return { ...stock, ...lent };
}

export async function listIssues(filters: { q?: string; branchId?: string; overdueOnly?: boolean; page: number }) {
  const conditions: Array<SQL | undefined> = [isNull(s.bookIssues.returnedOn)];
  if (filters.branchId) conditions.push(eq(s.students.branchId, filters.branchId));
  if (filters.overdueOnly) conditions.push(lt(s.bookIssues.dueOn, todayIST()));
  if (filters.q) {
    const q = `%${filters.q.trim()}%`;
    conditions.push(
      or(
        ilike(s.libraryBooks.title, q),
        ilike(s.users.name, q),
        ilike(s.users.phone, q),
        ilike(s.students.studentCode, q),
      ),
    );
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: s.bookIssues.id,
        bookId: s.libraryBooks.id,
        title: s.libraryBooks.title,
        studentId: s.students.id,
        studentName: s.users.name,
        studentCode: s.students.studentCode,
        issuedOn: s.bookIssues.issuedOn,
        dueOn: s.bookIssues.dueOn,
      })
      .from(s.bookIssues)
      .innerJoin(s.libraryBooks, eq(s.libraryBooks.id, s.bookIssues.bookId))
      .innerJoin(s.students, eq(s.students.id, s.bookIssues.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where)
      .orderBy(sql`${s.bookIssues.dueOn} asc nulls last`, asc(s.bookIssues.id))
      .limit(PAGE_SIZE)
      .offset(pageOffset(filters.page)),
    db
      .select({ total: count() })
      .from(s.bookIssues)
      .innerJoin(s.libraryBooks, eq(s.libraryBooks.id, s.bookIssues.bookId))
      .innerJoin(s.students, eq(s.students.id, s.bookIssues.studentId))
      .innerJoin(s.users, eq(s.users.id, s.students.userId))
      .where(where),
  ]);
  return { rows, total };
}

// Who has this book now. There can't be more rows than the book has copies.
export async function listBookBorrowers(bookId: string, branchId?: string) {
  return db
    .select({
      id: s.bookIssues.id,
      studentId: s.students.id,
      studentName: s.users.name,
      studentCode: s.students.studentCode,
      issuedOn: s.bookIssues.issuedOn,
      dueOn: s.bookIssues.dueOn,
    })
    .from(s.bookIssues)
    .innerJoin(s.students, eq(s.students.id, s.bookIssues.studentId))
    .innerJoin(s.users, eq(s.users.id, s.students.userId))
    .where(
      and(
        eq(s.bookIssues.bookId, bookId),
        isNull(s.bookIssues.returnedOn),
        branchId ? eq(s.students.branchId, branchId) : undefined,
      ),
    )
    .orderBy(sql`${s.bookIssues.dueOn} asc nulls last`, asc(s.bookIssues.id));
}

// Books a student has with them now, soonest due first.
export async function listStudentLoans(studentId: string) {
  return db
    .select({
      id: s.bookIssues.id,
      title: s.libraryBooks.title,
      author: s.libraryBooks.author,
      fileUrl: s.libraryBooks.fileUrl,
      issuedOn: s.bookIssues.issuedOn,
      dueOn: s.bookIssues.dueOn,
    })
    .from(s.bookIssues)
    .innerJoin(s.libraryBooks, eq(s.libraryBooks.id, s.bookIssues.bookId))
    .where(and(eq(s.bookIssues.studentId, studentId), isNull(s.bookIssues.returnedOn)))
    .orderBy(sql`${s.bookIssues.dueOn} asc nulls last`, asc(s.bookIssues.id));
}

// The date offered on the issue form: two weeks from today in India.
export function defaultDueDate() {
  const date = new Date(`${todayIST()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + LOAN_DAYS);
  return date.toISOString().slice(0, 10);
}
