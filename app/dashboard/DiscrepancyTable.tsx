"use client";

import { DISCREPANCY_TYPES, type StoredDiscrepancy } from "@/lib/reconcile/types";
import { formatAmount } from "@/lib/format";
import { SEVERITY_BADGE } from "./severity";

export default function DiscrepancyTable({ rows }: { rows: StoredDiscrepancy[] }) {
  if (rows.length === 0) {
    return <p className="p-8 text-center text-sm text-gray-500">No discrepancies match these filters.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
          <tr>
            <th className="px-3 py-2">Severity</th>
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2">Order</th>
            <th className="px-3 py-2">Transaction</th>
            <th className="px-3 py-2 text-right">Expected</th>
            <th className="px-3 py-2 text-right">Actual</th>
            <th className="px-3 py-2 text-right">At risk</th>
            <th className="px-3 py-2">What happened</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} className="border-b align-top last:border-0">
              <td className="px-3 py-2">
                <span className={`rounded px-2 py-0.5 text-xs font-medium ${SEVERITY_BADGE[d.severity]}`}>
                  {d.severity}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-2">{DISCREPANCY_TYPES[d.type].label}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{d.orderId ?? "—"}</td>
              <td className="px-3 py-2 font-mono text-xs">{d.transactionRef ?? "—"}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right">{formatAmount(d.expectedAmount, d.currency)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right">{formatAmount(d.actualAmount, d.currency)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right font-medium">
                {Number(d.amountAtRisk) > 0 ? formatAmount(d.amountAtRisk, d.currency) : "—"}
              </td>
              <td className="min-w-[280px] px-3 py-2 text-gray-700">{d.details}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}