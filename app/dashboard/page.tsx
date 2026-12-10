import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import { loadDiscrepancies } from "@/lib/reconcile/queries";
import type { ReconciliationSummary } from "@/lib/reconcile/types";
import Dashboard from "./Dashboard";
import LogoutButton from "./LogoutButton";
import UploadPanel from "./UploadPanel";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const userId = session.userId;

  const [runs, discrepancies] = await Promise.all([
    sql`SELECT summary, ran_at FROM reconciliation_runs WHERE user_id = ${userId}`,
    loadDiscrepancies(userId),
  ]);
  const run = runs[0];

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Revenue Reconciliation</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-600">{session.email}</span>
          <LogoutButton />
        </div>
      </header>

      {run ? (
        <>
          <Dashboard
            summary={run.summary as ReconciliationSummary}
            ranAt={new Date(run.ran_at).toISOString()}
            discrepancies={discrepancies}
          />
          <details className="rounded-lg border">
            <summary className="cursor-pointer px-5 py-3 text-sm font-medium">Re-import data</summary>
            <div className="border-t p-5">
              <UploadPanel />
            </div>
          </details>
        </>
      ) : (
        <>
          <p className="text-gray-600">
            No data yet. Import <code>orders.csv</code> and <code>payments.csv</code> to run a reconciliation.
          </p>
          <UploadPanel />
        </>
      )}
    </main>
  );
}