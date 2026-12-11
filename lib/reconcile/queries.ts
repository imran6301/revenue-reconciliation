import { sql } from "@/lib/db";
import type { StoredDiscrepancy } from "./types";

// Most urgent first: severity, then money at risk.
// Every query takes userId, so one user can never read another user's rows.

function toStored(r: Record<string, unknown>): StoredDiscrepancy {
  return {
    id: String(r.id),
    type: r.type as StoredDiscrepancy["type"],
    severity: r.severity as StoredDiscrepancy["severity"],
    orderId: r.order_id as string | null,
    transactionRef: r.transaction_ref as string | null,
    currency: r.currency as string | null,
        actualCurrency: r.actual_currency as string | null,
    expectedAmount: r.expected_amount as string | null,
    actualAmount: r.actual_amount as string | null,
    amountAtRisk: r.amount_at_risk as string,
    details: r.details as string,
  };
}

export async function loadDiscrepancies(userId: string): Promise<StoredDiscrepancy[]> {
  const rows = await sql`
    SELECT id, type, severity, order_id, transaction_ref, currency,actual_currency
           expected_amount, actual_amount, amount_at_risk, details
    FROM discrepancies
    WHERE user_id = ${userId}
    ORDER BY CASE severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
             amount_at_risk DESC, order_id, id`;
  return rows.map(toStored);
}

export async function loadDiscrepanciesByIds(userId: string, ids: string[]): Promise<StoredDiscrepancy[]> {
  const rows = await sql`
    SELECT id, type, severity, order_id, transaction_ref, currency,actual_currency
           expected_amount, actual_amount, amount_at_risk, details
    FROM discrepancies
    WHERE user_id = ${userId} AND id = ANY(${ids}::bigint[])
    ORDER BY CASE severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
             amount_at_risk DESC, order_id, id`;
  return rows.map(toStored);
}