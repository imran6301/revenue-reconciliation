import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import type { ReconciliationSummary, StoredDiscrepancy } from "@/lib/reconcile/types";
import Dashboard from "./Dashboard";
import LogoutButton from "./LogoutButton";
import UploadPanel from "./UploadPanel";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const userId = session.userId;

  // Every query is scoped to the signed-in user.
  const [runs, rows] = await Promise.all([
    sql`SELECT summary, ran_at FROM reconciliation_runs WHERE user_id = ${userId}`,
    sql`
      SELECT id, type, severity, order_id, transaction_ref, currency,
             expected_amount, actual_amount, amount_at_risk, details
      FROM discrepancies
      WHERE user_id = ${userId}
      ORDER BY CASE severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
               amount_at_risk DESC, order_id, id`,
  ]);

  const run = runs[0];
  const discrepancies: StoredDiscrepancy[] = rows.map((r) => ({
    id: String(r.id),
    type: r.type,
    severity: r.severity,
    orderId: r.order_id,
    transactionRef: r.transaction_ref,
    currency: r.currency,
    expectedAmount: r.expected_amount,
    actualAmount: r.actual_amount,
    amountAtRisk: r.amount_at_risk,
    details: r.details,
  }));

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