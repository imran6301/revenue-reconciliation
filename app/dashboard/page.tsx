import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import LogoutButton from "./LogoutButton";
import UploadPanel from "./UploadPanel";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [counts] = await sql`
    SELECT
      (SELECT count(*) FROM orders   WHERE user_id = ${session.userId})::int AS orders,
      (SELECT count(*) FROM payments WHERE user_id = ${session.userId})::int AS payments`;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Revenue Reconciliation</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-600">{session.email}</span>
          <LogoutButton />
        </div>
      </header>

      <UploadPanel />

      <p className="text-sm text-gray-600">
        Loaded: {counts.orders} orders, {counts.payments} payments.
      </p>
    </main>
  );
}