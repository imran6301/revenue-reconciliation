import { neon } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

// `sql` is a tagged template: values in ${} are sent as parameters,
// never pasted into the query text, so SQL injection is not possible.
export const sql = neon(process.env.DATABASE_URL);