import "server-only";
import { cache } from "react";
import { cacheTag } from "next/cache";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db";

// Centre, branch and session details are public, except the fee rules on the centre row.
// Pages that show them to visitors pick out only the contact fields.

export const CENTRE_TAG = "centre";

export const getCentre = cache(async () => {
  const [centre] = await db.select().from(s.centres).limit(1);
  return centre ?? null;
});

// Cached so the browser title never holds a page back. updateCentre clears it.
export async function getCentreName() {
  "use cache";
  cacheTag(CENTRE_TAG);
  try {
    const [centre] = await db.select({ name: s.centres.name }).from(s.centres).limit(1);
    return centre?.name ?? null;
  } catch {
    // The database may be out of reach during a build. The title falls back to the default.
    return null;
  }
}

export async function listBranches(filters: { activeOnly?: boolean } = {}) {
  return db
    .select()
    .from(s.branches)
    .where(filters.activeOnly ? eq(s.branches.isActive, true) : undefined)
    .orderBy(asc(s.branches.createdAt));
}

export async function listSessions() {
  return db
    .select({
      id: s.academicSessions.id,
      name: s.academicSessions.name,
      startDate: s.academicSessions.startDate,
      endDate: s.academicSessions.endDate,
      isCurrent: s.academicSessions.isCurrent,
      // Written as ${table}.id because Drizzle strips the table from a column in a select with no joins.
      batchCount: sql<number>`(select count(*)::int from ${s.batches} b where b.session_id = ${s.academicSessions}.id)`,
    })
    .from(s.academicSessions)
    .orderBy(asc(s.academicSessions.startDate));
}

export async function getCurrentSession() {
  const [session] = await db
    .select()
    .from(s.academicSessions)
    .where(eq(s.academicSessions.isCurrent, true))
    .limit(1);
  return session ?? null;
}
