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

  try {
    const rows = await sql`
      SELECT id, email, password_hash FROM users WHERE email = ${parsed.email}`;
    const user = rows[0];
    const valid = user ? await bcrypt.compare(parsed.password, user.password_hash) : false;

    // Same message whether the email or the password is wrong,
    // so attackers can't discover which emails are registered.
    if (!valid) {
      return Response.json({ error: "Invalid email or password" }, { status: 401 });
    }

    await createSession({ userId: user.id, email: user.email });
    return Response.json({ ok: true });
  } catch (err) {
    console.error("Login failed", err);
    return Response.json({ error: "Could not sign in" }, { status: 500 });
  }
}