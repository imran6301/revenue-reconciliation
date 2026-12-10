import { sql } from "@/lib/db";

export async function GET() {
  try {
    const rows = await sql`SELECT now() AS time`;
    return Response.json({ ok: true, dbTime: rows[0].time });
  } catch {
    return Response.json({ ok: false, error: "Database unreachable" }, { status: 500 });
  }
}