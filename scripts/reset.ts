// Deletes all rows from every app table (keeps the tables). Local development only.
// Run with: npm run db:reset
import { sql } from "drizzle-orm";
import { db } from "@/db";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset in production");
  const { rows } = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (!rows.length) return console.log("No tables found.");
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await db.execute(sql.raw(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`));
  console.log(`Cleared ${rows.length} tables.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
