import bcrypt from "bcryptjs";
import { sql } from "@/lib/db";
import { createSession } from "@/lib/session";
import { parseCredentials } from "@/lib/validation";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = parseCredentials(body);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(parsed.password, 12);

  try {
    const rows = await sql`
      INSERT INTO users (email, password_hash)
      VALUES (${parsed.email}, ${passwordHash})
      RETURNING id, email`;
    await createSession({ userId: rows[0].id, email: rows[0].email });
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    // 23505 = Postgres unique violation (email already registered)
    if ((err as { code?: string }).code === "23505") {
      return Response.json({ error: "An account with this email already exists" }, { status: 409 });
    }
    console.error("Signup failed", err);
    return Response.json({ error: "Could not create account" }, { status: 500 });
  }
}