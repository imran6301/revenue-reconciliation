"use client";

import { DISCREPANCY_TYPES, type StoredDiscrepancy } from "@/lib/reconcile/types";
import { formatAmount } from "@/lib/format";
import { ExplanationView, useExplain } from "./Explain";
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
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <DiscrepancyRow key={d.id} d={d} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiscrepancyRow({ d }: { d: StoredDiscrepancy }) {
  const { state, run, reset } = useExplain();
  const open = state.status !== "idle";

  return (
    <>
      <tr className="border-b align-top">
        <td className="px-3 py-2">
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${SEVERITY_BADGE[d.severity]}`}>
            {d.severity}
          </span>
        </td>
        <td className="whitespace-nowrap px-3 py-2">{DISCREPANCY_TYPES[d.type].label}</td>
        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{d.orderId ?? "—"}</td>
        <td className="px-3 py-2 font-mono text-xs">{d.transactionRef ?? "—"}</td>
        <td className="whitespace-nowrap px-3 py-2 text-right">{formatAmount(d.expectedAmount, d.currency)}</td>
        <td className="whitespace-nowrap px-3 py-2 text-right">{formatAmount(d.actualAmount, d.actualCurrency)}</td>
        <td className="whitespace-nowrap px-3 py-2 text-right font-medium">
          {Number(d.amountAtRisk) > 0 ? formatAmount(d.amountAtRisk, d.currency) : "—"}
        </td>
        <td className="min-w-[280px] px-3 py-2 text-gray-700">{d.details}</td>
        <td className="px-3 py-2">
          <button
            onClick={() => (open ? reset() : run([d.id]))}
            disabled={state.status === "loading"}
            className="whitespace-nowrap rounded border px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50"
          >
            {state.status === "loading" ? "Explaining…" : open ? "Hide" : "Explain"}
          </button>
        </td>
      </tr>
      {open && (
        <tr className="border-b bg-gray-50">
          <td colSpan={9} className="px-3 py-3">
            <ExplanationView state={state} onRetry={() => run([d.id])} />
          </td>
        </tr>
      )}
    </>
  );
}