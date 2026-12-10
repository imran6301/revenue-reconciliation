"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DISCREPANCY_TYPES,
  type DiscrepancyType,
  type ReconciliationSummary,
  type Severity,
  type StoredDiscrepancy,
} from "@/lib/reconcile/types";
import { amountToCents, formatCents } from "@/lib/format";
import DiscrepancyTable from "./DiscrepancyTable";
import { ExplanationView, useExplain } from "./Explain";
import TypeChart from "./TypeChart";

type Category = "all" | "money" | "timing" | "data_quality";

const CATEGORY_TABS: { value: Category; label: string }[] = [
  { value: "all", label: "All" },
  { value: "money", label: "Money" },
  { value: "timing", label: "Timing" },
  { value: "data_quality", label: "Data quality" },
];

type Props = {
  summary: ReconciliationSummary;
  ranAt: string;
  discrepancies: StoredDiscrepancy[];
};

export default function Dashboard({ summary, ranAt, discrepancies }: Props) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [type, setType] = useState<DiscrepancyType | "all">("all");
  const [severity, setSeverity] = useState<Severity | "all">("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return discrepancies.filter((d) => {
      const meta = DISCREPANCY_TYPES[d.type];
      if (category !== "all" && meta.category !== category) return false;
      if (type !== "all" && d.type !== type) return false;
      if (severity !== "all" && d.severity !== severity) return false;
      if (q) {
        const haystack = [d.orderId, d.transactionRef, d.details, meta.label];
        if (!haystack.some((v) => v?.toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }, [discrepancies, search, category, type, severity]);

  const filteredAtRiskCents = filtered.reduce((s, d) => s + amountToCents(d.amountAtRisk), 0);
  const typesPresent = [...new Set(discrepancies.map((d) => d.type))];
  const hasFilters = search !== "" || category !== "all" || type !== "all" || severity !== "all";
  // AI explanation of the rows currently shown (top 20, most urgent first).
  const groupExplain = useExplain();
  const groupIds = filtered.slice(0, 20).map((d) => d.id);
  const resetGroupExplain = groupExplain.reset;
  useEffect(() => {
    resetGroupExplain(); // filters changed, so the old explanation no longer matches the table
  }, [search, category, type, severity, resetGroupExplain]);
  // Jump from a headline number or chart bar to the rows behind it.
  function drillDown(next: { category?: Category; type?: DiscrepancyType }) {
    setSearch("");
    setSeverity("all");
    setCategory(next.category ?? "all");
    setType(next.type ?? "all");
    document.getElementById("discrepancies")?.scrollIntoView({ behavior: "smooth" });
  }

  function resetFilters() {
    setSearch("");
    setCategory("all");
    setType("all");
    setSeverity("all");
  }

  const reconciledPct = summary.totalOrders
    ? Math.round((summary.reconciledOrders / summary.totalOrders) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Headline figures */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card label="Total orders" value={summary.totalOrders.toLocaleString()}
          sub={`${formatCents(summary.totalOrderValueCents)} order value`} />
        <Card label="Total payments" value={summary.totalPayments.toLocaleString()}
          sub={`${formatCents(summary.totalChargedCents)} charged · ${formatCents(summary.totalRefundedCents)} refunded`} />
        <Card label="Value reconciled" value={formatCents(summary.reconciledValueCents)}
          sub={`${summary.reconciledOrders} orders (${reconciledPct}%) match cleanly`} tone="good" />
        <Card label="Value in dispute" value={formatCents(summary.disputedValueCents)}
          sub={`${summary.disputedRecords} orders/payments with money issues`} tone="warn"
          onClick={() => drillDown({ category: "money" })} />
        <Card label="Money at risk" value={formatCents(summary.atRiskCents)}
          sub="Estimated lost, owed or uncollected" tone="bad"
          onClick={() => drillDown({ category: "money" })} />
      </section>
      <p className="text-xs text-gray-500">
        Last reconciled {new Date(ranAt).toLocaleString()}. Totals are in USD at face value; non-USD records are
        flagged as currency mismatches. Click a red or amber card, or a bar, to see the rows behind it.
      </p>

      {/* Breakdown chart */}
      <section className="rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Money at risk by problem type</h2>
        <p className="mb-4 text-sm text-gray-600">
          Red = act now, amber = investigate. Timing and data-quality notes have no money at risk and are listed in
          the table.
        </p>
        <TypeChart discrepancies={discrepancies} onSelect={(t) => drillDown({ type: t })} />
      </section>

      {/* Drill-down table */}
      <section id="discrepancies" className="rounded-lg border">
        <div className="space-y-3 border-b p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Discrepancies</h2>
            <p className="text-sm text-gray-600">
              Showing {filtered.length} of {discrepancies.length} · {formatCents(filteredAtRiskCents)} at risk ·
              sorted by severity, then amount, so start at the top
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setCategory(tab.value)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  category === tab.value ? "border-black bg-black text-white" : "hover:bg-gray-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order, transaction or description…"
              className="min-w-[240px] flex-1 rounded border px-3 py-2 text-sm"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as DiscrepancyType | "all")}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="all">All types</option>
              {typesPresent.map((t) => (
                <option key={t} value={t}>{DISCREPANCY_TYPES[t].label}</option>
              ))}
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity | "all")}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="all">All severities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="info">Info</option>
            </select>
            {hasFilters && (
              <button onClick={resetFilters} className="rounded border px-3 py-2 text-sm hover:bg-gray-50">
                Clear filters
              </button>
                       )}
          </div>

          <div className="space-y-2">
            <button
              onClick={() => groupExplain.run(groupIds)}
              disabled={groupIds.length === 0 || groupExplain.state.status === "loading"}
              className="rounded bg-black px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              {groupExplain.state.status === "loading"
                ? "Explaining…"
                : `Explain ${filtered.length > 20 ? "the top 20" : `these ${filtered.length}`} with AI`}
            </button>
            <ExplanationView state={groupExplain.state} onRetry={() => groupExplain.run(groupIds)} />
          </div>
        </div>

        <DiscrepancyTable rows={filtered} />
      </section>
    </div>
  );
}

const TONES = {
  neutral: "border-gray-200",
  good: "border-green-300 bg-green-50",
  warn: "border-amber-300 bg-amber-50",
  bad: "border-red-300 bg-red-50",
};

function Card(props: {
  label: string;
  value: string;
  sub: string;
  tone?: keyof typeof TONES;
  onClick?: () => void;
}) {
  const className = `rounded-lg border p-4 text-left ${TONES[props.tone ?? "neutral"]}`;
  const content = (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{props.label}</p>
      <p className="mt-1 text-2xl font-semibold">{props.value}</p>
      <p className="mt-1 text-xs text-gray-600">{props.sub}</p>
    </>
  );
  return props.onClick ? (
    <button onClick={props.onClick} className={`${className} transition hover:shadow-md`}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}