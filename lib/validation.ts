type Credentials = { email: string; password: string };

export function parseCredentials(body: unknown): Credentials | { error: string } {
  if (typeof body !== "object" || body === null) {
    return { error: "Invalid request body" };
  }
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") {
    return { error: "Email and password are required" };
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { error: "Enter a valid email address" };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters" };
  }
  if (password.length > 72) {
    // bcrypt silently ignores anything past 72 bytes, so reject it instead
    return { error: "Password must be at most 72 characters" };
  }
  return { email: normalizedEmail, password };
}